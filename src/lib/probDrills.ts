import {
  DRILL_PRESETS,
  type DrillConfig,
  type MathProblem,
  type ProbDifficulty,
  type ProbDrillId,
  type ProbTopicId,
  type ResponseFormat,
} from "./math";

export type ProbCategory = "all" | "probability" | "ev" | "mixed";

export interface ProbDrillMeta {
  id: ProbDrillId;
  name: string;
  subtitle: string;
  category: Exclude<ProbCategory, "all">;
  badge: string;
  example: string;
  focusCue: string;
  questionCount: number;
  durationSec: number;
  targetMs: number;
  defaultResponseFormat: ResponseFormat;
  isExam?: boolean;
  passTarget?: number;
}

export const PROB_TOPIC_LABELS: Record<ProbTopicId, string> = {
  dice_coins: "Dice, Coins & At-Least-One",
  cards_urns: "Cards, Urns & Sampling",
  cond_bayes: "Conditional & Fast Bayes",
  ev_payoffs: "Quick EV & Linearity",
  stopping_kelly: "Reroll, Stopping & Kelly",
  odds_edge: "Odds, Implied Prob & Edge",
};

export const PROB_DRILLS: ProbDrillMeta[] = [
  {
    id: "prob_quick_mix",
    name: "Quick Prob & EV Sprint",
    subtitle:
      "Flagship 50/50 rapid-fire mix across dice, urns, Bayes, asymmetric EV, stopping, and odds.",
    category: "mixed",
    badge: "15 Q · 8.0s · Mixed",
    example: "P(sum ≥ 10) · Die EV · Fair Odds",
    focusCue:
      "Classify the structure first (complement, symmetry, Bayes odds, or linearity) before computing numbers.",
    questionCount: 15,
    durationSec: 120,
    targetMs: 8000,
    defaultResponseFormat: "numeric",
  },
  {
    id: "prob_dice_coins",
    name: "Dice, Coins & At-Least-One",
    subtitle:
      "2-dice sums & maxes, complement shortcut (1 − P(none)), and binomial coin flips.",
    category: "probability",
    badge: "20 Q · 6.0s · Prob",
    example: "2 dice → P(sum ≥ 10) · 3 coins → P(≥1 H)",
    focusCue:
      "Use 1 − P(none) for 'at least one' and the triangle rule (6 − |s − 7|) for 2-dice sums out of 36.",
    questionCount: 20,
    durationSec: 120,
    targetMs: 6000,
    defaultResponseFormat: "numeric",
  },
  {
    id: "prob_cards_urns",
    name: "Cards, Urns & Sampling",
    subtitle:
      "With vs. without replacement, unordered pair symmetry (×2), and 52-card inclusion-exclusion.",
    category: "probability",
    badge: "20 Q · 7.5s · Prob",
    example: "4R 6B urn → P(1R, 1B) · P(Heart or Face)",
    focusCue:
      "Track denominator shrinkage (N then N−1) without replacement, and never drop the ×2 on unordered mixed pairs.",
    questionCount: 20,
    durationSec: 120,
    targetMs: 7500,
    defaultResponseFormat: "numeric",
  },
  {
    id: "prob_cond_bayes",
    name: "Conditional & Fast Bayes",
    subtitle:
      "Restricted sample spaces, double-headed coin updates, and odds-ratio Bayes conditioning.",
    category: "probability",
    badge: "15 Q · 10s · Bayes",
    example: "1 fair + 1 HH, 2H → P(HH) · Prior × LR",
    focusCue:
      "Work in likelihood counts or odds ratio (Prior × Likelihood Ratio) instead of writing out full Bayes denominators.",
    questionCount: 15,
    durationSec: 150,
    targetMs: 10000,
    defaultResponseFormat: "numeric",
  },
  {
    id: "ev_payoffs_linearity",
    name: "Quick EV & Linearity",
    subtitle:
      "Positive & negative asymmetric payoffs, entry-fee net EV, and indicator-variable linearity.",
    category: "ev",
    badge: "20 Q · 6.5s · EV",
    example: "Die +15 on {5,6}, −6 else · E[# Aces in 13]",
    focusCue:
      "For linearity, sum E[Xᵢ] regardless of dependence; for payoffs, weight net outcomes and divide once.",
    questionCount: 20,
    durationSec: 120,
    targetMs: 6500,
    defaultResponseFormat: "numeric",
  },
  {
    id: "ev_stopping_reroll",
    name: "Reroll, Stopping & Kelly",
    subtitle:
      "Optimal 1-reroll fair value, geometric waiting times (1/p), break-even prob, and Kelly sizing.",
    category: "ev",
    badge: "15 Q · 10s · Stopping",
    example: "1 die + 1 reroll → EV · 60% even-money → Kelly %",
    focusCue:
      "Keep only rolls above the unconditional reroll mean, use 1/p for waiting time, and (bp − q)/b for Kelly.",
    questionCount: 15,
    durationSec: 150,
    targetMs: 10000,
    defaultResponseFormat: "numeric",
  },
  {
    id: "prob_odds_vig",
    name: "Odds, Implied Prob & Edge",
    subtitle:
      "Decimal, American (+150/−200) & fractional odds, no-vig fair prob, and binary contract EV.",
    category: "ev",
    badge: "20 Q · 6.5s · Edge",
    example: "American −150 → Prob · 60¢/60¢ → Fair",
    focusCue:
      "Negative American: |A|/(|A|+100); Positive American: 100/(A+100); No-vig: pA/(pA+pB).",
    questionCount: 20,
    durationSec: 120,
    targetMs: 6500,
    defaultResponseFormat: "numeric",
  },
  {
    id: "prob_interview_gauntlet",
    name: "Prob & EV Interview Gauntlet",
    subtitle:
      "Graded 3-minute, 20-question quant screen (+1 / −0.5, pass cutoff 14) with adversarial MCQ traps.",
    category: "mixed",
    badge: "20 Q · 3m · +1/−0.5 · Pass 14",
    example: "Timed Bayes, rerolls, indicator EV & edge",
    focusCue:
      "Manage negative marking (+1 / −0.5): skip slow multi-step traps rather than guessing blindly.",
    questionCount: 20,
    durationSec: 180,
    targetMs: 9000,
    defaultResponseFormat: "mcq",
    isExam: true,
    passTarget: 14,
  },
];

export const PROB_DRILL_IDS: readonly ProbDrillId[] = PROB_DRILLS.map((d) => d.id);

const PROB_PATTERN_TO_TOPIC: Record<string, ProbTopicId> = {
  prob_dice_sum: "dice_coins",
  prob_coin_atleast: "dice_coins",
  prob_urn_sampling: "cards_urns",
  prob_cards_draw: "cards_urns",
  prob_cond_space: "cond_bayes",
  prob_bayes_update: "cond_bayes",
  ev_weighted_payoff: "ev_payoffs",
  ev_linearity: "ev_payoffs",
  ev_reroll_stop: "stopping_kelly",
  ev_kelly_breakeven: "stopping_kelly",
  prob_odds_convert: "odds_edge",
  ev_vig_edge: "odds_edge",
};

export function isProbDrillId(id: string | null | undefined): id is ProbDrillId {
  if (!id) return false;
  return PROB_DRILLS.some((d) => d.id === id);
}

export function getProbDrillMeta(
  id: string | null | undefined,
): ProbDrillMeta | null {
  if (!id) return null;
  return PROB_DRILLS.find((d) => d.id === id) ?? null;
}

export function isProbPatternTag(tag: string | null | undefined): boolean {
  if (!tag) return false;
  return tag in PROB_PATTERN_TO_TOPIC;
}

export function mapPatternTagToProbTopic(
  tag: string | null | undefined,
): ProbTopicId | null {
  if (!tag) return null;
  return PROB_PATTERN_TO_TOPIC[tag] ?? null;
}

