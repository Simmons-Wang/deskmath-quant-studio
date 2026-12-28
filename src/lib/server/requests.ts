import { NextResponse } from "next/server";
import {
  answerKind,
  anyNumber,
  date,
  filledText,
  flag,
  id,
  InvalidValue,
  isObject,
  listOf,
  minuteSplit,
  nullable,
  number,
  numberBetween,
  numbersByName,
  object,
  oneOf,
  operation,
  optional,
  text,
  trainingMode,
  when,
  wholeNumberBetween,
  withDefault,
  type Read,
} from "@/lib/fields";
import { isValidGameId, type GameId, type SaveGameSessionInput } from "@/lib/games/types";
import type { AttemptInput, Operation, SaveSessionInput } from "@/lib/math";
import type { SettingsPatch } from "@/lib/server/store";

/** More than ten times the longest text of any question. */
const shortText = text(500);

function refuse(error: string): NextResponse {
  return NextResponse.json({ error }, { status: 400 });
}

/** The checked JSON body, or the 400 response that says what is wrong with it. */
export async function readBody<T extends object>(
  request: Request,
  read: Read<T>,
): Promise<T | NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse("The request body must be JSON.");
  }
  if (!isObject(body)) return refuse("The request body must be a JSON object.");
  try {
    return read(body);
  } catch (err) {
    if (err instanceof InvalidValue) return refuse(err.message);
    throw err;
  }
}

/** The ID in a route's path, or the 400 response when no record can have it. */
export async function readId(params: Promise<{ id: string }>): Promise<string | NextResponse> {
  try {
    return id((await params).id);
  } catch {
    return refuse("The ID in the address is not valid.");
  }
}

/** What someone typed or said has no natural limit, so it is shortened: refusing it would lose the drill. */
const typedInput: Read<string> = (value) =>
  // The second step drops half an emoji, which cannot be stored.
  text(Infinity)(value).slice(0, 500).replace(/[\uD800-\uDBFF]$/, "");

const attempt = object<AttemptInput>({
  seq: optional(number),
  op: operation,
  a: number,
  b: number,
  userAnswer: nullable(anyNumber),
  rawInput: optional(typedInput),
  status: oneOf("correct", "wrong", "skipped", "timeout"),
  mode: trainingMode,
  reactionMs: number,
  processingMs: optional(nullable(number)),
  firstKeystrokeMs: optional(nullable(number)),
  backspaceCount: optional(number),
  promptText: optional(nullable(shortText)),
  expectedDisplay: optional(nullable(shortText)),
  correctAnswerOverride: optional(nullable(anyNumber)),
  answerKind: optional(answerKind),
  patternTagOverride: optional(nullable(shortText)),
  trickSummaryOverride: optional(nullable(shortText)),
  elapsedAtSec: optional(nullable(number)),
  srKey: optional(nullable(shortText)),
});

const ALL_OPERATIONS: Operation[] = ["add", "sub", "mul", "div"];

export const sessionInput = object<SaveSessionInput>({
  clientSessionId: optional(
    when(
      (v) =>
        typeof v === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v),
      "must be a UUID",
    ),
  ),
  mode: withDefault(trainingMode, "visual"),
  preset: withDefault(shortText, "custom"),
  format: withDefault(shortText, "fixed"),
  submissionMode: withDefault(shortText, "enter"),
  durationLimitSec: optional(nullable(number)),
  questionLimit: optional(nullable(number)),
  targetMs: withDefault(number, 3500),
  operations: (value) => {
    const chosen = withDefault(listOf(operation), ALL_OPERATIONS)(value);
    return chosen.length > 0 ? chosen : ALL_OPERATIONS;
  },
  allowNegative: withDefault(flag, false),
  elapsedMs: withDefault(number, 1000),
  attempts: listOf(attempt, 1),
  netScore: optional(nullable(number)),
  scoringRule: optional(nullable(shortText)),
  passTarget: optional(nullable(number)),
  passed: optional(nullable(flag)),
  responseFormat: optional(oneOf("numeric", "mcq")),
  minuteSplits: optional(listOf(minuteSplit)),
});

export const attemptPatch = object<{ reviewed?: boolean; note?: string | null }>({
  reviewed: optional(flag),
  note: optional(nullable(text(5000))),
});

export const coachQuestion = object<{ question: string; focusAttemptId?: string | null }>({
  question: filledText(4000),
  focusAttemptId: optional(nullable(id)),
});

export const settingsPatch = object<SettingsPatch>({
  targetMs: optional(number),
  speechRate: optional(number),
  voiceName: optional(shortText),
  soundEnabled: optional(flag),
  cloudTtsEnabled: optional(flag),
  showTimingBar: optional(flag),
  aiProvider: optional(oneOf("builtin", "gemini")),
  geminiPrimaryModel: optional(shortText),
  geminiLiteModel: optional(shortText),
  geminiApiKey: optional(nullable(shortText)),
});

export const aiTest = object<{ model?: string; apiKey?: string }>({
  model: optional(shortText),
  apiKey: optional(shortText),
});

export const speechRequest = object<{ text: string; rate: number }>({
  text: filledText(500),
  rate: withDefault(number, 1.25),
});

const gameLabel = filledText(48);

export const gameInput = object<SaveGameSessionInput>({
  gameId: when<GameId>(isValidGameId, "is not a known game"),
  mode: gameLabel,
  difficulty: gameLabel,
  rounds: wholeNumberBetween(0, 100),
  netPnl: number,
  unit: oneOf("usd", "pts", "bb"),
  place: optional(nullable(wholeNumberBetween(1, 4))),
  accuracyPct: optional(nullable(numberBetween(0, 100))),
  avgSpeedSec: optional(nullable(numberBetween(0, 1e15))),
  // A figure the game could not work out arrives as null, and is left out.
  metrics: optional((value) =>
    numbersByName(
      isObject(value)
        ? Object.fromEntries(Object.entries(value).filter(([, figure]) => figure !== null))
        : value,
    ),
  ),
  createdAt: optional(date),
});
