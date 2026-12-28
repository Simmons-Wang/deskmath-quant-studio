export type Operation = "add" | "sub" | "mul" | "div";

export type TrainingMode = "visual" | "voice_keys" | "voice_handsfree";

export type DrillFormat = "timed" | "fixed" | "endless";

export type SubmissionMode = "exact_auto" | "length_auto" | "enter";

export type PresetId =
  | "desk_pro"
  | "zetamac_120"
  | "warmup_20"
  | "weakness_drill"
  | "targeted"
  | "custom";

export type AnswerKind =
  | "integer"
  | "decimal"
  | "fraction"
  | "probability"
  | "comparison"
  | "estimate";

export type ProbDifficulty = "core" | "desk" | "interview";

export type ProbDrillId =
  | "prob_quick_mix"
  | "prob_dice_coins"
  | "prob_cards_urns"
  | "prob_cond_bayes"
  | "ev_payoffs_linearity"
  | "ev_stopping_reroll"
  | "prob_odds_vig"
  | "prob_interview_gauntlet";

export type ProbTopicId =
  | "dice_coins"
  | "cards_urns"
  | "cond_bayes"
  | "ev_payoffs"
  | "stopping_kelly"
  | "odds_edge";

export interface ProbTopicStats {
  topic: ProbTopicId;
  label: string;
  total: number;
  correct: number;
  accuracyPct: number;
  meanMs: number;
}

export type ResponseFormat = "numeric" | "mcq";

export interface QuantMcqOption {
  id: string;
  label: string;
  value: string;
  isCorrect: boolean;
  trapTag?: string;
}

export type OtExamId =
  | "ot_optiver_80"
  | "ot_optiver_20"
  | "ot_flow_75"
  | "ot_akuna_mixed";

export type QuantTrackId =
  | "quant_decimals_fracs"
  | "quant_missing_compare"
  | "quant_sequences"
  | "quant_estimation_ev"
  | "quant_chained_audio"
  | "quant_options_desk"
  | "spaced_review";

export type ClassicTargetedDrillId =
  | "carry_borrow"
  | "mul_2x1_speed"
  | "mul_2x2"
  | "squares_diff"
  | "shortcut_anchors"
  | "exact_div_sprint"
  | "sign_flip"
  | "voice_retention";

export type TargetedDrillId =
  | ClassicTargetedDrillId
  | "mistake_replay"
  | "pattern_focus"
  | OtExamId
  | QuantTrackId
  | ProbDrillId;

export interface ExamScoringRule {
  correctPts: number;
  wrongPts: number;
  skipPts: number;
  passTarget: number;
  label: string;
  strictHideAnswer: boolean;
}

export interface MinuteSplit {
  minute: number;
  attempted: number;
  correct: number;
  wrong: number;
  accuracyPct: number;
  meanMs: number;
}

export interface SpacedCard {
  key: string;
  promptText: string;
  expectedDisplay: string;
  answer: number;
  answerKind: AnswerKind;
  op: Operation;
  a: number;
  b: number;
  patternTag: string;
  trickSummary: string;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  box: 1 | 2 | 3 | 4 | 5;
  dueAt: string;
  lastReviewedAt: string;
}

export type TargetedDrillCategory = "speed" | "accuracy" | "voice" | "telemetry";

export interface TargetedProblemSeed {
  op: Operation;
  a: number;
  b: number;
}

export interface TargetedDrillMeta {
  id: ClassicTargetedDrillId;
  name: string;
  subtitle: string;
  category: Exclude<TargetedDrillCategory, "telemetry">;
  example: string;
  badge: string;
  focusCue: string;
  config: Omit<DrillConfig, "mode" | "blindVoiceMode" | "speechRate"> & {
    recommendedMode?: TrainingMode;
    recommendedBlindVoice?: boolean;
  };
}

export type AttemptStatus = "correct" | "wrong" | "skipped" | "timeout";

export type ErrorCategory =
  | "none"
  | "off_by_10_power"
  | "off_by_unit"
  | "sign_error"
  | "digit_transposition"
  | "magnitude_error"
  | "complement_error"
  | "prob_formula_error"
  | "early_typo"
  | "skipped"
  | "timeout"
  | "slow_solve";

export interface OperationRanges {
  add: { minA: number; maxA: number; minB: number; maxB: number };
  sub: {
    minA: number;
    maxA: number;
    minB: number;
    maxB: number;
    allowNegative: boolean;
  };
  mul: { minA: number; maxA: number; minB: number; maxB: number };
  div: {
    minDivisor: number;
    maxDivisor: number;
    minQuotient: number;
    maxQuotient: number;
  };
}

export interface DrillConfig {
  preset: PresetId;
  mode: TrainingMode;
  format: DrillFormat;
  submissionMode: SubmissionMode;
  durationSec: number;
  questionCount: number;
  targetMs: number;
  operations: Operation[];
  operationWeights?: Partial<Record<Operation, number>>;
  ranges: OperationRanges;
  blindVoiceMode: boolean;
  speechRate: number;
  targetedDrillId?: TargetedDrillId | null;
  targetedDrillLabel?: string | null;
  targetPatternTag?: string | null;
  seededProblems?: TargetedProblemSeed[];
  responseFormat?: ResponseFormat;
  probDifficulty?: ProbDifficulty;
  examRule?: ExamScoringRule | null;
  seededSpacedCards?: SpacedCard[];
}

export interface MathProblem {
  id: string;
  op: Operation;
  a: number;
  b: number;
  answer: number;
  displayText: string;
  spokenText: string;
  patternTag: string;
  answerKind?: AnswerKind;
  answerDisplay?: string;
  acceptedAnswers?: string[];
  tolerancePct?: number;
  promptCategory?: string;
  promptContext?: string;
  promptSubtitle?: string;
  chainSteps?: string[];
  mcqOptions?: QuantMcqOption[];
  trapDistractors?: Array<{ label: string; value: string; trapTag: string }>;
  trickOverride?: TrickAnalysis;
  srKey?: string;
}

export interface TrickAnalysis {
  strategyName: string;
  steps: string[];
  shortcutTip: string;
  summary: string;
}

export interface PresetMeta {
  id: PresetId;
  name: string;
  subtitle: string;
  badge: string;
  config: Omit<DrillConfig, "mode" | "blindVoiceMode" | "speechRate">;
}

export interface AttemptInput {
  /** Position in the drill, counted from 1. Without it, the order they are sent in counts. */
  seq?: number;
  op: Operation;
  a: number;
  b: number;
  userAnswer: number | null;
  rawInput?: string;
  status: AttemptStatus;
  mode: TrainingMode;
  reactionMs: number;
  processingMs?: number | null;
  firstKeystrokeMs?: number | null;
  backspaceCount?: number;
  promptText?: string | null;
  expectedDisplay?: string | null;
  correctAnswerOverride?: number | null;
  answerKind?: AnswerKind;
  patternTagOverride?: string | null;
  trickSummaryOverride?: string | null;
  elapsedAtSec?: number | null;
  srKey?: string | null;
}

export interface SaveSessionInput {
  /** UUID made by the client. Saving the same one twice stores the session once, so retries are safe. */
  clientSessionId?: string;
  mode: TrainingMode;
  preset: string;
  format: string;
  submissionMode: string;
  durationLimitSec?: number | null;
  questionLimit?: number | null;
  targetMs: number;
  operations: Operation[];
  allowNegative: boolean;
  elapsedMs: number;
  attempts: AttemptInput[];
  netScore?: number | null;
  scoringRule?: string | null;
  passTarget?: number | null;
  passed?: boolean | null;
  responseFormat?: ResponseFormat;
  minuteSplits?: MinuteSplit[];
}

export interface SessionRecord {
  id: string;
  createdAt: string;
  mode: TrainingMode;
  preset: string;
  format: string;
  submissionMode: string;
  durationLimitSec: number | null;
  questionLimit: number | null;
  targetMs: number;
  operations: Operation[];
  allowNegative: boolean;
  totalAttempts: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  timeoutCount: number;
  slowCorrectCount: number;
  elapsedMs: number;
  ppm: number;
  meanMs: number;
  medianMs: number;
  p90Ms: number;
  netScore?: number | null;
  scoringRule?: string | null;
  passTarget?: number | null;
  passed?: boolean | null;
  responseFormat?: ResponseFormat;
  minuteSplits?: MinuteSplit[];
}

export interface AttemptRecord {
  id: string;
  sessionId: string;
  createdAt: string;
  seq: number;
  op: Operation;
  a: number;
  b: number;
  correctAnswer: number;
  userAnswer: number | null;
  rawInput: string | null;
  status: AttemptStatus;
  mode: TrainingMode;
  reactionMs: number;
  processingMs: number | null;
  firstKeystrokeMs?: number | null;
  backspaceCount?: number;
  promptText?: string | null;
  expectedDisplay?: string | null;
  answerKind?: AnswerKind;
  elapsedAtSec?: number | null;
  srKey?: string | null;
  isSlow: boolean;
  errorCategory: ErrorCategory;
  patternTag: string;
  trickSummary: string;
  reviewed: boolean;
  note: string | null;
}

