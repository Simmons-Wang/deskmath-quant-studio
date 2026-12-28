import { isValidGameId, type GameSessionRecord } from "./games/types";
import {
  ERROR_CATEGORY_LABEL,
  type AttemptRecord,
  type CoachMessageRecord,
  type MinuteSplit,
  type PublicSettings,
  type RecommendedDrill,
  type SessionRecord,
  type SpacedCard,
} from "./math";

/** Raise this when the shape of the file changes, so a reader can tell old backups apart. */
export const BACKUP_VERSION = 1;

/** The most records one restore request may carry. */
export const MAX_RESTORE_RECORDS = 400;

export interface BackupRecords {
  sessions: SessionRecord;
  attempts: AttemptRecord;
  spacedCards: SpacedCard;
  coachMessages: CoachMessageRecord;
  gameSessions: GameSessionRecord;
}
export type BackupList = keyof BackupRecords;

/** Sessions go last, so none shows up before its questions. */
export const RESTORE_ORDER = [
  "attempts",
  "spacedCards",
  "coachMessages",
  "gameSessions",
  "sessions",
] as const satisfies readonly BackupList[];

/** Personal settings. The rest depend on where the app runs or on its Gemini key. */
export type Preferences = Partial<
  Pick<PublicSettings, "targetMs" | "speechRate" | "voiceName" | "soundEnabled" | "showTimingBar">
>;

export interface Backup {
  exportedAt: string | null;
  lists: { [L in BackupList]: BackupRecords[L][] };
  preferences: Preferences;
  /** Records left out because they are damaged. */
  unreadable: number;
}

/** Returns the value with nothing unknown in it, or throws if the app could not use it. */
type Read = (value: unknown) => unknown;
/** One reader per field, so adding a field to a record without a check does not compile. */
type Fields<T> = { [K in keyof Required<T>]: Read };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const when =
  (accepts: (value: unknown) => boolean): Read =>
  (value) => {
    if (!accepts(value)) throw new Error("Unexpected value");
    return value;
  };
const optional =
  (read: Read): Read =>
  (value) =>
    value === undefined ? undefined : read(value);
const nullable =
  (read: Read): Read =>
  (value) =>
    value === null ? null : read(value);
const listOf =
  (read: Read): Read =>
  (value) => {
    if (!Array.isArray(value) || value.length > 1000) throw new Error("Unexpected list");
    return value.map(read);
  };
const object =
  <T>(fields: Fields<T>): Read =>
  (value) => {
    if (!isObject(value)) throw new Error("Unexpected value");
    const clean: Record<string, unknown> = {};
    for (const [name, read] of Object.entries<Read>(fields)) {
      const field = read(value[name]);
      if (field !== undefined) clean[name] = field;
    }
    return clean;
  };

const number = when((v) => Number.isFinite(v));
const flag = when((v) => typeof v === "boolean");
const text = when((v) => typeof v === "string" && v.length <= 100_000);
const oneOf = (...values: unknown[]) => when((v) => values.includes(v));
// Record IDs become Firestore document IDs, which may not hold a slash or look like __this__.
const id = when((v) => typeof v === "string" && /^(?!__)[\w-]{1,200}$/.test(v));
// Dates are compared as text, so they must all have this form.
const date = when(
  (v) =>
    typeof v === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) &&
    Number.isFinite(Date.parse(v)),
);
const operation = oneOf("add", "sub", "mul", "div");
const trainingMode = oneOf("visual", "voice_keys", "voice_handsfree");
const answerKind = oneOf(
  "integer",
  "decimal",
  "fraction",
  "probability",
  "comparison",
  "estimate",
);
const numbersByName = when(
  (v) => isObject(v) && Object.values(v).every((n) => Number.isFinite(n)),
);

