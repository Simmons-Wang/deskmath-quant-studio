import { createHash } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { DEFAULT_GEMINI_LITE_MODEL } from "@/lib/aiModels";
import {
  analyzeProblemTrick,
  computeExpectedAnswer,
  ERROR_CATEGORY_LABEL,
  formatProblemDisplay,
  OP_LABEL,
  type AttemptRecord,
  type CoachProvider,
  type Operation,
  type OverviewStats,
  type ProbDrillId,
  type RecommendedDrill,
  type WeaknessProfile,
} from "@/lib/math";
import {
  isProbPatternTag,
  mapPatternTagToProbTopic,
} from "@/lib/probDrills";
import { weaknessProfile } from "@/lib/telemetry";
import { logError } from "./log";
import type { DeskMathStore } from "./store";

export interface AskCoachParams {
  question: string;
  focusAttemptId?: string | null;
}

export interface CoachReply {
  content: string;
  provider: CoachProvider;
  modelUsed: string | null;
  recommendedDrill: RecommendedDrill | null;
}

function parseInlineExpression(
  text: string,
): { op: Operation; a: number; b: number } | null {
  const normalized = text
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-");
  const match = normalized.match(/\b(\d{1,5})\s*([+\-*/xX])\s*(\d{1,5})\b/);
  if (!match) return null;
  const a = Number.parseInt(match[1], 10);
  const b = Number.parseInt(match[3], 10);
  const rawOp = match[2].toLowerCase();
  const op: Operation =
    rawOp === "+" ? "add" : rawOp === "-" ? "sub" : rawOp === "/" ? "div" : "mul";
  if (op === "div" && (b === 0 || a % b !== 0)) return null;
  return { op, a, b };
}

function diagnoseMistakeNarrative(attempt: AttemptRecord): string {
  const label = ERROR_CATEGORY_LABEL[attempt.errorCategory];
  const problem =
    attempt.promptText ?? formatProblemDisplay(attempt.op, attempt.a, attempt.b);
  const expected = attempt.expectedDisplay ?? String(attempt.correctAnswer);
  const yours =
    attempt.rawInput ??
    (attempt.userAnswer !== null ? String(attempt.userAnswer) : "—");
  const isCustomPrompt = Boolean(attempt.promptText);
  const trick = isCustomPrompt
    ? null
    : analyzeProblemTrick(attempt.op, attempt.a, attempt.b, attempt.correctAnswer);

  const lines: string[] = [];
  if (attempt.status === "wrong") {
    lines.push(
      `Problem: **${problem} = ${expected}** (you entered \`${yours}\` in ${(attempt.reactionMs / 1000).toFixed(2)}s).`,
    );
    lines.push(`Diagnosis: **${label}**.`);

    if (attempt.errorCategory === "complement_error") {
      lines.push(
        "You answered the complement `(1 − P)`. Double-check whether the target is `P(event)` or `P(none)` before locking your fraction.",
      );
    } else if (attempt.errorCategory === "prob_formula_error") {
      lines.push(
        "Re-check conditional sample-space restriction, with- vs. without-replacement denominator shrinkage, or payoff signs/weights before simplifying.",
      );
    } else if (attempt.errorCategory === "off_by_10_power" && attempt.userAnswer !== null) {
      const diff = attempt.userAnswer - attempt.correctAnswer;
      lines.push(
        `Your answer was off by ${diff > 0 ? `+${diff}` : diff}. Rehearse the intermediate hundreds/tens subtotal mentally before touching the units digit.`,
      );
    } else if (attempt.errorCategory === "off_by_unit") {
      lines.push(
        `Magnitude was right and missed only by a small units adjustment. Verify the units-digit signature (${attempt.op === "mul" ? `${attempt.a % 10} × ${attempt.b % 10} ends in ${(attempt.a * attempt.b) % 10}` : "ones column"}) before submitting.`,
      );
    } else if (attempt.errorCategory === "sign_error") {
      lines.push(
        `Magnitude was exact, sign inverted. Lock the negative sign first whenever the left operand is smaller than the right (or net EV is negative).`,
      );
    }
  } else if (attempt.status === "skipped" || attempt.status === "timeout") {
    lines.push(
      `Problem: **${problem} = ${expected}** (${attempt.status} at ${(attempt.reactionMs / 1000).toFixed(2)}s).`,
    );
  } else {
    lines.push(
      `Problem: **${problem} = ${expected}** — solved accurately, but took **${(attempt.reactionMs / 1000).toFixed(2)}s** (slow process speed).`,
    );
  }

  if (trick) {
    lines.push(`\n**Fastest Method — ${trick.strategyName}:**`);
    for (const step of trick.steps) {
      lines.push(`- ${step}`);
    }
    lines.push(`*Quant Tip:* ${trick.shortcutTip}`);
  } else if (attempt.trickSummary) {
    lines.push(`\n**Fastest Method / Shortcut:**`);
    lines.push(`- ${attempt.trickSummary}`);
  }
  return lines.join("\n");
}

