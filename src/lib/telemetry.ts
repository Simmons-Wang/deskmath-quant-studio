import {
  analyzeProblemTrick,
  classifyAttemptError,
  classifyPatternTag,
  computeExpectedAnswer,
  DRILL_PRESETS,
  formatProblemDisplay,
  type AttemptRecord,
  type AttemptStatus,
  type CoachProvider,
  type DrillConfig,
  type ErrorCategory,
  type ModeStats,
  type OpStats,
  type Operation,
  type OverviewStats,
  type PublicSettings,
  type SaveSessionInput,
  type SessionRecord,
  type SpacedCard,
  type WeaknessProfile,
} from "@/lib/math";
import {
  computeMinuteSplits,
  isCardDue,
  summarizeSpacedDeck,
  updateSpacedCard,
} from "@/lib/quantDrills";

export { summarizeSpacedDeck };

export interface AttemptQueryFilters {
  issueFilter?: "all" | "issues" | "wrong" | "skipped_timeout" | "slow";
  op?: Operation | "all";
  mode?: "all" | "visual" | "voice";
  sessionId?: string;
  limit?: number;
}

export interface SettingsPatch {
  targetMs?: number;
  speechRate?: number;
  voiceName?: string;
  soundEnabled?: boolean;
  cloudTtsEnabled?: boolean;
  aiProvider?: CoachProvider;
  geminiPrimaryModel?: string;
  geminiLiteModel?: string;
  geminiApiKey?: string | null;
}

/** Generate a UUIDv4 string using Web/Node crypto with a safe fallback. */
export function createUuid(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") {
    return c.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Compute the p-th percentile from an ascending sorted array. */
export function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  const idx = Math.min(
    sortedAsc.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1),
  );
  return sortedAsc[idx];
}

/** Apply a partial settings update onto a PublicSettings object with range clamping. */
export function applyPublicSettingsPatch(
  prev: PublicSettings,
  patch: Omit<SettingsPatch, "geminiApiKey">,
): PublicSettings {
  const next = { ...prev };
  if (patch.targetMs !== undefined && Number.isFinite(patch.targetMs)) {
    next.targetMs = Math.min(15000, Math.max(800, Math.round(patch.targetMs)));
  }
  if (patch.speechRate !== undefined && Number.isFinite(patch.speechRate)) {
    next.speechRate = Math.min(2.2, Math.max(0.7, Number(patch.speechRate)));
  }
  if (patch.voiceName !== undefined) {
    next.voiceName = patch.voiceName;
  }
  if (patch.soundEnabled !== undefined) {
    next.soundEnabled = patch.soundEnabled;
  }
  if (patch.cloudTtsEnabled !== undefined) {
    next.cloudTtsEnabled = patch.cloudTtsEnabled;
  }
  if (patch.aiProvider !== undefined) {
    next.aiProvider = patch.aiProvider;
  }
  if (patch.geminiPrimaryModel !== undefined && patch.geminiPrimaryModel.trim()) {
    next.geminiPrimaryModel = patch.geminiPrimaryModel.trim();
  }
  if (patch.geminiLiteModel !== undefined && patch.geminiLiteModel.trim()) {
    next.geminiLiteModel = patch.geminiLiteModel.trim();
  }
  return next;
}

