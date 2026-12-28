import {
  answerKind,
  anyNumber,
  date,
  flag,
  id,
  isObject,
  listOf,
  minuteSplit,
  nullable,
  number,
  numbersByName,
  object,
  oneOf,
  operation,
  optional,
  text,
  trainingMode,
  when,
  type Fields,
  type Read,
} from "./fields";
import { isValidGameId, type GameId, type GameSessionRecord } from "./games/types";
import {
  ERROR_CATEGORY_LABEL,
  type AttemptRecord,
  type CoachMessageRecord,
  type ErrorCategory,
  type PublicSettings,
  type RecommendedDrill,
  type SessionRecord,
  type SpacedCard,
  type TargetedDrillId,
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

const storedText = text(100_000);

const READERS: { [L in BackupList]: Read<BackupRecords[L]> } = {
  sessions: object<SessionRecord>({
    id,
    createdAt: date,
    mode: trainingMode,
    preset: storedText,
    format: storedText,
    submissionMode: storedText,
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
    scoringRule: optional(nullable(storedText)),
    passTarget: optional(nullable(number)),
    passed: optional(nullable(flag)),
    responseFormat: optional(oneOf("numeric", "mcq")),
    minuteSplits: optional(listOf(minuteSplit)),
  }),
  attempts: object<AttemptRecord>({
    id,
    sessionId: id,
    createdAt: date,
    seq: number,
    op: operation,
    a: number,
    b: number,
    correctAnswer: anyNumber,
    userAnswer: nullable(anyNumber),
    rawInput: nullable(storedText),
    status: oneOf("correct", "wrong", "skipped", "timeout"),
    mode: trainingMode,
    reactionMs: number,
    processingMs: nullable(number),
    firstKeystrokeMs: optional(nullable(number)),
    backspaceCount: optional(number),
    promptText: optional(nullable(storedText)),
    expectedDisplay: optional(nullable(storedText)),
    answerKind: optional(answerKind),
    elapsedAtSec: optional(nullable(number)),
    srKey: optional(nullable(storedText)),
    isSlow: flag,
    errorCategory: oneOf(...(Object.keys(ERROR_CATEGORY_LABEL) as ErrorCategory[])),
    patternTag: storedText,
    trickSummary: storedText,
    reviewed: flag,
    note: nullable(storedText),
  }),
  spacedCards: object<SpacedCard>({
    key: when<string>(
      (v) => typeof v === "string" && v.length > 0 && v.length <= 500,
      "must be text of 1 to 500 characters",
    ),
    promptText: storedText,
    expectedDisplay: storedText,
    answer: anyNumber,
    answerKind,
    op: operation,
    a: number,
    b: number,
    patternTag: storedText,
    trickSummary: storedText,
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
    content: storedText,
    focusAttemptId: nullable(storedText),
    provider: oneOf("builtin", "gemini"),
    modelUsed: optional(nullable(storedText)),
    recommendedDrill: nullable(
      object<RecommendedDrill>({
        label: storedText,
        preset: oneOf("weakness_drill", "custom", "targeted"),
        operations: listOf(operation),
        mode: optional(trainingMode),
        operationWeights: optional(numbersByName),
        targetMs: optional(number),
        targetedDrillId: optional(storedText as Read<TargetedDrillId>),
        targetPatternTag: optional(storedText),
      }),
    ),
  }),
  gameSessions: object<GameSessionRecord>({
    id,
    createdAt: date,
    gameId: when<GameId>(isValidGameId, "is not a known game"),
    mode: storedText,
    difficulty: storedText,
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
  voiceName: storedText,
  soundEnabled: flag,
  showTimingBar: flag,
};

export function isBackupList(name: unknown): name is BackupList {
  return RESTORE_ORDER.some((list) => list === name);
}

/** Checks one record from a backup and drops anything unknown in it. Null means unusable. */
export function cleanRecord<L extends BackupList>(list: L, value: unknown): BackupRecords[L] | null {
  try {
    return READERS[list](value);
  } catch {
    return null;
  }
}

/** Keeps the preferences that are usable and leaves out the rest. */
export function cleanPreferences(value: unknown): Preferences {
  const clean: Record<string, unknown> = {};
  if (!isObject(value)) return clean;
  for (const [name, read] of Object.entries<Read<unknown>>(PREFERENCE_READERS)) {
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