export function buildBuiltinCoachReply(
  question: string,
  overview: OverviewStats,
  weakness: WeaknessProfile,
  recentIssues: AttemptRecord[],
  focusAttempt: AttemptRecord | null,
): CoachReply {
  const qLower = question.toLowerCase();
  const inlineExpr = parseInlineExpression(question);

  if (focusAttempt) {
    let targetedDrillId: RecommendedDrill["targetedDrillId"];
    let label = `Drill ${OP_LABEL[focusAttempt.op]} Speed`;
    if (isProbPatternTag(focusAttempt.patternTag)) {
      const topic = mapPatternTagToProbTopic(focusAttempt.patternTag);
      const topicDrillMap: Record<string, { id: ProbDrillId; label: string }> = {
        dice_coins: { id: "prob_dice_coins", label: "Drill Dice & Coins Prob" },
        cards_urns: { id: "prob_cards_urns", label: "Drill Cards & Urns Prob" },
        cond_bayes: { id: "prob_cond_bayes", label: "Drill Conditional & Bayes" },
        ev_payoffs: { id: "ev_payoffs_linearity", label: "Drill Quick EV & Linearity" },
        stopping_kelly: { id: "ev_stopping_reroll", label: "Drill Rerolls & Kelly" },
        odds_edge: { id: "prob_odds_vig", label: "Drill Odds & Implied Prob" },
      };
      const match = topic ? topicDrillMap[topic] : undefined;
      targetedDrillId = match?.id ?? "prob_quick_mix";
      label = match?.label ?? "Launch Quick Prob & EV Sprint";
    } else if (focusAttempt.errorCategory === "sign_error") {
      targetedDrillId = "sign_flip";
      label = "Launch Sign-Flip Drill";
    } else if (
      focusAttempt.errorCategory === "off_by_10_power" &&
      (focusAttempt.op === "add" || focusAttempt.op === "sub")
    ) {
      targetedDrillId = "carry_borrow";
      label = "Launch Carry & Borrow Drill";
    } else if (focusAttempt.op === "mul") {
      targetedDrillId =
        focusAttempt.patternTag === "mul_by_11" ||
        focusAttempt.patternTag === "mul_by_25"
          ? "shortcut_anchors"
          : focusAttempt.patternTag === "square_2d" ||
              focusAttempt.patternTag === "diff_of_squares"
            ? "squares_diff"
            : "mul_2x2";
      label =
        targetedDrillId === "shortcut_anchors"
          ? "Drill ×11 & Anchor Shortcuts"
          : targetedDrillId === "squares_diff"
            ? "Drill Squares & m²−d²"
            : "Drill 2×2 Multiplication";
    } else if (focusAttempt.op === "div") {
      targetedDrillId = "exact_div_sprint";
      label = "Launch Exact Division Sprint";
    }
    return {
      provider: "builtin",
      modelUsed: "deterministic-quant-engine",
      content: diagnoseMistakeNarrative(focusAttempt),
      recommendedDrill: {
        label,
        preset: targetedDrillId ? "targeted" : "custom",
        targetedDrillId,
        operations: [focusAttempt.op],
        mode: focusAttempt.mode,
        targetMs: weakness.recommendedConfig.targetMs,
      },
    };
  }

  if (inlineExpr) {
    const ans = computeExpectedAnswer(inlineExpr.op, inlineExpr.a, inlineExpr.b);
    const trick = analyzeProblemTrick(inlineExpr.op, inlineExpr.a, inlineExpr.b, ans);
    const display = formatProblemDisplay(inlineExpr.op, inlineExpr.a, inlineExpr.b);
    return {
      provider: "builtin",
      modelUsed: "deterministic-quant-engine",
      content: [
        `Here is the fastest quant-desk breakdown for **${display} = ${ans}** using **${trick.strategyName}**:`,
        ...trick.steps.map((s) => `- ${s}`),
        `\n*Speed Habit:* ${trick.shortcutTip}`,
      ].join("\n"),
      recommendedDrill: {
        label: `Practice ${OP_LABEL[inlineExpr.op]}`,
        preset: "custom",
        operations: [inlineExpr.op],
        targetMs: weakness.recommendedConfig.targetMs,
      },
    };
  }

  if (/\b(voice|audio|speak|listen|hear|mic|speech)\b/.test(qLower)) {
    const visual = overview.modeStats.find((m) => m.bucket === "visual");
    const voice = overview.modeStats.find((m) => m.bucket === "voice");
    const voiceLine =
      voice && voice.total > 0
        ? `Your Voice mode averages **${(voice.meanMs / 1000).toFixed(2)}s** total (${voice.meanProcessingMs !== null ? `${(voice.meanProcessingMs / 1000).toFixed(2)}s post-speech processing` : "post-speech not split"}) at **${voice.accuracyPct}%** accuracy${visual && visual.total > 0 ? ` vs **${(visual.meanMs / 1000).toFixed(2)}s** in Visual mode` : ""}.`
        : "Log a quick Voice drill first so we can measure your exact auditory retention gap.";

    return {
      provider: "builtin",
      modelUsed: "deterministic-quant-engine",
      content: [
        "**Voice Mode Speed Strategy (Auditory Working Memory)**",
        voiceLine,
        "- **Chunk while the prompt finishes:** For `154 + 353`, compute `154 + 300 = 454` the instant you hear \"three hundred\", before \"fifty-three\" finishes.",
        "- **Use Audio-Prompt + Keys first:** Train auditory memory with zero speech-recognition lag at `1.25×–1.5×` rate, then use Hands-Free Voice on iPhone/PC.",
        "- **Anchor partial products verbally:** In `56 × 23`, hold `1120` as \"eleven-twenty\" before adding `168`.",
      ].join("\n"),
      recommendedDrill: {
        label: "Launch 15Q Voice Weakness Drill",
        preset: "weakness_drill",
        operations: weakness.priorityOps,
        mode: "voice_keys",
        operationWeights: weakness.weights,
        targetMs: weakness.recommendedConfig.targetMs,
      },
    };
  }

  if (/\b(plan|routine|schedule|drill|practice|next|today|recommend)\b/.test(qLower)) {
    const topOps = weakness.priorityOps.map((op) => OP_LABEL[op]).join(" & ");
    const recentNote =
      recentIssues.length > 0
        ? `Your recent history shows **${recentIssues.length}** flagged attempts (top cause: **${ERROR_CATEGORY_LABEL[recentIssues[0].errorCategory]}**).`
        : "Complete a 120s Desk Pro calibration first to personalize operation weights.";

    return {
      provider: "builtin",
      modelUsed: "deterministic-quant-engine",
      content: [
        "**Recommended 6-Minute Quant Desk Drill Plan**",
        recentNote,
        "1. **2 min — Rapid Warmup (Visual):** Activate left-to-right scanning above 25+ Q/min.",
        `2. **2 min — Weakness Targeted (${topOps}):** Focus on your slowest/missed operations.`,
        "3. **2 min — Voice Blind Sprint (Audio + Keys):** Train auditory retention at `1.3×` speech rate.",
      ].join("\n"),
      recommendedDrill: {
        label: `Start ${topOps} Weakness Drill`,
        preset: "weakness_drill",
        operations: weakness.priorityOps.length > 0 ? weakness.priorityOps : ["mul", "div"],
        operationWeights: weakness.weights,
        targetMs: weakness.recommendedConfig.targetMs,
      },
    };
  }

  if (/\b(prob|probability|ev|expected value|bayes|kelly|odds|reroll|urn|dice)\b/.test(qLower)) {
    const drillTarget: ProbDrillId = /\bbayes|conditional\b/.test(qLower)
      ? "prob_cond_bayes"
      : /\bkelly|reroll|stopping\b/.test(qLower)
        ? "ev_stopping_reroll"
        : /\bodds|vig\b/.test(qLower)
          ? "prob_odds_vig"
          : "prob_quick_mix";
    const drillLabel =
      drillTarget === "prob_cond_bayes"
        ? "Launch Conditional & Fast Bayes"
        : drillTarget === "ev_stopping_reroll"
          ? "Launch Reroll, Stopping & Kelly"
          : drillTarget === "prob_odds_vig"
            ? "Launch Odds & Implied Prob"
            : "Launch Quick Prob & EV Sprint";

    return {
      provider: "builtin",
      modelUsed: "deterministic-quant-engine",
      content: [
        "**Quick Probability & EV Mental Desk Playbook**",
        "- **Flip 'at least one' immediately:** Compute `1 − P(none)` (e.g. two dice ≥1 six = `1 − 25/36 = 11/36`) rather than double-counting overlaps.",
        "- **Odds-ratio Bayes:** Multiply Prior Odds by Likelihood Ratio (`TP / FP`), then convert odds `a : b` into `a / (a + b)`.",
        "- **Linearity of Expectation:** `E[∑ Xᵢ] = ∑ E[Xᵢ]` holds even without replacement (`E[# Hearts in 13 cards] = 13 × 1/4 = 3.25`).",
        "- **Break-Even & Kelly:** Break-even probability = `Risk / (Risk + Reward)`; Even-money Kelly = `(2p − 1) × 100%`.",
      ].join("\n"),
      recommendedDrill: {
        label: drillLabel,
        preset: "targeted",
        targetedDrillId: drillTarget,
        operations: ["add", "sub", "mul", "div"],
        targetMs: 8000,
      },
    };
  }

  if (overview.totalAttempts === 0) {
    return {
      provider: "builtin",
      modelUsed: "deterministic-quant-engine",
      content: [
        "**No Sessions Logged Yet — Ready to Benchmark**",
        "Run a **Desk Pro (120s)** or **Zetamac 120s Sprint** first (Visual or Voice). Once complete:",
        "- Every mistake, skip, timeout, and slow solve is categorized with an algorithmic shortcut.",
        "- Ask about any expression (e.g. *\"How do I calculate 56×23 faster?\"*) or connect **Google Gemini** in Settings for deep personalized coaching.",
      ].join("\n"),
      recommendedDrill: {
        label: "Start Calibration Sprint",
        preset: "weakness_drill",
        operations: ["add", "sub", "mul", "div"],
        targetMs: 3500,
      },
    };
  }

  const slowestOp = [...overview.opStats]
    .filter((o) => o.total > 0)
    .sort((a, b) => b.meanMs - a.meanMs)[0];
  const lowestAccOp = [...overview.opStats]
    .filter((o) => o.total > 0)
    .sort((a, b) => a.accuracyPct - b.accuracyPct)[0];

  const lines: string[] = [
    `**Quant Performance Diagnosis (${overview.totalAttempts} attempts across ${overview.totalSessions} sessions)**`,
    `- **Overall Pace:** ${(overview.overallMeanMs / 1000).toFixed(2)}s avg reaction | **${overview.overallAccuracyPct}%** accuracy | Peak: **${overview.bestPpm} Q/min**.`,
  ];
  if (slowestOp) {
    lines.push(
      `- **Primary Speed Bottleneck:** **${OP_LABEL[slowestOp.op]}** averages **${(slowestOp.meanMs / 1000).toFixed(2)}s** (p90: ${(slowestOp.p90Ms / 1000).toFixed(2)}s, ${slowestOp.slowCorrect} slow solves).`,
    );
  }
  if (lowestAccOp && lowestAccOp.accuracyPct < 98) {
    lines.push(
      `- **Accuracy Leakage:** **${OP_LABEL[lowestAccOp.op]}** is at **${lowestAccOp.accuracyPct}%** (${lowestAccOp.wrong} wrong, ${lowestAccOp.skippedOrTimeout} skipped/timeout).`,
    );
  }
  if (overview.errorBreakdown.length > 0) {
    const topErrors = overview.errorBreakdown
      .slice(0, 2)
      .map((e) => `${ERROR_CATEGORY_LABEL[e.category]} (${e.count})`)
      .join(", ");
    lines.push(`- **Recurring Mistake Patterns:** ${topErrors}.`);
  }

  return {
    provider: "builtin",
    modelUsed: "deterministic-quant-engine",
    content: lines.join("\n"),
    recommendedDrill: {
      label: `Fix ${weakness.priorityOps.map((o) => OP_LABEL[o]).join(" & ")} Bottleneck`,
      preset: "weakness_drill",
      operations: weakness.priorityOps.length > 0 ? weakness.priorityOps : ["mul", "div"],
      operationWeights: weakness.weights,
      targetMs: weakness.recommendedConfig.targetMs,
    },
  };
}