/** Build normalized SessionRecord and AttemptRecord[] from a SaveSessionInput. */
export function buildSessionAndAttempts(
  input: SaveSessionInput,
  ids?: { sessionId?: string; createdAt?: string; attemptIds?: string[] },
): {
  session: SessionRecord;
  attempts: AttemptRecord[];
} {
  const sessionId = ids?.sessionId ?? createUuid();
  const createdAt = ids?.createdAt ?? new Date().toISOString();

  const attempts: AttemptRecord[] = input.attempts.map((att, index) => {
    const hasOverride =
      att.correctAnswerOverride !== undefined &&
      att.correctAnswerOverride !== null &&
      Number.isFinite(att.correctAnswerOverride);
    const correctAnswer = hasOverride
      ? Number(att.correctAnswerOverride)
      : computeExpectedAnswer(att.op, att.a, att.b);
    const status: AttemptStatus =
      att.status === "skipped" || att.status === "timeout"
        ? att.status
        : hasOverride
          ? att.status === "correct"
            ? "correct"
            : "wrong"
          : att.userAnswer === correctAnswer
            ? "correct"
            : "wrong";

    const reactionMs = Math.max(50, Math.round(att.reactionMs));
    const processingMs =
      att.processingMs !== undefined && att.processingMs !== null
        ? Math.max(50, Math.round(att.processingMs))
        : null;
    const firstKeystrokeMs =
      att.firstKeystrokeMs !== undefined &&
      att.firstKeystrokeMs !== null &&
      Number.isFinite(att.firstKeystrokeMs)
        ? Math.max(40, Math.min(reactionMs, Math.round(att.firstKeystrokeMs)))
        : null;
    const backspaceCount =
      att.backspaceCount !== undefined && Number.isFinite(att.backspaceCount)
        ? Math.max(0, Math.round(att.backspaceCount))
        : 0;
    const isSlow = status === "correct" && reactionMs > input.targetMs;
    const errorCategory = classifyAttemptError({
      status,
      correctAnswer,
      userAnswer: att.userAnswer,
      reactionMs,
      targetMs: input.targetMs,
    });
    const patternTag =
      att.patternTagOverride?.trim() || classifyPatternTag(att.op, att.a, att.b);
    const trickSummary =
      att.trickSummaryOverride?.trim() ||
      analyzeProblemTrick(att.op, att.a, att.b, correctAnswer).summary;

    return {
      id: ids?.attemptIds?.[index] ?? createUuid(),
      sessionId,
      createdAt,
      seq: att.seq ?? index + 1,
      op: att.op,
      a: att.a,
      b: att.b,
      correctAnswer,
      userAnswer: att.userAnswer,
      rawInput: att.rawInput ?? null,
      status,
      mode: att.mode,
      reactionMs,
      processingMs,
      firstKeystrokeMs,
      backspaceCount,
      promptText: att.promptText ?? null,
      expectedDisplay: att.expectedDisplay ?? null,
      answerKind: att.answerKind ?? "integer",
      elapsedAtSec: att.elapsedAtSec ?? null,
      srKey: att.srKey ?? null,
      isSlow,
      errorCategory,
      patternTag,
      trickSummary,
      reviewed: false,
      note: null,
    };
  });

  const totalAttempts = attempts.length;
  const correctCount = attempts.filter((x) => x.status === "correct").length;
  const wrongCount = attempts.filter((x) => x.status === "wrong").length;
  const skippedCount = attempts.filter((x) => x.status === "skipped").length;
  const timeoutCount = attempts.filter((x) => x.status === "timeout").length;
  const slowCorrectCount = attempts.filter((x) => x.isSlow).length;

  const elapsedMs = Math.max(1000, Math.round(input.elapsedMs));
  const ppm = Number(((correctCount / elapsedMs) * 60_000).toFixed(2));
  const latencies = attempts.map((x) => x.reactionMs).sort((x, y) => x - y);
  const meanMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((sum, v) => sum + v, 0) / latencies.length)
      : 0;
  const minuteSplits =
    input.minuteSplits && input.minuteSplits.length > 0
      ? input.minuteSplits
      : computeMinuteSplits(attempts, elapsedMs);

  const session: SessionRecord = {
    id: sessionId,
    createdAt,
    mode: input.mode,
    preset: input.preset,
    format: input.format,
    submissionMode: input.submissionMode,
    durationLimitSec: input.durationLimitSec ?? null,
    questionLimit: input.questionLimit ?? null,
    targetMs: input.targetMs,
    operations: input.operations,
    allowNegative: input.allowNegative,
    totalAttempts,
    correctCount,
    wrongCount,
    skippedCount,
    timeoutCount,
    slowCorrectCount,
    elapsedMs,
    ppm,
    meanMs,
    medianMs: percentile(latencies, 50),
    p90Ms: percentile(latencies, 90),
    netScore: input.netScore ?? null,
    scoringRule: input.scoringRule ?? null,
    passTarget: input.passTarget ?? null,
    passed: input.passed ?? null,
    responseFormat: input.responseFormat ?? "numeric",
    minuteSplits,
  };

  return { session, attempts };
}

/** Update SM-2 spaced repetition deck given a batch of attempts. */
export function applySpacedDeckUpdates(
  existingCards: SpacedCard[],
  attempts: AttemptRecord[],
): { nextCards: SpacedCard[]; dirtyCards: SpacedCard[] } {
  const map = new Map<string, SpacedCard>();
  for (const c of existingCards) {
    map.set(c.key, c);
  }
  const dirty = new Map<string, SpacedCard>();
  for (const att of attempts) {
    const key = att.srKey || `${att.op}:${att.a}:${att.b}`;
    const existing = map.get(key) ?? null;
    if (!existing && att.status === "correct" && !att.isSlow) {
      continue;
    }
    const updated = updateSpacedCard(
      existing,
      {
        key,
        promptText: att.promptText || formatProblemDisplay(att.op, att.a, att.b),
        expectedDisplay: att.expectedDisplay || String(att.correctAnswer),
        answer: att.correctAnswer,
        answerKind: att.answerKind ?? "integer",
        op: att.op,
        a: att.a,
        b: att.b,
        patternTag: att.patternTag,
        trickSummary: att.trickSummary,
        status: att.status,
        isSlow: att.isSlow,
      },
      att.createdAt,
    );
    map.set(key, updated);
    dirty.set(key, updated);
  }
  const nextCards = Array.from(map.values())
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
    .slice(0, 250);
  return { nextCards, dirtyCards: Array.from(dirty.values()) };
}