export interface RecommendedDrill {
  label: string;
  preset: "weakness_drill" | "custom" | "targeted";
  operations: Operation[];
  mode?: TrainingMode;
  operationWeights?: Partial<Record<Operation, number>>;
  targetMs?: number;
  targetedDrillId?: TargetedDrillId;
  targetPatternTag?: string;
}

export type CoachProvider = "builtin" | "gemini";

export interface CoachMessageRecord {
  id: string;
  createdAt: string;
  role: "user" | "assistant";
  content: string;
  focusAttemptId: string | null;
  provider: CoachProvider;
  modelUsed?: string | null;
  recommendedDrill: RecommendedDrill | null;
}

export interface PublicSettings {
  targetMs: number;
  speechRate: number;
  voiceName: string;
  soundEnabled: boolean;
  cloudTtsEnabled: boolean;
  showTimingBar: boolean;
  aiProvider: CoachProvider;
  geminiPrimaryModel: string;
  geminiLiteModel: string;
  hasApiKey: boolean;
  maskedApiKey: string | null;
  storageBackend: "local" | "gcp";
}

export interface OpStats {
  op: Operation;
  total: number;
  correct: number;
  wrong: number;
  skippedOrTimeout: number;
  slowCorrect: number;
  accuracyPct: number;
  meanMs: number;
  p90Ms: number;
}

export interface ModeStats {
  bucket: "visual" | "voice";
  total: number;
  correct: number;
  accuracyPct: number;
  meanMs: number;
  meanProcessingMs: number | null;
}

export interface OverviewStats {
  totalSessions: number;
  totalAttempts: number;
  overallAccuracyPct: number;
  overallMeanMs: number;
  bestPpm: number;
  unreviewedIssuesCount: number;
  dueReviewCount?: number;
  spacedTotalCount?: number;
  /** Cards in boxes 1-2 and in boxes 4-5, across the whole deck. */
  spacedLearningCount?: number;
  spacedMasteredCount?: number;
  opStats: OpStats[];
  modeStats: ModeStats[];
  errorBreakdown: Array<{ category: ErrorCategory; count: number }>;
  weakPatterns: Array<{
    patternTag: string;
    op: Operation;
    total: number;
    issueCount: number;
    meanMs: number;
  }>;
  probTopicStats?: ProbTopicStats[];
  recentSessions: SessionRecord[];
}

export interface WeaknessProfile {
  weights: Record<Operation, number>;
  priorityOps: Operation[];
  headline: string;
  bullets: string[];
  recommendedConfig: DrillConfig;
}

export interface PublicAuthConfig {
  authRequired: boolean;
  firebaseConfigured: boolean;
  firebase: {
    apiKey: string;
    authDomain: string;
    projectId: string;
    appId: string;
  } | null;
}

export const OP_SYMBOL: Record<Operation, string> = {
  add: "+",
  sub: "−",
  mul: "×",
  div: "÷",
};

export const OP_LABEL: Record<Operation, string> = {
  add: "Addition",
  sub: "Subtraction",
  mul: "Multiplication",
  div: "Division",
};

export const ERROR_CATEGORY_LABEL: Record<ErrorCategory, string> = {
  none: "Clean",
  off_by_10_power: "Carry / Place-Value Slip",
  off_by_unit: "Units-Digit Slip",
  sign_error: "Sign Inversion",
  digit_transposition: "Digit Transposition",
  magnitude_error: "Magnitude / Estimate Error",
  complement_error: "Complement (1 − P) Slip",
  prob_formula_error: "Prob / EV Setup Slip",
  early_typo: "Partial / Typing Error",
  skipped: "Skipped",
  timeout: "Timed Out",
  slow_solve: "Slow Process Speed",
};

export const DRILL_PRESETS: Record<Exclude<PresetId, "custom" | "targeted">, PresetMeta> = {
  desk_pro: {
    id: "desk_pro",
    name: "Desk Pro (3-Digit & 2×2)",
    subtitle: "Mixed 154+353, 56×23, integer subtraction & exact division",
    badge: "120s · 3.5s Pace",
    config: {
      preset: "desk_pro",
      format: "timed",
      submissionMode: "enter",
      durationSec: 120,
      questionCount: 25,
      targetMs: 3500,
      operations: ["add", "sub", "mul", "div"],
      ranges: {
        add: { minA: 110, maxA: 599, minB: 110, maxB: 599 },
        sub: { minA: 120, maxA: 899, minB: 110, maxB: 599, allowNegative: false },
        mul: { minA: 13, maxA: 89, minB: 12, maxB: 49 },
        div: { minDivisor: 11, maxDivisor: 39, minQuotient: 12, maxQuotient: 89 },
      },
    },
  },
  zetamac_120: {
    id: "zetamac_120",
    name: "Zetamac 120s Sprint",
    subtitle: "Classic 2-minute quant interview throughput benchmark",
    badge: "120s · Exact Auto",
    config: {
      preset: "zetamac_120",
      format: "timed",
      submissionMode: "exact_auto",
      durationSec: 120,
      questionCount: 50,
      targetMs: 2200,
      operations: ["add", "sub", "mul", "div"],
      ranges: {
        add: { minA: 12, maxA: 180, minB: 12, maxB: 180 },
        sub: { minA: 12, maxA: 250, minB: 12, maxB: 180, allowNegative: false },
        mul: { minA: 3, maxA: 19, minB: 11, maxB: 99 },
        div: { minDivisor: 3, maxDivisor: 19, minQuotient: 11, maxQuotient: 99 },
      },
    },
  },
  warmup_20: {
    id: "warmup_20",
    name: "Rapid Warmup (20 Q)",
    subtitle: "Fast fluency calibration across all four integer ops",
    badge: "20 Q · Length Auto",
    config: {
      preset: "warmup_20",
      format: "fixed",
      submissionMode: "length_auto",
      durationSec: 90,
      questionCount: 20,
      targetMs: 2500,
      operations: ["add", "sub", "mul", "div"],
      ranges: {
        add: { minA: 25, maxA: 250, minB: 25, maxB: 250 },
        sub: { minA: 35, maxA: 350, minB: 20, maxB: 200, allowNegative: false },
        mul: { minA: 11, maxA: 35, minB: 4, maxB: 19 },
        div: { minDivisor: 4, maxDivisor: 19, minQuotient: 11, maxQuotient: 45 },
      },
    },
  },
  weakness_drill: {
    id: "weakness_drill",
    name: "Weakness Targeted (15 Q)",
    subtitle: "Adaptive mix weighted toward your slowest and missed operations",
    badge: "15 Q · Adaptive",
    config: {
      preset: "weakness_drill",
      format: "fixed",
      submissionMode: "enter",
      durationSec: 120,
      questionCount: 15,
      targetMs: 3200,
      operations: ["add", "sub", "mul", "div"],
      ranges: {
        add: { minA: 110, maxA: 599, minB: 110, maxB: 599 },
        sub: { minA: 120, maxA: 899, minB: 110, maxB: 599, allowNegative: true },
        mul: { minA: 14, maxA: 89, minB: 12, maxB: 49 },
        div: { minDivisor: 11, maxDivisor: 39, minQuotient: 12, maxQuotient: 89 },
      },
    },
  },
};