export function buildProbDrillConfig(
  drillId: ProbDrillId,
  prev: DrillConfig,
  overrides?: {
    difficulty?: ProbDifficulty;
    responseFormat?: ResponseFormat;
    timedSprint?: boolean;
    strictHideAnswer?: boolean;
  },
): DrillConfig {
  const meta = getProbDrillMeta(drillId) ?? PROB_DRILLS[0];
  const base = structuredClone(DRILL_PRESETS.desk_pro.config);
  const difficulty = overrides?.difficulty ?? prev.probDifficulty ?? "desk";
  const speedScale =
    difficulty === "core" ? 1.2 : difficulty === "interview" ? 0.85 : 1.0;
  const targetMs = Math.round(meta.targetMs * speedScale);
  const isTimed = Boolean(meta.isExam || overrides?.timedSprint);
  const responseFormat = overrides?.responseFormat ?? meta.defaultResponseFormat;
  const strictHideAnswer = overrides?.strictHideAnswer ?? true;

  return {
    ...base,
    preset: "targeted",
    format: isTimed ? "timed" : "fixed",
    submissionMode: "enter",
    durationSec: meta.isExam ? meta.durationSec : 120,
    questionCount: meta.questionCount,
    targetMs,
    operations: ["add", "sub", "mul", "div"],
    ranges: {
      ...base.ranges,
      sub: {
        ...base.ranges.sub,
        allowNegative: true,
      },
    },
    mode: prev.mode === "voice_handsfree" ? "voice_keys" : prev.mode,
    blindVoiceMode: prev.blindVoiceMode,
    speechRate: prev.speechRate,
    targetedDrillId: meta.id,
    targetedDrillLabel: meta.name,
    targetPatternTag: null,
    seededProblems: undefined,
    seededSpacedCards: undefined,
    responseFormat,
    probDifficulty: difficulty,
    examRule: meta.isExam
      ? {
          correctPts: 1,
          wrongPts: -0.5,
          skipPts: 0,
          passTarget: meta.passTarget ?? 14,
          label: `+1 / −0.5 · Pass ${meta.passTarget ?? 14}`,
          strictHideAnswer,
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// Rational Arithmetic & RNG Helpers
// ---------------------------------------------------------------------------

export interface Frac {
  n: number;
  d: number;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

export function makeFrac(n: number, d = 1): Frac {
  if (d === 0) throw new Error("Fraction denominator cannot be 0");
  const sign = d < 0 ? -1 : 1;
  const sn = Math.round(n) * sign;
  const sd = Math.abs(Math.round(d));
  if (sn === 0) return { n: 0, d: 1 };
  const g = gcd(sn, sd);
  return { n: sn / g, d: sd / g };
}

function addFrac(a: Frac, b: Frac): Frac {
  return makeFrac(a.n * b.d + b.n * a.d, a.d * b.d);
}

function subFrac(a: Frac, b: Frac): Frac {
  return makeFrac(a.n * b.d - b.n * a.d, a.d * b.d);
}

function mulFrac(a: Frac, b: Frac): Frac {
  return makeFrac(a.n * b.n, a.d * b.d);
}

function divFrac(a: Frac, b: Frac): Frac {
  return makeFrac(a.n * b.d, a.d * b.n);
}

export function fracToNumber(f: Frac): number {
  return Number((f.n / f.d).toFixed(6));
}

export function formatFrac(f: Frac): string {
  return f.d === 1 ? String(f.n) : `${f.n}/${f.d}`;
}

function formatFracPct(f: Frac): string {
  return `${((f.n / f.d) * 100).toFixed(1).replace(/\.0$/, "")}%`;
}

function cleanNumStr(v: number, digits = 4): string {
  return String(Number(v.toFixed(digits)));
}

function randInt(rng: () => number, min: number, max: number): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  return Math.floor(rng() * (hi - lo + 1)) + lo;
}

function pickOne<T>(rng: () => number, arr: readonly T[]): T {
  return arr[randInt(rng, 0, arr.length - 1)];
}

function nCk(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let num = 1;
  let den = 1;
  const r = Math.min(k, n - k);
  for (let i = 1; i <= r; i += 1) {
    num *= n - r + i;
    den *= i;
  }
  return Math.round(num / den);
}

function makeProbId(rng: () => number, prefix: string): string {
  const token = Math.floor(rng() * 1e9)
    .toString(36)
    .padStart(5, "0");
  return `${Date.now().toString(36)}-${token}-${prefix}`;
}

function buildProbTraps(
  correctLabel: string,
  items: Array<{ frac?: Frac; label?: string; trapTag: string }>,
  opts?: { probabilityOnly?: boolean },
): Array<{ label: string; value: string; trapTag: string }> {
  const out: Array<{ label: string; value: string; trapTag: string }> = [];
  const seen = new Set<string>([correctLabel]);
  for (const item of items) {
    let lbl = item.label ?? "";
    if (!lbl && item.frac) {
      const val = item.frac.n / item.frac.d;
      if (opts?.probabilityOnly && (val <= 0 || val >= 1)) continue;
      lbl = formatFrac(item.frac);
    }
    if (!lbl || seen.has(lbl)) continue;
    seen.add(lbl);
    out.push({ label: lbl, value: lbl, trapTag: item.trapTag });
    if (out.length >= 4) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Family 1: Dice, Coins & At-Least-One
// ---------------------------------------------------------------------------

export function generateDiceCoinsProblem(
  difficulty: ProbDifficulty = "desk",
  rng: () => number = Math.random,
): MathProblem {
  const sub = randInt(rng, 0, 2);

  // 0: 2-dice sum threshold / exact sum
  if (sub === 0) {
    const mode = pickOne(rng, ["ge", "le", "eq"] as const);
    let threshold = 9;
    if (mode === "ge") {
      threshold = pickOne(
        rng,
        difficulty === "core" ? [9, 10, 11] : [7, 8, 9, 10, 11],
      );
    } else if (mode === "le") {
      threshold = pickOne(
        rng,
        difficulty === "core" ? [3, 4] : [3, 4, 5, 6],
      );
    } else {
      threshold = pickOne(rng, [4, 5, 6, 7, 8, 9, 10]);
    }

    let fav = 0;
    let strictAlt = 0;
    for (let d1 = 1; d1 <= 6; d1 += 1) {
      for (let d2 = 1; d2 <= 6; d2 += 1) {
        const s = d1 + d2;
        if (mode === "ge" && s >= threshold) fav += 1;
        if (mode === "ge" && s > threshold) strictAlt += 1;
        if (mode === "le" && s <= threshold) fav += 1;
        if (mode === "le" && s < threshold) strictAlt += 1;
        if (mode === "eq" && s === threshold) fav += 1;
      }
    }

    const ans = makeFrac(fav, 36);
    const comp = subFrac(makeFrac(1, 1), ans);
    const ansStr = formatFrac(ans);
    const sym = mode === "ge" ? `≥ ${threshold}` : mode === "le" ? `≤ ${threshold}` : `= ${threshold}`;
    const spokenCond =
      mode === "ge"
        ? `at least ${threshold}`
        : mode === "le"
          ? `at most ${threshold}`
          : `equal to ${threshold}`;

    const traps = buildProbTraps(
      ansStr,
      [
        strictAlt > 0 ? { frac: makeFrac(strictAlt, 36), trapTag: "boundary_off_by_one" } : { frac: makeFrac(Math.max(1, fav - 1), 36), trapTag: "off_by_one_outcome" },
        { frac: comp, trapTag: "complement_trap" },
        { frac: makeFrac(Math.min(35, fav + 1), 36), trapTag: "off_by_one_outcome" },
        { frac: makeFrac(Math.min(11, fav), 12), trapTag: "wrong_sample_space" },
      ],
      { probabilityOnly: true },
    );

    const stepDetail =
      mode === "eq"
        ? `Pairs summing to ${threshold}: ${fav} out of 36.`
        : mode === "ge"
          ? `Count diagonal sums ${threshold}..12 out of 36 = ${fav}/36.`
          : `Count diagonal sums 2..${threshold} out of 36 = ${fav}/36.`;

    return {
      id: makeProbId(rng, "dsum"),
      op: "div",
      a: fav,
      b: 36,
      answer: fracToNumber(ans),
      answerKind: "probability",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Dice Probability",
      promptContext: "Roll two fair 6-sided dice.",
      displayText: `P(sum ${sym}) = ?`,
      spokenText: `Roll two fair 6-sided dice. What is the probability the sum is ${spokenCond}?`,
      promptSubtitle: `Exact reduced fraction or decimal (${formatFracPct(ans)})`,
      patternTag: "prob_dice_sum",
      srKey: `prob_dice_sum:${mode}:${threshold}`,
      trapDistractors: traps,
      trickOverride: {
        strategyName: "36-Grid Diagonal Count",
        steps: [
          stepDetail,
          `Reduce ${fav}/36 → ${ansStr} (${formatFracPct(ans)}).`,
        ],
        shortcutTip:
          "Sums of 2 dice follow a symmetric triangle: count(s) = 6 − |s − 7| out of 36.",
        summary: `${fav}/36 = ${ansStr}`,
      },
    };
  }

  // 1: 2-dice max or at-least-one die face
  if (sub === 1) {
    if (rng() < 0.5) {
      const m = pickOne(rng, [2, 3, 4, 5, 6]);
      const fav = 2 * m - 1;
      const ans = makeFrac(fav, 36);
      const ansStr = formatFrac(ans);
      const traps = buildProbTraps(
        ansStr,
        [
          { frac: makeFrac(m, 36), trapTag: "single_die_count" },
          { frac: makeFrac(2 * m, 36), trapTag: "double_count_overlap" },
          { frac: subFrac(makeFrac(1, 1), ans), trapTag: "complement_trap" },
          { frac: makeFrac(1, 6), trapTag: "naive_uniform" },
        ],
        { probabilityOnly: true },
      );
      return {
        id: makeProbId(rng, "dmax"),
        op: "div",
        a: fav,
        b: 36,
        answer: fracToNumber(ans),
        answerKind: "probability",
        answerDisplay: ansStr,
        acceptedAnswers: [ansStr],
        promptCategory: "Dice Probability",
        promptContext: "Roll two fair 6-sided dice.",
        displayText: `P(max = ${m}) = ?`,
        spokenText: `Roll two fair 6-sided dice. Probability the maximum of the two dice equals ${m}?`,
        promptSubtitle: "Exact reduced fraction or decimal",
        patternTag: "prob_dice_sum",
        srKey: `prob_dice_max:${m}`,
        trapDistractors: traps,
        trickOverride: {
          strategyName: "CDF Difference: (m² − (m−1)²) / 36",
          steps: [
            `Both ≤ ${m} gives ${m}² = ${m * m} outcomes; both ≤ ${m - 1} gives ${(m - 1) ** 2}.`,
            `Difference = ${m * m} − ${(m - 1) ** 2} = 2(${m}) − 1 = ${fav} → ${fav}/36 = ${ansStr}.`,
          ],
          shortcutTip:
            "For 2 dice, P(max = m) is always the odd number (2m − 1) / 36.",
          summary: `(2×${m} − 1)/36 = ${ansStr}`,
        },
      };
    }

    const cutoff = pickOne(rng, [6, 5, 4]);
    const missPerDie = cutoff - 1;
    const noneFav = missPerDie * missPerDie;
    const fav = 36 - noneFav;
    const ans = makeFrac(fav, 36);
    const ansStr = formatFrac(ans);
    const singleHits = 7 - cutoff;
    const doubleCounted = Math.min(35, 2 * singleHits * 6);
    const labelCond = cutoff === 6 ? "= 6" : `≥ ${cutoff}`;

    const traps = buildProbTraps(
      ansStr,
      [
        { frac: makeFrac(noneFav, 36), trapTag: "complement_trap" },
        { frac: makeFrac(doubleCounted, 36), trapTag: "double_count_overlap" },
        { frac: makeFrac(singleHits, 6), trapTag: "single_die_trap" },
        { frac: makeFrac(singleHits * singleHits, 36), trapTag: "both_instead_of_one" },
      ],
      { probabilityOnly: true },
    );

    return {
      id: makeProbId(rng, "datl"),
      op: "div",
      a: fav,
      b: 36,
      answer: fracToNumber(ans),
      answerKind: "probability",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Complement Rule",
      promptContext: "Roll two fair 6-sided dice.",
      displayText: `P(at least one die ${labelCond}) = ?`,
      spokenText: `Roll two fair dice. Probability at least one die is ${cutoff === 6 ? "6" : `${cutoff} or higher`}?`,
      promptSubtitle: "Use complement: 1 − P(neither qualifies)",
      patternTag: "prob_dice_sum",
      srKey: `prob_dice_atleast:${cutoff}`,
      trapDistractors: traps,
      trickOverride: {
        strategyName: "Complement Shortcut (1 − P(none))",
        steps: [
          `Miss probability per die is ${missPerDie}/6.`,
          `Neither qualifies: (${missPerDie}/6)² = ${noneFav}/36.`,
          `1 − ${noneFav}/36 = ${fav}/36 = ${ansStr}.`,
        ],
        shortcutTip:
          "Never add P(die 1) + P(die 2) without subtracting overlap; always compute 1 − P(neither).",
        summary: `1 − (${missPerDie}/6)² = ${ansStr}`,
      },
    };
  }

  // 2: Coin flips (at least 1 / at least 2 / exact k Heads)
  const n =
    difficulty === "core"
      ? pickOne(rng, [2, 3])
      : difficulty === "desk"
        ? pickOne(rng, [3, 4])
        : pickOne(rng, [4, 5]);
  const denom = 2 ** n;
  const variant = pickOne(
    rng,
    n >= 3 ? (["atleast1", "exact", "atleast2"] as const) : (["atleast1", "exact"] as const),
  );

  if (variant === "atleast1") {
    const ans = makeFrac(denom - 1, denom);
    const ansStr = formatFrac(ans);
    const traps = buildProbTraps(
      ansStr,
      [
        { frac: makeFrac(1, denom), trapTag: "complement_trap" },
        { frac: makeFrac(1, n), trapTag: "naive_reciprocal" },
        { frac: makeFrac(denom - 2, denom), trapTag: "off_by_one_outcome" },
        { frac: makeFrac(1, 2), trapTag: "naive_half" },
      ],
      { probabilityOnly: true },
    );
    return {
      id: makeProbId(rng, "catl1"),
      op: "div",
      a: denom - 1,
      b: denom,
      answer: fracToNumber(ans),
      answerKind: "probability",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Coin Probability",
      promptContext: `Flip ${n} fair coins.`,
      displayText: "P(at least 1 Head) = ?",
      spokenText: `Flip ${n} fair coins. What is the probability of at least one Head?`,
      promptSubtitle: "Exact reduced fraction or decimal",
      patternTag: "prob_coin_atleast",
      srKey: `prob_coin_atleast1:${n}`,
      trapDistractors: traps,
      trickOverride: {
        strategyName: "Complement (1 − All Tails)",
        steps: [
          `Only 1 outcome out of 2^${n} = ${denom} has zero Heads (all Tails).`,
          `P(≥ 1 Head) = 1 − 1/${denom} = ${ansStr}.`,
        ],
        shortcutTip: "For 'at least one', immediately flip to 1 − (1/2)^n.",
        summary: `1 − 1/${denom} = ${ansStr}`,
      },
    };
  }

  if (variant === "atleast2") {
    const missCount = 1 + n;
    const fav = denom - missCount;
    const ans = makeFrac(fav, denom);
    const ansStr = formatFrac(ans);
    const traps = buildProbTraps(
      ansStr,
      [
        { frac: makeFrac(missCount, denom), trapTag: "complement_trap" },
        { frac: makeFrac(denom - 1, denom), trapTag: "forgot_one_head_case" },
        { frac: makeFrac(nCk(n, 2), denom), trapTag: "exact_instead_of_atleast" },
        { frac: makeFrac(1, 2), trapTag: "naive_half" },
      ],
      { probabilityOnly: true },
    );
    return {
      id: makeProbId(rng, "catl2"),
      op: "div",
      a: fav,
      b: denom,
      answer: fracToNumber(ans),
      answerKind: "probability",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Coin Probability",
      promptContext: `Flip ${n} fair coins.`,
      displayText: "P(at least 2 Heads) = ?",
      spokenText: `Flip ${n} fair coins. What is the probability of at least two Heads?`,
      promptSubtitle: "Subtract 0-Head and 1-Head cases",
      patternTag: "prob_coin_atleast",
      srKey: `prob_coin_atleast2:${n}`,
      trapDistractors: traps,
      trickOverride: {
        strategyName: "Complement Subtraction (0H + 1H)",
        steps: [
          `Total outcomes = 2^${n} = ${denom}.`,
          `Excluded cases: 0 Heads (1) + 1 Head (${n}) = ${missCount}.`,
          `Remaining = ${denom} − ${missCount} = ${fav} → ${fav}/${denom} = ${ansStr}.`,
        ],
        shortcutTip: "Subtract 1 + n (zero and one head) from 2^n instead of summing C(n,2)+C(n,3)+...",
        summary: `(${denom} − ${missCount})/${denom} = ${ansStr}`,
      },
    };
  }

  const k = randInt(rng, 1, n - 1);
  const comb = nCk(n, k);
  const ans = makeFrac(comb, denom);
  const ansStr = formatFrac(ans);
  const traps = buildProbTraps(
    ansStr,
    [
      { frac: makeFrac(1, denom), trapTag: "forgot_binomial_coeff" },
      { frac: makeFrac(k, n), trapTag: "naive_ratio" },
      { frac: subFrac(makeFrac(1, 1), ans), trapTag: "complement_trap" },
      { frac: makeFrac(Math.min(denom - 1, comb + 1), denom), trapTag: "off_by_one_outcome" },
    ],
    { probabilityOnly: true },
  );

  return {
    id: makeProbId(rng, "cexk"),
    op: "div",
    a: comb,
    b: denom,
    answer: fracToNumber(ans),
    answerKind: "probability",
    answerDisplay: ansStr,
    acceptedAnswers: [ansStr],
    promptCategory: "Coin Probability",
    promptContext: `Flip ${n} fair coins.`,
    displayText: `P(exactly ${k} ${k === 1 ? "Head" : "Heads"}) = ?`,
    spokenText: `Flip ${n} fair coins. Probability of getting exactly ${k} ${k === 1 ? "Head" : "Heads"}?`,
    promptSubtitle: `C(${n}, ${k}) / 2^${n}`,
    patternTag: "prob_coin_atleast",
    srKey: `prob_coin_exact:${n}:${k}`,
    trapDistractors: traps,
    trickOverride: {
      strategyName: "Pascal Row Binomial Count",
      steps: [
        `Ways to place ${k} Heads in ${n} flips: C(${n},${k}) = ${comb}.`,
        `Divide by 2^${n} = ${denom} → ${comb}/${denom} = ${ansStr}.`,
      ],
      shortcutTip: "Keep Pascal's rows through n=5 instant: 1-3-3-1, 1-4-6-4-1, 1-5-10-10-5-1.",
      summary: `C(${n},${k})/2^${n} = ${ansStr}`,
    },
  };
}

// ---------------------------------------------------------------------------
// Family 2: Cards, Urns & Sampling
// ---------------------------------------------------------------------------

export function generateCardsUrnsProblem(
  difficulty: ProbDifficulty = "desk",
  rng: () => number = Math.random,
): MathProblem {
  if (rng() < 0.6) {
    // Urn sampling
    const lo = difficulty === "core" ? 2 : difficulty === "desk" ? 3 : 4;
    const hi = difficulty === "core" ? 4 : difficulty === "desk" ? 6 : 7;
    const r = randInt(rng, lo, hi);
    const b = randInt(rng, lo, hi);
    const n = r + b;
    const kind = pickOne(rng, ["both_red", "mixed_pair", "second_red", "atleast1_repl"] as const);

    if (kind === "both_red") {
      const ans = makeFrac(r * (r - 1), n * (n - 1));
      const ansStr = formatFrac(ans);
      const traps = buildProbTraps(
        ansStr,
        [
          { frac: makeFrac(r * r, n * n), trapTag: "with_replacement_trap" },
          { frac: makeFrac(r, n - 1), trapTag: "forgot_first_draw_prob" },
          { frac: makeFrac(r, n), trapTag: "single_draw_trap" },
          { frac: subFrac(makeFrac(1, 1), ans), trapTag: "complement_trap" },
        ],
        { probabilityOnly: true },
      );
      return {
        id: makeProbId(rng, "ubr"),
        op: "div",
        a: r,
        b: n,
        answer: fracToNumber(ans),
        answerKind: "probability",
        answerDisplay: ansStr,
        acceptedAnswers: [ansStr],
        promptCategory: "Urn Sampling",
        promptContext: `Urn has ${r} Red and ${b} Blue balls. Draw 2 WITHOUT replacement.`,
        displayText: "P(both Red) = ?",
        spokenText: `An urn has ${r} Red and ${b} Blue balls. Draw 2 without replacement. Probability both are Red?`,
        promptSubtitle: "Exact reduced fraction or decimal",
        patternTag: "prob_urn_sampling",
        srKey: `urn_both_red:${r}:${b}`,
        trapDistractors: traps,
        trickOverride: {
          strategyName: "Sequential Hypergeometric Product",
          steps: [
            `1st Red: ${r}/${n}. Remaining Red: ${r - 1}/${n - 1}.`,
            `Multiply & cross-cancel: (${r}/${n}) × (${r - 1}/${n - 1}) = ${ansStr}.`,
          ],
          shortcutTip: "Cross-cancel between numerator and denominator before multiplying.",
          summary: `(${r}/${n})×(${r - 1}/${n - 1}) = ${ansStr}`,
        },
      };
    }

    if (kind === "mixed_pair") {
      const ans = makeFrac(2 * r * b, n * (n - 1));
      const ansStr = formatFrac(ans);
      const traps = buildProbTraps(
        ansStr,
        [
          { frac: makeFrac(r * b, n * (n - 1)), trapTag: "missing_order_factor_2" },
          { frac: makeFrac(2 * r * b, n * n), trapTag: "with_replacement_trap" },
          { frac: subFrac(makeFrac(1, 1), ans), trapTag: "complement_trap" },
          { frac: makeFrac(r * b, n * n), trapTag: "missing_order_and_repl" },
        ],
        { probabilityOnly: true },
      );
      return {
        id: makeProbId(rng, "umix"),
        op: "div",
        a: r,
        b: b,
        answer: fracToNumber(ans),
        answerKind: "probability",
        answerDisplay: ansStr,
        acceptedAnswers: [ansStr],
        promptCategory: "Urn Sampling",
        promptContext: `Urn has ${r} Red and ${b} Blue balls. Draw 2 WITHOUT replacement.`,
        displayText: "P(1 Red and 1 Blue) = ?",
        spokenText: `An urn has ${r} Red and ${b} Blue balls. Draw 2 without replacement. Probability of 1 Red and 1 Blue?`,
        promptSubtitle: "Remember both orders: (R, B) or (B, R)",
        patternTag: "prob_urn_sampling",
        srKey: `urn_mixed:${r}:${b}`,
        trapDistractors: traps,
        trickOverride: {
          strategyName: "Ordered Pair Symmetry (×2)",
          steps: [
            `One specific order (R then B) = (${r}/${n}) × (${b}/${n - 1}).`,
            `Multiply by 2 for (R,B) + (B,R) → ${ansStr}.`,
          ],
          shortcutTip: "For unordered different-color pairs, always multiply the single-order path by 2.",
          summary: `2×(${r}×${b})/(${n}×${n - 1}) = ${ansStr}`,
        },
      };
    }

    if (kind === "second_red") {
      const ans = makeFrac(r, n);
      const ansStr = formatFrac(ans);
      const traps = buildProbTraps(
        ansStr,
        [
          { frac: makeFrac(r - 1, n - 1), trapTag: "conditioned_falsely" },
          { frac: makeFrac(r, n - 1), trapTag: "wrong_denominator" },
          { frac: makeFrac(r * r, n * n), trapTag: "squared_prob" },
          { frac: subFrac(makeFrac(1, 1), ans), trapTag: "complement_trap" },
        ],
        { probabilityOnly: true },
      );
      return {
        id: makeProbId(rng, "u2nd"),
        op: "div",
        a: r,
        b: n,
        answer: fracToNumber(ans),
        answerKind: "probability",
        answerDisplay: ansStr,
        acceptedAnswers: [ansStr],
        promptCategory: "Symmetry Shortcut",
        promptContext: `Urn has ${r} Red and ${b} Blue balls. Draw 2 WITHOUT replacement.`,
        displayText: "P(2nd ball is Red) = ?",
        spokenText: `Urn has ${r} Red and ${b} Blue balls. Draw 2 without replacement without looking at the first. Probability the second ball is Red?`,
        promptSubtitle: "Marginal probability by exchangeability",
        patternTag: "prob_urn_sampling",
        srKey: `urn_2nd_red:${r}:${b}`,
        trapDistractors: traps,
        trickOverride: {
          strategyName: "Exchangeability Symmetry",
          steps: [
            `Without conditioning on the 1st ball, every position is equally likely to be any ball.`,
            `So P(2nd = Red) = P(1st = Red) = ${r}/${n} = ${ansStr}.`,
          ],
          shortcutTip: "Unconditional probability of the k-th draw without replacement ALWAYS equals the 1st-draw ratio r/N.",
          summary: `Symmetry → ${r}/${n} = ${ansStr}`,
        },
      };
    }

    const ans = makeFrac(n * n - b * b, n * n);
    const ansStr = formatFrac(ans);
    const traps = buildProbTraps(
      ansStr,
      [
        { frac: makeFrac(b * b, n * n), trapTag: "complement_trap" },
        { frac: makeFrac(r * r, n * n), trapTag: "both_instead_of_one" },
        { frac: makeFrac(r, n), trapTag: "single_draw_trap" },
        { frac: makeFrac(2 * r, n), trapTag: "additive_double_count" },
      ],
      { probabilityOnly: true },
    );
    return {
      id: makeProbId(rng, "urepl"),
      op: "div",
      a: r,
      b: n,
      answer: fracToNumber(ans),
      answerKind: "probability",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Urn Sampling",
      promptContext: `Urn has ${r} Red and ${b} Blue balls. Draw 2 WITH replacement.`,
      displayText: "P(at least 1 Red) = ?",
      spokenText: `Urn has ${r} Red and ${b} Blue balls. Draw 2 with replacement. Probability at least 1 is Red?`,
      promptSubtitle: "Use complement: 1 − P(both Blue)",
      patternTag: "prob_urn_sampling",
      srKey: `urn_repl_atleast:${r}:${b}`,
      trapDistractors: traps,
      trickOverride: {
        strategyName: "Complement with Replacement",
        steps: [
          `P(both Blue) = (${b}/${n})² = ${formatFrac(makeFrac(b * b, n * n))}.`,
          `1 − ${formatFrac(makeFrac(b * b, n * n))} = ${ansStr}.`,
        ],
        shortcutTip: "Reduce r/N and b/N first before squaring!",
        summary: `1 − (${b}/${n})² = ${ansStr}`,
      },
    };
  }

  // Standard 52-card deck curated crisp setups
  const cardCases = [
    {
      key: "same_suit",
      ctx: "Standard 52-card deck. Draw 2 cards WITHOUT replacement.",
      ask: "P(both cards same suit) = ?",
      spoken: "Draw 2 cards without replacement from a standard 52-card deck. Probability both have the same suit?",
      ans: makeFrac(4, 17),
      traps: [makeFrac(1, 4), makeFrac(13, 51), makeFrac(1, 17), makeFrac(13, 17)],
      steps: [
        "1st card sets the target suit (prob 1).",
        "12 matching cards remain out of 51 → 12/51 = 4/17.",
      ],
      tip: "Condition on the 1st card automatically setting the suit: (13−1)/(52−1) = 12/51 = 4/17.",
    },
    {
      key: "same_rank",
      ctx: "Standard 52-card deck. Draw 2 cards WITHOUT replacement.",
      ask: "P(both cards same rank) = ?",
      spoken: "Draw 2 cards without replacement from a standard 52-card deck. Probability they form a pair (same rank)?",
      ans: makeFrac(1, 17),
      traps: [makeFrac(1, 13), makeFrac(4, 51), makeFrac(3, 52), makeFrac(16, 17)],
      steps: [
        "1st card sets the rank.",
        "3 cards of that rank remain out of 51 → 3/51 = 1/17.",
      ],
      tip: "51 = 3 × 17 is a golden deck factorization to memorize for quant screens.",
    },
    {
      key: "same_color",
      ctx: "Standard 52-card deck. Draw 2 cards WITHOUT replacement.",
      ask: "P(both cards same color) = ?",
      spoken: "Draw 2 cards without replacement from a 52-card deck. Probability both are the same color?",
      ans: makeFrac(25, 51),
      traps: [makeFrac(1, 2), makeFrac(26, 51), makeFrac(1, 4), makeFrac(25, 52)],
      steps: [
        "1st card sets the color (prob 1).",
        "25 cards of that color remain out of 51 → 25/51.",
      ],
      tip: "Never fall for 1/2 — removing the first card leaves only 25/51 matching color.",
    },
    {
      key: "heart_or_face",
      ctx: "Draw 1 card from a standard 52-card deck.",
      ask: "P(Heart OR Face card [J,Q,K]) = ?",
      spoken: "Draw 1 card from a 52-card deck. Probability it is a Heart or a Face card?",
      ans: makeFrac(11, 26),
      traps: [makeFrac(25, 52), makeFrac(3, 52), makeFrac(15, 26), makeFrac(12, 26)],
      steps: [
        "13 Hearts + 12 Face cards − 3 Heart Face cards = 22 favorable.",
        "22/52 = 11/26.",
      ],
      tip: "Inclusion-Exclusion: |A| + |B| − |A ∩ B| prevents double counting Heart J, Q, K.",
    },
    {
      key: "spade_or_ace",
      ctx: "Draw 1 card from a standard 52-card deck.",
      ask: "P(Spade OR Ace) = ?",
      spoken: "Draw 1 card from a 52-card deck. Probability it is a Spade or an Ace?",
      ans: makeFrac(4, 13),
      traps: [makeFrac(17, 52), makeFrac(1, 52), makeFrac(9, 13), makeFrac(3, 13)],
      steps: [
        "13 Spades + 4 Aces − 1 Ace of Spades = 16 favorable.",
        "16/52 = 4/13.",
      ],
      tip: "Subtract the Ace of Spades overlap so 13 + 4 − 1 = 16 out of 52.",
    },
    {
      key: "red_or_king",
      ctx: "Draw 1 card from a standard 52-card deck.",
      ask: "P(Red OR King) = ?",
      spoken: "Draw 1 card from a 52-card deck. Probability it is Red or a King?",
      ans: makeFrac(7, 13),
      traps: [makeFrac(15, 26), makeFrac(6, 13), makeFrac(1, 2), makeFrac(1, 26)],
      steps: [
        "26 Red + 4 Kings − 2 Red Kings = 28 favorable.",
        "28/52 = 7/13.",
      ],
      tip: "26 Red cards already include 2 Red Kings; only the 2 Black Kings are added.",
    },
    ...(difficulty !== "core"
      ? [
          {
            key: "both_aces",
            ctx: "Standard 52-card deck. Draw 2 cards WITHOUT replacement.",
            ask: "P(both cards are Aces) = ?",
            spoken: "Draw 2 cards without replacement from a 52-card deck. Probability both are Aces?",
            ans: makeFrac(1, 221),
            traps: [makeFrac(1, 169), makeFrac(2, 221), makeFrac(1, 17), makeFrac(4, 51)],
            steps: [
              "(4/52) × (3/51) = (1/13) × (1/17).",
              "13 × 17 = 221 → 1/221.",
            ],
            tip: "Reduce 4/52 = 1/13 and 3/51 = 1/17 immediately, then multiply 13 × 17 = 221.",
          },
        ]
      : []),
  ];

  const chosen = pickOne(rng, cardCases);
  const ansStr = formatFrac(chosen.ans);
  const traps = buildProbTraps(
    ansStr,
    chosen.traps.map((f, i) => ({ frac: f, trapTag: `card_trap_${i}` })),
    { probabilityOnly: true },
  );

  return {
    id: makeProbId(rng, "card"),
    op: "div",
    a: chosen.ans.n,
    b: chosen.ans.d,
    answer: fracToNumber(chosen.ans),
    answerKind: "probability",
    answerDisplay: ansStr,
    acceptedAnswers: [ansStr],
    promptCategory: "52-Card Deck",
    promptContext: chosen.ctx,
    displayText: chosen.ask,
    spokenText: chosen.spoken,
    promptSubtitle: "Exact reduced fraction or decimal",
    patternTag: "prob_cards_draw",
    srKey: `prob_cards:${chosen.key}`,
    trapDistractors: traps,
    trickOverride: {
      strategyName: "Deck Structure & Symmetry",
      steps: chosen.steps,
      shortcutTip: chosen.tip,
      summary: `${chosen.key.replace(/_/g, " ")} → ${ansStr}`,
    },
  };
}

// ---------------------------------------------------------------------------
// Family 3: Conditional & Fast Bayes
// ---------------------------------------------------------------------------

export function generateCondBayesProblem(
  difficulty: ProbDifficulty = "desk",
  rng: () => number = Math.random,
): MathProblem {
  const bucket = randInt(rng, 0, 3);

  // 0: Restricted 2-dice sample space
  if (bucket === 0) {
    const condMin = pickOne(rng, [8, 9, 10]);
    const askDoubles = rng() < 0.45;
    const targetSum = pickOne(
      rng,
      condMin === 8 ? [9, 10, 11] : condMin === 9 ? [10, 11, 12] : [10, 11, 12],
    );

    let den = 0;
    let num = 0;
    for (let d1 = 1; d1 <= 6; d1 += 1) {
      for (let d2 = 1; d2 <= 6; d2 += 1) {
        const s = d1 + d2;
        if (s >= condMin) {
          den += 1;
          if (askDoubles ? d1 === d2 : s === targetSum) {
            num += 1;
          }
        }
      }
    }
    const ans = makeFrac(num, den);
    const ansStr = formatFrac(ans);
    const traps = buildProbTraps(
      ansStr,
      [
        { frac: makeFrac(num, 36), trapTag: "forgot_conditioning" },
        { frac: subFrac(makeFrac(1, 1), ans), trapTag: "complement_trap" },
        { frac: makeFrac(Math.min(den - 1, num + 1), den), trapTag: "off_by_one_outcome" },
        { frac: makeFrac(num, Math.max(2, den - 1)), trapTag: "wrong_denominator" },
      ],
      { probabilityOnly: true },
    );
    const askText = askDoubles ? "P(doubles | sum ≥ " + condMin + ") = ?" : `P(sum = ${targetSum} | sum ≥ ${condMin}) = ?`;
    const spokenAsk = askDoubles
      ? `Two fair dice are rolled and the sum is at least ${condMin}. Probability they show doubles?`
      : `Two fair dice are rolled and the sum is at least ${condMin}. Probability the sum is ${targetSum}?`;

    return {
      id: makeProbId(rng, "cdice"),
      op: "div",
      a: num,
      b: den,
      answer: fracToNumber(ans),
      answerKind: "probability",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Conditional Space",
      promptContext: `Roll two fair dice. Given that the sum is ≥ ${condMin}:`,
      displayText: askText,
      spokenText: spokenAsk,
      promptSubtitle: "Divide favorable outcomes by restricted sample space",
      patternTag: "prob_cond_space",
      srKey: `cond_dice:${condMin}:${askDoubles ? "dbl" : targetSum}`,
      trapDistractors: traps,
      trickOverride: {
        strategyName: "Restricted Sample Space Count",
        steps: [
          `Outcomes with sum ≥ ${condMin}: ${den} total.`,
          `Favorable outcomes inside that set: ${num}.`,
          `Conditional probability = ${num}/${den} = ${ansStr}.`,
        ],
        shortcutTip: "Drop the 36 denominator immediately: just count favorable / restricted total.",
        summary: `${num}/${den} = ${ansStr}`,
      },
    };
  }

  // 1: Restricted coin flips
  if (bucket === 1) {
    const coinCases = [
      {
        key: "2c_ge1h_both",
        ctx: "Flip 2 fair coins. Given at least 1 is Heads:",
        ask: "P(both are Heads) = ?",
        spoken: "Flip 2 fair coins. Given at least one is Heads, probability both are Heads?",
        ans: makeFrac(1, 3),
        traps: [makeFrac(1, 2), makeFrac(1, 4), makeFrac(2, 3), makeFrac(3, 4)],
        steps: [
          "Sample space with ≥1 H: {HH, HT, TH} (3 equally likely).",
          "Only HH qualifies → 1/3.",
        ],
        tip: "'At least one is Head' leaves 3 pairs (HH, HT, TH); 'the first is Head' leaves 2.",
      },
      {
        key: "2c_first_both",
        ctx: "Flip 2 fair coins. Given the 1st coin is Heads:",
        ask: "P(both are Heads) = ?",
        spoken: "Flip 2 fair coins. Given the first coin is Heads, probability both are Heads?",
        ans: makeFrac(1, 2),
        traps: [makeFrac(1, 3), makeFrac(1, 4), makeFrac(2, 3), makeFrac(3, 4)],
        steps: [
          "1st coin is fixed as H; only the 2nd coin varies independently.",
          "P(2nd = H) = 1/2.",
        ],
        tip: "Once a specific position is fixed, the other coin flip remains independent (1/2).",
      },
      {
        key: "3c_ge2h_all",
        ctx: "Flip 3 fair coins. Given at least 2 are Heads:",
        ask: "P(all 3 are Heads) = ?",
        spoken: "Flip 3 fair coins. Given at least 2 are Heads, probability all 3 are Heads?",
        ans: makeFrac(1, 4),
        traps: [makeFrac(1, 8), makeFrac(1, 3), makeFrac(3, 4), makeFrac(1, 2)],
        steps: [
          "Outcomes with ≥2 H: C(3,2) + C(3,3) = 3 + 1 = 4.",
          "Only HHH is all 3 → 1/4.",
        ],
        tip: "Count Pascal entries for k ≥ 2: 3 + 1 = 4.",
      },
      ...(difficulty !== "core"
        ? [
            {
              key: "3c_ge1h_2h",
              ctx: "Flip 3 fair coins. Given at least 1 is Heads:",
              ask: "P(exactly 2 Heads) = ?",
              spoken: "Flip 3 fair coins. Given at least 1 is Heads, probability of exactly 2 Heads?",
              ans: makeFrac(3, 7),
              traps: [makeFrac(3, 8), makeFrac(4, 7), makeFrac(1, 3), makeFrac(1, 2)],
              steps: [
                "≥1 Head excludes only TTT, leaving 7 outcomes.",
                "Exactly 2 Heads = C(3,2) = 3 → 3/7.",
              ],
              tip: "Conditioning on ≥1 H removes 1 outcome from 2³ = 8, leaving denominator 7.",
            },
          ]
        : []),
    ];
    const chosen = pickOne(rng, coinCases);
    const ansStr = formatFrac(chosen.ans);
    return {
      id: makeProbId(rng, "ccoin"),
      op: "div",
      a: chosen.ans.n,
      b: chosen.ans.d,
      answer: fracToNumber(chosen.ans),
      answerKind: "probability",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Conditional Coins",
      promptContext: chosen.ctx,
      displayText: chosen.ask,
      spokenText: chosen.spoken,
      promptSubtitle: "Exact reduced fraction or decimal",
      patternTag: "prob_cond_space",
      srKey: `cond_coin:${chosen.key}`,
      trapDistractors: buildProbTraps(
        ansStr,
        chosen.traps.map((f, i) => ({ frac: f, trapTag: `cond_coin_${i}` })),
        { probabilityOnly: true },
      ),
      trickOverride: {
        strategyName: "Exact Conditional Sample Space",
        steps: chosen.steps,
        shortcutTip: chosen.tip,
        summary: `${chosen.key} → ${ansStr}`,
      },
    };
  }

  // 2: Fake-coin Bayes (k fair + m double-headed, t heads in a row)
  if (bucket === 2) {
    const k = pickOne(rng, difficulty === "core" ? [1, 2, 3] : [2, 3, 4]);
    const m = difficulty === "core" ? 1 : pickOne(rng, [1, 2]);
    const t =
      difficulty === "core"
        ? 1
        : difficulty === "desk"
          ? pickOne(rng, [1, 2])
          : pickOne(rng, [2, 3]);
    const pow2 = 2 ** t;
    const hhMass = m * pow2;
    const ans = makeFrac(hhMass, hhMass + k);
    const ansStr = formatFrac(ans);
    const prior = makeFrac(m, m + k);
    const comp = subFrac(makeFrac(1, 1), ans);
    const linearTrap = makeFrac(m * t, m * t + k);

    const traps = buildProbTraps(
      ansStr,
      [
        { frac: prior, trapTag: "base_rate_prior" },
        { frac: comp, trapTag: "complement_trap" },
        { frac: linearTrap, trapTag: "linear_likelihood_error" },
        { frac: makeFrac(m * pow2, m * pow2 + k * 2), trapTag: "wrong_odds_scaling" },
      ],
      { probabilityOnly: true },
    );

    return {
      id: makeProbId(rng, "fbayes"),
      op: "div",
      a: hhMass,
      b: hhMass + k,
      answer: fracToNumber(ans),
      answerKind: "probability",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Bayes Coin Update",
      promptContext: `Bag has ${k} fair ${k === 1 ? "coin" : "coins"} and ${m} double-headed (HH) ${m === 1 ? "coin" : "coins"}. Pick 1 uniformly and flip ${t} ${t === 1 ? "Head" : "Heads in a row"}.`,
      displayText: "P(picked the HH coin) = ?",
      spokenText: `Bag has ${k} fair coins and ${m} double-headed coins. Pick one at random and flip ${t} Heads in a row. Probability it is the double-headed coin?`,
      promptSubtitle: "Use odds ratio: (m × 2^t) vs k",
      patternTag: "prob_bayes_update",
      srKey: `bayes_hh:${k}:${m}:${t}`,
      trapDistractors: traps,
      trickOverride: {
        strategyName: "Odds-Ratio Bayes (Prior × 2^t)",
        steps: [
          `Likelihood of ${t} Heads: 1 for HH coin vs (1/2)^${t} = 1/${pow2} for fair coin (ratio ${pow2}:1).`,
          `Multiply prior weights (${m} HH : ${k} fair) by (${pow2} : 1) → ${hhMass} : ${k}.`,
          `Posterior = ${hhMass} / (${hhMass} + ${k}) = ${ansStr}.`,
        ],
        shortcutTip: "Each observed Head doubles the relative weight of an HH coin over a fair coin!",
        summary: `${hhMass}/(${hhMass}+${k}) = ${ansStr}`,
      },
    };
  }

  // 3: Signal / Medical Bayes with exact clean fractions
  const signalCases = [
    { name: "Signal", pN: 1, pD: 3, tpPct: 75, fpPct: 25 },
    { name: "Signal", pN: 1, pD: 4, tpPct: 80, fpPct: 20 },
    { name: "Signal", pN: 1, pD: 5, tpPct: 80, fpPct: 10 },
    { name: "Test", pN: 1, pD: 3, tpPct: 100, fpPct: 25 },
    { name: "Test", pN: 2, pD: 5, tpPct: 75, fpPct: 25 },
    { name: "Signal", pN: 1, pD: 6, tpPct: 80, fpPct: 20 },
    { name: "Test", pN: 1, pD: 5, tpPct: 75, fpPct: 25 },
    { name: "Signal", pN: 1, pD: 5, tpPct: 60, fpPct: 15 },
    { name: "Test", pN: 2, pD: 5, tpPct: 50, fpPct: 25 },
  ];
  const pool = difficulty === "core" ? signalCases.slice(0, 4) : signalCases;
  const item = pickOne(rng, pool);

  const prior = makeFrac(item.pN, item.pD);
  const notPrior = subFrac(makeFrac(1, 1), prior);
  const tp = makeFrac(item.tpPct, 100);
  const fp = makeFrac(item.fpPct, 100);
  const trueMass = mulFrac(prior, tp);
  const falseMass = mulFrac(notPrior, fp);
  const totalPos = addFrac(trueMass, falseMass);
  const ans = divFrac(trueMass, totalPos);
  const ansStr = formatFrac(ans);

  const baseRateNeglect = divFrac(tp, addFrac(tp, fp));
  const comp = subFrac(makeFrac(1, 1), ans);

  const traps = buildProbTraps(
    ansStr,
    [
      { frac: baseRateNeglect, trapTag: "base_rate_neglect" },
      { frac: comp, trapTag: "complement_trap" },
      { frac: tp, trapTag: "raw_sensitivity_trap" },
      { frac: prior, trapTag: "ignored_signal_trap" },
    ],
    { probabilityOnly: true },
  );

  return {
    id: makeProbId(rng, "sbayes"),
    op: "div",
    a: ans.n,
    b: ans.d,
    answer: fracToNumber(ans),
    answerKind: "probability",
    answerDisplay: ansStr,
    acceptedAnswers: [ansStr],
    promptCategory: "Bayes Theorem",
    promptContext: `Prior P(True) = ${formatFrac(prior)}. ${item.name} fires ${item.tpPct}% when True (TP) and ${item.fpPct}% when False (FP).`,
    displayText: `P(True | ${item.name} fires) = ?`,
    spokenText: `Prior probability is ${item.pN} over ${item.pD}. ${item.name} fires ${item.tpPct} percent when true, and ${item.fpPct} percent when false. Posterior probability given it fired?`,
    promptSubtitle: "Compute (Prior × TP) ÷ (Prior × TP + (1−Prior) × FP)",
    patternTag: "prob_bayes_update",
    srKey: `bayes_sig:${item.pN}/${item.pD}:${item.tpPct}:${item.fpPct}`,
    trapDistractors: traps,
    trickOverride: {
      strategyName: "Likelihood-Ratio Bayes Balance",
      steps: [
        `True-positive weight = (${formatFrac(prior)}) × ${item.tpPct}% = ${formatFrac(trueMass)}.`,
        `False-positive weight = (${formatFrac(notPrior)}) × ${item.fpPct}% = ${formatFrac(falseMass)}.`,
        `Posterior = ${formatFrac(trueMass)} / (${formatFrac(trueMass)} + ${formatFrac(falseMass)}) = ${ansStr}.`,
      ],
      shortcutTip: "Multiply prior odds by LR = TP / FP, then convert odds a:b into a/(a+b).",
      summary: `${formatFrac(trueMass)} / ${formatFrac(totalPos)} = ${ansStr}`,
    },
  };
}

// ---------------------------------------------------------------------------
// Family 4: Quick EV & Linearity
// ---------------------------------------------------------------------------

export function generateEvPayoffsProblem(
  difficulty: ProbDifficulty = "desk",
  rng: () => number = Math.random,
): MathProblem {
  const sub = randInt(rng, 0, 2);

  // 0: Weighted 6-sided die payoff (positive & negative EVs)
  if (sub === 0) {
    const winFaces = pickOne(rng, [1, 2, 3]);
    const loseFaces = 6 - winFaces;
    const winPool = difficulty === "core" ? [6, 9, 12, 18] : [5, 8, 9, 10, 12, 15, 18];
    const losePool = difficulty === "core" ? [2, 3, 4, 6] : [3, 4, 5, 6, 8, 9];
    const winAmt = pickOne(rng, winPool);
    const loseAmt = pickOne(rng, losePool);
    const netNumerator = winFaces * winAmt - loseFaces * loseAmt;
    const ev = makeFrac(netNumerator, 6);
    const evStr = formatFrac(ev);
    const swapped = makeFrac(loseFaces * winAmt - winFaces * loseAmt, 6);
    const negated = makeFrac(-netNumerator, 6);
    const forgotDiv = makeFrac(netNumerator, 1);

    return {
      id: makeProbId(rng, "evd"),
      op: netNumerator >= 0 ? "add" : "sub",
      a: winAmt,
      b: loseAmt,
      answer: fracToNumber(ev),
      answerKind: "fraction",
      answerDisplay: evStr,
      acceptedAnswers: [evStr],
      promptCategory: "Payoff EV",
      promptContext: `Fair 6-sided die: win +${winAmt} on ${winFaces} ${winFaces === 1 ? "face" : "faces"}, lose −${loseAmt} on ${loseFaces} faces.`,
      displayText: "EV per roll = ?",
      spokenText: `Fair 6-sided die: win ${winAmt} on ${winFaces} faces, lose ${loseAmt} on ${loseFaces} faces. Expected value per roll?`,
      promptSubtitle: "Enter integer, decimal (e.g. 2.5 or -1.5), or fraction",
      patternTag: "ev_weighted_payoff",
      srKey: `ev_die:${winFaces}:${winAmt}:${loseAmt}`,
      trapDistractors: buildProbTraps(evStr, [
        { frac: negated, trapTag: "sign_error" },
        { frac: swapped, trapTag: "swapped_face_weights" },
        { frac: forgotDiv, trapTag: "forgot_divide_6" },
        { frac: makeFrac(winFaces * winAmt + loseFaces * loseAmt, 6), trapTag: "added_loss_as_gain" },
      ]),
      trickOverride: {
        strategyName: "Total Sample-Space Payoff ÷ 6",
        steps: [
          `Win contribution: ${winFaces} × ${winAmt} = +${winFaces * winAmt}.`,
          `Loss contribution: ${loseFaces} × (−${loseAmt}) = −${loseFaces * loseAmt}.`,
          `Net sum = ${netNumerator} → EV = ${netNumerator}/6 = ${evStr}.`,
        ],
        shortcutTip: "Sum payouts across all 6 faces as integers first, then divide by 6 once.",
        summary: `(${winFaces * winAmt} − ${loseFaces * loseAmt}) ÷ 6 = ${evStr}`,
      },
    };
  }

  // 1: Entry-fee net EV game
  if (sub === 1) {
    const useTwoDice = difficulty !== "core" && rng() < 0.45;
    const grossMean = useTwoDice ? makeFrac(7, 1) : makeFrac(7, 2);
    const fee = useTwoDice
      ? pickOne(rng, [5, 6, 8, 9])
      : pickOne(rng, [2, 3, 4, 5]);
    const net = subFrac(grossMean, makeFrac(fee, 1));
    const netStr = formatFrac(net);

    return {
      id: makeProbId(rng, "evante"),
      op: "sub",
      a: useTwoDice ? 7 : 3.5,
      b: fee,
      answer: fracToNumber(net),
      answerKind: "fraction",
      answerDisplay: netStr,
      acceptedAnswers: [netStr],
      promptCategory: "Net EV",
      promptContext: `Pay $${fee} to roll ${useTwoDice ? "two fair 6-sided dice and win the sum ($)" : "one fair 6-sided die and win the face value ($)"}.`,
      displayText: "Net EV = ?",
      spokenText: `Pay ${fee} dollars to roll ${useTwoDice ? "two fair dice and receive the sum" : "one fair die and receive the face value"}. Net expected value?`,
      promptSubtitle: "Remember to subtract the entry fee (can be negative)",
      patternTag: "ev_weighted_payoff",
      srKey: `ev_ante:${useTwoDice ? 2 : 1}:${fee}`,
      trapDistractors: buildProbTraps(netStr, [
        { frac: grossMean, trapTag: "forgot_entry_fee" },
        { frac: makeFrac(-net.n, net.d), trapTag: "sign_error" },
        { frac: addFrac(grossMean, makeFrac(fee, 1)), trapTag: "added_entry_fee" },
        { frac: subFrac(grossMean, makeFrac(fee - 1, 1)), trapTag: "off_by_one" },
      ]),
      trickOverride: {
        strategyName: "Mean Face Value − Entry Cost",
        steps: [
          `Gross expected payout = ${useTwoDice ? "2 × 3.5 = 7" : "3.5 (7/2)"}.`,
          `Subtract $${fee} entry fee → ${netStr}.`,
        ],
        shortcutTip: "1 die averages 3.5, 2 dice average 7; subtract the fixed ante at the end.",
        summary: `${formatFrac(grossMean)} − ${fee} = ${netStr}`,
      },
    };
  }

  // 2: Linearity of Expectation / Indicator Variables / Order Statistics
  const linKind = pickOne(rng, ["cards", "urn", "uniform"] as const);

  if (linKind === "cards") {
    const suitChoice = pickOne(rng, [
      { label: "Hearts", count: 13, denom: 4, ks: [4, 8, 10, 12, 13, 26] },
      { label: "Red cards", count: 26, denom: 2, ks: [5, 7, 10, 13, 15, 26] },
      { label: "Aces", count: 4, denom: 13, ks: [13, 26, 39] },
    ]);
    const k = pickOne(rng, suitChoice.ks);
    const ans = makeFrac(k, suitChoice.denom);
    const ansStr = formatFrac(ans);
    return {
      id: makeProbId(rng, "elinc"),
      op: "mul",
      a: k,
      b: suitChoice.count,
      answer: fracToNumber(ans),
      answerKind: "fraction",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Linearity of EV",
      promptContext: `Draw ${k} cards WITHOUT replacement from a standard 52-card deck.`,
      displayText: `E[# of ${suitChoice.label}] = ?`,
      spokenText: `Draw ${k} cards without replacement from a 52-card deck. Expected number of ${suitChoice.label}?`,
      promptSubtitle: "Linearity works even without replacement",
      patternTag: "ev_linearity",
      srKey: `ev_lin_cards:${suitChoice.label}:${k}`,
      trapDistractors: buildProbTraps(ansStr, [
        { frac: makeFrac(1, suitChoice.denom), trapTag: "forgot_k_multiplier" },
        { frac: makeFrac(suitChoice.count, 52), trapTag: "single_card_prob" },
        { frac: addFrac(ans, makeFrac(1, 2)), trapTag: "offset_half" },
        { frac: makeFrac(k, Math.max(2, suitChoice.denom - 1)), trapTag: "wrong_suit_denom" },
      ]),
      trickOverride: {
        strategyName: "Indicator Linearity (k × p)",
        steps: [
          `Each draw has marginal P(${suitChoice.label}) = ${suitChoice.count}/52 = 1/${suitChoice.denom}.`,
          `By linearity of expectation: E[sum] = ${k} × (1/${suitChoice.denom}) = ${ansStr}.`,
        ],
        shortcutTip: "Linearity E[X₁ + ... + Xₖ] holds even for dependent draws without replacement!",
        summary: `${k} × (1/${suitChoice.denom}) = ${ansStr}`,
      },
    };
  }

  if (linKind === "urn") {
    const tuples = [
      { r: 4, b: 6, k: 5 },
      { r: 3, b: 5, k: 4 },
      { r: 6, b: 4, k: 3 },
      { r: 5, b: 5, k: 7 },
      { r: 3, b: 9, k: 6 },
      { r: 4, b: 8, k: 9 },
    ];
    const t = pickOne(rng, tuples);
    const n = t.r + t.b;
    const ans = makeFrac(t.k * t.r, n);
    const ansStr = formatFrac(ans);
    return {
      id: makeProbId(rng, "elinu"),
      op: "mul",
      a: t.k,
      b: t.r,
      answer: fracToNumber(ans),
      answerKind: "fraction",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Linearity of EV",
      promptContext: `Urn has ${t.r} Red and ${t.b} Blue balls. Draw ${t.k} WITHOUT replacement.`,
      displayText: "E[# of Red balls] = ?",
      spokenText: `Urn has ${t.r} Red and ${t.b} Blue balls. Draw ${t.k} without replacement. Expected number of Red balls?`,
      promptSubtitle: "Compute k × (r / N)",
      patternTag: "ev_linearity",
      srKey: `ev_lin_urn:${t.r}:${t.b}:${t.k}`,
      trapDistractors: buildProbTraps(ansStr, [
        { frac: makeFrac(t.r, n), trapTag: "forgot_k_multiplier" },
        { frac: makeFrac(t.k * t.b, n), trapTag: "counted_blue_instead" },
        { frac: makeFrac(t.k, 2), trapTag: "assumed_half" },
        { frac: makeFrac(t.k * t.r, n - 1), trapTag: "wrong_denominator" },
      ]),
      trickOverride: {
        strategyName: "Exchangeable Indicator Sum",
        steps: [
          `Marginal probability any draw is Red = ${t.r}/${n}.`,
          `Multiply by ${t.k} draws: ${t.k} × (${t.r}/${n}) = ${ansStr}.`,
        ],
        shortcutTip: "Every draw has identical marginal prob r/N, so E[# Red] = k × (r/N).",
        summary: `${t.k} × (${t.r}/${n}) = ${ansStr}`,
      },
    };
  }

  const nUnif = difficulty === "interview" ? pickOne(rng, [2, 3]) : 2;
  const maxVal = nUnif === 2 ? pickOne(rng, [6, 9, 12, 15, 18, 24]) : pickOne(rng, [8, 12, 16, 20, 24]);
  const askMax = rng() < 0.65;
  const ans = askMax ? makeFrac(nUnif * maxVal, nUnif + 1) : makeFrac(maxVal, nUnif + 1);
  const ansStr = formatFrac(ans);
  const other = askMax ? makeFrac(maxVal, nUnif + 1) : makeFrac(nUnif * maxVal, nUnif + 1);

  return {
    id: makeProbId(rng, "eunif"),
    op: "div",
    a: nUnif,
    b: maxVal,
    answer: fracToNumber(ans),
    answerKind: "fraction",
    answerDisplay: ansStr,
    acceptedAnswers: [ansStr],
    promptCategory: "Order Statistics EV",
    promptContext: `${nUnif} independent Uniform(0, ${maxVal}) draws.`,
    displayText: `E[${askMax ? "max" : "min"}] = ?`,
    spokenText: `Take ${nUnif} independent uniform draws from 0 to ${maxVal}. Expected value of the ${askMax ? "maximum" : "minimum"}?`,
    promptSubtitle: `n i.i.d. U(0, L) splits [0, L] into n+1 equal gaps`,
    patternTag: "ev_linearity",
    srKey: `ev_unif:${nUnif}:${maxVal}:${askMax ? "max" : "min"}`,
    trapDistractors: buildProbTraps(ansStr, [
      { frac: other, trapTag: "swapped_min_max" },
      { frac: makeFrac(maxVal, 2), trapTag: "single_uniform_mean" },
      { frac: makeFrac(maxVal, nUnif), trapTag: "used_n_instead_of_n_plus_1" },
      { frac: makeFrac((nUnif - 1) * maxVal, nUnif), trapTag: "used_n_instead_of_n_plus_1" },
    ]),
    trickOverride: {
      strategyName: "Spacing Symmetry: k·L / (n + 1)",
      steps: [
        `${nUnif} uniform draws divide [0, ${maxVal}] into ${nUnif + 1} equal expected intervals of length ${maxVal}/${nUnif + 1} = ${formatFrac(makeFrac(maxVal, nUnif + 1))}.`,
        `${askMax ? `E[max] = ${nUnif}/${nUnif + 1} × ${maxVal}` : `E[min] = 1/${nUnif + 1} × ${maxVal}`} = ${ansStr}.`,
      ],
      shortcutTip: "k-th smallest of n i.i.d. U(0, L) always has mean k·L / (n + 1).",
      summary: `${askMax ? `${nUnif}/${nUnif + 1}` : `1/${nUnif + 1}`} × ${maxVal} = ${ansStr}`,
    },
  };
}

// ---------------------------------------------------------------------------
// Family 5: Reroll, Stopping & Kelly
// ---------------------------------------------------------------------------

export function generateStoppingBettingProblem(
  difficulty: ProbDifficulty = "desk",
  rng: () => number = Math.random,
): MathProblem {
  const bucket = randInt(rng, 0, 3);

  // 0: Optimal 1-reroll (or 2-reroll on interview) die fair value
  if (bucket === 0) {
    if (difficulty === "interview" && rng() < 0.35) {
      // 2 optional rerolls on 6-sided die
      const ans = makeFrac(14, 3);
      const ansStr = formatFrac(ans);
      return {
        id: makeProbId(rng, "rr2"),
        op: "div",
        a: 14,
        b: 3,
        answer: fracToNumber(ans),
        answerKind: "fraction",
        answerDisplay: ansStr,
        acceptedAnswers: [ansStr],
        promptCategory: "Optimal Stopping",
        promptContext: "Roll a fair 6-sided die. You get up to 2 optional rerolls (final roll is your payoff).",
        displayText: "Fair Value (EV) = ?",
        spokenText: "Roll a fair 6-sided die with up to 2 optional rerolls, keeping your final roll. Fair value?",
        promptSubtitle: "Work backward from 1-reroll EV (4.25)",
        patternTag: "ev_reroll_stop",
        srKey: "ev_reroll_6_2",
        trapDistractors: buildProbTraps(ansStr, [
          { frac: makeFrac(17, 4), trapTag: "used_1_reroll_ev" },
          { frac: makeFrac(9, 2), trapTag: "rounded_half" },
          { frac: makeFrac(5, 1), trapTag: "overestimated_reroll" },
          { frac: makeFrac(7, 2), trapTag: "base_die_mean" },
        ]),
        trickOverride: {
          strategyName: "Backward Induction (Bellman Step)",
          steps: [
            "With 1 reroll left: keep {4,5,6}, reroll {1,2,3} → EV₁ = 17/4 = 4.25.",
            "On 1st roll: keep {5,6} (> 4.25), reroll {1,2,3,4} for EV₁ = 17/4.",
            "EV₂ = (5 + 6 + 4 × 17/4) / 6 = (11 + 17) / 6 = 28/6 = 14/3 (≈ 4.67).",
          ],
          shortcutTip: "Compute backward: only keep faces strictly above the remaining-game EV.",
          summary: "(11 + 17) ÷ 6 = 14/3",
        },
      };
    }

    const paid = difficulty !== "core" && rng() < 0.35;
    const sides = paid ? pickOne(rng, [6, 10, 20]) : pickOne(rng, [4, 6, 8, 10, 20]);
    const feeNum = paid ? 1 : 0; // fee = 0.5 (1/2)
    const rerollVal = subFrac(makeFrac(sides + 1, 2), makeFrac(feeNum, 2));
    let keepSum = 0;
    let rerollCount = 0;
    for (let x = 1; x <= sides; x += 1) {
      if (x > rerollVal.n / rerollVal.d) {
        keepSum += x;
      } else {
        rerollCount += 1;
      }
    }
    const ans = divFrac(
      addFrac(makeFrac(keepSum, 1), mulFrac(makeFrac(rerollCount, 1), rerollVal)),
      makeFrac(sides, 1),
    );
    const ansStr = formatFrac(ans);
    const baseMean = makeFrac(sides + 1, 2);

    return {
      id: makeProbId(rng, "rr1"),
      op: "div",
      a: sides,
      b: paid ? 0.5 : 1,
      answer: fracToNumber(ans),
      answerKind: "fraction",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Optimal Stopping",
      promptContext: paid
        ? `Roll a fair ${sides}-sided die. You may pay $0.50 once to reroll and keep the 2nd roll.`
        : `Roll a fair ${sides}-sided die. You may reroll once and must keep the 2nd roll.`,
      displayText: "Fair Value (EV) = ?",
      spokenText: paid
        ? `Roll a fair ${sides}-sided die. You may pay 50 cents once to reroll. Fair value?`
        : `Roll a fair ${sides}-sided die with 1 optional reroll. Fair value?`,
      promptSubtitle: "Keep rolls above reroll EV; reroll the rest",
      patternTag: "ev_reroll_stop",
      srKey: `ev_reroll:${sides}:${paid ? "paid" : "free"}`,
      trapDistractors: buildProbTraps(ansStr, [
        { frac: baseMean, trapTag: "forgot_optionality" },
        { frac: addFrac(ans, makeFrac(1, 2)), trapTag: "overestimated_reroll" },
        { frac: subFrac(ans, makeFrac(1, 2)), trapTag: "underestimated_reroll" },
        { frac: makeFrac(sides, 2), trapTag: "median_confusion" },
      ]),
      trickOverride: {
        strategyName: "Threshold Cutoff vs. Continuation EV",
        steps: [
          `Continuation EV if rerolling = ${formatFrac(baseMean)}${paid ? " − 0.5 = " + formatFrac(rerollVal) : ""}.`,
          `Keep the ${sides - rerollCount} top faces (sum ${keepSum}) and reroll the bottom ${rerollCount}.`,
          `EV = (${keepSum} + ${rerollCount} × ${formatFrac(rerollVal)}) / ${sides} = ${ansStr}.`,
        ],
        shortcutTip: "1-reroll cutoff is always the unconditional die mean (N+1)/2 minus any reroll cost.",
        summary: `Keep >${formatFrac(rerollVal)} → EV = ${ansStr}`,
      },
    };
  }

  // 1: Geometric waiting time E = 1/p
  if (bucket === 1) {
    const geomCases = [
      {
        key: "coin_h",
        ctx: "Flip a fair coin repeatedly.",
        ask: "Expected flips until 1st Head = ?",
        spoken: "Flip a fair coin until the first Head appears. Expected number of flips?",
        ans: 2,
        pStr: "1/2",
        traps: ["1", "3", "4"],
      },
      {
        key: "die_6",
        ctx: "Roll a fair 6-sided die repeatedly.",
        ask: "Expected rolls until 1st 6 = ?",
        spoken: "Roll a fair 6-sided die until the first 6. Expected number of rolls?",
        ans: 6,
        pStr: "1/6",
        traps: ["5", "3", "7"],
      },
      {
        key: "die_56",
        ctx: "Roll a fair 6-sided die repeatedly.",
        ask: "Expected rolls until a 5 or 6 = ?",
        spoken: "Roll a fair 6-sided die until rolling a 5 or 6. Expected number of rolls?",
        ans: 3,
        pStr: "1/3",
        traps: ["2", "4", "6"],
      },
      {
        key: "two_coins_hh",
        ctx: "Flip two fair coins together each round.",
        ask: "Expected rounds until both show Heads = ?",
        spoken: "Flip two fair coins together each round until both show Heads. Expected number of rounds?",
        ans: 4,
        pStr: "1/4",
        traps: ["2", "3", "6"],
      },
      {
        key: "two_dice_doubles",
        ctx: "Roll two fair 6-sided dice together each round.",
        ask: "Expected rounds until doubles = ?",
        spoken: "Roll two fair dice together each round until you roll doubles. Expected number of rounds?",
        ans: 6,
        pStr: "1/6",
        traps: ["3", "12", "5"],
      },
      {
        key: "biased_20pct",
        ctx: "Independent trial succeeds with probability p = 20%.",
        ask: "Expected trials until 1st success = ?",
        spoken: "An independent trial succeeds with probability 20 percent. Expected trials until the first success?",
        ans: 5,
        pStr: "1/5",
        traps: ["4", "10", "2.5"],
      },
    ];
    const g = pickOne(rng, geomCases);
    const ansStr = String(g.ans);
    return {
      id: makeProbId(rng, "geom"),
      op: "div",
      a: 1,
      b: g.ans,
      answer: g.ans,
      answerKind: "integer",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Waiting Time EV",
      promptContext: g.ctx,
      displayText: g.ask,
      spokenText: g.spoken,
      promptSubtitle: "Geometric distribution: E[T] = 1 / p",
      patternTag: "ev_reroll_stop",
      srKey: `ev_geom:${g.key}`,
      trapDistractors: buildProbTraps(
        ansStr,
        g.traps.map((lbl, i) => ({ label: lbl, trapTag: `geom_trap_${i}` })),
      ),
      trickOverride: {
        strategyName: "Geometric Reciprocal (1 / p)",
        steps: [
          `Per-trial success probability p = ${g.pStr}.`,
          `Expected trials including success = 1 / (${g.pStr}) = ${ansStr}.`,
        ],
        shortcutTip: "For independent trials with probability p, waiting time including the success is always 1/p.",
        summary: `1 ÷ (${g.pStr}) = ${ansStr}`,
      },
    };
  }

  // 2: Break-even probability
  if (bucket === 2) {
    const pairs = [
      { r: 10, w: 20 }, // 1/3
      { r: 15, w: 10 }, // 3/5
      { r: 20, w: 30 }, // 2/5
      { r: 30, w: 10 }, // 3/4
      { r: 25, w: 75 }, // 1/4
      { r: 40, w: 60 }, // 2/5
      { r: 30, w: 20 }, // 3/5
      { r: 10, w: 40 }, // 1/5
    ];
    const p = pickOne(rng, pairs);
    const ans = makeFrac(p.r, p.r + p.w);
    const ansStr = formatFrac(ans);
    const comp = subFrac(makeFrac(1, 1), ans);

    return {
      id: makeProbId(rng, "beven"),
      op: "div",
      a: p.r,
      b: p.r + p.w,
      answer: fracToNumber(ans),
      answerKind: "probability",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Break-Even Prob",
      promptContext: `Trade risks $${p.r} to profit $${p.w}.`,
      displayText: "Break-even win prob = ?",
      spokenText: `A trade risks ${p.r} dollars to profit ${p.w} dollars. What is the break-even win probability?`,
      promptSubtitle: "Solve p·W − (1−p)·R = 0 → p = R / (R + W)",
      patternTag: "ev_kelly_breakeven",
      srKey: `ev_breakeven:${p.r}:${p.w}`,
      trapDistractors: buildProbTraps(
        ansStr,
        [
          { frac: comp, trapTag: "complement_trap" },
          ...(p.r < p.w ? [{ frac: makeFrac(p.r, p.w), trapTag: "risk_over_win_trap" }] : []),
          { frac: makeFrac(1, 2), trapTag: "naive_half" },
          { frac: addFrac(ans, makeFrac(1, 10)), trapTag: "offset_tenth" },
        ],
        { probabilityOnly: true },
      ),
      trickOverride: {
        strategyName: "Break-Even Ratio R / (R + W)",
        steps: [
          `Total pot swing between loss and win = ${p.r} + ${p.w} = ${p.r + p.w}.`,
          `Break-even p = Risk / Total Swing = ${p.r}/${p.r + p.w} = ${ansStr} (${formatFracPct(ans)}).`,
        ],
        shortcutTip: "Think Risk / (Risk + Reward) — the numerator is always the amount you stand to lose.",
        summary: `${p.r} ÷ (${p.r}+${p.w}) = ${ansStr}`,
      },
    };
  }

  // 3: Kelly sizing (%)
  const kellyCases =
    difficulty === "core"
      ? [
          { b: 1, pPct: 60, half: false, ans: 20 },
          { b: 1, pPct: 70, half: false, ans: 40 },
          { b: 1, pPct: 75, half: false, ans: 50 },
          { b: 1, pPct: 65, half: false, ans: 30 },
          { b: 1, pPct: 60, half: true, ans: 10 },
          { b: 1, pPct: 70, half: true, ans: 20 },
        ]
      : [
          { b: 1, pPct: 55, half: false, ans: 10 },
          { b: 1, pPct: 65, half: false, ans: 30 },
          { b: 1, pPct: 70, half: true, ans: 20 },
          { b: 2, pPct: 50, half: false, ans: 25 },
          { b: 2, pPct: 60, half: false, ans: 40 },
          { b: 2, pPct: 70, half: false, ans: 55 },
          { b: 4, pPct: 40, half: false, ans: 25 },
          { b: 4, pPct: 60, half: false, ans: 50 },
          { b: 3, pPct: 55, half: false, ans: 40 },
          { b: 2, pPct: 60, half: true, ans: 20 },
        ];
  const kCase = pickOne(rng, kellyCases);
  const qPct = 100 - kCase.pPct;
  const fullKelly = ((kCase.b * kCase.pPct - qPct) / kCase.b);
  const ansNum = kCase.half ? fullKelly / 2 : fullKelly;
  const ansStr = cleanNumStr(ansNum, 2);

  return {
    id: makeProbId(rng, "kelly"),
    op: "mul",
    a: kCase.pPct,
    b: kCase.b,
    answer: ansNum,
    answerKind: Number.isInteger(ansNum) ? "integer" : "decimal",
    answerDisplay: ansStr,
    acceptedAnswers: [ansStr],
    promptCategory: "Kelly Sizing",
    promptContext: `${kCase.b === 1 ? "Even-money (1:1)" : `${kCase.b}:1 profit`} bet with ${kCase.pPct}% win probability.`,
    displayText: `${kCase.half ? "Half Kelly" : "Full Kelly"} stake (%) = ?`,
    spokenText: `${kCase.b} to 1 payoff bet with ${kCase.pPct} percent win probability. What is the ${kCase.half ? "Half Kelly" : "Full Kelly"} fraction in percent?`,
    promptSubtitle: "Enter percentage number (e.g. 25 for 25%)",
    patternTag: "ev_kelly_breakeven",
    srKey: `ev_kelly:${kCase.b}:${kCase.pPct}:${kCase.half ? "h" : "f"}`,
    trapDistractors: buildProbTraps(ansStr, [
      { label: cleanNumStr(kCase.pPct - qPct, 2), trapTag: "ignored_odds_b" },
      { label: cleanNumStr(kCase.half ? fullKelly : fullKelly / 2, 2), trapTag: "full_vs_half_kelly" },
      { label: String(kCase.pPct), trapTag: "raw_win_prob" },
      { label: cleanNumStr(ansNum + 10, 2), trapTag: "offset_10_pct" },
    ]),
    trickOverride: {
      strategyName: "Kelly Formula f* = (b·p − q) / b",
      steps: [
        `Odds b = ${kCase.b}, p = ${kCase.pPct}%, q = ${qPct}%.`,
        `Full Kelly = (${kCase.b}×${kCase.pPct}% − ${qPct}%) / ${kCase.b} = ${fullKelly}%.`,
        kCase.half ? `Half Kelly = ${fullKelly}% ÷ 2 = ${ansStr}%.` : `Stake = ${ansStr}%.`,
      ],
      shortcutTip: "For even-money (b=1), Kelly is simply 2p − 1 (or p − q). Divide by b when odds are b:1.",
      summary: `${kCase.half ? "½×" : ""}(${kCase.b}×${kCase.pPct}−${qPct})/${kCase.b} = ${ansStr}%`,
    },
  };
}

// ---------------------------------------------------------------------------
// Family 6: Odds, Implied Prob & Edge
// ---------------------------------------------------------------------------

export function generateOddsEdgeProblem(
  difficulty: ProbDifficulty = "desk",
  rng: () => number = Math.random,
): MathProblem {
  const bucket = randInt(rng, 0, 3);

  // 0: Decimal or Fractional odds -> implied prob
  if (bucket === 0) {
    if (rng() < 0.5) {
      const decPool = [
        { dec: "1.25", frac: makeFrac(4, 5) },
        { dec: "1.50", frac: makeFrac(2, 3) },
        { dec: "1.60", frac: makeFrac(5, 8) },
        { dec: "2.00", frac: makeFrac(1, 2) },
        { dec: "2.50", frac: makeFrac(2, 5) },
        { dec: "4.00", frac: makeFrac(1, 4) },
        { dec: "5.00", frac: makeFrac(1, 5) },
        { dec: "8.00", frac: makeFrac(1, 8) },
      ];
      const item = pickOne(rng, decPool);
      const ansStr = formatFrac(item.frac);
      const comp = subFrac(makeFrac(1, 1), item.frac);
      return {
        id: makeProbId(rng, "dodds"),
        op: "div",
        a: 1,
        b: Number.parseFloat(item.dec),
        answer: fracToNumber(item.frac),
        answerKind: "probability",
        answerDisplay: ansStr,
        acceptedAnswers: [ansStr],
        promptCategory: "Implied Prob",
        promptContext: `Decimal odds = ${item.dec}.`,
        displayText: "Implied probability = ?",
        spokenText: `Decimal odds ${item.dec}. What is the implied probability?`,
        promptSubtitle: `Enter fraction (${ansStr}), decimal, or % (${formatFracPct(item.frac)})`,
        patternTag: "prob_odds_convert",
        srKey: `odds_dec:${item.dec}`,
        trapDistractors: buildProbTraps(
          ansStr,
          [
            { frac: comp, trapTag: "complement_trap" },
            { frac: divFrac(item.frac, makeFrac(2, 1)), trapTag: "halved_prob" },
            { frac: addFrac(item.frac, makeFrac(1, 10)), trapTag: "offset_tenth" },
            { frac: makeFrac(1, Math.max(2, Math.round(Number.parseFloat(item.dec)) + 1)), trapTag: "treated_as_fractional" },
          ],
          { probabilityOnly: true },
        ),
        trickOverride: {
          strategyName: "Reciprocal Rule (1 / Decimal Odds)",
          steps: [`Implied probability = 1 / ${item.dec} = ${ansStr} (${formatFracPct(item.frac)}).`],
          shortcutTip: "Anchor 1.25→4/5, 1.50→2/3, 1.60→5/8, 2.50→2/5, 4.00→1/4, 5.00→1/5.",
          summary: `1 ÷ ${item.dec} = ${ansStr}`,
        },
      };
    }

    const fracPool = [
      { label: "3:2", num: 3, den: 2 },
      { label: "5:1", num: 5, den: 1 },
      { label: "7:3", num: 7, den: 3 },
      { label: "4:1", num: 4, den: 1 },
      { label: "2:3", num: 2, den: 3 },
      { label: "3:1", num: 3, den: 1 },
      { label: "5:3", num: 5, den: 3 },
    ];
    const item = pickOne(rng, fracPool);
    const ans = makeFrac(item.den, item.num + item.den);
    const ansStr = formatFrac(ans);
    const comp = makeFrac(item.num, item.num + item.den);
    return {
      id: makeProbId(rng, "fodds"),
      op: "div",
      a: item.den,
      b: item.num + item.den,
      answer: fracToNumber(ans),
      answerKind: "probability",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "Implied Prob",
      promptContext: `Fractional odds against = ${item.label} (profit ${item.num} per ${item.den} staked).`,
      displayText: "Implied win prob = ?",
      spokenText: `Fractional odds against are ${item.num} to ${item.den}. What is the implied win probability?`,
      promptSubtitle: "Convert a:b against into b / (a + b)",
      patternTag: "prob_odds_convert",
      srKey: `odds_frac:${item.label}`,
      trapDistractors: buildProbTraps(
        ansStr,
        [
          { frac: comp, trapTag: "swapped_for_against" },
          ...(item.den < item.num ? [{ frac: makeFrac(item.den, item.num), trapTag: "forgot_add_denom" }] : []),
          { frac: makeFrac(1, item.num + 1), trapTag: "assumed_b_equals_1" },
          { frac: addFrac(ans, makeFrac(1, 10)), trapTag: "offset_tenth" },
        ],
        { probabilityOnly: true },
      ),
      trickOverride: {
        strategyName: "Odds-to-Probability b / (a + b)",
        steps: [
          `Staking ${item.den} to profit ${item.num} means total swing = ${item.num} + ${item.den} = ${item.num + item.den}.`,
          `Implied probability = ${item.den} / ${item.num + item.den} = ${ansStr}.`,
        ],
        shortcutTip: "For odds a:b against, win probability is always b/(a+b) — smaller share when a > b.",
        summary: `${item.den}/(${item.num}+${item.den}) = ${ansStr}`,
      },
    };
  }

  // 1: American odds (+A / -A) -> implied prob
  if (bucket === 1) {
    const amerPool =
      difficulty === "core"
        ? [-200, -150, +100, +150, +200, +300]
        : [-400, -300, -200, -150, +100, +150, +200, +300, +400];
    const line = pickOne(rng, amerPool);
    const absLine = Math.abs(line);
    const ans =
      line < 0
        ? makeFrac(absLine, absLine + 100)
        : makeFrac(100, absLine + 100);
    const ansStr = formatFrac(ans);
    const comp = subFrac(makeFrac(1, 1), ans);
    const wrongFormula =
      line < 0 ? makeFrac(100, absLine) : makeFrac(100, absLine);

    return {
      id: makeProbId(rng, "amodds"),
      op: "div",
      a: line,
      b: 100,
      answer: fracToNumber(ans),
      answerKind: "probability",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "American Odds",
      promptContext: `American moneyline = ${line > 0 ? `+${line}` : line}.`,
      displayText: "Implied probability = ?",
      spokenText: `American odds ${line > 0 ? `plus ${line}` : `minus ${absLine}`}. Implied probability?`,
      promptSubtitle: line < 0 ? "|A| / (|A| + 100)" : "100 / (A + 100)",
      patternTag: "prob_odds_convert",
      srKey: `odds_amer:${line}`,
      trapDistractors: buildProbTraps(
        ansStr,
        [
          { frac: comp, trapTag: "sign_formula_inversion" },
          { frac: wrongFormula, trapTag: "missing_plus_100" },
          { frac: makeFrac(1, 2), trapTag: "naive_half" },
          { frac: makeFrac(absLine, absLine + 200), trapTag: "wrong_denom" },
          { frac: makeFrac(1, 3), trapTag: "offset_third" },
          { frac: makeFrac(2, 5), trapTag: "offset_two_fifths" },
        ],
        { probabilityOnly: true },
      ),
      trickOverride: {
        strategyName: line < 0 ? "Favorite |A|/(|A|+100)" : "Underdog 100/(A+100)",
        steps: [
          line < 0
            ? `Risk ${absLine} to win 100 → ${absLine} / (${absLine} + 100) = ${ansStr} (${formatFracPct(ans)}).`
            : `Risk 100 to win ${absLine} → 100 / (${absLine} + 100) = ${ansStr} (${formatFracPct(ans)}).`,
        ],
        shortcutTip: "Negative line means favorite (>50%), so |A| sits in the numerator; positive line means underdog (<50%).",
        summary: `${line > 0 ? `+${line}` : line} → ${ansStr}`,
      },
    };
  }

  // 2: No-Vig Fair Yes probability
  if (bucket === 2) {
    const books = [
      { pA: 60, pB: 60 }, // 1/2
      { pA: 63, pB: 42 }, // 3/5
      { pA: 48, pB: 72 }, // 2/5
      { pA: 75, pB: 50 }, // 3/5
      { pA: 45, pB: 60 }, // 3/7
      { pA: 60, pB: 50 }, // 6/11
      { pA: 56, pB: 64 }, // 7/15
      { pA: 66, pB: 44 }, // 3/5
    ];
    const book = pickOne(rng, difficulty === "core" ? books.slice(0, 4) : books);
    const total = book.pA + book.pB;
    const ans = makeFrac(book.pA, total);
    const ansStr = formatFrac(ans);
    const vig = total - 100;

    return {
      id: makeProbId(rng, "novig"),
      op: "div",
      a: book.pA,
      b: book.pB,
      answer: fracToNumber(ans),
      answerKind: "probability",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      promptCategory: "No-Vig Fair",
      promptContext: `Two-way binary market quotes Yes = ${book.pA}¢ / No = ${book.pB}¢.`,
      displayText: "No-vig fair P(Yes) = ?",
      spokenText: `Two-way binary market quotes Yes at ${book.pA} cents and No at ${book.pB} cents. What is the no-vig fair probability of Yes?`,
      promptSubtitle: "Normalize by total book sum: pA / (pA + pB)",
      patternTag: "ev_vig_edge",
      srKey: `ev_novig:${book.pA}:${book.pB}`,
      trapDistractors: buildProbTraps(
        ansStr,
        [
          { frac: makeFrac(book.pA, 100), trapTag: "raw_unnormalized" },
          { frac: subFrac(makeFrac(1, 1), ans), trapTag: "complement_trap" },
          { frac: makeFrac(Math.max(1, book.pA - Math.round(vig / 2)), 100), trapTag: "half_vig_sub_trap" },
          { frac: makeFrac(vig, 100), trapTag: "answered_vig_instead" },
        ],
        { probabilityOnly: true },
      ),
      trickOverride: {
        strategyName: "Proportional Vig Normalization",
        steps: [
          `Total book sum = ${book.pA} + ${book.pB} = ${total}¢ (vig = ${vig}%).`,
          `Fair P(Yes) = ${book.pA} / ${total} = ${ansStr} (${formatFracPct(ans)}).`,
        ],
        shortcutTip: "Divide Yes quote by (Yes + No) directly — simplify common factors like 15 or 21 immediately.",
        summary: `${book.pA} ÷ ${total} = ${ansStr}`,
      },
    };
  }

  // 3: Binary contract EV (positive & negative edge)
  const truePct = pickOne(rng, [25, 35, 40, 55, 60, 65, 75, 80]);
  const deltaPool = [-20, -15, -10, -5, 5, 10, 15, 20];
  const edge = pickOne(rng, deltaPool);
  const marketCents = Math.max(10, Math.min(90, truePct - edge));
  const actualEdge = truePct - marketCents;
  const stake = pickOne(rng, difficulty === "core" ? [100] : [50, 100, 200]);
  const ev = makeFrac(actualEdge * stake, 100);
  const evStr = formatFrac(ev);

  return {
    id: makeProbId(rng, "binedge"),
    op: actualEdge >= 0 ? "add" : "sub",
    a: truePct,
    b: marketCents,
    answer: fracToNumber(ev),
    answerKind: "fraction",
    answerDisplay: evStr,
    acceptedAnswers: [evStr],
    promptCategory: "Binary Trade EV",
    promptContext: `True P(Event) = ${truePct}%. Binary contract pays $${stake} if True, currently priced at ${marketCents}¢ ($${cleanNumStr((marketCents / 100) * stake, 2)}).`,
    displayText: "EV of buying 1 contract ($) = ?",
    spokenText: `True probability is ${truePct} percent. A binary contract pays ${stake} dollars if true and trades at ${marketCents} cents. Expected value in dollars of buying one contract?`,
    promptSubtitle: "(True Prob − Market Price) × Payout (can be negative)",
    patternTag: "ev_vig_edge",
    srKey: `ev_binary:${truePct}:${marketCents}:${stake}`,
    trapDistractors: buildProbTraps(evStr, [
      { frac: makeFrac(-actualEdge * stake, 100), trapTag: "sign_error" },
      { frac: makeFrac(actualEdge, 1), trapTag: "forgot_scale_or_cents" },
      { frac: makeFrac(truePct * stake, 100), trapTag: "gross_ev_not_net" },
      { frac: makeFrac((actualEdge + 10) * stake, 100), trapTag: "offset_10" },
    ]),
    trickOverride: {
      strategyName: "Edge × Notional Payout",
      steps: [
        `Fair value = ${truePct}% × $${stake} = $${cleanNumStr((truePct / 100) * stake, 2)}.`,
        `Edge = ${truePct}% − ${marketCents}% = ${actualEdge >= 0 ? `+${actualEdge}` : actualEdge}%.`,
        `Net EV = ${actualEdge}% × $${stake} = ${evStr}.`,
      ],
      shortcutTip: "Compute (p_true − p_market) in percentage points first, then multiply by payout/100.",
      summary: `(${truePct}% − ${marketCents}%) × $${stake} = ${evStr}`,
    },
  };
}

// ---------------------------------------------------------------------------
// Dispatchers
// ---------------------------------------------------------------------------

export function generateProbDrillProblem(
  drillId: ProbDrillId,
  difficulty: ProbDifficulty = "desk",
  rng: () => number = Math.random,
): MathProblem {
  switch (drillId) {
    case "prob_dice_coins":
      return generateDiceCoinsProblem(difficulty, rng);
    case "prob_cards_urns":
      return generateCardsUrnsProblem(difficulty, rng);
    case "prob_cond_bayes":
      return generateCondBayesProblem(difficulty, rng);
    case "ev_payoffs_linearity":
      return generateEvPayoffsProblem(difficulty, rng);
    case "ev_stopping_reroll":
      return generateStoppingBettingProblem(difficulty, rng);
    case "prob_odds_vig":
      return generateOddsEdgeProblem(difficulty, rng);
    case "prob_interview_gauntlet": {
      const effectiveDiff: ProbDifficulty =
        difficulty === "core" ? "desk" : difficulty;
      const pick = randInt(rng, 0, 5);
      if (pick === 0) return generateDiceCoinsProblem(effectiveDiff, rng);
      if (pick === 1) return generateCardsUrnsProblem(effectiveDiff, rng);
      if (pick === 2) return generateCondBayesProblem(effectiveDiff, rng);
      if (pick === 3) return generateEvPayoffsProblem(effectiveDiff, rng);
      if (pick === 4) return generateStoppingBettingProblem(effectiveDiff, rng);
      return generateOddsEdgeProblem(effectiveDiff, rng);
    }
    case "prob_quick_mix":
    default: {
      const pick = randInt(rng, 0, 5);
      if (pick === 0) return generateDiceCoinsProblem(difficulty, rng);
      if (pick === 1) return generateCardsUrnsProblem(difficulty, rng);
      if (pick === 2) return generateCondBayesProblem(difficulty, rng);
      if (pick === 3) return generateEvPayoffsProblem(difficulty, rng);
      if (pick === 4) return generateStoppingBettingProblem(difficulty, rng);
      return generateOddsEdgeProblem(difficulty, rng);
    }
  }
}

export function generateProbProblemByPattern(
  patternTag: string,
  difficulty: ProbDifficulty = "desk",
  rng: () => number = Math.random,
): MathProblem | null {
  const topic = mapPatternTagToProbTopic(patternTag);
  if (!topic) return null;
  for (let i = 0; i < 12; i += 1) {
    let prob: MathProblem;
    switch (topic) {
      case "dice_coins":
        prob = generateDiceCoinsProblem(difficulty, rng);
        break;
      case "cards_urns":
        prob = generateCardsUrnsProblem(difficulty, rng);
        break;
      case "cond_bayes":
        prob = generateCondBayesProblem(difficulty, rng);
        break;
      case "ev_payoffs":
        prob = generateEvPayoffsProblem(difficulty, rng);
        break;
      case "stopping_kelly":
        prob = generateStoppingBettingProblem(difficulty, rng);
        break;
      case "odds_edge":
        prob = generateOddsEdgeProblem(difficulty, rng);
        break;
    }
    if (prob.patternTag === patternTag || i === 11) {
      return prob;
    }
  }
  return null;
}
