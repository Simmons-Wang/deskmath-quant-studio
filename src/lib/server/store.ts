import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Firestore } from "@google-cloud/firestore";
import { Storage } from "@google-cloud/storage";
import type { BackupList, BackupRecords, Preferences } from "@/lib/backupFormat";
import {
  DEFAULT_GEMINI_LITE_MODEL,
  DEFAULT_GEMINI_PRIMARY_MODEL,
} from "@/lib/aiModels";
import {
  analyzeProblemTrick,
  classifyAttemptError,
  classifyPatternTag,
  computeExpectedAnswer,
  DRILL_PRESETS,
  formatProblemDisplay,
  type AttemptRecord,
  type AttemptStatus,
  type CoachMessageRecord,
  type CoachProvider,
  type DrillConfig,
  type ErrorCategory,
  type ModeStats,
  type OpStats,
  type Operation,
  type OverviewStats,
  type ProbTopicId,
  type ProbTopicStats,
  type PublicSettings,
  type SaveSessionInput,
  type SessionRecord,
  type SpacedCard,
  type WeaknessProfile,
} from "@/lib/math";
import {
  mapPatternTagToProbTopic,
  PROB_TOPIC_LABELS,
} from "@/lib/probDrills";
import {
  computeMinuteSplits,
  isCardDue,
  updateSpacedCard,
} from "@/lib/quantDrills";
import {
  computeGameStatsSummary,
  normalizeGameSession,
  type GameId,
  type GameSessionRecord,
  type GameStatsSummary,
  type SaveGameSessionInput,
} from "@/lib/games/types";

const SPACED_DECK_LIMIT = 250;
const MAX_BATCH_WRITES = 400;
/** Overview statistics cover this many of the latest attempts. */
const OVERVIEW_ATTEMPTS = 2000;
const OVERVIEW_SESSIONS = 12;
const BACKUP_PAGE = 500;

interface RawSettings {
  targetMs: number;
  speechRate: number;
  voiceName: string;
  soundEnabled: boolean;
  cloudTtsEnabled: boolean;
  showTimingBar: boolean;
  aiProvider: CoachProvider;
  geminiPrimaryModel: string;
  geminiLiteModel: string;
  geminiApiKey: string;
}

/** Only what someone has set. Every other field follows the current default. */
interface StoredSettings extends Partial<RawSettings> {
  chosenPrimaryModel?: string;
  chosenLiteModel?: string;
}

interface LocalStoreFile {
  sessions: SessionRecord[];
  attempts: AttemptRecord[];
  coachMessages: CoachMessageRecord[];
  gameSessions: GameSessionRecord[];
  spacedCards?: SpacedCard[];
  settings: StoredSettings;
}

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
  showTimingBar?: boolean;
  aiProvider?: CoachProvider;
  geminiPrimaryModel?: string;
  geminiLiteModel?: string;
  geminiApiKey?: string | null;
}

export interface MediaPayload {
  buffer: Buffer;
  contentType: string;
}

/** Everything stored. Lists come in pages, because a long history may not fit in memory. */
export interface BackupSource {
  exportedAt: string;
  settings: PublicSettings;
  overview: OverviewStats;
  lists: { [L in BackupList]: AsyncIterable<BackupRecords[L][]> };
}

export interface DeskMathStore {
  readonly backend: "local" | "gcp";
  /** Resolves when storage can really be read, and rejects otherwise. */
  checkHealth(): Promise<void>;
  saveSessionWithAttempts(
    input: SaveSessionInput,
  ): Promise<{ session: SessionRecord; attempts: AttemptRecord[] }>;
  getSessions(limit?: number): Promise<SessionRecord[]>;
  getSessionDetail(
    id: string,
  ): Promise<{ session: SessionRecord; attempts: AttemptRecord[] } | null>;
  getAttemptById(id: string): Promise<AttemptRecord | null>;
  getAttempts(filters: AttemptQueryFilters): Promise<AttemptRecord[]>;
  updateAttempt(
    id: string,
    patch: { reviewed?: boolean; note?: string | null },
  ): Promise<AttemptRecord | null>;
  getOverviewStats(): Promise<OverviewStats>;
  getWeaknessProfile(): Promise<WeaknessProfile>;
  getSpacedDeck(): Promise<SpacedCard[]>;
  getCoachMessages(limit?: number): Promise<CoachMessageRecord[]>;
  addCoachMessage(
    msg: Omit<CoachMessageRecord, "id" | "createdAt">,
  ): Promise<CoachMessageRecord>;
  clearCoachMessages(): Promise<void>;
  getSettings(): Promise<PublicSettings>;
  getEffectiveGeminiConfig(): Promise<{
    provider: CoachProvider;
    primaryModel: string;
    liteModel: string;
    apiKey: string;
  }>;
  updateSettings(patch: SettingsPatch): Promise<PublicSettings>;
  saveGameSession(input: SaveGameSessionInput): Promise<GameSessionRecord>;
  getGameSessions(limit?: number, gameId?: GameId): Promise<GameSessionRecord[]>;
  getGameStatsSummary(): Promise<GameStatsSummary>;
  exportAllData(): Promise<BackupSource>;
  /** Adds the records that are missing here and returns how many were written. Changes nothing else. */
  restoreRecords<L extends BackupList>(list: L, records: BackupRecords[L][]): Promise<number>;
  /** Fills in the preferences nobody has set here yet. */
  restorePreferences(preferences: Preferences): Promise<void>;
  resetTrainingData(): Promise<void>;
  readMedia(relativePath: string): Promise<MediaPayload | null>;
  writeMedia(
    relativePath: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<void>;
}

function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  const idx = Math.min(
    sortedAsc.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1),
  );
  return sortedAsc[idx];
}

function maskKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

function sanitizeMediaPath(raw: string): string {
  const normalized = path.posix
    .normalize(raw.replace(/\\/g, "/"))
    .replace(/^(\.\.(\/|\\|$))+/, "")
    .replace(/^\/+/, "");
  if (!normalized || normalized.includes("..")) {
    throw new Error("Invalid media path");
  }
  return normalized;
}

function defaultRawSettings(): RawSettings {
  const envKey = (process.env.GEMINI_API_KEY ?? "").trim();
  return {
    targetMs: 3500,
    speechRate: 1.25,
    voiceName: "",
    soundEnabled: true,
    cloudTtsEnabled:
      process.env.GCP_TTS_ENABLED === "false"
        ? false
        : process.env.GCP_TTS_ENABLED === "true" ||
          process.env.STORAGE_BACKEND === "gcp",
    showTimingBar: false,
    aiProvider: envKey ? "gemini" : "builtin",
    geminiPrimaryModel: process.env.GEMINI_PRIMARY_MODEL ?? DEFAULT_GEMINI_PRIMARY_MODEL,
    geminiLiteModel: process.env.GEMINI_LITE_MODEL ?? DEFAULT_GEMINI_LITE_MODEL,
    geminiApiKey: "",
  };
}

/**
 * Earlier versions wrote both model fields on every save, chosen or not. A deliberate choice
 * therefore has its own field, which also survives a rollback to one of those versions.
 */
const MODEL_FIELDS = [
  {
    field: "geminiPrimaryModel",
    chosen: "chosenPrimaryModel",
    oldDefault: "gemini-2.5-flash",
  },
  {
    field: "geminiLiteModel",
    chosen: "chosenLiteModel",
    oldDefault: "gemini-2.5-flash-lite",
  },
] as const;

/** Moves a model picked in an earlier version to its own field, and drops the old defaults. */
function chosenSettings(stored: StoredSettings): StoredSettings {
  const settings = { ...stored };
  for (const { field, chosen, oldDefault } of MODEL_FIELDS) {
    if (!settings[chosen] && settings[field] && settings[field] !== oldDefault) {
      settings[chosen] = settings[field];
    }
    delete settings[field];
  }
  return settings;
}

function resolveSettings(stored: StoredSettings): RawSettings {
  const defaults = defaultRawSettings();
  const { chosenPrimaryModel, chosenLiteModel, ...settings } = chosenSettings(stored);
  return {
    ...defaults,
    ...settings,
    geminiPrimaryModel: chosenPrimaryModel ?? defaults.geminiPrimaryModel,
    geminiLiteModel: chosenLiteModel ?? defaults.geminiLiteModel,
  };
}

function toPublicSettings(
  raw: RawSettings,
  backend: "local" | "gcp",
): PublicSettings {
  const effectiveKey = raw.geminiApiKey.trim() || (process.env.GEMINI_API_KEY ?? "").trim();
  return {
    targetMs: raw.targetMs,
    speechRate: raw.speechRate,
    voiceName: raw.voiceName,
    soundEnabled: raw.soundEnabled,
    cloudTtsEnabled: raw.cloudTtsEnabled,
    showTimingBar: Boolean(raw.showTimingBar),
    aiProvider: raw.aiProvider,
    geminiPrimaryModel: raw.geminiPrimaryModel,
    geminiLiteModel: raw.geminiLiteModel,
    hasApiKey: effectiveKey.length > 0,
    maskedApiKey: effectiveKey.length > 0 ? maskKey(effectiveKey) : null,
    storageBackend: backend,
  };
}