export const TARGETED_DRILLS: TargetedDrillMeta[] = [
  {
    id: "carry_borrow",
    name: "Carry & Borrow Stress",
    subtitle: "3-digit additions & subtractions engineered to force carries and borrows",
    category: "accuracy",
    example: "478 + 367 · 704 − 368",
    badge: "20 Q · 3.0s",
    focusCue: "Accumulate left-to-right and look ahead 1 column for carries/borrows before typing.",
    config: {
      preset: "targeted",
      format: "fixed",
      submissionMode: "enter",
      durationSec: 120,
      questionCount: 20,
      targetMs: 3000,
      operations: ["add", "sub"],
      ranges: {
        add: { minA: 115, maxA: 599, minB: 115, maxB: 599 },
        sub: { minA: 210, maxA: 899, minB: 115, maxB: 689, allowNegative: false },
        mul: { minA: 13, maxA: 89, minB: 12, maxB: 49 },
        div: { minDivisor: 11, maxDivisor: 39, minQuotient: 12, maxQuotient: 89 },
      },
    },
  },
  {
    id: "mul_2x1_speed",
    name: "2×1 Speed Engine",
    subtitle: "High-frequency 2-digit × 1-digit mental reflex for rapid partial products",
    category: "speed",
    example: "78 × 7",
    badge: "30 Q · 1.8s",
    focusCue: "Lock the tens product first (70×7 = 490) and snap the units leg (+56 = 546).",
    config: {
      preset: "targeted",
      format: "fixed",
      submissionMode: "exact_auto",
      durationSec: 90,
      questionCount: 30,
      targetMs: 1800,
      operations: ["mul"],
      ranges: {
        add: { minA: 110, maxA: 599, minB: 110, maxB: 599 },
        sub: { minA: 120, maxA: 899, minB: 110, maxB: 599, allowNegative: false },
        mul: { minA: 13, maxA: 99, minB: 3, maxB: 9 },
        div: { minDivisor: 11, maxDivisor: 39, minQuotient: 12, maxQuotient: 89 },
      },
    },
  },
  {
    id: "mul_2x2",
    name: "2×2 Core Multiplication",
    subtitle: "Full 2-digit × 2-digit desk staples avoiding trivial multiples of 10 or 11",
    category: "accuracy",
    example: "56 × 23",
    badge: "20 Q · 4.2s",
    focusCue: "Hold the major tens leg cleanly in working memory before computing the units leg.",
    config: {
      preset: "targeted",
      format: "fixed",
      submissionMode: "enter",
      durationSec: 180,
      questionCount: 20,
      targetMs: 4200,
      operations: ["mul"],
      ranges: {
        add: { minA: 110, maxA: 599, minB: 110, maxB: 599 },
        sub: { minA: 120, maxA: 899, minB: 110, maxB: 599, allowNegative: false },
        mul: { minA: 13, maxA: 89, minB: 13, maxB: 89 },
        div: { minDivisor: 11, maxDivisor: 39, minQuotient: 12, maxQuotient: 89 },
      },
    },
  },
  {
    id: "squares_diff",
    name: "Squares & Difference of Squares",
    subtitle: "2-digit squares and symmetric (m−d)(m+d) pairs around clean multiples of 5",
    category: "speed",
    example: "47 × 53 · 65 × 65",
    badge: "20 Q · 2.6s",
    focusCue: "Spot the midpoint m immediately: compute m² − d² instead of brute-force 2×2 splitting.",
    config: {
      preset: "targeted",
      format: "fixed",
      submissionMode: "exact_auto",
      durationSec: 120,
      questionCount: 20,
      targetMs: 2600,
      operations: ["mul"],
      ranges: {
        add: { minA: 110, maxA: 599, minB: 110, maxB: 599 },
        sub: { minA: 120, maxA: 899, minB: 110, maxB: 599, allowNegative: false },
        mul: { minA: 13, maxA: 99, minB: 13, maxB: 99 },
        div: { minDivisor: 11, maxDivisor: 39, minQuotient: 12, maxQuotient: 89 },
      },
    },
  },
  {
    id: "shortcut_anchors",
    name: "×11, ×25 & Near-100 Anchors",
    subtitle: "Pattern recognition for ×11 sandwich, ×25/×5 halving, and ±1/±2 near-ten anchors",
    category: "speed",
    example: "68 × 11 · 44 × 25 · 37 × 99",
    badge: "25 Q · 2.4s",
    focusCue: "Scan both operands for structural shortcuts before touching standard distribution.",
    config: {
      preset: "targeted",
      format: "fixed",
      submissionMode: "exact_auto",
      durationSec: 120,
      questionCount: 25,
      targetMs: 2400,
      operations: ["mul"],
      ranges: {
        add: { minA: 110, maxA: 599, minB: 110, maxB: 599 },
        sub: { minA: 120, maxA: 899, minB: 110, maxB: 599, allowNegative: false },
        mul: { minA: 11, maxA: 102, minB: 11, maxB: 99 },
        div: { minDivisor: 11, maxDivisor: 39, minQuotient: 12, maxQuotient: 89 },
      },
    },
  },
  {
    id: "exact_div_sprint",
    name: "Exact Division & Units Anchor",
    subtitle: "2-digit divisor quotients solved by leading-tens bracket + units signature",
    category: "accuracy",
    example: "1288 ÷ 23",
    badge: "20 Q · 3.6s",
    focusCue: "Bracket 10×/50× multiples of the divisor, then confirm the units digit on the remainder.",
    config: {
      preset: "targeted",
      format: "fixed",
      submissionMode: "enter",
      durationSec: 150,
      questionCount: 20,
      targetMs: 3600,
      operations: ["div"],
      ranges: {
        add: { minA: 110, maxA: 599, minB: 110, maxB: 599 },
        sub: { minA: 120, maxA: 899, minB: 110, maxB: 599, allowNegative: false },
        mul: { minA: 13, maxA: 89, minB: 12, maxB: 49 },
        div: { minDivisor: 12, maxDivisor: 39, minQuotient: 12, maxQuotient: 89 },
      },
    },
  },
  {
    id: "sign_flip",
    name: "Sign-Flip & Negative Gaps",
    subtitle: "70% negative-result subtractions to eliminate sign inversion under pressure",
    category: "accuracy",
    example: "184 − 437 = −253",
    badge: "20 Q · 2.8s",
    focusCue: "If left < right, enter the minus sign immediately, then compute (right − left) left-to-right.",
    config: {
      preset: "targeted",
      format: "fixed",
      submissionMode: "enter",
      durationSec: 120,
      questionCount: 20,
      targetMs: 2800,
      operations: ["sub"],
      ranges: {
        add: { minA: 110, maxA: 599, minB: 110, maxB: 599 },
        sub: { minA: 25, maxA: 680, minB: 25, maxB: 680, allowNegative: true },
        mul: { minA: 13, maxA: 89, minB: 12, maxB: 49 },
        div: { minDivisor: 11, maxDivisor: 39, minQuotient: 12, maxQuotient: 89 },
      },
    },
  },
  {
    id: "voice_retention",
    name: "Auditory Working Memory",
    subtitle: "Blind audio prompts across mixed ops to train desk-call retention without peeking",
    category: "voice",
    example: "Audio · 154 + 353",
    badge: "15 Q · Blind Audio",
    focusCue: "Start computing the hundreds/tens leg while the second operand is still being spoken.",
    config: {
      preset: "targeted",
      format: "fixed",
      submissionMode: "enter",
      durationSec: 120,
      questionCount: 15,
      targetMs: 4200,
      operations: ["add", "sub", "mul", "div"],
      recommendedMode: "voice_keys",
      recommendedBlindVoice: true,
      ranges: {
        add: { minA: 35, maxA: 450, minB: 35, maxB: 450 },
        sub: { minA: 50, maxA: 450, minB: 35, maxB: 400, allowNegative: false },
        mul: { minA: 12, maxA: 49, minB: 4, maxB: 19 },
        div: { minDivisor: 4, maxDivisor: 19, minQuotient: 12, maxQuotient: 45 },
      },
    },
  },
];

export function getTargetedDrillMeta(
  id: TargetedDrillId | null | undefined,
): TargetedDrillMeta | null {
  if (!id || id === "mistake_replay" || id === "pattern_focus") return null;
  return TARGETED_DRILLS.find((d) => d.id === id) ?? null;
}

export function canConfigProduceNegative(config: DrillConfig): boolean {
  if (
    config.targetedDrillId === "prob_dice_coins" ||
    config.targetedDrillId === "prob_cards_urns" ||
    config.targetedDrillId === "prob_cond_bayes"
  ) {
    return false;
  }
  if (config.ranges.sub.allowNegative) return true;
  if (
    config.targetedDrillId === "sign_flip" ||
    config.targetedDrillId === "ot_optiver_80" ||
    config.targetedDrillId === "ot_optiver_20" ||
    config.targetedDrillId === "ot_flow_75" ||
    config.targetedDrillId === "ot_akuna_mixed" ||
    config.targetedDrillId === "quant_decimals_fracs" ||
    config.targetedDrillId === "quant_missing_compare" ||
    config.targetedDrillId === "quant_sequences" ||
    config.targetedDrillId === "quant_chained_audio" ||
    config.targetedDrillId === "quant_options_desk" ||
    config.targetedDrillId === "prob_quick_mix" ||
    config.targetedDrillId === "ev_payoffs_linearity" ||
    config.targetedDrillId === "ev_stopping_reroll" ||
    config.targetedDrillId === "prob_odds_vig" ||
    config.targetedDrillId === "prob_interview_gauntlet"
  ) {
    return true;
  }
  if (
    config.targetPatternTag?.includes("negative") ||
    config.targetPatternTag?.startsWith("ev_")
  ) {
    return true;
  }
  if (config.seededProblems?.some((seed) => computeExpectedAnswer(seed.op, seed.a, seed.b) < 0)) {
    return true;
  }
  if (config.seededSpacedCards?.some((c) => c.answer < 0)) {
    return true;
  }
  return false;
}