/** Filter and sort attempt history by issue type, operation, mode, and session. */
export function filterAttemptList(
  all: AttemptRecord[],
  filters: AttemptQueryFilters,
): AttemptRecord[] {
  const limit = Math.min(500, Math.max(1, filters.limit ?? 150));
  return all
    .filter((a) => {
      if (filters.issueFilter === "issues" && a.status === "correct" && !a.isSlow) {
        return false;
      }
      if (filters.issueFilter === "wrong" && a.status !== "wrong") return false;
      if (
        filters.issueFilter === "skipped_timeout" &&
        a.status !== "skipped" &&
        a.status !== "timeout"
      ) {
        return false;
      }
      if (filters.issueFilter === "slow" && !a.isSlow) return false;
      if (filters.op && filters.op !== "all" && a.op !== filters.op) return false;
      if (filters.mode === "visual" && a.mode !== "visual") return false;
      if (filters.mode === "voice" && a.mode === "visual") return false;
      if (filters.sessionId && a.sessionId !== filters.sessionId) return false;
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.seq - a.seq)
    .slice(0, limit);
}

/** Compute high-level performance telemetry from sessions, attempts, and spaced cards. */
export function computeOverview(
  sessions: SessionRecord[],
  attempts: AttemptRecord[],
  spacedCards: SpacedCard[] = [],
): OverviewStats {
  const sortedSessions = [...sessions].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const recentAttempts = [...attempts]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 2000);

  const totalAttempts = recentAttempts.length;
  const correctTotal = recentAttempts.filter((a) => a.status === "correct").length;
  const overallAccuracyPct =
    totalAttempts > 0 ? Number(((correctTotal / totalAttempts) * 100).toFixed(1)) : 0;
  const overallMeanMs =
    totalAttempts > 0
      ? Math.round(
          recentAttempts.reduce((sum, a) => sum + a.reactionMs, 0) / totalAttempts,
        )
      : 0;
  const bestPpm = sortedSessions.reduce((max, s) => Math.max(max, s.ppm), 0);
  const unreviewedIssuesCount = recentAttempts.filter(
    (a) => (a.status !== "correct" || a.isSlow) && !a.reviewed,
  ).length;

  const ops: Operation[] = ["add", "sub", "mul", "div"];
  const opStats: OpStats[] = ops.map((op) => {
    const list = recentAttempts.filter((a) => a.op === op);
    const correct = list.filter((a) => a.status === "correct").length;
    const wrong = list.filter((a) => a.status === "wrong").length;
    const skippedOrTimeout = list.filter(
      (a) => a.status === "skipped" || a.status === "timeout",
    ).length;
    const slowCorrect = list.filter((a) => a.isSlow).length;
    const latencies = list.map((a) => a.reactionMs).sort((x, y) => x - y);
    const meanMs =
      latencies.length > 0
        ? Math.round(latencies.reduce((s, v) => s + v, 0) / latencies.length)
        : 0;
    return {
      op,
      total: list.length,
      correct,
      wrong,
      skippedOrTimeout,
      slowCorrect,
      accuracyPct: list.length > 0 ? Number(((correct / list.length) * 100).toFixed(1)) : 0,
      meanMs,
      p90Ms: percentile(latencies, 90),
    };
  });

  const modeBuckets: Array<"visual" | "voice"> = ["visual", "voice"];
  const modeStats: ModeStats[] = modeBuckets.map((bucket) => {
    const list = recentAttempts.filter((a) =>
      bucket === "visual" ? a.mode === "visual" : a.mode !== "visual",
    );
    const correct = list.filter((a) => a.status === "correct").length;
    const meanMs =
      list.length > 0
        ? Math.round(list.reduce((s, a) => s + a.reactionMs, 0) / list.length)
        : 0;
    const proc = list
      .map((a) => a.processingMs)
      .filter((x): x is number => x !== null);
    const meanProcessingMs =
      proc.length > 0 ? Math.round(proc.reduce((s, v) => s + v, 0) / proc.length) : null;
    return {
      bucket,
      total: list.length,
      correct,
      accuracyPct: list.length > 0 ? Number(((correct / list.length) * 100).toFixed(1)) : 0,
      meanMs,
      meanProcessingMs,
    };
  });

  const errorMap = new Map<ErrorCategory, number>();
  for (const a of recentAttempts) {
    if (a.errorCategory !== "none") {
      errorMap.set(a.errorCategory, (errorMap.get(a.errorCategory) ?? 0) + 1);
    }
  }
  const errorBreakdown = Array.from(errorMap.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  const patternMap = new Map<
    string,
    { patternTag: string; op: Operation; total: number; issueCount: number; latencySum: number }
  >();
  for (const a of recentAttempts) {
    const entry = patternMap.get(a.patternTag) ?? {
      patternTag: a.patternTag,
      op: a.op,
      total: 0,
      issueCount: 0,
      latencySum: 0,
    };
    entry.total += 1;
    if (a.status !== "correct" || a.isSlow) entry.issueCount += 1;
    entry.latencySum += a.reactionMs;
    patternMap.set(a.patternTag, entry);
  }

  const weakPatterns = Array.from(patternMap.values())
    .map((p) => ({
      patternTag: p.patternTag,
      op: p.op,
      total: p.total,
      issueCount: p.issueCount,
      meanMs: Math.round(p.latencySum / p.total),
    }))
    .sort(
      (a, b) =>
        b.issueCount / b.total - a.issueCount / a.total || b.meanMs - a.meanMs,
    )
    .slice(0, 6);

  const dueReviewCount = spacedCards.filter((c) => isCardDue(c)).length;

  return {
    totalSessions: sortedSessions.length,
    totalAttempts,
    overallAccuracyPct,
    overallMeanMs,
    bestPpm,
    unreviewedIssuesCount,
    dueReviewCount,
    spacedTotalCount: spacedCards.length,
    opStats,
    modeStats,
    errorBreakdown,
    weakPatterns,
    recentSessions: sortedSessions.slice(0, 12),
  };
}

/** Derive operation weights and headline weakness recommendations. */
export function computeWeakness(
  overview: OverviewStats,
  settings: PublicSettings,
): WeaknessProfile {
  const targetMs = settings.targetMs;
  const weights: Record<Operation, number> = {
    add: 1,
    sub: 1,
    mul: 1.4,
    div: 1.3,
  };

  const opScores = overview.opStats.map((stat) => {
    if (stat.total === 0) {
      return { op: stat.op, score: stat.op === "mul" || stat.op === "div" ? 1.4 : 1 };
    }
    const errRate = (stat.wrong + stat.skippedOrTimeout) / stat.total;
    const slowRatio = Math.max(0, stat.meanMs / Math.max(1000, targetMs) - 0.65);
    const score = 1 + errRate * 4.5 + slowRatio * 1.6;
    weights[stat.op] = Number(Math.min(4.5, Math.max(0.6, score)).toFixed(2));
    return { op: stat.op, score };
  });

  const priorityOps = [...opScores]
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((x) => x.op);

  const bullets: string[] = [];
  if (overview.totalAttempts === 0) {
    bullets.push(
      "No drill telemetry logged yet — starting with balanced 3-digit addition/subtraction and 2×2 multiplication.",
    );
    bullets.push(
      "Keep target reaction speed under 3.5s per problem; compare Visual and Voice modes to benchmark auditory latency.",
    );
  } else {
    const slowest = [...overview.opStats]
      .filter((s) => s.total > 0)
      .sort((a, b) => b.meanMs - a.meanMs)[0];
    if (slowest) {
      bullets.push(
        `Slowest operation: ${slowest.op.toUpperCase()} averaging ${(slowest.meanMs / 1000).toFixed(2)}s (${slowest.accuracyPct}% accuracy across ${slowest.total} problems).`,
      );
    }

    const topError = overview.errorBreakdown[0];
    if (topError) {
      bullets.push(
        `Most frequent breakdown: ${topError.category.replace(/_/g, " ")} (${topError.count} occurrences).`,
      );
    }

    const visual = overview.modeStats.find((m) => m.bucket === "visual");
    const voice = overview.modeStats.find((m) => m.bucket === "voice");
    if (visual && voice && visual.total > 0 && voice.total > 0) {
      const delta = voice.meanMs - visual.meanMs;
      bullets.push(
        `Voice vs Visual latency delta: ${delta >= 0 ? "+" : ""}${(delta / 1000).toFixed(2)}s (${(voice.meanMs / 1000).toFixed(2)}s voice vs ${(visual.meanMs / 1000).toFixed(2)}s visual).`,
      );
    }
  }

  const basePreset = structuredClone(DRILL_PRESETS.weakness_drill.config);
  const recommendedConfig: DrillConfig = {
    ...basePreset,
    mode: "visual",
    blindVoiceMode: true,
    speechRate: settings.speechRate,
    targetMs,
    operationWeights: weights,
  };

  const headline =
    overview.totalAttempts === 0
      ? "Baseline Calibration Ready"
      : `Focus on ${priorityOps.map((o) => o.toUpperCase()).join(" & ")} Speed & Accuracy`;

  return {
    weights,
    priorityOps,
    headline,
    bullets,
    recommendedConfig,
  };
}