function applySettingsPatch(
  prev: StoredSettings,
  patch: SettingsPatch,
): StoredSettings {
  const next = chosenSettings(prev);
  if (patch.targetMs !== undefined) {
    next.targetMs = Math.min(15000, Math.max(800, Math.round(patch.targetMs)));
  }
  if (patch.speechRate !== undefined) {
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
  if (patch.showTimingBar !== undefined) {
    next.showTimingBar = patch.showTimingBar;
  }
  if (patch.aiProvider !== undefined) {
    next.aiProvider = patch.aiProvider;
  }
  const defaults = defaultRawSettings();
  for (const { field, chosen } of MODEL_FIELDS) {
    const model = patch[field]?.trim();
    if (!model) continue;
    // Entering the default model means "follow the default from now on".
    if (model === defaults[field]) delete next[chosen];
    else next[chosen] = model;
  }
  if (patch.geminiApiKey !== undefined) {
    next.geminiApiKey = patch.geminiApiKey === null ? "" : patch.geminiApiKey.trim();
  }
  return next;
}

function buildSessionAndAttempts(input: SaveSessionInput): {
  session: SessionRecord;
  attempts: AttemptRecord[];
} {
  const sessionId = input.clientSessionId ?? randomUUID();
  const createdAt = new Date().toISOString();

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
      answerKind: att.answerKind,
    });
    const patternTag =
      att.patternTagOverride?.trim() || classifyPatternTag(att.op, att.a, att.b);
    const trickSummary =
      att.trickSummaryOverride?.trim() ||
      analyzeProblemTrick(att.op, att.a, att.b, correctAnswer).summary;

    return {
      // Fixed by position, so a retry overwrites. Padded because Firestore orders
      // attempts with the same createdAt by document ID.
      id: `${sessionId}-${String(index).padStart(5, "0")}`,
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

function spacedCardKey(att: AttemptRecord): string {
  return att.srKey || `${att.op}:${att.a}:${att.b}`;
}

/** existingCards must include the stored card of every problem in attempts. */
function applySpacedDeckUpdates(
  existingCards: SpacedCard[],
  attempts: AttemptRecord[],
): { nextCards: SpacedCard[]; dirtyCards: SpacedCard[] } {
  const map = new Map<string, SpacedCard>();
  for (const c of existingCards) {
    map.set(c.key, c);
  }
  const dirty = new Map<string, SpacedCard>();
  for (const att of attempts) {
    const key = spacedCardKey(att);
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
  return {
    nextCards: Array.from(map.values()),
    dirtyCards: Array.from(dirty.values()),
  };
}

function newestFirst(a: { createdAt: string }, b: { createdAt: string }): number {
  return b.createdAt.localeCompare(a.createdAt);
}

function newestAttemptFirst(a: AttemptRecord, b: AttemptRecord): number {
  return newestFirst(a, b) || b.seq - a.seq;
}

function filterAttemptList(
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
    .sort(newestAttemptFirst)
    .slice(0, limit);
}

/** The latest sessions and attempts are enough; totals must cover everything stored. */
function computeOverview(
  sessions: SessionRecord[],
  attempts: AttemptRecord[],
  totals: {
    sessions: number;
    bestPpm: number;
    dueCards: number;
    cards: number;
    learningCards: number;
    masteredCards: number;
  },
): OverviewStats {
  const recentAttempts = [...attempts]
    .sort(newestAttemptFirst)
    .slice(0, OVERVIEW_ATTEMPTS);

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

  const probTopics: ProbTopicId[] = [
    "dice_coins",
    "cards_urns",
    "cond_bayes",
    "ev_payoffs",
    "stopping_kelly",
    "odds_edge",
  ];
  const probTopicStats: ProbTopicStats[] = probTopics.map((topic) => {
    const list = recentAttempts.filter(
      (a) => mapPatternTagToProbTopic(a.patternTag) === topic,
    );
    const correct = list.filter((a) => a.status === "correct").length;
    const meanMs =
      list.length > 0
        ? Math.round(list.reduce((s, a) => s + a.reactionMs, 0) / list.length)
        : 0;
    return {
      topic,
      label: PROB_TOPIC_LABELS[topic],
      total: list.length,
      correct,
      accuracyPct:
        list.length > 0 ? Number(((correct / list.length) * 100).toFixed(1)) : 0,
      meanMs,
    };
  });

  return {
    totalSessions: totals.sessions,
    totalAttempts,
    overallAccuracyPct,
    overallMeanMs,
    bestPpm: totals.bestPpm,
    unreviewedIssuesCount,
    dueReviewCount: totals.dueCards,
    spacedTotalCount: totals.cards,
    spacedLearningCount: totals.learningCards,
    spacedMasteredCount: totals.masteredCards,
    opStats,
    modeStats,
    errorBreakdown,
    weakPatterns,
    probTopicStats,
    recentSessions: [...sessions].sort(newestFirst).slice(0, OVERVIEW_SESSIONS),
  };
}

function computeWeakness(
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

function findSessionDetail(state: LocalStoreFile, id: string) {
  const session = state.sessions.find((s) => s.id === id);
  if (!session) return null;
  const attempts = state.attempts
    .filter((a) => a.sessionId === id)
    .sort((a, b) => a.seq - b.seq);
  return { session, attempts };
}

type AnyRecord = BackupRecords[BackupList];

function recordKey(record: AnyRecord): string {
  return "key" in record ? record.key : record.id;
}

/** Only review cards can be newer in a backup: practice moves them on, nothing else changes. */
function shouldRestore(stored: AnyRecord | undefined, record: AnyRecord): boolean {
  if (!stored) return true;
  return (
    "lastReviewedAt" in stored &&
    "lastReviewedAt" in record &&
    record.lastReviewedAt > stored.lastReviewedAt
  );
}

function unsetPreferences(stored: StoredSettings, preferences: Preferences): SettingsPatch {
  const defaults = defaultRawSettings();
  const fields = Object.keys(preferences) as Array<keyof Preferences>;
  return Object.fromEntries(
    fields
      .filter((field) => stored[field] === undefined && preferences[field] !== defaults[field])
      .map((field) => [field, preferences[field]]),
  );
}

async function* onePage<T>(rows: T[]): AsyncGenerator<T[]> {
  yield rows;
}

function overviewOf(state: LocalStoreFile): OverviewStats {
  const cards = state.spacedCards ?? [];
  return computeOverview(state.sessions, state.attempts, {
    sessions: state.sessions.length,
    bestPpm: state.sessions.reduce((max, s) => Math.max(max, s.ppm), 0),
    dueCards: cards.filter((c) => isCardDue(c)).length,
    cards: cards.length,
    learningCards: cards.filter((c) => c.box <= 2).length,
    masteredCards: cards.filter((c) => c.box === 4 || c.box === 5).length,
  });
}

/** Windows refuses to replace a file while another program is reading it, so wait and try again. */
async function renameWhenFree(from: string, to: string): Promise<void> {
  const giveUpAt = Date.now() + 2000;
  for (;;) {
    try {
      return await fs.rename(from, to);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? "";
      if (!["EPERM", "EACCES", "EBUSY"].includes(code) || Date.now() > giveUpAt) throw err;
      await new Promise((resolve) => setTimeout(resolve, 5 + Math.random() * 20));
    }
  }
}

export class LocalJsonStore implements DeskMathStore {
  public readonly backend = "local" as const;
  private readonly dataDir: string;
  private readonly storePath: string;
  private readonly mediaDir: string;
  private lastTurn: Promise<unknown> = Promise.resolve();

  constructor(dataDir?: string) {
    this.dataDir =
      dataDir ??
      process.env.LOCAL_DATA_DIR ??
      path.join(process.cwd(), ".local-data");
    this.storePath = path.join(this.dataDir, "store.json");
    this.mediaDir = path.join(this.dataDir, "media");
  }

  /** Reads and writes take turns, because Windows can't replace a file that is being read. */
  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const turn = this.lastTurn.then(work);
    this.lastTurn = turn.catch(() => {});
    return turn;
  }

  private readState(): Promise<LocalStoreFile> {
    return this.inTurn(() => this.loadFile());
  }

  private async loadFile(): Promise<LocalStoreFile> {
    let parsed: Partial<LocalStoreFile> = {};
    try {
      const value: unknown = JSON.parse(await fs.readFile(this.storePath, "utf8"));
      if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new Error("expected a JSON object");
      }
      parsed = value;
    } catch (err) {
      // Only a missing file means "no data yet". Treating any other failure as empty
      // would let the next save replace everything.
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        // The parser's own message quotes the file, which holds private text.
        const damaged = err instanceof SyntaxError;
        const reason = damaged ? "it is not valid JSON" : (err as Error).message;
        throw new Error(
          `Could not read ${this.storePath} (${reason}). The file was left untouched; repair or restore it, then try again.`,
          damaged ? undefined : { cause: err },
        );
      }
    }
    return {
      sessions: parsed.sessions ?? [],
      attempts: parsed.attempts ?? [],
      coachMessages: parsed.coachMessages ?? [],
      gameSessions: parsed.gameSessions ?? [],
      spacedCards: parsed.spacedCards ?? [],
      settings: parsed.settings ?? {},
    };
  }

  private mutateState<T>(
    fn: (state: LocalStoreFile) => T | Promise<T>,
  ): Promise<T> {
    return this.inTurn(async () => {
      await fs.mkdir(this.dataDir, { recursive: true });
      const state = await this.loadFile();
      const result = await fn(state);
      const tmp = `${this.storePath}.${randomUUID()}.tmp`;
      try {
        await fs.writeFile(tmp, JSON.stringify(state, null, 2), "utf8");
        await renameWhenFree(tmp, this.storePath);
      } catch (err) {
        await fs.rm(tmp, { force: true });
        throw err;
      }
      return result;
    });
  }

  async checkHealth() {
    await this.readState();
  }

  async saveSessionWithAttempts(input: SaveSessionInput) {
    return this.mutateState((state) => {
      const built = buildSessionAndAttempts(input);
      const stored = findSessionDetail(state, built.session.id);
      if (stored) return stored;
      state.sessions.unshift(built.session);
      state.attempts.unshift(...built.attempts);
      const { nextCards } = applySpacedDeckUpdates(
        state.spacedCards ?? [],
        built.attempts,
      );
      state.spacedCards = nextCards;
      return built;
    });
  }

  async getSessions(limit = 30) {
    const state = await this.readState();
    return [...state.sessions]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  async getSessionDetail(id: string) {
    return findSessionDetail(await this.readState(), id);
  }

  async getAttemptById(id: string) {
    const state = await this.readState();
    return state.attempts.find((a) => a.id === id) ?? null;
  }

  async getAttempts(filters: AttemptQueryFilters) {
    const state = await this.readState();
    return filterAttemptList(state.attempts, filters);
  }

  async updateAttempt(
    id: string,
    patch: { reviewed?: boolean; note?: string | null },
  ) {
    return this.mutateState((state) => {
      const idx = state.attempts.findIndex((a) => a.id === id);
      if (idx < 0) return null;
      const cur = state.attempts[idx];
      const updated: AttemptRecord = {
        ...cur,
        reviewed: patch.reviewed !== undefined ? patch.reviewed : cur.reviewed,
        note: patch.note !== undefined ? patch.note : cur.note,
      };
      state.attempts[idx] = updated;
      return updated;
    });
  }

  async getOverviewStats() {
    return overviewOf(await this.readState());
  }

  async getSpacedDeck() {
    const state = await this.readState();
    return [...(state.spacedCards ?? [])]
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
      .slice(0, SPACED_DECK_LIMIT);
  }

  async getWeaknessProfile() {
    const state = await this.readState();
    const pub = toPublicSettings(resolveSettings(state.settings), this.backend);
    return computeWeakness(overviewOf(state), pub);
  }

  async getCoachMessages(limit = 60) {
    const state = await this.readState();
    return [...state.coachMessages]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-limit);
  }

  async addCoachMessage(msg: Omit<CoachMessageRecord, "id" | "createdAt">) {
    return this.mutateState((state) => {
      const record: CoachMessageRecord = {
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        ...msg,
      };
      state.coachMessages.push(record);
      return record;
    });
  }

  async clearCoachMessages() {
    await this.mutateState((state) => {
      state.coachMessages = [];
    });
  }

  async getSettings() {
    const state = await this.readState();
    return toPublicSettings(resolveSettings(state.settings), this.backend);
  }

  async getEffectiveGeminiConfig() {
    const state = await this.readState();
    const s = resolveSettings(state.settings);
    return {
      provider: s.aiProvider,
      primaryModel: s.geminiPrimaryModel,
      liteModel: s.geminiLiteModel,
      apiKey: s.geminiApiKey.trim() || (process.env.GEMINI_API_KEY ?? "").trim(),
    };
  }

  async updateSettings(patch: SettingsPatch) {
    return this.mutateState((state) => {
      state.settings = applySettingsPatch(state.settings, patch);
      return toPublicSettings(resolveSettings(state.settings), this.backend);
    });
  }

  async saveGameSession(input: SaveGameSessionInput) {
    return this.mutateState((state) => {
      const record = normalizeGameSession(input, randomUUID());
      state.gameSessions.unshift(record);
      return record;
    });
  }

  async getGameSessions(limit = 30, gameId?: GameId) {
    const state = await this.readState();
    const list = gameId
      ? state.gameSessions.filter((s) => s.gameId === gameId)
      : state.gameSessions;
    return [...list]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  async getGameStatsSummary() {
    const state = await this.readState();
    return computeGameStatsSummary(state.gameSessions, 20);
  }

  async exportAllData() {
    const state = await this.readState();
    return {
      exportedAt: new Date().toISOString(),
      settings: toPublicSettings(resolveSettings(state.settings), this.backend),
      overview: overviewOf(state),
      lists: {
        sessions: onePage([...state.sessions].sort(newestFirst)),
        attempts: onePage([...state.attempts].sort(newestAttemptFirst)),
        spacedCards: onePage(
          [...(state.spacedCards ?? [])].sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
        ),
        coachMessages: onePage(
          [...state.coachMessages].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        ),
        gameSessions: onePage([...state.gameSessions].sort(newestFirst)),
      },
    };
  }

  async restoreRecords<L extends BackupList>(list: L, records: BackupRecords[L][]) {
    return this.mutateState((state) => {
      const rows = new Map<string, AnyRecord>();
      for (const row of state[list] ?? []) rows.set(recordKey(row), row);
      let restored = 0;
      for (const record of records) {
        if (!shouldRestore(rows.get(recordKey(record)), record)) continue;
        rows.set(recordKey(record), record);
        restored += 1;
      }
      Object.assign(state, { [list]: [...rows.values()] });
      return restored;
    });
  }

  async restorePreferences(preferences: Preferences) {
    await this.mutateState((state) => {
      state.settings = applySettingsPatch(
        state.settings,
        unsetPreferences(state.settings, preferences),
      );
    });
  }

  async resetTrainingData() {
    await this.mutateState((state) => {
      state.sessions = [];
      state.attempts = [];
      state.coachMessages = [];
      state.gameSessions = [];
      state.spacedCards = [];
    });
  }

  async readMedia(relativePath: string): Promise<MediaPayload | null> {
    const safe = sanitizeMediaPath(relativePath);
    const fullPath = path.join(this.mediaDir, safe);
    try {
      const buffer = await fs.readFile(fullPath);
      const ext = path.extname(safe).toLowerCase();
      const contentType =
        ext === ".mp3"
          ? "audio/mpeg"
          : ext === ".wav"
            ? "audio/wav"
            : ext === ".json"
              ? "application/json"
              : "application/octet-stream";
      return { buffer, contentType };
    } catch {
      return null;
    }
  }

  async writeMedia(
    relativePath: string,
    buffer: Buffer,
    _contentType?: string,
  ): Promise<void> {
    void _contentType;
    const safe = sanitizeMediaPath(relativePath);
    const fullPath = path.join(this.mediaDir, safe);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
  }
}

export class GcpFirestoreStore implements DeskMathStore {
  public readonly backend = "gcp" as const;
  private readonly firestore: Firestore;
  private readonly storage: Storage;
  private readonly bucketName: string;
  private readonly namespace: string;

  constructor(firestore?: Firestore) {
    const projectId =
      process.env.GOOGLE_CLOUD_PROJECT ?? process.env.GCP_PROJECT_ID;
    const databaseId = process.env.FIRESTORE_DATABASE_ID ?? "(default)";
    this.firestore =
      firestore ??
      new Firestore({
        ...(projectId ? { projectId } : {}),
        databaseId,
        ignoreUndefinedProperties: true,
      });
    this.storage = new Storage(projectId ? { projectId } : undefined);
    this.bucketName = process.env.GCS_BUCKET_NAME ?? "";
    this.namespace = process.env.FIRESTORE_NAMESPACE ?? "deskmath";
  }

  private col(name: string) {
    return this.firestore
      .collection(this.namespace)
      .doc("v1")
      .collection(name);
  }

  private settingsDoc() {
    return this.firestore
      .collection(this.namespace)
      .doc("v1")
      .collection("meta")
      .doc("settings");
  }

  private spacedCardDoc(key: string) {
    const safeDocId = Buffer.from(key).toString("base64url").slice(0, 120);
    return this.col("spacedCards").doc(safeDocId);
  }

  private async readSettingsRaw(): Promise<RawSettings> {
    const snap = await this.settingsDoc().get();
    return resolveSettings((snap.data() ?? {}) as StoredSettings);
  }

  async checkHealth() {
    await this.settingsDoc().get();
  }

  async saveSessionWithAttempts(input: SaveSessionInput) {
    const built = buildSessionAndAttempts(input);
    const { session, attempts } = built;
    const attemptCol = this.col("attempts");

    // Attempts that don't fit in the transaction below go first, so the session
    // never appears without them.
    const sessionRef = this.col("sessions").doc(session.id);
    const attemptsFirst = attempts.length > MAX_BATCH_WRITES;
    if (attemptsFirst) {
      const stored = await this.getSessionDetail(session.id);
      if (stored) return stored;
      for (let i = 0; i < attempts.length; i += MAX_BATCH_WRITES) {
        const block = attempts.slice(i, i + MAX_BATCH_WRITES);
        // Checks again each time: once another copy of this save has finished, its
        // attempts may have been reviewed and must not be overwritten.
        await this.firestore.runTransaction(async (tx) => {
          if ((await tx.get(sessionRef)).exists) return;
          for (const att of block) tx.set(attemptCol.doc(att.id), att);
        });
      }
    }

    const cardRefs = [...new Set(attempts.map(spacedCardKey))].map((key) =>
      this.spacedCardDoc(key),
    );
    const isNew = await this.firestore.runTransaction(async (tx) => {
      const [sessionDoc, ...cardDocs] = await tx.getAll(sessionRef, ...cardRefs);
      if (sessionDoc.exists) return false;
      const { dirtyCards } = applySpacedDeckUpdates(
        cardDocs.filter((d) => d.exists).map((d) => d.data() as SpacedCard),
        attempts,
      );
      tx.set(sessionRef, session);
      if (!attemptsFirst) {
        for (const att of attempts) tx.set(attemptCol.doc(att.id), att);
      }
      for (const card of dirtyCards) tx.set(this.spacedCardDoc(card.key), card);
      return true;
    });
    return isNew ? built : ((await this.getSessionDetail(session.id)) ?? built);
  }

  async getSessions(limit = 30) {
    const snap = await this.col("sessions")
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as SessionRecord);
  }

  async getSessionDetail(id: string) {
    const sDoc = await this.col("sessions").doc(id).get();
    if (!sDoc.exists) return null;
    const aSnap = await this.col("attempts")
      .where("sessionId", "==", id)
      .get();
    const attempts = aSnap.docs
      .map((d) => d.data() as AttemptRecord)
      .sort((a, b) => a.seq - b.seq);
    return { session: sDoc.data() as SessionRecord, attempts };
  }

  async getAttemptById(id: string) {
    const doc = await this.col("attempts").doc(id).get();
    return doc.exists ? (doc.data() as AttemptRecord) : null;
  }

  async getAttempts(filters: AttemptQueryFilters) {
    const attempts = this.col("attempts");
    // Ordering by date and filtering by another field would need a composite index. One
    // session is small enough to sort here; the other filters only see the latest 600.
    const query = filters.sessionId
      ? attempts.where("sessionId", "==", filters.sessionId)
      : attempts.orderBy("createdAt", "desc").limit(600);
    const snap = await query.get();
    return filterAttemptList(
      snap.docs.map((d) => d.data() as AttemptRecord),
      filters,
    );
  }

  async updateAttempt(
    id: string,
    patch: { reviewed?: boolean; note?: string | null },
  ) {
    const ref = this.col("attempts").doc(id);
    return this.firestore.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const cur = snap.data() as AttemptRecord;
      const updated: AttemptRecord = {
        ...cur,
        reviewed: patch.reviewed !== undefined ? patch.reviewed : cur.reviewed,
        note: patch.note !== undefined ? patch.note : cur.note,
      };
      tx.set(ref, updated);
      return updated;
    });
  }

  async getOverviewStats() {
    const sessions = this.col("sessions");
    const cards = this.col("spacedCards");
    const [
      sSnap,
      countSnap,
      bestSnap,
      aSnap,
      dueSnap,
      totalSnap,
      learningSnap,
      belowMasteredSnap,
    ] = await Promise.all([
      sessions.orderBy("createdAt", "desc").limit(OVERVIEW_SESSIONS).get(),
      sessions.count().get(),
      sessions.orderBy("ppm", "desc").limit(1).get(),
      this.col("attempts").orderBy("createdAt", "desc").limit(OVERVIEW_ATTEMPTS).get(),
      cards.where("dueAt", "<=", new Date().toISOString()).count().get(),
      cards.count().get(),
      cards.where("box", "<=", 2).count().get(),
      cards.where("box", "<=", 3).count().get(),
    ]);
    return computeOverview(
      sSnap.docs.map((d) => d.data() as SessionRecord),
      aSnap.docs.map((d) => d.data() as AttemptRecord),
      {
        sessions: countSnap.data().count,
        bestPpm: (bestSnap.docs[0]?.data() as SessionRecord | undefined)?.ppm ?? 0,
        dueCards: dueSnap.data().count,
        cards: totalSnap.data().count,
        learningCards: learningSnap.data().count,
        masteredCards: totalSnap.data().count - belowMasteredSnap.data().count,
      },
    );
  }

  async getSpacedDeck() {
    const snap = await this.col("spacedCards")
      .orderBy("dueAt")
      .limit(SPACED_DECK_LIMIT)
      .get();
    return snap.docs.map((d) => d.data() as SpacedCard);
  }

  async getWeaknessProfile() {
    const [rawSettings, overview] = await Promise.all([
      this.readSettingsRaw(),
      this.getOverviewStats(),
    ]);
    return computeWeakness(overview, toPublicSettings(rawSettings, this.backend));
  }

  async getCoachMessages(limit = 60) {
    const snap = await this.col("coachMessages")
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();
    return snap.docs
      .map((d) => d.data() as CoachMessageRecord)
      .reverse();
  }

  async addCoachMessage(msg: Omit<CoachMessageRecord, "id" | "createdAt">) {
    const record: CoachMessageRecord = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      ...msg,
    };
    await this.col("coachMessages").doc(record.id).set(record);
    return record;
  }

  private async deleteAll(name: string) {
    for (;;) {
      const snap = await this.col(name).limit(MAX_BATCH_WRITES).get();
      if (snap.empty) return;
      const batch = this.firestore.batch();
      for (const d of snap.docs) batch.delete(d.ref);
      await batch.commit();
    }
  }

  async clearCoachMessages() {
    await this.deleteAll("coachMessages");
  }

  async getSettings() {
    const raw = await this.readSettingsRaw();
    return toPublicSettings(raw, this.backend);
  }

  async getEffectiveGeminiConfig() {
    const s = await this.readSettingsRaw();
    return {
      provider: s.aiProvider,
      primaryModel: s.geminiPrimaryModel,
      liteModel: s.geminiLiteModel,
      apiKey: s.geminiApiKey.trim() || (process.env.GEMINI_API_KEY ?? "").trim(),
    };
  }

  async updateSettings(patch: SettingsPatch) {
    const next = await this.firestore.runTransaction(async (tx) => {
      const snap = await tx.get(this.settingsDoc());
      const patched = applySettingsPatch((snap.data() ?? {}) as StoredSettings, patch);
      tx.set(this.settingsDoc(), patched);
      return patched;
    });
    return toPublicSettings(resolveSettings(next), this.backend);
  }

  async saveGameSession(input: SaveGameSessionInput) {
    const record = normalizeGameSession(input, randomUUID());
    await this.col("gameSessions").doc(record.id).set(record);
    return record;
  }

  async getGameSessions(limit = 30, gameId?: GameId) {
    const games = this.col("gameSessions");
    // As in getAttempts, filtering and ordering together would need a composite index.
    const query = gameId
      ? games.where("gameId", "==", gameId)
      : games.orderBy("createdAt", "desc").limit(limit);
    const snap = await query.get();
    return snap.docs
      .map((d) => d.data() as GameSessionRecord)
      .sort(newestFirst)
      .slice(0, limit);
  }

  async getGameStatsSummary() {
    const snap = await this.col("gameSessions")
      .orderBy("createdAt", "desc")
      .limit(300)
      .get();
    const all = snap.docs.map((d) => d.data() as GameSessionRecord);
    return computeGameStatsSummary(all, 20);
  }

  /** Reads a whole collection, one page at a time. */
  private async *pages<T>(
    name: string,
    orderedBy: string,
    direction: "asc" | "desc",
  ): AsyncGenerator<T[]> {
    const query = this.col(name).orderBy(orderedBy, direction).limit(BACKUP_PAGE);
    let snap = await query.get();
    while (!snap.empty) {
      yield snap.docs.map((d) => d.data() as T);
      if (snap.size < BACKUP_PAGE) return;
      snap = await query.startAfter(snap.docs[snap.size - 1]).get();
    }
  }

  async exportAllData() {
    const [settings, overview] = await Promise.all([
      this.getSettings(),
      this.getOverviewStats(),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      settings,
      overview,
      lists: {
        sessions: this.pages<SessionRecord>("sessions", "createdAt", "desc"),
        attempts: this.pages<AttemptRecord>("attempts", "createdAt", "desc"),
        spacedCards: this.pages<SpacedCard>("spacedCards", "dueAt", "asc"),
        coachMessages: this.pages<CoachMessageRecord>("coachMessages", "createdAt", "asc"),
        gameSessions: this.pages<GameSessionRecord>("gameSessions", "createdAt", "desc"),
      },
    };
  }

  async restoreRecords<L extends BackupList>(list: L, records: BackupRecords[L][]) {
    const unique = new Map<string, AnyRecord>();
    for (const record of records) {
      if (shouldRestore(unique.get(recordKey(record)), record)) {
        unique.set(recordKey(record), record);
      }
    }
    if (unique.size === 0) return 0;
    const candidates = [...unique].map(([key, record]) => ({
      record,
      ref: list === "spacedCards" ? this.spacedCardDoc(key) : this.col(list).doc(key),
    }));
    return this.firestore.runTransaction(async (tx) => {
      const docs = await tx.getAll(...candidates.map((c) => c.ref));
      const missing = candidates.filter(({ record }, i) =>
        shouldRestore(docs[i].data() as AnyRecord | undefined, record),
      );
      for (const { ref, record } of missing) tx.set(ref, record);
      return missing.length;
    });
  }

  async restorePreferences(preferences: Preferences) {
    await this.firestore.runTransaction(async (tx) => {
      const snap = await tx.get(this.settingsDoc());
      const stored = (snap.data() ?? {}) as StoredSettings;
      tx.set(
        this.settingsDoc(),
        applySettingsPatch(stored, unsetPreferences(stored, preferences)),
      );
    });
  }

  async resetTrainingData() {
    for (const colName of [
      "attempts",
      "sessions",
      "coachMessages",
      "gameSessions",
      "spacedCards",
    ]) {
      await this.deleteAll(colName);
    }
  }

  async readMedia(relativePath: string): Promise<MediaPayload | null> {
    if (!this.bucketName) return null;
    const safe = sanitizeMediaPath(relativePath);
    const file = this.storage.bucket(this.bucketName).file(safe);
    const [exists] = await file.exists();
    if (!exists) return null;
    const [buffer] = await file.download();
    const [meta] = await file.getMetadata();
    return {
      buffer,
      contentType: meta.contentType ?? "application/octet-stream",
    };
  }

  async writeMedia(
    relativePath: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<void> {
    if (!this.bucketName) return;
    const safe = sanitizeMediaPath(relativePath);
    const file = this.storage.bucket(this.bucketName).file(safe);
    await file.save(buffer, { contentType, resumable: false });
  }
}

let singletonStore: DeskMathStore | null = null;

export function getStore(): DeskMathStore {
  if (!singletonStore) {
    const mode = process.env.STORAGE_BACKEND === "gcp" ? "gcp" : "local";
    singletonStore =
      mode === "gcp" ? new GcpFirestoreStore() : new LocalJsonStore();
  }
  return singletonStore;
}