export function formatPresetLabel(preset: string): string {
  if (preset in DRILL_PRESETS) {
    return DRILL_PRESETS[preset as Exclude<PresetId, "custom" | "targeted">].name;
  }
  if (preset === "custom") return "Custom Drill";
  if (preset === "targeted") return "Targeted Drill";
  if (preset.startsWith("targeted_")) {
    const id = preset.slice("targeted_".length) as TargetedDrillId;
    const extendedLabels: Partial<Record<TargetedDrillId, string>> = {
      mistake_replay: "Mistake & Slow-Solve Replay",
      pattern_focus: "Weak-Pattern Focus",
      ot_optiver_80: "Optiver 80-in-8 OT",
      ot_optiver_20: "Optiver 20Q Mini OT",
      ot_flow_75: "Flow Traders 75-in-10 OT",
      ot_akuna_mixed: "Akuna / IMC Mixed OT",
      quant_decimals_fracs: "Decimals, Fractions & % / bps",
      quant_missing_compare: "Missing-Operand & Comparisons",
      quant_sequences: "Number Sequences",
      quant_estimation_ev: "Estimation, Roots & Quick EV",
      quant_chained_audio: "Chained Running-Total",
      quant_options_desk: "Options & Desk Quick Math",
      prob_quick_mix: "Quick Prob & EV Sprint",
      prob_dice_coins: "Dice, Coins & At-Least-One",
      prob_cards_urns: "Cards, Urns & Sampling",
      prob_cond_bayes: "Conditional & Fast Bayes",
      ev_payoffs_linearity: "Quick EV & Linearity",
      ev_stopping_reroll: "Reroll, Stopping & Kelly",
      prob_odds_vig: "Odds, Implied Prob & Edge",
      prob_interview_gauntlet: "Prob & EV Interview Gauntlet",
      spaced_review: "Spaced Review (SM-2)",
    };
    if (extendedLabels[id]) return extendedLabels[id] as string;
    const meta = getTargetedDrillMeta(id);
    if (meta) return meta.name;
  }
  return preset.replace(/_/g, " ");
}

export function formatPatternLabel(patternTag: string): string {
  const staticLabels: Record<string, string> = {
    "3d+3d_carry": "3d+3d Carry",
    "3d+2d_carry": "3d+2d Carry",
    "2d+2d_carry": "2d+2d Carry",
    "3d+3d_clean": "3d+3d Clean",
    "3d_borrow": "3d Borrow",
    "2d_borrow": "2d Borrow",
    "3d-3d_negative": "3d−3d Negative",
    "2d-2d_negative": "2d−2d Negative",
    square_2d: "2-Digit Squares",
    square_3d: "3-Digit Squares",
    diff_of_squares: "m² − d² Pairs",
    mul_by_11: "×11 Sandwich",
    mul_by_25: "×25 Quarter-Shift",
    "2d×2d": "2d × 2d Core",
    "2d×1d": "2d × 1d Speed",
    exact_div_2d: "2-Digit Exact Div",
    exact_div_1d: "1-Digit Exact Div",
    decimal_mul: "Decimal Multiplication",
    decimal_div: "Decimal Division",
    fraction_ops: "Fraction Arithmetic",
    pct_bps: "Percentages & bps",
    missing_operand: "Missing-Operand Solve",
    fast_compare: "Fast Comparison",
    seq_2nd_diff: "2nd-Order Sequence",
    seq_3rd_diff: "3rd-Order Sequence",
    seq_interleaved: "Interleaved Sequence",
    seq_geom_shift: "Geometric + Shift Sequence",
    seq_squares_cubes: "Power Offset Sequence",
    seq_alt_ops: "Alternating-Op Sequence",
    estimate_prod_ratio: "Fermi Estimation (±3%/5%)",
    roots_powers_logs: "Powers, Roots & Logs",
    quick_ev_odds: "Quick EV & Odds",
    chained_running: "Chained Running Total",
    options_pcp: "Put-Call Parity",
    options_straddle: "ATM Straddle Approx",
    options_delta_gamma: "Delta / Gamma P&L",
    options_vig_prob: "Implied Prob & Vig",
    prob_dice_sum: "2-Dice Sum & Max",
    prob_coin_atleast: "Coins & At-Least-One",
    prob_urn_sampling: "Urns & Sampling",
    prob_cards_draw: "52-Card Deck Draws",
    prob_cond_space: "Conditional Sample Space",
    prob_bayes_update: "Fast Bayes Update",
    ev_weighted_payoff: "Asymmetric Payoff EV",
    ev_linearity: "Linearity & Indicators",
    ev_reroll_stop: "Reroll & Waiting Time",
    ev_kelly_breakeven: "Kelly & Break-Even",
    prob_odds_convert: "Odds ↔ Implied Prob",
    ev_vig_edge: "No-Vig Fair & Trade Edge",
  };
  if (staticLabels[patternTag]) return staticLabels[patternTag];
  return patternTag.replace(/_/g, " ");
}

export function buildTargetedDrillConfig(
  drillId: ClassicTargetedDrillId,
  prevConfig: DrillConfig,
): DrillConfig {
  const meta = getTargetedDrillMeta(drillId);
  if (!meta) return prevConfig;
  const cloned = structuredClone(meta.config);
  const { recommendedMode, recommendedBlindVoice, ...baseConfig } = cloned;

  let nextMode = prevConfig.mode;
  if (recommendedMode) {
    nextMode = prevConfig.mode === "voice_handsfree" ? "voice_handsfree" : recommendedMode;
  }

  return {
    ...baseConfig,
    mode: nextMode,
    blindVoiceMode:
      recommendedBlindVoice !== undefined ? recommendedBlindVoice : prevConfig.blindVoiceMode,
    speechRate: prevConfig.speechRate,
    targetedDrillId: drillId,
    targetedDrillLabel: meta.name,
    targetPatternTag: null,
    seededProblems: undefined,
  };
}

export function buildMistakeReplayConfig(
  issues: Array<Pick<AttemptRecord, "op" | "a" | "b">>,
  prevConfig: DrillConfig,
): DrillConfig {
  const seen = new Set<string>();
  const uniqueIssues: TargetedProblemSeed[] = [];
  for (const item of issues) {
    const key = `${item.op}:${item.a}:${item.b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueIssues.push({ op: item.op, a: item.a, b: item.b });
    if (uniqueIssues.length >= 10) break;
  }

  const seededProblems: TargetedProblemSeed[] = [];
  for (const seed of uniqueIssues) {
    seededProblems.push(seed);
    const sibling = generateSimilarProblem(seed.op, seed.a, seed.b);
    seededProblems.push({ op: sibling.op, a: sibling.a, b: sibling.b });
    if (seededProblems.length >= 20) break;
  }

  const opsSet = new Set<Operation>(seededProblems.map((s) => s.op));
  const operations: Operation[] =
    opsSet.size > 0 ? Array.from(opsSet) : ["add", "sub", "mul", "div"];
  const hasNegative = seededProblems.some(
    (s) => computeExpectedAnswer(s.op, s.a, s.b) < 0,
  );

  const base = structuredClone(DRILL_PRESETS.weakness_drill.config);
  return {
    ...base,
    preset: "targeted",
    format: "fixed",
    submissionMode: "enter",
    questionCount: Math.max(1, seededProblems.length),
    operations,
    ranges: {
      ...base.ranges,
      sub: {
        ...base.ranges.sub,
        allowNegative: hasNegative || prevConfig.ranges.sub.allowNegative,
      },
    },
    mode: prevConfig.mode,
    blindVoiceMode: prevConfig.blindVoiceMode,
    speechRate: prevConfig.speechRate,
    targetMs: prevConfig.targetMs,
    targetedDrillId: "mistake_replay",
    targetedDrillLabel: "Mistake & Slow-Solve Replay",
    targetPatternTag: null,
    seededProblems,
  };
}

export function buildPatternFocusConfig(
  patternTag: string,
  op: Operation,
  prevConfig: DrillConfig,
): DrillConfig {
  const base = structuredClone(DRILL_PRESETS.desk_pro.config);
  const isProbOrEv = patternTag.startsWith("prob_") || patternTag.startsWith("ev_");
  const allowNegative =
    patternTag.includes("negative") || patternTag.startsWith("ev_");
  return {
    ...base,
    preset: "targeted",
    format: "fixed",
    submissionMode: "enter",
    questionCount: 15,
    operations: isProbOrEv ? ["add", "sub", "mul", "div"] : [op],
    ranges: {
      ...base.ranges,
      sub: {
        ...base.ranges.sub,
        allowNegative,
      },
    },
    mode: prevConfig.mode,
    blindVoiceMode: prevConfig.blindVoiceMode,
    speechRate: prevConfig.speechRate,
    targetMs: isProbOrEv ? 8000 : prevConfig.targetMs,
    targetedDrillId: "pattern_focus",
    targetedDrillLabel: `Pattern · ${formatPatternLabel(patternTag)}`,
    targetPatternTag: patternTag,
    seededProblems: undefined,
  };
}

export function createDefaultDrillConfig(): DrillConfig {
  return {
    ...structuredClone(DRILL_PRESETS.desk_pro.config),
    mode: "visual",
    blindVoiceMode: true,
    speechRate: 1.25,
  };
}

function randomInt(min: number, max: number): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

function pickWeightedOperation(
  operations: Operation[],
  weights?: Partial<Record<Operation, number>>,
): Operation {
  const active =
    operations.length > 0 ? operations : (["add", "sub", "mul", "div"] as Operation[]);
  if (!weights) {
    return active[Math.floor(Math.random() * active.length)];
  }
  const entries = active.map((op) => ({ op, weight: Math.max(0.1, weights[op] ?? 1) }));
  const total = entries.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * total;
  for (const item of entries) {
    r -= item.weight;
    if (r <= 0) return item.op;
  }
  return entries[entries.length - 1].op;
}

export function classifyPatternTag(op: Operation, a: number, b: number): string {
  const absA = Math.abs(a);
  const absB = Math.abs(b);
  const digitsA = String(absA).length;
  const digitsB = String(absB).length;

  if (op === "add") {
    const onesCarry = (absA % 10) + (absB % 10) >= 10;
    const tensCarry =
      Math.floor((absA % 100) / 10) +
        Math.floor((absB % 100) / 10) +
        (onesCarry ? 1 : 0) >=
      10;
    const prefix = `${Math.max(digitsA, digitsB)}d+${Math.min(digitsA, digitsB)}d`;
    return onesCarry || tensCarry ? `${prefix}_carry` : `${prefix}_clean`;
  }

  if (op === "sub") {
    if (a < b) return `${digitsA}d-${digitsB}d_negative`;
    const borrow =
      a % 10 < b % 10 || Math.floor((a % 100) / 10) < Math.floor((b % 100) / 10);
    return borrow ? `${Math.max(digitsA, digitsB)}d_borrow` : `${Math.max(digitsA, digitsB)}d_clean`;
  }

  if (op === "mul") {
    if (absA === absB) return `square_${digitsA}d`;
    if (absB === 11 || absA === 11) return "mul_by_11";
    if (absB === 25 || absA === 25) return "mul_by_25";
    if (
      (absA + absB) % 2 === 0 &&
      Math.abs(absA - absB) >= 2 &&
      Math.abs(absA - absB) <= 10 &&
      ((absA + absB) / 2) % 5 === 0
    ) {
      return "diff_of_squares";
    }
    if (absB % 5 === 0 || absA % 5 === 0) return `${digitsA}d×${digitsB}d_mult5`;
    return `${Math.max(digitsA, digitsB)}d×${Math.min(digitsA, digitsB)}d`;
  }

  return `exact_div_${digitsB}d`;
}

export function formatProblemDisplay(op: Operation, a: number, b: number): string {
  return `${a} ${OP_SYMBOL[op]} ${b}`;
}

export function formatProblemSpoken(op: Operation, a: number, b: number): string {
  switch (op) {
    case "add":
      return `${a} plus ${b}`;
    case "sub":
      return `${a} minus ${b}`;
    case "mul":
      return `${a} times ${b}`;
    case "div":
      return `${a} divided by ${b}`;
  }
}

function buildProblem(op: Operation, a: number, b: number, idSuffix?: string): MathProblem {
  const answer = computeExpectedAnswer(op, a, b);
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}${idSuffix ?? ""}`,
    op,
    a,
    b,
    answer,
    displayText: formatProblemDisplay(op, a, b),
    spokenText: formatProblemSpoken(op, a, b),
    patternTag: classifyPatternTag(op, a, b),
  };
}

