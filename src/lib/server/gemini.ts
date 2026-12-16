import { createHash } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { buildBuiltinCoachReply, type CoachReply } from "@/lib/builtinCoach";
import { formatProblemDisplay } from "@/lib/math";
import type { DeskMathStore } from "./store";

export { buildBuiltinCoachReply, type CoachReply };

export interface AskCoachParams {
  question: string;
  focusAttemptId?: string | null;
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
  const [overview, weakness, recentIssues, geminiCfg, focusAttempt] =
    await Promise.all([
      store.getOverviewStats(),
      store.getWeaknessProfile(),
      store.getAttempts({ issueFilter: "issues", limit: 10 }),
      store.getEffectiveGeminiConfig(),
      params.focusAttemptId
        ? store.getAttemptById(params.focusAttemptId)
        : Promise.resolve(null),
    ]);

  const builtin = buildBuiltinCoachReply(
    params.question,
    overview,
    weakness,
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
      problem: formatProblemDisplay(r.op, r.a, r.b),
      correctAnswer: r.correctAnswer,
      userAnswer: r.userAnswer,
      status: r.status,
      reactionMs: r.reactionMs,
      mode: r.mode,
      errorCategory: r.errorCategory,
      trickSummary: r.trickSummary,
    })),
    focusAttempt: focusAttempt
      ? {
          problem: formatProblemDisplay(
            focusAttempt.op,
            focusAttempt.a,
            focusAttempt.b,
          ),
          correctAnswer: focusAttempt.correctAnswer,
          userAnswer: focusAttempt.userAnswer,
          status: focusAttempt.status,
          reactionMs: focusAttempt.reactionMs,
          errorCategory: focusAttempt.errorCategory,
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
        temperature: 0.3,
        maxOutputTokens: 600,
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
      model: params.model || "gemini-2.5-flash-lite",
      contents: "Reply with exact word: READY",
      config: { maxOutputTokens: 20, temperature: 0 },
    });
    const text = res.text?.trim() ?? "OK";
    return {
      ok: true,
      message: `Connected to Google Gemini (${params.model}): ${text.slice(0, 32)}`,
    };
  } catch (err) {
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
    if (!token) return null;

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

    if (!res.ok) return null;
    const data = (await res.json()) as { audioContent?: string };
    if (!data.audioContent) return null;

    const audioBuffer = Buffer.from(data.audioContent, "base64");
    try {
      await store.writeMedia(mediaPath, audioBuffer, "audio/mpeg");
    } catch {
      // Non-fatal if GCS cache write fails; still return synthesized audio
    }
    return {
      mediaPath,
      buffer: audioBuffer,
      contentType: "audio/mpeg",
    };
  } catch {
    return null;
  }
}