function shouldUsePrimaryModel(question: string, hasFocusAttempt: boolean): boolean {
  if (hasFocusAttempt) return false;
  return /\b(plan|diagnos|bottleneck|analyz|routine|compar|pattern|overall|week)\b/i.test(
    question,
  );
}

export async function askQuantCoach(
  store: DeskMathStore,
  params: AskCoachParams,
): Promise<CoachReply> {
  const [overview, settings, recentIssues, geminiCfg, focusAttempt] =
    await Promise.all([
      store.getOverviewStats(),
      store.getSettings(),
      store.getAttempts({ issueFilter: "issues", limit: 10 }),
      store.getEffectiveGeminiConfig(),
      params.focusAttemptId
        ? store.getAttemptById(params.focusAttemptId)
        : Promise.resolve(null),
    ]);

  const builtin = buildBuiltinCoachReply(
    params.question,
    overview,
    weaknessProfile(overview, settings),
    recentIssues,
    focusAttempt,
  );

  const allowFallback = process.env.ALLOW_LOCAL_AI_FALLBACK !== "false";

  if (geminiCfg.provider === "builtin" || !geminiCfg.apiKey) {
    return builtin;
  }

  const chosenModel = shouldUsePrimaryModel(
    params.question,
    Boolean(focusAttempt),
  )
    ? geminiCfg.primaryModel
    : geminiCfg.liteModel;

  const telemetryContext = {
    totalSessions: overview.totalSessions,
    totalAttempts: overview.totalAttempts,
    overallAccuracyPct: overview.overallAccuracyPct,
    overallMeanMs: overview.overallMeanMs,
    bestPpm: overview.bestPpm,
    opStats: overview.opStats,
    modeStats: overview.modeStats,
    errorBreakdown: overview.errorBreakdown.slice(0, 5),
    recentIssues: recentIssues.slice(0, 6).map((r) => ({
      problem: r.promptText ?? formatProblemDisplay(r.op, r.a, r.b),
      correctAnswer: r.expectedDisplay ?? r.correctAnswer,
      userAnswer: r.rawInput ?? r.userAnswer,
      status: r.status,
      reactionMs: r.reactionMs,
      mode: r.mode,
      errorCategory: r.errorCategory,
      patternTag: r.patternTag,
      trickSummary: r.trickSummary,
    })),
    focusAttempt: focusAttempt
      ? {
          problem:
            focusAttempt.promptText ??
            formatProblemDisplay(focusAttempt.op, focusAttempt.a, focusAttempt.b),
          correctAnswer:
            focusAttempt.expectedDisplay ?? focusAttempt.correctAnswer,
          userAnswer: focusAttempt.rawInput ?? focusAttempt.userAnswer,
          status: focusAttempt.status,
          reactionMs: focusAttempt.reactionMs,
          errorCategory: focusAttempt.errorCategory,
          patternTag: focusAttempt.patternTag,
          trickSummary: focusAttempt.trickSummary,
        }
      : null,
  };

  try {
    const ai = new GoogleGenAI({ apiKey: geminiCfg.apiKey });
    const response = await ai.models.generateContent({
      model: chosenModel,
      contents: `Trader Telemetry JSON:\n${JSON.stringify(telemetryContext, null, 2)}\n\nTrader Question:\n${params.question}`,
      config: {
        systemInstruction:
          "You are an elite quantitative trading mental-math coach (Optiver/Jane Street/SIG desk style). Give concise, concrete, left-to-right arithmetic strategies and speed drills grounded strictly in the trader telemetry JSON. Always verify intermediate arithmetic accurately. Format cleanly with markdown bullets.",
        // The limit includes thinking tokens, so a tight one returns a cut-off or empty reply.
        maxOutputTokens: 16384,
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error("Gemini returned an empty response");
    }

    return {
      provider: "gemini",
      modelUsed: chosenModel,
      content: text,
      recommendedDrill: builtin.recommendedDrill,
    };
  } catch (err) {
    if (!allowFallback) {
      throw err;
    }
    logError("Gemini coach call failed; the built-in coach answered", err, { model: chosenModel }, [
      geminiCfg.apiKey,
      params.question,
    ]);
    const reason = err instanceof Error ? err.message : "Gemini API call failed";
    return {
      provider: "builtin",
      modelUsed: "deterministic-quant-engine",
      content: `*Gemini fallback note (${reason.slice(0, 120)}): using deterministic Quant Coach engine.*\n\n${builtin.content}`,
      recommendedDrill: builtin.recommendedDrill,
    };
  }
}

export async function testGeminiConnection(params: {
  apiKey: string;
  model: string;
}): Promise<{ ok: boolean; message: string }> {
  const key = params.apiKey.trim();
  if (!key) return { ok: false, message: "Gemini API key is empty." };
  try {
    const ai = new GoogleGenAI({ apiKey: key });
    const res = await ai.models.generateContent({
      model: params.model || DEFAULT_GEMINI_LITE_MODEL,
      contents: "Reply with exact word: READY",
      config: { maxOutputTokens: 1024 },
    });
    const text = res.text?.trim() ?? "OK";
    return {
      ok: true,
      message: `Connected to Google Gemini (${params.model}): ${text.slice(0, 32)}`,
    };
  } catch (err) {
    logError("Gemini connection test failed", err, { model: params.model }, [key]);
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Gemini connection failed.",
    };
  }
}

export async function getOrSynthesizeCloudTts(
  store: DeskMathStore,
  text: string,
  speakingRate: number,
): Promise<{ mediaPath: string; buffer: Buffer; contentType: string } | null> {
  const clampedRate = Math.min(2.2, Math.max(0.7, Number(speakingRate.toFixed(2))));
  const voiceName = process.env.GCP_TTS_VOICE ?? "en-US-Neural2-D";
  const hash = createHash("sha256")
    .update(`${voiceName}:${clampedRate}:${text}`)
    .digest("hex")
    .slice(0, 24);
  const mediaPath = `tts/${hash}.mp3`;

  const cached = await store.readMedia(mediaPath);
  if (cached) {
    return {
      mediaPath,
      buffer: cached.buffer,
      contentType: cached.contentType,
    };
  }

  // Synthesize via Google Cloud Text-to-Speech API using ADC on Cloud Run or GOOGLE_TTS_API_KEY
  try {
    const { GoogleAuth } = await import("google-auth-library");
    const auth = new GoogleAuth({
      scopes: ["https://www.googleapis.com/auth/cloud-platform"],
    });
    const client = await auth.getClient();
    const tokenRes = await client.getAccessToken();
    const token = tokenRes.token;
    if (!token) throw new Error("Google returned no access token");

    const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: "en-US", name: voiceName },
        audioConfig: {
          audioEncoding: "MP3",
          speakingRate: clampedRate,
        },
      }),
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as { audioContent?: string };
    if (!data.audioContent) throw new Error("The reply has no audio");

    const audioBuffer = Buffer.from(data.audioContent, "base64");
    try {
      await store.writeMedia(mediaPath, audioBuffer, "audio/mpeg");
    } catch (err) {
      // Non-fatal if GCS cache write fails; still return synthesized audio
      logError("Could not cache synthesized speech", err, { mediaPath });
    }
    return {
      mediaPath,
      buffer: audioBuffer,
      contentType: "audio/mpeg",
    };
  } catch (err) {
    logError("Cloud Text-to-Speech failed", err, { voiceName }, [text]);
    return null;
  }
}