function generatePatternTargetedPair(
  patternTag: string,
  fallbackOp: Operation,
): { op: Operation; a: number; b: number } | null {
  if (patternTag === "3d+3d_carry" || patternTag === "2d+2d_carry" || patternTag === "3d+2d_carry") {
    const is2d = patternTag.startsWith("2d+2d");
    const minA = is2d ? 18 : 115;
    const maxA = is2d ? 96 : 599;
    const minB = patternTag === "3d+2d_carry" ? 18 : minA;
    const maxB = patternTag === "3d+2d_carry" ? 96 : maxA;
    for (let i = 0; i < 30; i += 1) {
      const a = randomInt(minA, maxA);
      const b = randomInt(minB, maxB);
      if (classifyPatternTag("add", a, b).endsWith("_carry")) {
        return { op: "add", a, b };
      }
    }
    return { op: "add", a: is2d ? 68 : 278, b: is2d ? 47 : 367 };
  }

  if (patternTag === "3d_borrow" || patternTag === "2d_borrow") {
    const is2d = patternTag === "2d_borrow";
    for (let i = 0; i < 30; i += 1) {
      const a = randomInt(is2d ? 31 : 210, is2d ? 98 : 899);
      const b = randomInt(is2d ? 14 : 115, a - 7);
      if (classifyPatternTag("sub", a, b).endsWith("_borrow")) {
        return { op: "sub", a, b };
      }
    }
    return { op: "sub", a: is2d ? 72 : 504, b: is2d ? 38 : 268 };
  }

  if (patternTag === "3d-3d_negative" || patternTag === "2d-2d_negative") {
    const is2d = patternTag.startsWith("2d");
    const lo = is2d ? 14 : 115;
    const hi = is2d ? 96 : 680;
    const small = randomInt(lo, hi - 15);
    const large = randomInt(small + 8, hi);
    return { op: "sub", a: small, b: large };
  }

  if (patternTag === "square_2d" || patternTag === "square_3d") {
    const n = patternTag === "square_3d" ? randomInt(101, 149) : randomInt(13, 98);
    return { op: "mul", a: n, b: n };
  }

  if (patternTag === "diff_of_squares") {
    const mids = [15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 75, 80, 90];
    const mid = mids[randomInt(0, mids.length - 1)];
    const d = randomInt(1, 5);
    const left = mid - d;
    const right = mid + d;
    return Math.random() < 0.5 ? { op: "mul", a: left, b: right } : { op: "mul", a: right, b: left };
  }

  if (patternTag === "mul_by_11") {
    const other = randomInt(14, 98);
    return Math.random() < 0.5 ? { op: "mul", a: other, b: 11 } : { op: "mul", a: 11, b: other };
  }

  if (patternTag === "mul_by_25") {
    const other = randomInt(3, 24) * 4;
    return Math.random() < 0.5 ? { op: "mul", a: other, b: 25 } : { op: "mul", a: 25, b: other };
  }

  if (patternTag === "2d×2d") {
    let a = randomInt(13, 89);
    let b = randomInt(13, 89);
    if (a % 10 === 0) a += 3;
    if (b % 10 === 0) b += 4;
    if (a === b) b += 2;
    return { op: "mul", a, b };
  }

  if (patternTag === "2d×1d") {
    let a = randomInt(13, 98);
    if (a % 10 === 0) a += 3;
    const b = [3, 4, 6, 7, 8, 9][randomInt(0, 5)];
    return Math.random() < 0.25 ? { op: "mul", a: b, b: a } : { op: "mul", a, b };
  }

  if (patternTag === "exact_div_2d" || patternTag === "exact_div_1d") {
    const is1d = patternTag === "exact_div_1d";
    const divisor = is1d ? randomInt(3, 9) : randomInt(12, 39);
    const quotient = randomInt(12, 89);
    return { op: "div", a: divisor * quotient, b: divisor };
  }

  void fallbackOp;
  return null;
}

function generateTargetedPair(
  config: DrillConfig,
  seedIndex?: number,
): { op: Operation; a: number; b: number } | null {
  const drillId = config.targetedDrillId;
  if (!drillId) return null;

  if (drillId === "mistake_replay") {
    const seeds = config.seededProblems ?? [];
    if (seeds.length > 0) {
      if (seedIndex !== undefined && seedIndex >= 0 && seedIndex < seeds.length) {
        return seeds[seedIndex];
      }
      const pick = seeds[randomInt(0, seeds.length - 1)];
      const sim = generateSimilarProblem(pick.op, pick.a, pick.b);
      return { op: sim.op, a: sim.a, b: sim.b };
    }
    return null;
  }

  if (drillId === "pattern_focus" && config.targetPatternTag) {
    return generatePatternTargetedPair(
      config.targetPatternTag,
      config.operations[0] ?? "mul",
    );
  }

  if (drillId === "carry_borrow") {
    if (Math.random() < 0.5) {
      for (let i = 0; i < 30; i += 1) {
        const a = randomInt(115, 599);
        const b = randomInt(115, 599);
        const onesCarry = (a % 10) + (b % 10) >= 10;
        const tensCarry =
          Math.floor((a % 100) / 10) + Math.floor((b % 100) / 10) + (onesCarry ? 1 : 0) >= 10;
        if (onesCarry || tensCarry) {
          return { op: "add", a, b };
        }
      }
      return { op: "add", a: 478, b: 367 };
    }
    for (let i = 0; i < 30; i += 1) {
      const a = randomInt(210, 899);
      const b = randomInt(115, Math.min(689, a - 12));
      const onesBorrow = a % 10 < b % 10;
      const tensBorrow = Math.floor((a % 100) / 10) < Math.floor((b % 100) / 10);
      if (onesBorrow || tensBorrow) {
        return { op: "sub", a, b };
      }
    }
    return { op: "sub", a: 704, b: 368 };
  }

  if (drillId === "mul_2x1_speed") {
    let a = randomInt(13, 99);
    if (a % 10 === 0) a += randomInt(1, 9);
    const singlePool = [3, 4, 6, 7, 8, 9, 7, 8, 9, 5];
    const b = singlePool[randomInt(0, singlePool.length - 1)];
    return Math.random() < 0.3 ? { op: "mul", a: b, b: a } : { op: "mul", a, b };
  }

  if (drillId === "mul_2x2") {
    const pickNonTrivial = (exclude?: number) => {
      for (let i = 0; i < 30; i += 1) {
        const n = randomInt(13, 89);
        if (n % 10 !== 0 && n !== 11 && n !== exclude) return n;
      }
      return exclude === 56 ? 23 : 56;
    };
    const a = pickNonTrivial();
    const b = pickNonTrivial(a);
    return { op: "mul", a, b };
  }

  if (drillId === "squares_diff") {
    if (Math.random() < 0.5) {
      let n = randomInt(13, 99);
      if (n % 10 === 0) n += randomInt(1, 9);
      return { op: "mul", a: n, b: n };
    }
    const mids = [15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 75, 80, 90];
    const mid = mids[randomInt(0, mids.length - 1)];
    const d = randomInt(1, Math.min(5, mid - 11));
    const left = mid - d;
    const right = mid + d;
    return Math.random() < 0.5 ? { op: "mul", a: left, b: right } : { op: "mul", a: right, b: left };
  }

  if (drillId === "shortcut_anchors") {
    const bucket = randomInt(0, 2);
    if (bucket === 0) {
      const other = Math.random() < 0.7 ? randomInt(14, 98) : randomInt(112, 389);
      return Math.random() < 0.5 ? { op: "mul", a: other, b: 11 } : { op: "mul", a: 11, b: other };
    }
    if (bucket === 1) {
      if (Math.random() < 0.55) {
        const other = randomInt(3, 24) * 4;
        return Math.random() < 0.5 ? { op: "mul", a: other, b: 25 } : { op: "mul", a: 25, b: other };
      }
      let even = randomInt(7, 44) * 2;
      if (even % 10 === 0) even += 2;
      const mult5 = Math.random() < 0.5 ? 5 : 15;
      return Math.random() < 0.5 ? { op: "mul", a: even, b: mult5 } : { op: "mul", a: mult5, b: even };
    }
    const anchors = [19, 21, 29, 31, 39, 41, 49, 51, 59, 61, 69, 71, 79, 81, 89, 91, 98, 99, 101, 102];
    const anchor = anchors[randomInt(0, anchors.length - 1)];
    let other = randomInt(13, 89);
    if (other % 10 === 0) other += 3;
    return Math.random() < 0.5 ? { op: "mul", a: other, b: anchor } : { op: "mul", a: anchor, b: other };
  }

  if (drillId === "exact_div_sprint") {
    let divisor = randomInt(12, 39);
    if (divisor === 20 || divisor === 30) divisor += 3;
    let quotient = randomInt(12, 89);
    if (quotient % 10 === 0) quotient += randomInt(1, 9);
    return { op: "div", a: divisor * quotient, b: divisor };
  }

  if (drillId === "sign_flip") {
    const gap = randomInt(12, 420);
    if (Math.random() < 0.7) {
      const a = randomInt(25, 680 - gap);
      return { op: "sub", a, b: a + gap };
    }
    const b = randomInt(25, 680 - gap);
    return { op: "sub", a: b + gap, b };
  }

  return null;
}