const READERS: { [L in BackupList]: Read } = {
  sessions: object<SessionRecord>({
    id,
    createdAt: date,
    mode: trainingMode,
    preset: text,
    format: text,
    submissionMode: text,
    durationLimitSec: nullable(number),
    questionLimit: nullable(number),
    targetMs: number,
    operations: listOf(operation),
    allowNegative: flag,
    totalAttempts: number,
    correctCount: number,
    wrongCount: number,
    skippedCount: number,
    timeoutCount: number,
    slowCorrectCount: number,
    elapsedMs: number,
    ppm: number,
    meanMs: number,
    medianMs: number,
    p90Ms: number,
    netScore: optional(nullable(number)),
    scoringRule: optional(nullable(text)),
    passTarget: optional(nullable(number)),
    passed: optional(nullable(flag)),
    responseFormat: optional(oneOf("numeric", "mcq")),
    minuteSplits: optional(
      listOf(
        object<MinuteSplit>({
          minute: number,
          attempted: number,
          correct: number,
          wrong: number,
          accuracyPct: number,
          meanMs: number,
        }),
      ),
    ),
  }),
  attempts: object<AttemptRecord>({
    id,
    sessionId: id,
    createdAt: date,
    seq: number,
    op: operation,
    a: number,
    b: number,
    correctAnswer: number,
    userAnswer: nullable(number),
    rawInput: nullable(text),
    status: oneOf("correct", "wrong", "skipped", "timeout"),
    mode: trainingMode,
    reactionMs: number,
    processingMs: nullable(number),
    firstKeystrokeMs: optional(nullable(number)),
    backspaceCount: optional(number),
    promptText: optional(nullable(text)),
    expectedDisplay: optional(nullable(text)),
    answerKind: optional(answerKind),
    elapsedAtSec: optional(nullable(number)),
    srKey: optional(nullable(text)),
    isSlow: flag,
    errorCategory: oneOf(...Object.keys(ERROR_CATEGORY_LABEL)),
    patternTag: text,
    trickSummary: text,
    reviewed: flag,
    note: nullable(text),
  }),
  spacedCards: object<SpacedCard>({
    key: when((v) => typeof v === "string" && v.length > 0 && v.length <= 500),
    promptText: text,
    expectedDisplay: text,
    answer: number,
    answerKind,
    op: operation,
    a: number,
    b: number,
    patternTag: text,
    trickSummary: text,
    intervalDays: number,
    easeFactor: number,
    repetitions: number,
    lapses: number,
    box: oneOf(1, 2, 3, 4, 5),
    dueAt: date,
    lastReviewedAt: date,
  }),
  coachMessages: object<CoachMessageRecord>({
    id,
    createdAt: date,
    role: oneOf("user", "assistant"),
    content: text,
    focusAttemptId: nullable(text),
    provider: oneOf("builtin", "gemini"),
    modelUsed: optional(nullable(text)),
    recommendedDrill: nullable(
      object<RecommendedDrill>({
        label: text,
        preset: oneOf("weakness_drill", "custom", "targeted"),
        operations: listOf(operation),
        mode: optional(trainingMode),
        operationWeights: optional(numbersByName),
        targetMs: optional(number),
        targetedDrillId: optional(text),
        targetPatternTag: optional(text),
      }),
    ),
  }),
  gameSessions: object<GameSessionRecord>({
    id,
    createdAt: date,
    gameId: when(isValidGameId),
    mode: text,
    difficulty: text,
    rounds: number,
    netPnl: number,
    unit: oneOf("usd", "pts", "bb"),
    place: nullable(number),
    accuracyPct: nullable(number),
    avgSpeedSec: nullable(number),
    metrics: numbersByName,
  }),
};

const PREFERENCE_READERS: Fields<Preferences> = {
  targetMs: number,
  speechRate: number,
  voiceName: text,
  soundEnabled: flag,
  showTimingBar: flag,
};

export function isBackupList(name: unknown): name is BackupList {
  return RESTORE_ORDER.some((list) => list === name);
}

/** Checks one record from a backup and drops anything unknown in it. Null means unusable. */
export function cleanRecord<L extends BackupList>(list: L, value: unknown): BackupRecords[L] | null {
  try {
    return READERS[list](value) as BackupRecords[L];
  } catch {
    return null;
  }
}

/** Keeps the preferences that are usable and leaves out the rest. */
export function cleanPreferences(value: unknown): Preferences {
  const clean: Record<string, unknown> = {};
  if (!isObject(value)) return clean;
  for (const [name, read] of Object.entries<Read>(PREFERENCE_READERS)) {
    try {
      if (value[name] !== undefined) clean[name] = read(value[name]);
    } catch {
      // A damaged preference is not worth refusing the backup for.
    }
  }
  return clean;
}

/** Reads a backup file, or throws an error that can be shown to the person who chose it. */
export function readBackup(fileText: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(fileText);
  } catch {
    throw new Error("This file can't be read. It may have been cut short, or it is not a backup.");
  }
  if (!isObject(data) || !Array.isArray(data.sessions) || !Array.isArray(data.attempts)) {
    throw new Error("This file is not a DeskMath backup.");
  }
  // Exports made before backups had a version hold the same records, but fewer lists.
  if (data.version !== undefined && data.version !== BACKUP_VERSION) {
    throw new Error("This backup comes from a newer version of DeskMath. Update the app first.");
  }

  let unreadable = 0;
  const readList = <L extends BackupList>(list: L): BackupRecords[L][] => {
    const values = (data as Record<string, unknown>)[list];
    if (!Array.isArray(values)) return [];
    const records = values
      .map((value) => cleanRecord(list, value))
      .filter((record) => record !== null);
    unreadable += values.length - records.length;
    return records;
  };
  const lists = {
    sessions: readList("sessions"),
    attempts: readList("attempts"),
    spacedCards: readList("spacedCards"),
    coachMessages: readList("coachMessages"),
    gameSessions: readList("gameSessions"),
  };
  return {
    exportedAt: typeof data.exportedAt === "string" ? data.exportedAt : null,
    lists,
    preferences: cleanPreferences(data.settings),
    unreadable,
  };
}