export function generateProblem(
  config: DrillConfig,
  excludeKey?: string,
  options?: { seedIndex?: number },
): MathProblem {
  if (
    config.targetedDrillId === "mistake_replay" &&
    config.seededProblems &&
    options?.seedIndex !== undefined &&
    options.seedIndex >= 0 &&
    options.seedIndex < config.seededProblems.length
  ) {
    const seed = config.seededProblems[options.seedIndex];
    return buildProblem(seed.op, seed.a, seed.b);
  }

  const maxTries = config.targetedDrillId === "pattern_focus" ? 40 : 12;
  let attempt = 0;
  while (attempt < maxTries) {
    attempt += 1;

    const targetedPair = generateTargetedPair(config, options?.seedIndex);
    if (targetedPair) {
      const key = `${targetedPair.op}:${targetedPair.a}:${targetedPair.b}`;
      if (key === excludeKey && attempt < maxTries - 2) continue;
      return buildProblem(targetedPair.op, targetedPair.a, targetedPair.b);
    }

    const op = pickWeightedOperation(config.operations, config.operationWeights);
    let a = 0;
    let b = 0;

    if (op === "add") {
      a = randomInt(config.ranges.add.minA, config.ranges.add.maxA);
      b = randomInt(config.ranges.add.minB, config.ranges.add.maxB);
    } else if (op === "sub") {
      const rawA = randomInt(config.ranges.sub.minA, config.ranges.sub.maxA);
      const rawB = randomInt(config.ranges.sub.minB, config.ranges.sub.maxB);
      if (config.ranges.sub.allowNegative) {
        a = rawA;
        b = rawB;
        if (a === b) a += randomInt(3, 27);
      } else {
        a = Math.max(rawA, rawB);
        b = Math.min(rawA, rawB);
        if (a === b) a += randomInt(3, 27);
      }
    } else if (op === "mul") {
      a = randomInt(config.ranges.mul.minA, config.ranges.mul.maxA);
      b = randomInt(config.ranges.mul.minB, config.ranges.mul.maxB);
      if (Math.random() < 0.5) {
        [a, b] = [b, a];
      }
    } else {
      const divisor = Math.max(
        2,
        randomInt(config.ranges.div.minDivisor, config.ranges.div.maxDivisor),
      );
      const quotient = Math.max(
        2,
        randomInt(config.ranges.div.minQuotient, config.ranges.div.maxQuotient),
      );
      a = divisor * quotient;
      b = divisor;
    }

    if (
      config.targetedDrillId === "pattern_focus" &&
      config.targetPatternTag &&
      attempt < maxTries - 2 &&
      classifyPatternTag(op, a, b) !== config.targetPatternTag
    ) {
      continue;
    }

    const key = `${op}:${a}:${b}`;
    if (key === excludeKey && attempt < maxTries - 2) continue;

    return buildProblem(op, a, b);
  }

  return buildProblem("add", 154, 353, "-fb");
}

export function generateSimilarProblem(
  op: Operation,
  a: number,
  b: number,
): MathProblem {
  const jitter = (n: number, minVal: number) => {
    const spread = Math.max(3, Math.round(n * 0.25));
    return Math.max(minVal, n + randomInt(-spread, spread));
  };

  let newA = a;
  let newB = b;
  let answer = 0;

  if (op === "add") {
    newA = jitter(a, 10);
    newB = jitter(b, 10);
    answer = newA + newB;
  } else if (op === "sub") {
    newA = jitter(a, 10);
    newB = jitter(b, 10);
    if (a >= b && newA <= newB) {
      newA = newB + randomInt(12, 95);
    } else if (a < b && newA >= newB) {
      newB = newA + randomInt(12, 95);
    }
    answer = newA - newB;
  } else if (op === "mul") {
    newA = jitter(a, 3);
    newB = jitter(b, 3);
    answer = newA * newB;
  } else {
    const origQ = Math.max(2, Math.round(a / Math.max(1, b)));
    newB = Math.max(2, jitter(b, 3));
    const q = Math.max(2, jitter(origQ, 3));
    newA = newB * q;
    answer = q;
  }

  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    op,
    a: newA,
    b: newB,
    answer,
    displayText: formatProblemDisplay(op, newA, newB),
    spokenText: formatProblemSpoken(op, newA, newB),
    patternTag: classifyPatternTag(op, newA, newB),
  };
}

export function computeExpectedAnswer(op: Operation, a: number, b: number): number {
  switch (op) {
    case "add":
      return a + b;
    case "sub":
      return a - b;
    case "mul":
      return a * b;
    case "div":
      return b === 0 ? 0 : Math.trunc(a / b);
  }
}

function sameMultisetDigits(x: number, y: number): boolean {
  const sx = String(Math.abs(x)).split("").sort().join("");
  const sy = String(Math.abs(y)).split("").sort().join("");
  return sx.length >= 2 && sx === sy && x !== y;
}

export function classifyAttemptError(params: {
  status: AttemptStatus;
  correctAnswer: number;
  userAnswer: number | null;
  reactionMs: number;
  targetMs: number;
  answerKind?: AnswerKind;
}): ErrorCategory {
  const { status, correctAnswer, userAnswer, reactionMs, targetMs, answerKind } = params;
  if (status === "skipped") return "skipped";
  if (status === "timeout") return "timeout";
  if (status === "correct") {
    return reactionMs > targetMs ? "slow_solve" : "none";
  }
  if (userAnswer === null || Number.isNaN(userAnswer)) return "early_typo";
  if (userAnswer === -correctAnswer && correctAnswer !== 0) return "sign_error";

  if (answerKind === "probability") {
    if (Math.abs(userAnswer - (1 - correctAnswer)) <= 0.002) {
      return "complement_error";
    }
    if (userAnswer < 0 || userAnswer > 1) {
      return "magnitude_error";
    }
    return "prob_formula_error";
  }

  if (answerKind === "fraction" && !Number.isInteger(correctAnswer)) {
    if (
      correctAnswer > 0 &&
      correctAnswer < 1 &&
      Math.abs(userAnswer - (1 - correctAnswer)) <= 0.002
    ) {
      return "complement_error";
    }
    if (correctAnswer > 0 && correctAnswer < 1 && (userAnswer < 0 || userAnswer > 1)) {
      return "magnitude_error";
    }
    if (
      correctAnswer !== 0 &&
      userAnswer !== 0 &&
      (Math.abs(userAnswer / correctAnswer) > 2 ||
        Math.abs(correctAnswer / userAnswer) > 2)
    ) {
      return "magnitude_error";
    }
    return "prob_formula_error";
  }

  const diff = Math.abs(userAnswer - correctAnswer);
  if (diff === 10 || diff === 100 || diff === 1000 || diff === 20 || diff === 200) {
    return "off_by_10_power";
  }
  if (diff <= 3) return "off_by_unit";
  if (sameMultisetDigits(userAnswer, correctAnswer)) return "digit_transposition";
  if (String(Math.abs(userAnswer)).length < String(Math.abs(correctAnswer)).length) {
    return "early_typo";
  }
  return "magnitude_error";
}

export function analyzeProblemTrick(
  op: Operation,
  a: number,
  b: number,
  answer: number,
): TrickAnalysis {
  if (op === "add") {
    const big = Math.max(a, b);
    const small = Math.min(a, b);
    const roundTop = Math.ceil(small / 10) * 10;
    const comp = roundTop - small;
    if (comp > 0 && comp <= 3 && small >= 18) {
      const roundedStep = big + roundTop;
      return {
        strategyName: "Round & Compensate",
        steps: [
          `Notice ${small} is just ${comp} below ${roundTop}.`,
          `Add left-to-right: ${big} + ${roundTop} = ${roundedStep}.`,
          `Compensate by subtracting ${comp}: ${roundedStep} − ${comp} = ${answer}.`,
        ],
        shortcutTip:
          "Round operands ending in 7–9 up to the next ten/hundred, then subtract the small difference.",
        summary: `${big} + ${roundTop} − ${comp} = ${answer}`,
      };
    }

    const hundreds = Math.floor(small / 100) * 100;
    const tens = Math.floor((small % 100) / 10) * 10;
    const ones = small % 10;
    const steps: string[] = [];
    let acc = big;
    if (hundreds > 0) {
      steps.push(`Add hundreds first: ${acc} + ${hundreds} = ${acc + hundreds}`);
      acc += hundreds;
    }
    if (tens > 0) {
      steps.push(`Add tens next: ${acc} + ${tens} = ${acc + tens}`);
      acc += tens;
    }
    if (ones > 0 || steps.length === 0) {
      steps.push(`Finish with units: ${acc} + ${ones} = ${acc + ones}`);
    }
    if (a >= 100 && b >= 100) {
      const head = Math.floor(a / 10) * 10 + Math.floor(b / 10) * 10;
      const tail = (a % 10) + (b % 10);
      steps.push(
        `Alternative (front-end chunking): ${Math.floor(a / 10) * 10} + ${Math.floor(b / 10) * 10} = ${head}, plus (${a % 10} + ${b % 10} = ${tail}) → ${answer}.`,
      );
    }
    return {
      strategyName: "Left-to-Right Running Sum",
      steps,
      shortcutTip:
        "Always accumulate left-to-right (hundreds → tens → units) so you state or type leading digits without backtracking.",
      summary: `Left-to-right chunking → ${answer}`,
    };
  }

  if (op === "sub") {
    if (a < b) {
      const posGap = b - a;
      const bHundreds = Math.floor(a / 100) * 100;
      const bTens = Math.floor((a % 100) / 10) * 10;
      const bOnes = a % 10;
      const step1 = b - bHundreds;
      const step2 = step1 - bTens;
      return {
        strategyName: "Sign Flip + Left-to-Right Gap",
        steps: [
          `Since ${a} < ${b}, compute −(${b} − ${a}) instead of borrowing into negatives.`,
          `Subtract left-to-right: ${b}${bHundreds ? ` − ${bHundreds} = ${step1}` : ""}${bTens ? `, − ${bTens} = ${step2}` : ""}, − ${bOnes} = ${posGap}.`,
          `Re-apply negative sign: −${posGap}.`,
        ],
        shortcutTip:
          "Never subtract larger-from-smaller in your head. Reverse operands, find the positive distance, and prepend minus.",
        summary: `−(${b} − ${a}) = ${answer}`,
      };
    }

    const roundB = Math.ceil(b / 10) * 10;
    const comp = roundB - b;
    if (comp > 0 && comp <= 3 && b >= 15) {
      const mid = a - roundB;
      return {
        strategyName: "Round Up & Add Back",
        steps: [
          `Round ${b} up by ${comp} to ${roundB}.`,
          `Subtract clean number: ${a} − ${roundB} = ${mid}.`,
          `Add back the ${comp} over-subtracted: ${mid} + ${comp} = ${answer}.`,
        ],
        shortcutTip:
          "Eliminate borrowing by rounding the subtrahend up to the nearest 10/100 and adding back the cushion.",
        summary: `${a} − ${roundB} + ${comp} = ${answer}`,
      };
    }

    const hundreds = Math.floor(b / 100) * 100;
    const tens = Math.floor((b % 100) / 10) * 10;
    const ones = b % 10;
    const steps: string[] = [];
    let acc = a;
    if (hundreds > 0) {
      steps.push(`Subtract hundreds: ${acc} − ${hundreds} = ${acc - hundreds}`);
      acc -= hundreds;
    }
    if (tens > 0) {
      steps.push(`Subtract tens: ${acc} − ${tens} = ${acc - tens}`);
      acc -= tens;
    }
    if (ones > 0 || steps.length === 0) {
      steps.push(`Subtract units: ${acc} − ${ones} = ${acc - ones}`);
    }
    return {
      strategyName: "Sequential Left-to-Right Subtraction",
      steps,
      shortcutTip:
        "Peel off hundreds, then tens, then units; or count up from the smaller number to the next clean hundred.",
      summary: `${a} − ${b} step-down → ${answer}`,
    };
  }

  if (op === "mul") {
    if (a === b && a >= 11) {
      if (a % 10 === 5) {
        const k = Math.floor(a / 10);
        const head = k * (k + 1);
        return {
          strategyName: "Ends-in-5 Square Rule",
          steps: [
            `Take tens prefix ${k}: compute ${k} × ${k + 1} = ${head}.`,
            `Append 25 → ${answer}.`,
          ],
          shortcutTip:
            "For any number ending in 5, multiply the leading digit(s) k by (k+1) and append 25.",
          summary: `${k}×${k + 1} | 25 → ${answer}`,
        };
      }
      const round = Math.round(a / 10) * 10;
      const d = Math.abs(a - round);
      const partner = 2 * a - round;
      const base = round * partner;
      return {
        strategyName: "Square Anchor (n² = (n−d)(n+d) + d²)",
        steps: [
          `Shift ${a} by ±${d} to nearest ten ${round} and partner ${partner}.`,
          `Multiply clean pair: ${round} × ${partner} = ${base}.`,
          `Add d² (${d}² = ${d * d}): ${base} + ${d * d} = ${answer}.`,
        ],
        shortcutTip:
          "Never compute a 2-digit square by distribution — shift to the nearest multiple of 10 and add d².",
        summary: `${round}×${partner} + ${d * d} = ${answer}`,
      };
    }

    if ((a === 25 && b % 4 === 0) || (b === 25 && a % 4 === 0)) {
      const other = a === 25 ? b : a;
      const quarters = other / 4;
      return {
        strategyName: "Quarter & Shift (×25)",
        steps: [
          `Divide ${other} by 4: ${other} ÷ 4 = ${quarters}.`,
          `Shift two decimal places (×100): ${quarters} × 100 = ${answer}.`,
        ],
        shortcutTip:
          "Since 25 = 100 ÷ 4, divide the other factor by 4 and append two zeros (or 25/50/75 for remainders).",
        summary: `(${other} ÷ 4) × 100 = ${answer}`,
      };
    }

    if (a === 11 || b === 11) {
      const other = a === 11 ? b : a;
      if (other >= 10 && other <= 99) {
        const d1 = Math.floor(other / 10);
        const d2 = other % 10;
        const mid = d1 + d2;
        return {
          strategyName: "11× Sandwich Rule",
          steps: [
            `Split digits of ${other}: ${d1} and ${d2}.`,
            `Middle sum = ${d1} + ${d2} = ${mid}${mid >= 10 ? ` (carry 1 into ${d1} → ${d1 + 1})` : ""}.`,
            `Assemble digits → ${answer}.`,
          ],
          shortcutTip:
            "For any 2-digit × 11, sum the two digits and place between them (carrying 1 if sum ≥ 10).",
          summary: `${other} × 11 → ${answer}`,
        };
      }
    }

    if ((a + b) % 2 === 0 && Math.abs(a - b) <= 16 && a !== b) {
      const mid = (a + b) / 2;
      const diff = Math.abs(a - b) / 2;
      if (mid % 5 === 0 || mid <= 30) {
        return {
          strategyName: "Difference of Squares (m² − d²)",
          steps: [
            `Midpoint is ${mid}, distance is ${diff}: (${mid} − ${diff})(${mid} + ${diff}).`,
            `Square the midpoint: ${mid}² = ${mid * mid}.`,
            `Subtract ${diff}² (${diff * diff}): ${mid * mid} − ${diff * diff} = ${answer}.`,
          ],
          shortcutTip:
            "When two factors have the same parity and sit close together, use m² − d² (especially when m ends in 0 or 5).",
          summary: `${mid}² − ${diff}² = ${answer}`,
        };
      }
    }

    const roundA = Math.round(a / 10) * 10;
    const roundB = Math.round(b / 10) * 10;
    const deltaA = a - roundA;
    const deltaB = b - roundB;
    if ((Math.abs(deltaB) === 1 || Math.abs(deltaB) === 2) && b >= 18) {
      const base = a * roundB;
      const adj = a * Math.abs(deltaB);
      const sign = deltaB > 0 ? "+" : "−";
      return {
        strategyName: "Near-Multiple Anchor",
        steps: [
          `Anchor ${b} at ${roundB} (${b} = ${roundB} ${sign} ${Math.abs(deltaB)}).`,
          `Compute base: ${a} × ${roundB} = ${base}.`,
          `Adjust by ${Math.abs(deltaB)}×${a} (${adj}): ${base} ${sign} ${adj} = ${answer}.`,
        ],
        shortcutTip:
          "Multipliers ending in 8, 9, 1, or 2 are much faster via the nearest multiple of 10 plus/minus 1× or 2×.",
        summary: `${a}×${roundB} ${sign} ${adj} = ${answer}`,
      };
    }
    if ((Math.abs(deltaA) === 1 || Math.abs(deltaA) === 2) && a >= 18) {
      const base = b * roundA;
      const adj = b * Math.abs(deltaA);
      const sign = deltaA > 0 ? "+" : "−";
      return {
        strategyName: "Near-Multiple Anchor",
        steps: [
          `Anchor ${a} at ${roundA} (${a} = ${roundA} ${sign} ${Math.abs(deltaA)}).`,
          `Compute base: ${b} × ${roundA} = ${base}.`,
          `Adjust by ${Math.abs(deltaA)}×${b} (${adj}): ${base} ${sign} ${adj} = ${answer}.`,
        ],
        shortcutTip:
          "Always test whether either operand sits ±1 or ±2 away from a clean multiple of 10 or 100.",
        summary: `${b}×${roundA} ${sign} ${adj} = ${answer}`,
      };
    }

    if ((a % 2 === 0 && b % 5 === 0) || (b % 2 === 0 && a % 5 === 0)) {
      const even = a % 2 === 0 ? a : b;
      const five = a % 2 === 0 ? b : a;
      const halved = even / 2;
      const doubled = five * 2;
      return {
        strategyName: "Doubling & Halving",
        steps: [
          `Halve ${even} → ${halved}, and double ${five} → ${doubled}.`,
          `Multiply simpler pair: ${halved} × ${doubled} = ${answer}.`,
        ],
        shortcutTip:
          "Pairing an even number with a multiple of 5 creates an instant multiple of 10.",
        summary: `${halved} × ${doubled} = ${answer}`,
      };
    }

    const scoreSplit = (n: number) => (Math.floor(n / 10) % 10) + (n % 10);
    const [base, split] = scoreSplit(a) >= scoreSplit(b) ? [a, b] : [b, a];
    const tens = Math.floor(split / 10) * 10;
    const ones = split % 10;
    const part1 = base * tens;
    const part2 = base * ones;
    return {
      strategyName: "Distributive Left-to-Right Split",
      steps: [
        `Keep ${base} intact and split ${split} = ${tens} + ${ones}.`,
        `Major leg: ${base} × ${tens} = ${part1}.`,
        `Minor leg: ${base} × ${ones} = ${part2}.`,
        `Sum left-to-right: ${part1} + ${part2} = ${answer}.`,
      ],
      shortcutTip:
        "Never multiply right-to-left like paper arithmetic. Hold the larger partial product in working memory and add the units leg.",
      summary: `(${base}×${tens}) + (${base}×${ones}) = ${part1} + ${part2} = ${answer}`,
    };
  }

  const leadTens = Math.floor(answer / 10) * 10;
  const remUnits = answer % 10;
  if (leadTens > 0) {
    const chunk = b * leadTens;
    const remainder = a - chunk;
    return {
      strategyName: "Anchor Chunk + Remainder Peel",
      steps: [
        `Estimate leading tens: ${b} × ${leadTens} = ${chunk} (leaves ${a} − ${chunk} = ${remainder}).`,
        `Divide remainder: ${remainder} ÷ ${b} = ${remUnits}${[1, 3, 7, 9].includes(b % 10) ? ` (check units digit: ${b % 10} × ${remUnits} ends in ${(b * remUnits) % 10})` : ""}.`,
        `Combine quotient: ${leadTens} + ${remUnits} = ${answer}.`,
      ],
      shortcutTip:
        "Subtract the largest clean multiple of 10×divisor first, then use the units-digit signature on the remainder.",
      summary: `${b}×${leadTens} + ${b}×${remUnits} = ${a} → ${answer}`,
    };
  }

  return {
    strategyName: "Direct Factor Check",
    steps: [
      `Find k such that ${b} × k = ${a}.`,
      `Anchor ${b} × ${answer} = ${a}.`,
    ],
    shortcutTip:
      "Check benchmark multiples (5× and 10× divisor) to bracket single-digit or low-teen quotients immediately.",
    summary: `${b} × ${answer} = ${a}`,
  };
}

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  oh: 0,
  o: 0,
  one: 1,
  won: 1,
  two: 2,
  to: 2,
  too: 2,
  three: 3,
  four: 4,
  for: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  ate: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

export type VoiceParseResult =
  | { kind: "number"; value: number }
  | { kind: "command"; command: "skip" | "repeat" | "stop" }
  | { kind: "unknown" };

export function parseSpokenTranscript(transcript: string): VoiceParseResult {
  const cleaned = transcript
    .toLowerCase()
    .replace(/,/g, "")
    .replace(/-/g, " ")
    .trim();

  if (!cleaned) return { kind: "unknown" };

  if (/\b(skip|pass|next)\b/.test(cleaned)) {
    return { kind: "command", command: "skip" };
  }
  if (/\b(repeat|again|pardon)\b/.test(cleaned)) {
    return { kind: "command", command: "repeat" };
  }
  if (/\b(stop|pause|finish|end)\b/.test(cleaned)) {
    return { kind: "command", command: "stop" };
  }

  const negativeHint = /\b(negative|minus)\b/.test(cleaned);
  const directDigits = cleaned
    .replace(/\b(negative|minus|equals|is|answer)\b/g, "")
    .trim();
  if (/^-?\d+$/.test(directDigits)) {
    const val = Number.parseInt(directDigits, 10);
    return { kind: "number", value: negativeHint && val > 0 ? -val : val };
  }

  const tokens = cleaned
    .split(/\s+/)
    .filter((t) => t && !["and", "equals", "is", "answer", "the"].includes(t));

  let isNeg = false;
  const wordTokens: string[] = [];
  for (const t of tokens) {
    if (t === "negative" || t === "minus") {
      isNeg = true;
      continue;
    }
    if (/^\d+$/.test(t)) {
      const n = Number.parseInt(t, 10);
      if (wordTokens.length === 0 && tokens.filter((x) => /^\d+$/.test(x)).length === 1) {
        return { kind: "number", value: isNeg ? -n : n };
      }
    }
    wordTokens.push(t);
  }

  if (wordTokens.length === 0) return { kind: "unknown" };

  if (!wordTokens.includes("hundred") && !wordTokens.includes("thousand")) {
    const nums = wordTokens.map((t) =>
      /^\d+$/.test(t) ? Number.parseInt(t, 10) : NUMBER_WORDS[t],
    );
    if (nums.every((n) => n !== undefined)) {
      if (
        nums.length === 3 &&
        nums[0] >= 10 &&
        nums[0] <= 99 &&
        nums[1] >= 20 &&
        nums[1] % 10 === 0 &&
        nums[2] < 10
      ) {
        const val = nums[0] * 100 + nums[1] + nums[2];
        return { kind: "number", value: isNeg ? -val : val };
      }
      if (nums.length === 2 && nums[0] >= 10 && nums[0] <= 99 && nums[1] >= 10 && nums[1] <= 99) {
        const val = nums[0] * 100 + nums[1];
        return { kind: "number", value: isNeg ? -val : val };
      }
      if (nums.length === 3 && nums.every((n) => n >= 0 && n <= 9)) {
        const val = nums[0] * 100 + nums[1] * 10 + nums[2];
        return { kind: "number", value: isNeg ? -val : val };
      }
    }
  }

  let total = 0;
  let current = 0;
  let recognizedAny = false;

  for (const token of wordTokens) {
    if (/^\d+$/.test(token)) {
      current += Number.parseInt(token, 10);
      recognizedAny = true;
      continue;
    }
    const val = NUMBER_WORDS[token];
    if (val !== undefined) {
      current += val;
      recognizedAny = true;
    } else if (token === "hundred") {
      current = (current === 0 ? 1 : current) * 100;
      recognizedAny = true;
    } else if (token === "thousand") {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
      recognizedAny = true;
    } else if (token === "million") {
      total += (current === 0 ? 1 : current) * 1_000_000;
      current = 0;
      recognizedAny = true;
    }
  }

  if (!recognizedAny) return { kind: "unknown" };
  const result = total + current;
  return { kind: "number", value: isNeg ? -result : result };
}
