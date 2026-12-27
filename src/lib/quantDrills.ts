import {
  analyzeProblemTrick,
  DRILL_PRESETS,
  generateProblem,
  type AnswerKind,
  type AttemptStatus,
  type DrillConfig,
  type MathProblem,
  type MinuteSplit,
  type Operation,
  type OtExamId,
  type QuantMcqOption,
  type QuantTrackId,
  type ResponseFormat,
  type SpacedCard,
} from "./math";
import {
  generateProbDrillProblem,
  generateProbProblemByPattern,
  isProbDrillId,
  isProbPatternTag,
} from "./probDrills";

export interface OtExamMeta {
  id: OtExamId;
  name: string;
  firmStyle: string;
  subtitle: string;
  badge: string;
  questionCount: number;
  durationSec: number;
  targetMs: number;
  correctPts: number;
  wrongPts: number;
  skipPts: number;
  passTarget: number;
  defaultResponseFormat: ResponseFormat;
}

export interface QuantTrackMeta {
  id: Exclude<QuantTrackId, "spaced_review">;
  name: string;
  subtitle: string;
  badge: string;
  example: string;
  focusCue: string;
  questionCount: number;
  targetMs: number;
  operations: Operation[];
}

export const OT_EXAM_PRESETS: OtExamMeta[] = [
  {
    id: "ot_optiver_80",
    name: "Optiver 80-in-8",
    firmStyle: "Optiver",
    subtitle:
      "80 mixed integers, decimals, fractions & % in 8 minutes with +1 / −1 negative marking.",
    badge: "80 Q · 8m · +1/−1 · Pass 55",
    questionCount: 80,
    durationSec: 480,
    targetMs: 5500,
    correctPts: 1,
    wrongPts: -1,
    skipPts: 0,
    passTarget: 55,
    defaultResponseFormat: "mcq",
  },
  {
    id: "ot_optiver_20",
    name: "Optiver 80-in-8 Mini (20Q)",
    firmStyle: "Optiver Sprint",
    subtitle:
      "2-minute high-pressure slice with +1 / −1 scoring and adversarial MCQ traps.",
    badge: "20 Q · 2m · +1/−1 · Pass 14",
    questionCount: 20,
    durationSec: 120,
    targetMs: 5500,
    correctPts: 1,
    wrongPts: -1,
    skipPts: 0,
    passTarget: 14,
    defaultResponseFormat: "mcq",
  },
  {
    id: "ot_flow_75",
    name: "Flow Traders 75-in-10",
    firmStyle: "Flow Traders",
    subtitle:
      "75 decimal, fraction, percentage & fast arithmetic questions in 10 minutes (+1 / −1).",
    badge: "75 Q · 10m · +1/−1 · Pass 52",
    questionCount: 75,
    durationSec: 600,
    targetMs: 7000,
    correctPts: 1,
    wrongPts: -1,
    skipPts: 0,
    passTarget: 52,
    defaultResponseFormat: "numeric",
  },
  {
    id: "ot_akuna_mixed",
    name: "Akuna / IMC Mixed Quant OT",
    firmStyle: "Akuna / IMC",
    subtitle:
      "30-question 5-minute gauntlet mixing arithmetic, missing-operands, sequences, EV & options.",
    badge: "30 Q · 5m · +1/−0.5 · Pass 22",
    questionCount: 30,
    durationSec: 300,
    targetMs: 8500,
    correctPts: 1,
    wrongPts: -0.5,
    skipPts: 0,
    passTarget: 22,
    defaultResponseFormat: "numeric",
  },
];

export const QUANT_TRACKS: QuantTrackMeta[] = [
  {
    id: "quant_decimals_fracs",
    name: "Decimals, Fractions & % / bps",
    subtitle:
      "Exact decimal products/divisions, reduced fractions, % changes, and basis-point conversions.",
    badge: "20 Q · 5.0s",
    example: "0.35 × 0.08 · 5/6 + 3/8 · 35 bps of $4k",
    focusCue:
      "Strip decimal points into integers first, track total decimal shifts, and clear common denominators early.",
    questionCount: 20,
    targetMs: 5000,
    operations: ["add", "sub", "mul", "div"],
  },
  {
    id: "quant_missing_compare",
    name: "Missing-Operand & Fast Comparisons",
    subtitle:
      "Solve ___ × 17 = 408 or cross-multiply inequality pairs (17/29 vs 23/39) without full division.",
    badge: "20 Q · 4.5s",
    example: "___ × 17 = 408 · 17/29 ? 23/39",
    focusCue:
      "Use units-digit inversion on missing factors and cross-multiplication or difference-of-squares on comparisons.",
    questionCount: 20,
    targetMs: 4500,
    operations: ["mul", "div", "sub"],
  },
  {
    id: "quant_sequences",
    name: "Number Sequences & Pattern Logic",
    subtitle:
      "2nd/3rd-order differences, interleaved dual series, geometric shifts, and power offsets.",
    badge: "15 Q · 12s",
    example: "3, 7, 15, 29, 51, ?",
    focusCue:
      "Compute Δ₁ immediately; if Δ₁ isn't constant, inspect Δ₂ or check odd/even positions independently.",
    questionCount: 15,
    targetMs: 12000,
    operations: ["add", "sub", "mul"],
  },
  {
    id: "quant_estimation_ev",
    name: "Estimation (±3%/5%), Roots & EV",
    subtitle:
      "Fermi bounds on huge products/ratios, powers/roots/logs, Rule of 72, and quick expected value.",
    badge: "18 Q · 7.0s",
    example: "347 × 812 (±3%) · √420 · Bag EV",
    focusCue:
      "Round one factor up and the other down proportionally to cancel error; bound roots between known squares.",
    questionCount: 18,
    targetMs: 7000,
    operations: ["mul", "div", "add"],
  },
  {
    id: "quant_chained_audio",
    name: "Chained Running-Total",
    subtitle:
      "Sequential 4–5 step mental buffer updates (visual pace or blind audio) with exact integers.",
    badge: "12 Q · 9.0s",
    example: "47 → +68 → −29 → ×3 → ÷2",
    focusCue:
      "Overwrite your single working-memory register after each step; never replay earlier steps from scratch.",
    questionCount: 12,
    targetMs: 9000,
    operations: ["add", "sub", "mul", "div"],
  },
  {
    id: "quant_options_desk",
    name: "Options & Desk Quick Math",
    subtitle:
      "Put-Call Parity (C − P = S − K), ATM Straddle (0.8·S·σ·√T), Delta-Gamma P&L, and Vig %.",
    badge: "15 Q · 7.0s",
    example: "0.8 × 100 × 20% × √0.25",
    focusCue:
      "Anchor Put-Call Parity as C − P = S − K (zero rate) and remember 0.8 × S × σ × √T for ATM straddles.",
    questionCount: 15,
    targetMs: 7000,
    operations: ["add", "sub", "mul"],
  },
];

export function getOtExamMeta(id: string | null | undefined): OtExamMeta | null {
  if (!id) return null;
  return OT_EXAM_PRESETS.find((e) => e.id === id) ?? null;
}

export function getQuantTrackMeta(
  id: string | null | undefined,
): QuantTrackMeta | null {
  if (!id) return null;
  return QUANT_TRACKS.find((t) => t.id === id) ?? null;
}

export function buildOtExamConfig(
  examId: OtExamId,
  prev: DrillConfig,
  overrides?: { responseFormat?: ResponseFormat; strictHideAnswer?: boolean },
): DrillConfig {
  const meta = getOtExamMeta(examId) ?? OT_EXAM_PRESETS[0];
  const base = structuredClone(DRILL_PRESETS.desk_pro.config);
  const responseFormat = overrides?.responseFormat ?? meta.defaultResponseFormat;
  const strictHideAnswer = overrides?.strictHideAnswer ?? true;
  return {
    ...base,
    preset: "targeted",
    format: "timed",
    submissionMode: "enter",
    durationSec: meta.durationSec,
    questionCount: meta.questionCount,
    targetMs: meta.targetMs,
    operations: ["add", "sub", "mul", "div"],
    ranges: {
      ...base.ranges,
      sub: { ...base.ranges.sub, allowNegative: true },
    },
    mode: "visual",
    blindVoiceMode: prev.blindVoiceMode,
    speechRate: prev.speechRate,
    targetedDrillId: meta.id,
    targetedDrillLabel: meta.name,
    targetPatternTag: null,
    seededProblems: undefined,
    seededSpacedCards: undefined,
    responseFormat,
    examRule: {
      correctPts: meta.correctPts,
      wrongPts: meta.wrongPts,
      skipPts: meta.skipPts,
      passTarget: meta.passTarget,
      label: `${meta.correctPts > 0 ? `+${meta.correctPts}` : meta.correctPts} / ${meta.wrongPts} · Pass ${meta.passTarget}`,
      strictHideAnswer,
    },
  };
}

export function buildQuantTrackConfig(
  trackId: Exclude<QuantTrackId, "spaced_review">,
  prev: DrillConfig,
): DrillConfig {
  const meta = getQuantTrackMeta(trackId) ?? QUANT_TRACKS[0];
  const base = structuredClone(DRILL_PRESETS.desk_pro.config);
  return {
    ...base,
    preset: "targeted",
    format: "fixed",
    submissionMode: "enter",
    durationSec: 300,
    questionCount: meta.questionCount,
    targetMs: meta.targetMs,
    operations: meta.operations,
    ranges: {
      ...base.ranges,
      sub: { ...base.ranges.sub, allowNegative: true },
    },
    mode:
      trackId === "quant_chained_audio"
        ? prev.mode
        : prev.mode === "voice_handsfree"
          ? "voice_keys"
          : "visual",
    blindVoiceMode: prev.blindVoiceMode,
    speechRate: prev.speechRate,
    targetedDrillId: meta.id,
    targetedDrillLabel: meta.name,
    targetPatternTag: null,
    seededProblems: undefined,
    seededSpacedCards: undefined,
    responseFormat: "numeric",
    examRule: null,
  };
}

export function buildSpacedReviewConfig(
  cards: SpacedCard[],
  prev: DrillConfig,
): DrillConfig {
  const nowMs = Date.now();
  const sorted = [...cards].sort((a, b) => {
    const aDue = Date.parse(a.dueAt) <= nowMs ? 0 : 1;
    const bDue = Date.parse(b.dueAt) <= nowMs ? 0 : 1;
    if (aDue !== bDue) return aDue - bDue;
    return a.dueAt.localeCompare(b.dueAt);
  });
  const selected = sorted.slice(0, 20);
  const ops = Array.from(new Set(selected.map((c) => c.op)));
  const base = structuredClone(DRILL_PRESETS.weakness_drill.config);
  return {
    ...base,
    preset: "targeted",
    format: "fixed",
    submissionMode: "enter",
    questionCount: Math.max(1, selected.length),
    targetMs: prev.targetMs,
    operations: ops.length > 0 ? ops : ["add", "sub", "mul", "div"],
    ranges: {
      ...base.ranges,
      sub: {
        ...base.ranges.sub,
        allowNegative: selected.some((c) => c.answer < 0) || prev.ranges.sub.allowNegative,
      },
    },
    mode: prev.mode,
    blindVoiceMode: prev.blindVoiceMode,
    speechRate: prev.speechRate,
    targetedDrillId: "spaced_review",
    targetedDrillLabel: "Spaced Review (SM-2)",
    targetPatternTag: null,
    seededProblems: undefined,
    seededSpacedCards: selected,
    responseFormat: "numeric",
    examRule: null,
  };
}

function randInt(min: number, max: number): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

function pickOne<T>(arr: readonly T[]): T {
  return arr[randInt(0, arr.length - 1)];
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

function formatScaledDecimal(scaledInt: number, scalePow10: number): string {
  if (scalePow10 <= 1) return String(scaledInt);
  const sign = scaledInt < 0 ? "-" : "";
  const abs = Math.abs(scaledInt);
  const decimals = Math.round(Math.log10(scalePow10));
  const padded = String(abs).padStart(decimals + 1, "0");
  const whole = padded.slice(0, padded.length - decimals);
  const frac = padded.slice(padded.length - decimals).replace(/0+$/, "");
  return frac ? `${sign}${whole}.${frac}` : `${sign}${whole}`;
}

function roundClean(num: number, decimals = 6): number {
  return Number(num.toFixed(decimals));
}

function makeQuantId(suffix = "q"): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${suffix}`;
}

// ---------------------------------------------------------------------------
// Specialized Generators
// ---------------------------------------------------------------------------

function generateDecimalsFracsPctProblem(): MathProblem {
  const bucket = randInt(0, 3);

  // 0: Exact Decimal Multiplication
  if (bucket === 0) {
    let aInt = randInt(12, 95);
    if (aInt % 10 === 0) aInt += 3;
    let bInt = randInt(4, 88);
    if (bInt % 10 === 0) bInt += 4;
    const scaleA = pickOne([10, 100]);
    const scaleB = pickOne([10, 100]);
    const prodInt = aInt * bInt;
    const totalScale = scaleA * scaleB;
    const aStr = formatScaledDecimal(aInt, scaleA);
    const bStr = formatScaledDecimal(bInt, scaleB);
    const ansStr = formatScaledDecimal(prodInt, totalScale);
    const ansNum = roundClean(prodInt / totalScale, 6);
    const shiftDigits = Math.round(Math.log10(totalScale));
    return {
      id: makeQuantId("dec"),
      op: "mul",
      a: roundClean(aInt / scaleA, 4),
      b: roundClean(bInt / scaleB, 4),
      answer: ansNum,
      answerKind: Number.isInteger(ansNum) ? "integer" : "decimal",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      displayText: `${aStr} × ${bStr}`,
      spokenText: `${aStr} times ${bStr}`,
      promptSubtitle: "Exact decimal product",
      patternTag: "decimal_mul",
      srKey: `decimal_mul:${aStr}:${bStr}`,
      trickOverride: {
        strategyName: "Integer Product + Decimal Shift",
        steps: [
          `Strip decimals and multiply integers: ${aInt} × ${bInt} = ${prodInt}.`,
          `Count total decimal places (${Math.round(Math.log10(scaleA))} + ${Math.round(Math.log10(scaleB))} = ${shiftDigits}).`,
          `Shift decimal left ${shiftDigits} places → ${ansStr}.`,
        ],
        shortcutTip:
          "Never track decimals during multiplication; multiply integers cleanly, then apply the combined shift at the end.",
        summary: `${aInt}×${bInt} = ${prodInt} → ${ansStr}`,
      },
    };
  }

  // 1: Exact Decimal Division
  if (bucket === 1) {
    let dInt = randInt(12, 48);
    if (dInt % 10 === 0) dInt += 3;
    let qInt = randInt(12, 95);
    if (qInt % 10 === 0) qInt += 4;
    const dScale = pickOne([10, 100]);
    const qScale = pickOne([1, 10]);
    const numInt = dInt * qInt;
    const numScale = dScale * qScale;
    const dividendStr = formatScaledDecimal(numInt, numScale);
    const divisorStr = formatScaledDecimal(dInt, dScale);
    const ansStr = formatScaledDecimal(qInt, qScale);
    const ansNum = roundClean(qInt / qScale, 6);
    return {
      id: makeQuantId("ddiv"),
      op: "div",
      a: roundClean(numInt / numScale, 4),
      b: roundClean(dInt / dScale, 4),
      answer: ansNum,
      answerKind: Number.isInteger(ansNum) ? "integer" : "decimal",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      displayText: `${dividendStr} ÷ ${divisorStr}`,
      spokenText: `${dividendStr} divided by ${divisorStr}`,
      promptSubtitle: "Scale numerator & denominator equally",
      patternTag: "decimal_div",
      srKey: `decimal_div:${dividendStr}:${divisorStr}`,
      trickOverride: {
        strategyName: "Power-of-10 Scaling",
        steps: [
          `Multiply both sides by ${dScale} to clear the divisor decimal: ${formatScaledDecimal(numInt * dScale, numScale)} ÷ ${dInt}.`,
          `Divide integers/clean tenths → ${ansStr}.`,
        ],
        shortcutTip:
          "Shift the decimal point identically in dividend and divisor until the divisor is a clean whole integer.",
        summary: `Clear divisor ×${dScale} → ${ansStr}`,
      },
    };
  }

  // 2: Fraction Arithmetic (reduced a/b)
  if (bucket === 2) {
    const denoms = [2, 3, 4, 5, 6, 8, 9, 10, 12];
    const d1 = pickOne(denoms);
    let d2 = pickOne(denoms);
    if (d1 === d2) d2 = d1 === 8 ? 6 : 8;
    const n1 = randInt(1, d1 - 1);
    const n2 = randInt(1, d2 - 1);
    const fracOp = pickOne(["add", "sub", "mul", "div"] as const);

    let resNum = 0;
    let resDen = 1;
    let sym = "+";
    let spokenOp = "plus";

    if (fracOp === "add") {
      resNum = n1 * d2 + n2 * d1;
      resDen = d1 * d2;
      sym = "+";
      spokenOp = "plus";
    } else if (fracOp === "sub") {
      const lhs = n1 * d2;
      const rhs = n2 * d1;
      resNum = lhs >= rhs ? lhs - rhs : rhs - lhs;
      const leftStr = lhs >= rhs ? `${n1}/${d1}` : `${n2}/${d2}`;
      const rightStr = lhs >= rhs ? `${n2}/${d2}` : `${n1}/${d1}`;
      resDen = d1 * d2;
      if (resNum === 0) resNum = 1;
      const g = gcd(resNum, resDen);
      const rN = resNum / g;
      const rD = resDen / g;
      const ansStr = rD === 1 ? String(rN) : `${rN}/${rD}`;
      const ansVal = roundClean(rN / rD, 6);
      return {
        id: makeQuantId("frac"),
        op: "sub",
        a: n1,
        b: n2,
        answer: ansVal,
        answerKind: rD === 1 ? "integer" : "fraction",
        answerDisplay: ansStr,
        acceptedAnswers: [ansStr],
        displayText: `${leftStr} − ${rightStr}`,
        spokenText: `${leftStr} minus ${rightStr}`,
        promptSubtitle: "Enter reduced fraction (a/b) or decimal",
        patternTag: "fraction_ops",
        srKey: `frac:sub:${leftStr}:${rightStr}`,
        trickOverride: {
          strategyName: "Common Denominator Butterfly",
          steps: [
            `Cross-multiply numerators over shared denominator ${d1 * d2}.`,
            `Reduce by GCD (${g}) → ${ansStr}.`,
          ],
          shortcutTip:
            "Convert fractions with denominators 2, 4, 5, 8, 10 to decimals or scale to LCM immediately.",
          summary: `${leftStr} − ${rightStr} = ${ansStr}`,
        },
      };
    } else if (fracOp === "mul") {
      resNum = n1 * n2;
      resDen = d1 * d2;
      sym = "×";
      spokenOp = "times";
    } else {
      resNum = n1 * d2;
      resDen = d1 * n2;
      sym = "÷";
      spokenOp = "divided by";
    }

    const g = gcd(resNum, resDen);
    const rN = resNum / g;
    const rD = resDen / g;
    const ansStr = rD === 1 ? String(rN) : `${rN}/${rD}`;
    const ansVal = roundClean(rN / rD, 6);
    return {
      id: makeQuantId("frac"),
      op: fracOp,
      a: n1,
      b: n2,
      answer: ansVal,
      answerKind: rD === 1 ? "integer" : "fraction",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      displayText: `${n1}/${d1} ${sym} ${n2}/${d2}`,
      spokenText: `${n1} over ${d1} ${spokenOp} ${n2} over ${d2}`,
      promptSubtitle: "Enter reduced fraction (a/b) or decimal",
      patternTag: "fraction_ops",
      srKey: `frac:${fracOp}:${n1}/${d1}:${n2}/${d2}`,
      trickOverride: {
        strategyName:
          fracOp === "div"
            ? "Invert & Cross-Cancel"
            : fracOp === "mul"
              ? "Cross-Cancel Before Multiplying"
              : "LCM Numerator Merge",
        steps: [
          fracOp === "div"
            ? `Flip second fraction: (${n1}/${d1}) × (${d2}/${n2}) = ${resNum}/${resDen}.`
            : fracOp === "mul"
              ? `Multiply & simplify (${n1}×${n2})/(${d1}×${d2}) = ${resNum}/${resDen}.`
              : `Combine over ${resDen}: ${resNum}/${resDen}.`,
          `Divide top and bottom by GCD ${g} → ${ansStr}.`,
        ],
        shortcutTip:
          "Always cross-cancel common factors diagonally before multiplying numerators and denominators.",
        summary: `Reduce by ÷${g} → ${ansStr}`,
      },
    };
  }

  // 3: Percentages & Basis Points
  const subType = randInt(0, 1);
  if (subType === 0) {
    const pctChoices = [
      { pct: 12.5, mult: 8, basePool: [160, 240, 320, 480, 640, 720] },
      { pct: 15, mult: 20, basePool: [140, 220, 260, 340, 420, 680] },
      { pct: 37.5, mult: 8, basePool: [160, 240, 320, 400, 560] },
      { pct: 7.5, mult: 40, basePool: [200, 400, 600, 800, 1200] },
      { pct: 22, mult: 50, basePool: [150, 250, 350, 450] },
    ];
    const item = pickOne(pctChoices);
    const base = pickOne(item.basePool);
    const ans = roundClean((item.pct / 100) * base, 4);
    const ansStr = String(ans);
    return {
      id: makeQuantId("pct"),
      op: "mul",
      a: item.pct,
      b: base,
      answer: ans,
      answerKind: Number.isInteger(ans) ? "integer" : "decimal",
      answerDisplay: ansStr,
      acceptedAnswers: [ansStr],
      displayText: `${item.pct}% of ${base}`,
      spokenText: `${item.pct} percent of ${base}`,
      promptSubtitle: "Percentage benchmark calculation",
      patternTag: "pct_bps",
      srKey: `pct:${item.pct}:${base}`,
      trickOverride: {
        strategyName: "Fraction / 10%-5% Decomposition",
        steps: [
          item.pct === 12.5
            ? `Recognize 12.5% = 1/8: ${base} ÷ 8 = ${ansStr}.`
            : item.pct === 37.5
              ? `Recognize 37.5% = 3/8: (${base} ÷ 8) × 3 = ${base / 8} × 3 = ${ansStr}.`
              : `Take 10% (${base * 0.1}) and scale/adjust cleanly → ${ansStr}.`,
        ],
        shortcutTip:
          "Memorize 1/8 = 12.5%, 3/8 = 37.5%, 1/16 = 6.25%, and decompose odd percentages via 10% + 5% + 1%.",
        summary: `${item.pct}% × ${base} = ${ansStr}`,
      },
    };
  }

  const bps = pickOne([15, 25, 35, 45, 75, 125, 150]);
  const notional = pickOne([2000, 4000, 6000, 8000, 10000, 20000]);
  const ans = roundClean((bps / 10_000) * notional, 4);
  const ansStr = String(ans);
  return {
    id: makeQuantId("bps"),
    op: "mul",
    a: bps,
    b: notional,
    answer: ans,
    answerKind: Number.isInteger(ans) ? "integer" : "decimal",
    answerDisplay: ansStr,
    acceptedAnswers: [ansStr],
    displayText: `${bps} bps of ${notional.toLocaleString("en-US")}`,
    spokenText: `${bps} basis points of ${notional}`,
    promptSubtitle: "1 bps = 0.01% = 1 / 10,000",
    patternTag: "pct_bps",
    srKey: `bps:${bps}:${notional}`,
    trickOverride: {
      strategyName: "Basis Point Scaling (1 bps = 10⁻⁴)",
      steps: [
        `Divide notional by 10,000 first: ${notional} ÷ 10,000 = ${notional / 10_000}.`,
        `Multiply by ${bps}: ${bps} × ${notional / 10_000} = ${ansStr}.`,
      ],
      shortcutTip:
        "100 bps = 1%. Strip 4 zeros from the notional immediately, then multiply by the bps count.",
      summary: `(${notional} ÷ 10,000) × ${bps} = ${ansStr}`,
    },
  };
}

function generateMissingOrCompareProblem(forceMode?: "missing" | "compare"): MathProblem {
  const isCompare = forceMode === "compare" || (forceMode === undefined && Math.random() < 0.5);

  if (!isCompare) {
    const type = randInt(0, 2);
    if (type === 0) {
      let x = randInt(12, 48);
      if (x % 10 === 0) x += 3;
      let factor = randInt(13, 39);
      if (factor % 10 === 0) factor += 4;
      const product = x * factor;
      const leftBlank = Math.random() < 0.5;
      return {
        id: makeQuantId("miss"),
        op: "div",
        a: product,
        b: factor,
        answer: x,
        answerKind: "integer",
        answerDisplay: String(x),
        acceptedAnswers: [String(x)],
        displayText: leftBlank ? `___ × ${factor} = ${product}` : `${factor} × ___ = ${product}`,
        spokenText: `blank times ${factor} equals ${product}`,
        promptSubtitle: "Solve for the missing factor",
        patternTag: "missing_operand",
        srKey: `miss_mul:${product}:${factor}`,
        trickOverride: analyzeProblemTrick("div", product, factor, x),
      };
    }

    if (type === 1) {
      const scale = pickOne([10, 100]);
      const quotient = pickOne([4, 5, 6, 8, 12, 15, 20, 40, 60, 80]);
      const divisorInt = randInt(3, 18);
      const dividendInt = divisorInt * quotient;
      const dividendStr = formatScaledDecimal(dividendInt, scale);
      const quotStr = formatScaledDecimal(quotient * (scale === 100 ? 1 : 10), 100);
      const rightVal = Number.parseFloat(quotStr);
      const ans = roundClean(Number.parseFloat(dividendStr) / rightVal, 4);
      const ansStr = String(ans);
      return {
        id: makeQuantId("missd"),
        op: "div",
        a: Number.parseFloat(dividendStr),
        b: rightVal,
        answer: ans,
        answerKind: Number.isInteger(ans) ? "integer" : "decimal",
        answerDisplay: ansStr,
        acceptedAnswers: [ansStr],
        displayText: `${dividendStr} ÷ ___ = ${quotStr}`,
        spokenText: `${dividendStr} divided by blank equals ${quotStr}`,
        promptSubtitle: "Solve for the missing divisor",
        patternTag: "missing_operand",
        srKey: `miss_div:${dividendStr}:${quotStr}`,
        trickOverride: {
          strategyName: "Swap Divisor & Quotient",
          steps: [
            `Rewrite ${dividendStr} ÷ x = ${quotStr} as x = ${dividendStr} ÷ ${quotStr}.`,
            `Scale decimals equally → ${ansStr}.`,
          ],
          shortcutTip:
            "When the divisor is missing (A ÷ ___ = B), divide A ÷ B directly after clearing decimals.",
          summary: `${dividendStr} ÷ ${quotStr} = ${ansStr}`,
        },
      };
    }

    const total = randInt(320, 940);
    const missing = randInt(115, total - 85);
    const rhs = total - missing;
    return {
      id: makeQuantId("misss"),
      op: "sub",
      a: total,
      b: rhs,
      answer: missing,
      answerKind: "integer",
      answerDisplay: String(missing),
      acceptedAnswers: [String(missing)],
      displayText: `${total} − ___ = ${rhs}`,
      spokenText: `${total} minus blank equals ${rhs}`,
      promptSubtitle: "Solve for the missing subtrahend",
      patternTag: "missing_operand",
      srKey: `miss_sub:${total}:${rhs}`,
      trickOverride: analyzeProblemTrick("sub", total, rhs, missing),
    };
  }

  // Fast Comparisons (<, =, >)
  const compKind = randInt(0, 2);
  if (compKind === 0) {
    const d1 = randInt(17, 47);
    const d2 = randInt(19, 53);
    const n1 = randInt(7, d1 - 3);
    const n2 = Math.max(5, Math.min(d2 - 2, Math.round((n1 / d1) * d2) + randInt(-2, 2)));
    const lhs = n1 * d2;
    const rhs = n2 * d1;
    const ans = lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
    const sym = ans < 0 ? "<" : ans > 0 ? ">" : "=";
    return {
      id: makeQuantId("cmpf"),
      op: "div",
      a: n1,
      b: d1,
      answer: ans,
      answerKind: "comparison",
      answerDisplay: sym,
      acceptedAnswers: [sym],
      displayText: `${n1}/${d1}  ?  ${n2}/${d2}`,
      spokenText: `Compare ${n1} over ${d1} versus ${n2} over ${d2}`,
      promptSubtitle: "Choose <, =, or > using cross-multiplication",
      patternTag: "fast_compare",
      srKey: `cmp_frac:${n1}/${d1}:${n2}/${d2}`,
      trickOverride: {
        strategyName: "Cross-Multiplication",
        steps: [
          `Left cross product: ${n1} × ${d2} = ${lhs}.`,
          `Right cross product: ${n2} × ${d1} = ${rhs}.`,
          `Since ${lhs} ${sym} ${rhs}, ${n1}/${d1} ${sym} ${n2}/${d2}.`,
        ],
        shortcutTip:
          "Never convert fractions to decimals when comparing two ratios — cross-multiply A×D vs B×C.",
        summary: `${lhs} ${sym} ${rhs} → ${sym}`,
      },
    };
  }

  if (compKind === 1) {
    const m = randInt(22, 68);
    const d = randInt(1, 5);
    const rhsA = m - d;
    const rhsB = m + d;
    const flip = Math.random() < 0.5;
    const lhsText = flip ? `${rhsA} × ${rhsB}` : `${m}²`;
    const rhsText = flip ? `${m}²` : `${rhsA} × ${rhsB}`;
    const ans = flip ? -1 : 1;
    const sym = ans < 0 ? "<" : ">";
    return {
      id: makeQuantId("cmps"),
      op: "mul",
      a: m,
      b: rhsA,
      answer: ans,
      answerKind: "comparison",
      answerDisplay: sym,
      acceptedAnswers: [sym],
      displayText: `${lhsText}  ?  ${rhsText}`,
      spokenText: `Compare ${lhsText} versus ${rhsText}`,
      promptSubtitle: "Choose <, =, or > without multiplying out",
      patternTag: "fast_compare",
      srKey: `cmp_sq:${m}:${d}:${flip ? "L" : "R"}`,
      trickOverride: {
        strategyName: "AM-GM / Difference of Squares",
        steps: [
          `Notice (${m} − ${d})(${m} + ${d}) = ${m}² − ${d}², which is strictly ${d * d} less than ${m}².`,
          `Therefore ${lhsText} ${sym} ${rhsText}.`,
        ],
        shortcutTip:
          "For fixed sum, the product is maximized at the midpoint square m².",
        summary: `m² > (m−d)(m+d) by ${d * d} → ${sym}`,
      },
    };
  }

  const aInt = randInt(24, 68);
  const bInt = randInt(24, 68);
  const exact = roundClean((aInt / 100) * bInt, 4);
  const delta = pickOne([-1.2, -0.5, 0.5, 1.4]);
  const benchmark = roundClean(exact + delta, 2);
  const ans = exact < benchmark ? -1 : exact > benchmark ? 1 : 0;
  const sym = ans < 0 ? "<" : ans > 0 ? ">" : "=";
  return {
    id: makeQuantId("cmpd"),
    op: "mul",
    a: aInt / 100,
    b: bInt,
    answer: ans,
    answerKind: "comparison",
    answerDisplay: sym,
    acceptedAnswers: [sym],
    displayText: `0.${aInt} × ${bInt}  ?  ${benchmark}`,
    spokenText: `Compare 0.${aInt} times ${bInt} versus ${benchmark}`,
    promptSubtitle: "Choose <, =, or > using quick bounds",
    patternTag: "fast_compare",
    srKey: `cmp_dec:${aInt}:${bInt}:${benchmark}`,
    trickOverride: {
      strategyName: "Anchor Percentage Bound",
      steps: [
        `Compute ${aInt}% of ${bInt} = ${exact}.`,
        `Compare against ${benchmark} → ${exact} ${sym} ${benchmark}.`,
      ],
      shortcutTip:
        "Anchor against 25%, 33.3%, or 50% first; only compute exact tenths when the gap is tight.",
      summary: `${exact} ${sym} ${benchmark}`,
    },
  };
}

function generateSequenceProblem(): MathProblem {
  const kind = randInt(0, 5);

  if (kind === 0) {
    // 2nd-order constant difference
    let x = randInt(2, 18);
    let d = randInt(3, 11);
    const dd = pickOne([-3, -2, 2, 3, 4, 5, 6]);
    const terms: number[] = [x];
    for (let i = 0; i < 5; i += 1) {
      x += d;
      terms.push(x);
      d += dd;
    }
    const ans = terms[5];
    const shown = terms.slice(0, 5);
    return {
      id: makeQuantId("seq2"),
      op: "add",
      a: shown[4],
      b: d - dd,
      answer: ans,
      answerKind: "integer",
      answerDisplay: String(ans),
      acceptedAnswers: [String(ans)],
      displayText: `${shown.join(", ")}, ?`,
      spokenText: `Sequence: ${shown.join(", ")}, what comes next?`,
      promptSubtitle: "Find the next term in the sequence",
      patternTag: "seq_2nd_diff",
      srKey: `seq2:${shown.slice(0, 3).join(",")}`,
      trickOverride: {
        strategyName: "2nd-Order Difference Table",
        steps: [
          `1st differences: ${shown.slice(1).map((v, i) => v - shown[i]).join(", ")}.`,
          `2nd difference is constant (${dd >= 0 ? `+${dd}` : dd}).`,
          `Next step = ${(shown[4] - shown[3]) + dd} → ${shown[4]} + ${(shown[4] - shown[3]) + dd} = ${ans}.`,
        ],
        shortcutTip:
          "Write or subvocalize the first differences immediately; constant second differences solve most quadratic series in <5s.",
        summary: `Δ₂ = ${dd} → ${ans}`,
      },
    };
  }

  if (kind === 1) {
    // 3rd-order difference
    let x = randInt(1, 9);
    let d1 = randInt(2, 7);
    let d2 = randInt(1, 5);
    const d3 = pickOne([1, 2, 3]);
    const terms: number[] = [x];
    for (let i = 0; i < 6; i += 1) {
      x += d1;
      terms.push(x);
      d1 += d2;
      d2 += d3;
    }
    const shown = terms.slice(0, 6);
    const ans = terms[6];
    return {
      id: makeQuantId("seq3"),
      op: "add",
      a: shown[5],
      b: ans - shown[5],
      answer: ans,
      answerKind: "integer",
      answerDisplay: String(ans),
      acceptedAnswers: [String(ans)],
      displayText: `${shown.join(", ")}, ?`,
      spokenText: `Sequence: ${shown.join(", ")}, next term?`,
      promptSubtitle: "Find the next term (check Δ₁, Δ₂, Δ₃)",
      patternTag: "seq_3rd_diff",
      srKey: `seq3:${shown.slice(0, 3).join(",")}`,
      trickOverride: {
        strategyName: "3rd-Order Difference Cascade",
        steps: [
          `Δ₁ = ${shown.slice(1).map((v, i) => v - shown[i]).join(", ")}.`,
          `Δ₂ rises by constant Δ₃ = +${d3}.`,
          `Add final step ${ans - shown[5]} to ${shown[5]} → ${ans}.`,
        ],
        shortcutTip:
          "If Δ₂ grows linearly, step down one more level (Δ₃) and propagate upward right-to-left.",
        summary: `Δ₃ = +${d3} → ${ans}`,
      },
    };
  }

  if (kind === 2) {
    // Interleaved dual sequence
    const a0 = randInt(5, 22);
    const da = pickOne([4, 6, 7, 9, -3]);
    const b0 = randInt(40, 80);
    const db = pickOne([-5, -4, 3, 8]);
    const terms = [a0, b0, a0 + da, b0 + db, a0 + 2 * da, b0 + 2 * db];
    const ans = a0 + 3 * da;
    return {
      id: makeQuantId("seqi"),
      op: "add",
      a: terms[4],
      b: da,
      answer: ans,
      answerKind: "integer",
      answerDisplay: String(ans),
      acceptedAnswers: [String(ans)],
      displayText: `${terms.join(", ")}, ?`,
      spokenText: `Sequence: ${terms.join(", ")}, next term?`,
      promptSubtitle: "Check alternating odd/even indices",
      patternTag: "seq_interleaved",
      srKey: `seqi:${a0}:${da}:${b0}:${db}`,
      trickOverride: {
        strategyName: "Interleaved Odd / Even Subseries",
        steps: [
          `Odd positions (1, 3, 5, 7): ${terms[0]}, ${terms[2]}, ${terms[4]}, ? (step ${da >= 0 ? `+${da}` : da}).`,
          `Even positions (2, 4, 6): ${terms[1]}, ${terms[3]}, ${terms[5]} (step ${db >= 0 ? `+${db}` : db}).`,
          `7th term belongs to odd subseries: ${terms[4]} + (${da}) = ${ans}.`,
        ],
        shortcutTip:
          "Whenever values jump up and down erratically, immediately test odd-indexed and even-indexed terms separately.",
        summary: `Odd subseries step ${da} → ${ans}`,
      },
    };
  }

  if (kind === 3) {
    // Geometric + constant offset: x_n = r * x_{n-1} + c
    const r = pickOne([2, 3]);
    const c = pickOne([-5, -3, -1, 1, 2, 3, 5, 7]);
    let x = randInt(3, 9);
    const terms: number[] = [x];
    for (let i = 0; i < 5; i += 1) {
      x = r * x + c;
      terms.push(x);
    }
    const shown = terms.slice(0, 5);
    const ans = terms[5];
    return {
      id: makeQuantId("seqg"),
      op: "mul",
      a: shown[4],
      b: r,
      answer: ans,
      answerKind: "integer",
      answerDisplay: String(ans),
      acceptedAnswers: [String(ans)],
      displayText: `${shown.join(", ")}, ?`,
      spokenText: `Sequence: ${shown.join(", ")}, next term?`,
      promptSubtitle: "Look for ratio ×r plus fixed shift",
      patternTag: "seq_geom_shift",
      srKey: `seqg:${r}:${c}:${shown[0]}`,
      trickOverride: {
        strategyName: "Multiplier + Constant Shift",
        steps: [
          `Notice each term ≈ ${r}× previous: ${r} × ${shown[0]} ${c >= 0 ? `+ ${c}` : `− ${Math.abs(c)}`} = ${shown[1]}.`,
          `Apply to last term: ${r} × ${shown[4]} ${c >= 0 ? `+ ${c}` : `− ${Math.abs(c)}`} = ${ans}.`,
        ],
        shortcutTip:
          "When terms double or triple roughly, divide consecutive terms mentally to isolate ×r ± c.",
        summary: `×${r} ${c >= 0 ? `+ ${c}` : `− ${Math.abs(c)}`} → ${ans}`,
      },
    };
  }

  if (kind === 4) {
    // Square/cube offset: n^2 + k
    const startN = randInt(2, 6);
    const offset = pickOne([-3, -2, -1, 2, 3, 5]);
    const terms = Array.from({ length: 6 }, (_, i) => (startN + i) ** 2 + offset);
    const shown = terms.slice(0, 5);
    const ans = terms[5];
    return {
      id: makeQuantId("seqp"),
      op: "mul",
      a: startN + 5,
      b: startN + 5,
      answer: ans,
      answerKind: "integer",
      answerDisplay: String(ans),
      acceptedAnswers: [String(ans)],
      displayText: `${shown.join(", ")}, ?`,
      spokenText: `Sequence: ${shown.join(", ")}, next term?`,
      promptSubtitle: "Compare terms against nearby squares",
      patternTag: "seq_squares_cubes",
      srKey: `seqp:${startN}:${offset}`,
      trickOverride: {
        strategyName: "Shifted Perfect Squares (n² + k)",
        steps: [
          `Each term is (${startN}+i)² ${offset >= 0 ? `+ ${offset}` : `− ${Math.abs(offset)}`}.`,
          `Next is ${startN + 5}² ${offset >= 0 ? `+ ${offset}` : `− ${Math.abs(offset)}`} = ${(startN + 5) ** 2 + offset}.`,
        ],
        shortcutTip:
          "Keep squares 1²–20² memorized so n² ± k jumps out immediately.",
        summary: `${startN + 5}² + (${offset}) = ${ans}`,
      },
    };
  }

  // Alternating ops: ×2, +k, ×2, +k
  const k = randInt(3, 11);
  let x = randInt(3, 12);
  const terms: number[] = [x];
  for (let i = 0; i < 6; i += 1) {
    x = i % 2 === 0 ? x * 2 : x + k;
    terms.push(x);
  }
  const shown = terms.slice(0, 6);
  const ans = terms[6];
  return {
    id: makeQuantId("seqa"),
    op: "mul",
    a: shown[5],
    b: 2,
    answer: ans,
    answerKind: "integer",
    answerDisplay: String(ans),
    acceptedAnswers: [String(ans)],
    displayText: `${shown.join(", ")}, ?`,
    spokenText: `Sequence: ${shown.join(", ")}, next term?`,
    promptSubtitle: "Look for alternating operations",
    patternTag: "seq_alt_ops",
    srKey: `seqa:${k}:${shown[0]}`,
    trickOverride: {
      strategyName: "Alternating (×2, +k) Cycle",
      steps: [
        `Pattern alternates ×2 then +${k}: ${shown[0]} → ${shown[1]} (×2) → ${shown[2]} (+${k}).`,
        `Last transition was +${k}, so next is ${shown[5]} × 2 = ${ans}.`,
      ],
      shortcutTip:
        "Check ratios on odd transitions and differences on even transitions when growth alternates.",
      summary: `${shown[5]} × 2 = ${ans}`,
    },
  };
}

function generateEstimationEvProblem(): MathProblem {
  const kind = randInt(0, 2);

  if (kind === 0) {
    // Fermi estimation within ±3%
    const a = randInt(230, 890);
    const b = randInt(240, 920);
    const exact = a * b;
    const roundA = Math.round(a / 10) * 10;
    const roundB = Math.round(b / 10) * 10;
    const est = roundA * roundB;
    return {
      id: makeQuantId("est"),
      op: "mul",
      a,
      b,
      answer: exact,
      answerKind: "estimate",
      tolerancePct: 0.03,
      answerDisplay: `${exact.toLocaleString("en-US")} (±3%)`,
      acceptedAnswers: [String(exact)],
      displayText: `${a} × ${b}`,
      spokenText: `Estimate ${a} times ${b} within 3 percent`,
      promptSubtitle: "Estimate within ±3% (no exact digits needed)",
      patternTag: "estimate_prod_ratio",
      srKey: `est:${Math.round(a / 50) * 50}:${Math.round(b / 50) * 50}`,
      trickOverride: {
        strategyName: "Proportional Round & Compensate (±3%)",
        steps: [
          `Round ${a} → ${roundA} and ${b} → ${roundB}.`,
          `Compute ${roundA} × ${roundB} = ${est} (exact is ${exact}).`,
        ],
        shortcutTip:
          "Keep 2–3 significant digits and nudge one factor up when you round the other down.",
        summary: `≈ ${roundA}×${roundB} = ${est} (exact ${exact})`,
      },
    };
  }

  if (kind === 1) {
    // Roots / Powers / Logs
    const sub = randInt(0, 2);
    if (sub === 0) {
      const k = randInt(9, 14);
      const ans = 2 ** k;
      return {
        id: makeQuantId("pow2"),
        op: "mul",
        a: 2,
        b: k,
        answer: ans,
        answerKind: "integer",
        answerDisplay: String(ans),
        acceptedAnswers: [String(ans)],
        displayText: `2^${k}`,
        spokenText: `2 to the power of ${k}`,
        promptSubtitle: "Exact power of 2",
        patternTag: "roots_powers_logs",
        srKey: `pow2:${k}`,
        trickOverride: {
          strategyName: "2^10 = 1024 Anchor",
          steps: [
            `Anchor 2^10 = 1,024.`,
            k >= 10
              ? `Double ${k - 10} time(s): 1024 × ${2 ** (k - 10)} = ${ans}.`
              : `Halve 1024 once → 512.`,
          ],
          shortcutTip: "Memorize 2^10 = 1024 and double cleanly from there.",
          summary: `2^${k} = ${ans}`,
        },
      };
    }

    if (sub === 1) {
      const n = randInt(140, 880);
      const exact = roundClean(Math.sqrt(n), 3);
      const base = Math.round(Math.sqrt(n));
      const approx = roundClean(base + (n - base * base) / (2 * base), 2);
      return {
        id: makeQuantId("sqrt"),
        op: "div",
        a: n,
        b: 1,
        answer: exact,
        answerKind: "estimate",
        tolerancePct: 0.03,
        answerDisplay: `${exact.toFixed(2)} (±3%)`,
        acceptedAnswers: [exact.toFixed(2)],
        displayText: `√${n}`,
        spokenText: `Estimate square root of ${n} within 3 percent`,
        promptSubtitle: "Estimate within ±3% (linearize from nearest square)",
        patternTag: "roots_powers_logs",
        srKey: `sqrt:${Math.round(n / 25) * 25}`,
        trickOverride: {
          strategyName: "Babylonian Linearization √(b²+r) ≈ b + r/(2b)",
          steps: [
            `Nearest square: ${base}² = ${base * base}, remainder r = ${n - base * base}.`,
            `Linear step: ${base} + (${n - base * base}) / ${2 * base} ≈ ${approx} (exact ${exact.toFixed(2)}).`,
          ],
          shortcutTip:
            "One linear step r/(2b) from the nearest square gives <0.5% error almost instantly.",
          summary: `${base} + (${n - base * base})/${2 * base} ≈ ${approx}`,
        },
      };
    }

    const rate = pickOne([3, 4, 6, 8, 9, 12]);
    const yrs = roundClean(72 / rate, 1);
    return {
      id: makeQuantId("r72"),
      op: "div",
      a: 72,
      b: rate,
      answer: yrs,
      answerKind: Number.isInteger(yrs) ? "integer" : "decimal",
      answerDisplay: String(yrs),
      acceptedAnswers: [String(yrs)],
      displayText: `Rule of 72: years to double at ${rate}%`,
      spokenText: `Rule of 72: years to double at ${rate} percent`,
      promptSubtitle: "Compute 72 ÷ rate%",
      patternTag: "roots_powers_logs",
      srKey: `r72:${rate}`,
      trickOverride: {
        strategyName: "Rule of 72 Compounding Shortcut",
        steps: [`Divide 72 by annual rate ${rate}: 72 ÷ ${rate} = ${yrs} years.`],
        shortcutTip: "72 has divisors 2, 3, 4, 6, 8, 9, 12, making doubling-time estimates instant.",
        summary: `72 ÷ ${rate} = ${yrs}`,
      },
    };
  }

  // Quick EV & Odds
  const evSub = randInt(0, 1);
  if (evSub === 0) {
    const winFaces = pickOne([1, 2, 3]);
    const winAmt = pickOne([6, 9, 12, 15, 18]);
    const loseAmt = pickOne([3, 6]);
    const ev = roundClean((winFaces * winAmt - (6 - winFaces) * loseAmt) / 6, 2);
    return {
      id: makeQuantId("evd"),
      op: "add",
      a: winAmt,
      b: loseAmt,
      answer: ev,
      answerKind: Number.isInteger(ev) ? "integer" : "decimal",
      answerDisplay: String(ev),
      acceptedAnswers: [String(ev)],
      displayText: `Die: +${winAmt} on ${winFaces} faces, −${loseAmt} on ${6 - winFaces}`,
      spokenText: `Fair 6-sided die: win ${winAmt} on ${winFaces} faces, lose ${loseAmt} on ${6 - winFaces} faces. Expected value?`,
      promptSubtitle: "Expected value (EV) per roll",
      patternTag: "quick_ev_odds",
      srKey: `evd:${winFaces}:${winAmt}:${loseAmt}`,
      trickOverride: {
        strategyName: "Weighted Outcome Sum ÷ 6",
        steps: [
          `Total payout across 6 faces = (${winFaces} × ${winAmt}) − (${6 - winFaces} × ${loseAmt}) = ${winFaces * winAmt - (6 - winFaces) * loseAmt}.`,
          `Divide by 6 → EV = ${ev}.`,
        ],
        shortcutTip:
          "Sum total payoff over the entire sample space first, then divide once by 6.",
        summary: `(${winFaces * winAmt} − ${(6 - winFaces) * loseAmt}) ÷ 6 = ${ev}`,
      },
    };
  }

  const decOdds = pickOne([1.25, 1.6, 2.0, 2.5, 4.0, 5.0]);
  const impPct = roundClean(100 / decOdds, 2);
  return {
    id: makeQuantId("odds"),
    op: "div",
    a: 100,
    b: decOdds,
    answer: impPct,
    answerKind: Number.isInteger(impPct) ? "integer" : "decimal",
    answerDisplay: String(impPct),
    acceptedAnswers: [String(impPct)],
    displayText: `Decimal odds ${decOdds.toFixed(2)} → implied prob (%)`,
    spokenText: `Decimal odds ${decOdds} implied probability percent`,
    promptSubtitle: "Enter percentage number (e.g. 40 for 40%)",
    patternTag: "quick_ev_odds",
    srKey: `odds:${decOdds}`,
    trickOverride: {
      strategyName: "100 ÷ Decimal Odds",
      steps: [`Implied probability (%) = 100 ÷ ${decOdds} = ${impPct}%.`],
      shortcutTip:
        "Memorize 1.25→80%, 1.60→62.5%, 2.00→50%, 2.50→40%, 4.00→25%, 5.00→20%.",
      summary: `100 ÷ ${decOdds} = ${impPct}%`,
    },
  };
}

function generateChainedProblem(): MathProblem {
  let acc = randInt(24, 96);
  const start = acc;
  const steps: string[] = [`Start ${start}`];
  const spokenParts: string[] = [`Start at ${start}`];
  const stepCount = 4;

  for (let i = 0; i < stepCount; i += 1) {
    const canDiv = acc >= 18 && [2, 3, 4, 5, 6].some((d) => acc % d === 0);
    const allowMul = Math.abs(acc) <= 140;
    const ops: Operation[] = ["add", "sub"];
    if (allowMul) ops.push("mul");
    if (canDiv && i >= 1) ops.push("div");
    const op = pickOne(ops);

    if (op === "add") {
      const k = randInt(14, 89);
      acc += k;
      steps.push(`+ ${k}`);
      spokenParts.push(`plus ${k}`);
    } else if (op === "sub") {
      const k = randInt(12, Math.max(18, Math.min(79, acc - 5)));
      acc -= k;
      steps.push(`− ${k}`);
      spokenParts.push(`minus ${k}`);
    } else if (op === "mul") {
      const k = pickOne([2, 3, 4]);
      acc *= k;
      steps.push(`× ${k}`);
      spokenParts.push(`times ${k}`);
    } else {
      const divisors = [2, 3, 4, 5, 6].filter((d) => acc % d === 0);
      const d = pickOne(divisors);
      acc /= d;
      steps.push(`÷ ${d}`);
      spokenParts.push(`divided by ${d}`);
    }
  }

  let running = start;
  const trace = [`Start at ${start}`];
  for (const s of steps.slice(1)) {
    if (s.startsWith("+")) {
      const v = Number.parseInt(s.slice(1).trim(), 10);
      running += v;
      trace.push(`${running - v} + ${v} = ${running}`);
    } else if (s.startsWith("−")) {
      const v = Number.parseInt(s.slice(1).trim(), 10);
      running -= v;
      trace.push(`${running + v} − ${v} = ${running}`);
    } else if (s.startsWith("×")) {
      const v = Number.parseInt(s.slice(1).trim(), 10);
      running *= v;
      trace.push(`${running / v} × ${v} = ${running}`);
    } else if (s.startsWith("÷")) {
      const v = Number.parseInt(s.slice(1).trim(), 10);
      running /= v;
      trace.push(`${running * v} ÷ ${v} = ${running}`);
    }
  }

  return {
    id: makeQuantId("chain"),
    op: "add",
    a: start,
    b: acc,
    answer: acc,
    answerKind: "integer",
    answerDisplay: String(acc),
    acceptedAnswers: [String(acc)],
    displayText: steps.join("  →  "),
    spokenText: spokenParts.join(". "),
    promptSubtitle: "Update one running total in working memory",
    chainSteps: steps,
    patternTag: "chained_running",
    srKey: `chain:${steps.length}:${start % 10}`,
    trickOverride: {
      strategyName: "Single-Register Running Buffer",
      steps: trace,
      shortcutTip:
        "Hold only the current integer value in memory; discard previous operands the moment each step resolves.",
      summary: `${steps.join(" → ")} = ${acc}`,
    },
  };
}

function generateOptionsDeskProblem(): MathProblem {
  const kind = randInt(0, 3);

  if (kind === 0) {
    // Put-Call Parity: C - P = S - K
    const S = randInt(40, 140);
    const K = S + pickOne([-15, -10, -5, 5, 10, 15]);
    const P = roundClean(randInt(2, 18) + pickOne([0, 0.25, 0.5, 0.75]), 2);
    const C = roundClean(S - K + P, 2);
    if (C > 0 && Math.random() < 0.5) {
      return {
        id: makeQuantId("pcp"),
        op: "sub",
        a: S,
        b: K,
        answer: C,
        answerKind: Number.isInteger(C) ? "integer" : "decimal",
        answerDisplay: String(C),
        acceptedAnswers: [String(C)],
        displayText: `S=${S}, K=${K}, P=${P} → Call C?`,
        spokenText: `Spot ${S}, Strike ${K}, Put ${P}. Call price?`,
        promptSubtitle: "Put-Call Parity (r = 0): C − P = S − K",
        patternTag: "options_pcp",
        srKey: `pcp:C:${S}:${K}`,
        trickOverride: {
          strategyName: "Put-Call Parity (C = S − K + P)",
          steps: [
            `Intrinsic forward parity: S − K = ${S} − ${K} = ${S - K}.`,
            `Add Put price ${P}: C = ${S - K} + ${P} = ${C}.`,
          ],
          shortcutTip:
            "Anchor C − P = S − K immediately: long call + short put = forward.",
          summary: `C = (${S} − ${K}) + ${P} = ${C}`,
        },
      };
    }
    const callPrice = Math.max(2, roundClean(Math.max(0, S - K) + randInt(2, 12) + 0.5, 2));
    const putPrice = roundClean(callPrice - (S - K), 2);
    return {
      id: makeQuantId("pcp"),
      op: "sub",
      a: S,
      b: K,
      answer: putPrice,
      answerKind: Number.isInteger(putPrice) ? "integer" : "decimal",
      answerDisplay: String(putPrice),
      acceptedAnswers: [String(putPrice)],
      displayText: `S=${S}, K=${K}, C=${callPrice} → Put P?`,
      spokenText: `Spot ${S}, Strike ${K}, Call ${callPrice}. Put price?`,
      promptSubtitle: "Put-Call Parity (r = 0): C − P = S − K",
      patternTag: "options_pcp",
      srKey: `pcp:P:${S}:${K}`,
      trickOverride: {
        strategyName: "Put-Call Parity (P = C − (S − K))",
        steps: [
          `Compute S − K = ${S} − ${K} = ${S - K}.`,
          `Solve P = ${callPrice} − (${S - K}) = ${putPrice}.`,
        ],
        shortcutTip: "When spot > strike, Call must exceed Put by exactly S − K.",
        summary: `P = ${callPrice} − (${S - K}) = ${putPrice}`,
      },
    };
  }

  if (kind === 1) {
    // ATM Straddle ≈ 0.8 * S * sigma * sqrt(T)
    const S = pickOne([50, 80, 100, 120, 150, 200]);
    const volPct = pickOne([15, 20, 25, 30, 40]);
    const tMeta = pickOne([
      { label: "1y", sqrt: 1 },
      { label: "3m (0.25y)", sqrt: 0.5 },
      { label: "0.0625y", sqrt: 0.25 },
    ]);
    const ans = roundClean(0.8 * S * (volPct / 100) * tMeta.sqrt, 2);
    return {
      id: makeQuantId("str"),
      op: "mul",
      a: S,
      b: volPct,
      answer: ans,
      answerKind: Number.isInteger(ans) ? "integer" : "decimal",
      answerDisplay: String(ans),
      acceptedAnswers: [String(ans)],
      displayText: `ATM Straddle: S=${S}, σ=${volPct}%, T=${tMeta.label}`,
      spokenText: `ATM Straddle: Spot ${S}, vol ${volPct} percent, T ${tMeta.label}`,
      promptSubtitle: "Use trader rule: Straddle ≈ 0.8 × S × σ × √T",
      patternTag: "options_straddle",
      srKey: `straddle:${S}:${volPct}:${tMeta.sqrt}`,
      trickOverride: {
        strategyName: "Brenner-Subrahmanyam ATM Straddle (0.8·S·σ·√T)",
        steps: [
          `√T = ${tMeta.sqrt}.`,
          `0.8 × ${S} × ${volPct / 100} = ${roundClean(0.8 * S * (volPct / 100), 2)}.`,
          `Multiply by √T (${tMeta.sqrt}) → ${ans}.`,
        ],
        shortcutTip:
          "ATM Call/Put ≈ 0.4·S·σ·√T each, so the Straddle is 0.8·S·σ·√T (since √(2/π) ≈ 0.798).",
        summary: `0.8 × ${S} × ${volPct}% × ${tMeta.sqrt} = ${ans}`,
      },
    };
  }

  if (kind === 2) {
    // Delta-Gamma P&L: Δ*dS + 0.5*Γ*dS^2
    const delta = pickOne([0.3, 0.4, 0.5, 0.6, -0.4]);
    const gamma = pickOne([0.02, 0.04, 0.06, 0.08]);
    const dS = pickOne([-10, -5, 5, 10]);
    const deltaPnl = roundClean(delta * dS, 2);
    const gammaPnl = roundClean(0.5 * gamma * dS * dS, 2);
    const total = roundClean(deltaPnl + gammaPnl, 2);
    return {
      id: makeQuantId("dg"),
      op: "add",
      a: dS,
      b: Math.round(gamma * 100),
      answer: total,
      answerKind: Number.isInteger(total) ? "integer" : "decimal",
      answerDisplay: String(total),
      acceptedAnswers: [String(total)],
      displayText: `Δ=${delta}, Γ=${gamma}, ΔS=${dS >= 0 ? `+${dS}` : dS} → Option ΔP&L?`,
      spokenText: `Delta ${delta}, Gamma ${gamma}, spot moves ${dS}. Option P and L?`,
      promptSubtitle: "Taylor approx: Δ·ΔS + ½·Γ·(ΔS)²",
      patternTag: "options_delta_gamma",
      srKey: `dg:${delta}:${gamma}:${dS}`,
      trickOverride: {
        strategyName: "Delta-Gamma 2nd-Order Taylor Expansion",
        steps: [
          `Linear Delta P&L: ${delta} × (${dS}) = ${deltaPnl}.`,
          `Convexity Gamma P&L: 0.5 × ${gamma} × (${dS})² = ${gammaPnl}.`,
          `Total ≈ ${deltaPnl} + ${gammaPnl} = ${total}.`,
        ],
        shortcutTip: "Long gamma always adds +½·Γ·(ΔS)² regardless of move direction.",
        summary: `${deltaPnl} + ${gammaPnl} = ${total}`,
      },
    };
  }

  // Vig / Overround %
  const pA = randInt(48, 66);
  const vig = pickOne([3, 4, 5, 6, 8, 10]);
  const pB = 100 + vig - pA;
  return {
    id: makeQuantId("vig"),
    op: "add",
    a: pA,
    b: pB,
    answer: vig,
    answerKind: "integer",
    answerDisplay: String(vig),
    acceptedAnswers: [String(vig)],
    displayText: `Market quotes: ${pA}¢ / ${pB}¢ → Overround (vig %)?`,
    spokenText: `Two-way binary market ${pA} cents and ${pB} cents. Overround percent?`,
    promptSubtitle: "Sum implied probs minus 100%",
    patternTag: "options_vig_prob",
    srKey: `vig:${pA}:${pB}`,
    trickOverride: {
      strategyName: "Two-Way Overround (pA + pB − 100)",
      steps: [`Sum both sides: ${pA} + ${pB} = ${pA + pB}%.`, `Subtract 100% → ${vig}%.`],
      shortcutTip: "In a fair binary book, Yes + No = 100¢; any excess is the vig/overround.",
      summary: `${pA} + ${pB} − 100 = ${vig}%`,
    },
  };
}

function generateOtExamProblem(examId: OtExamId): MathProblem {
  const r = Math.random();
  if (examId === "ot_optiver_80" || examId === "ot_optiver_20") {
    if (r < 0.4) {
      return generateProblem({
        ...DRILL_PRESETS.zetamac_120.config,
        mode: "visual",
        blindVoiceMode: false,
        speechRate: 1.25,
        ranges: {
          ...DRILL_PRESETS.zetamac_120.config.ranges,
          sub: {
            ...DRILL_PRESETS.zetamac_120.config.ranges.sub,
            allowNegative: true,
          },
        },
      });
    }
    if (r < 0.8) return generateDecimalsFracsPctProblem();
    return generateMissingOrCompareProblem("missing");
  }

  if (examId === "ot_flow_75") {
    if (r < 0.35) {
      return generateProblem({
        ...DRILL_PRESETS.desk_pro.config,
        mode: "visual",
        blindVoiceMode: false,
        speechRate: 1.25,
      });
    }
    if (r < 0.82) return generateDecimalsFracsPctProblem();
    return generateMissingOrCompareProblem("missing");
  }

  // ot_akuna_mixed
  if (r < 0.28) return generateDecimalsFracsPctProblem();
  if (r < 0.5) return generateMissingOrCompareProblem();
  if (r < 0.72) return generateSequenceProblem();
  if (r < 0.86) return generateEstimationEvProblem();
  return generateOptionsDeskProblem();
}

// ---------------------------------------------------------------------------
// Adversarial Multiple-Choice Distractors (4 Options)
// ---------------------------------------------------------------------------

function formatOptionLikeProblem(val: number, problem: MathProblem): string {
  if (
    (problem.answerKind === "fraction" || problem.answerKind === "probability") &&
    problem.answerDisplay?.includes("/")
  ) {
    const [nStr, dStr] = problem.answerDisplay.split("/");
    const n = Number.parseInt(nStr, 10);
    const d = Number.parseInt(dStr, 10);
    if (Number.isFinite(n) && Number.isFinite(d) && d > 0) {
      const candVal = roundClean(val, 6);
      if (Math.abs(candVal - problem.answer) < 1e-6) return problem.answerDisplay;
    }
  }
  if (Number.isInteger(val)) return String(val);
  return String(roundClean(val, 4));
}

export function buildAdversarialMcqOptions(problem: MathProblem): QuantMcqOption[] {
  const correctLabel = problem.answerDisplay ?? String(problem.answer);
  const candidates: Array<{ label: string; value: string; trapTag: string }> = [];
  const usedLabels = new Set<string>([correctLabel]);

  const tryPush = (label: string, trapTag: string) => {
    if (!label || usedLabels.has(label) || label === "NaN" || label === "Infinity") {
      return;
    }
    usedLabels.add(label);
    candidates.push({ label, value: label, trapTag });
  };

  if (problem.trapDistractors && problem.trapDistractors.length > 0) {
    for (const trap of problem.trapDistractors) {
      tryPush(trap.label, trap.trapTag);
    }
  }

  if (
    candidates.length < 3 &&
    (problem.answerKind === "fraction" || problem.answerKind === "probability") &&
    problem.answerDisplay?.includes("/")
  ) {
    const [nStr, dStr] = problem.answerDisplay.split("/");
    const n = Number.parseInt(nStr, 10);
    const d = Number.parseInt(dStr, 10);
    const isProb = problem.answerKind === "probability";
    if (Number.isFinite(n) && Number.isFinite(d) && d > 1) {
      if (!isProb || n + 1 < d) {
        const g1 = gcd(Math.max(1, n + 1), d);
        tryPush(`${Math.max(1, n + 1) / g1}/${d / g1}`, "off_by_unit");
      }
      if (n > 1) {
        const g2 = gcd(n - 1, d);
        tryPush(`${(n - 1) / g2}/${d / g2}`, "off_by_unit");
      }
      const g3 = gcd(n, d + 1);
      if (!isProb || n < d + 1) {
        tryPush(`${n / g3}/${(d + 1) / g3}`, "denom_slip");
      }
      if (!isProb) {
        tryPush(`${d}/${Math.max(1, n)}`, "inverted_ratio");
      } else {
        const gComp = gcd(d - n, d);
        if (d - n > 0) {
          tryPush(`${(d - n) / gComp}/${d / gComp}`, "complement_trap");
        }
      }
      const g4 = gcd(n + 2, d + 2);
      if (!isProb || n + 2 < d + 2) {
        tryPush(`${(n + 2) / g4}/${(d + 2) / g4}`, "carry_slip");
      }
    }
  } else if (
    candidates.length < 3 &&
    (problem.answerKind === "decimal" || !Number.isInteger(problem.answer))
  ) {
    const abs = Math.abs(problem.answer);
    const step = abs < 1 ? 0.1 : abs < 10 ? 0.5 : 10;
    if (problem.answerKind !== "probability") {
      tryPush(formatOptionLikeProblem(roundClean(problem.answer * 10, 4), problem), "decimal_shift");
      tryPush(formatOptionLikeProblem(roundClean(problem.answer / 10, 4), problem), "decimal_shift");
    }
    if (problem.answerKind !== "probability" || problem.answer + step < 1) {
      tryPush(formatOptionLikeProblem(roundClean(problem.answer + step, 4), problem), "carry_slip");
    }
    if (problem.answerKind !== "probability" || problem.answer - step > 0) {
      tryPush(formatOptionLikeProblem(roundClean(problem.answer - step, 4), problem), "carry_slip");
    }
    if (problem.answer !== 0 && problem.answerKind !== "probability") {
      tryPush(formatOptionLikeProblem(roundClean(-problem.answer, 4), problem), "sign_error");
    }
  } else if (candidates.length < 3) {
    const ans = Math.round(problem.answer);
    const abs = Math.abs(ans);
    if (abs >= 20) {
      tryPush(String(ans + 10), "carry_slip");
      tryPush(String(ans - 10), "carry_slip");
    }
    if (abs >= 120) {
      tryPush(String(ans + 100), "carry_slip");
      tryPush(String(ans - 100), "carry_slip");
    }
    if (ans !== 0) {
      tryPush(String(-ans), "sign_error");
    }
    tryPush(String(ans + 2), "units_slip");
    tryPush(String(ans - 2), "units_slip");
    tryPush(String(ans + 1), "units_slip");
    tryPush(String(ans - 1), "units_slip");
  }

  // Fallback padding if still < 3 distractors
  if (problem.answerKind === "probability") {
    const safeProbFallbacks = [
      "1/2",
      "1/3",
      "2/3",
      "1/4",
      "3/4",
      "1/5",
      "2/5",
      "3/5",
      "4/5",
      "1/6",
      "5/6",
      "1/8",
      "3/8",
      "5/8",
    ];
    for (const lbl of safeProbFallbacks) {
      if (candidates.length >= 3) break;
      tryPush(lbl, "offset");
    }
  } else {
    let delta = 1;
    while (candidates.length < 3 && delta < 30) {
      const candidate = Number.isInteger(problem.answer)
        ? String(problem.answer + delta)
        : String(roundClean(problem.answer + delta * 0.25, 4));
      tryPush(candidate, "offset");
      delta += 1;
    }
  }

  const finalOptions: QuantMcqOption[] = [
    {
      id: "opt-correct",
      label: correctLabel,
      value: correctLabel,
      isCorrect: true,
    },
    ...candidates.slice(0, 3).map((c, idx) => ({
      id: `opt-trap-${idx}`,
      label: c.label,
      value: c.value,
      isCorrect: false,
      trapTag: c.trapTag,
    })),
  ];

  // Fisher-Yates shuffle
  for (let i = finalOptions.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [finalOptions[i], finalOptions[j]] = [finalOptions[j], finalOptions[i]];
  }
  return finalOptions;
}

// ---------------------------------------------------------------------------
// Unified Generator Entry Point
// ---------------------------------------------------------------------------

function buildProblemFromSpacedCard(card: SpacedCard): MathProblem {
  return {
    id: makeQuantId("sr"),
    op: card.op,
    a: card.a,
    b: card.b,
    answer: card.answer,
    answerKind: card.answerKind,
    answerDisplay: card.expectedDisplay,
    acceptedAnswers: [card.expectedDisplay],
    displayText: card.promptText,
    spokenText: card.promptText.replace(/×/g, "times").replace(/÷/g, "divided by").replace(/−/g, "minus"),
    promptSubtitle: `Spaced Review · Box ${card.box} (${card.lapses} lapses)`,
    patternTag: card.patternTag,
    srKey: card.key,
    trickOverride: {
      strategyName: "Spaced Repetition Recall",
      steps: [card.trickSummary || `Target result: ${card.expectedDisplay}`],
      shortcutTip:
        "Recall the shortcut first before touching digits; fast clean recalls promote the card to a longer interval.",
      summary: card.trickSummary || `${card.promptText} = ${card.expectedDisplay}`,
    },
  };
}

export function generateQuantOrStandardProblem(
  config: DrillConfig,
  excludeKey?: string,
  options?: { seedIndex?: number },
): MathProblem {
  let problem: MathProblem;
  const id = config.targetedDrillId;

  if (id === "spaced_review" && config.seededSpacedCards && config.seededSpacedCards.length > 0) {
    const idx =
      options?.seedIndex !== undefined
        ? options.seedIndex % config.seededSpacedCards.length
        : randInt(0, config.seededSpacedCards.length - 1);
    problem = buildProblemFromSpacedCard(config.seededSpacedCards[idx]);
  } else if (
    id === "ot_optiver_80" ||
    id === "ot_optiver_20" ||
    id === "ot_flow_75" ||
    id === "ot_akuna_mixed"
  ) {
    problem = generateOtExamProblem(id);
  } else if (id === "quant_decimals_fracs") {
    problem = generateDecimalsFracsPctProblem();
  } else if (id === "quant_missing_compare") {
    problem = generateMissingOrCompareProblem();
  } else if (id === "quant_sequences") {
    problem = generateSequenceProblem();
  } else if (id === "quant_estimation_ev") {
    problem = generateEstimationEvProblem();
  } else if (id === "quant_chained_audio") {
    problem = generateChainedProblem();
  } else if (id === "quant_options_desk") {
    problem = generateOptionsDeskProblem();
  } else if (id && isProbDrillId(id)) {
    problem = generateProbDrillProblem(id, config.probDifficulty ?? "desk");
  } else if (
    id === "pattern_focus" &&
    config.targetPatternTag &&
    isProbPatternTag(config.targetPatternTag)
  ) {
    problem =
      generateProbProblemByPattern(
        config.targetPatternTag,
        config.probDifficulty ?? "desk",
      ) ?? generateProblem(config, excludeKey, options);
  } else {
    problem = generateProblem(config, excludeKey, options);
  }

  if (!problem.srKey) {
    problem.srKey = `${problem.op}:${problem.a}:${problem.b}`;
  }
  if (!problem.answerDisplay) {
    problem.answerDisplay = String(problem.answer);
  }
  if (!problem.answerKind) {
    problem.answerKind = "integer";
  }

  if (
    config.responseFormat === "mcq" &&
    problem.answerKind !== "comparison" &&
    !problem.mcqOptions
  ) {
    problem.mcqOptions = buildAdversarialMcqOptions(problem);
  }

  return problem;
}

// ---------------------------------------------------------------------------
// Unified Answer Evaluation
// ---------------------------------------------------------------------------

export interface QuantEvalResult {
  valid: boolean;
  numericValue: number | null;
  isCorrect: boolean;
  errorPct?: number;
  normalizedInput: string;
}

export function evaluateQuantAnswer(
  problem: MathProblem,
  rawInput: string,
): QuantEvalResult {
  const rawCompact = rawInput.trim().replace(/,/g, "");
  const hadPct = rawCompact.endsWith("%");
  const trimmed = hadPct ? rawCompact.slice(0, -1).trim() : rawCompact;
  if (!trimmed || trimmed === "-" || trimmed === "." || trimmed === "-.") {
    return { valid: false, numericValue: null, isCorrect: false, normalizedInput: rawCompact };
  }

  if (problem.answerKind === "comparison") {
    if (trimmed === "<" || trimmed === "=" || trimmed === ">") {
      const val = trimmed === "<" ? -1 : trimmed === ">" ? 1 : 0;
      return {
        valid: true,
        numericValue: val,
        isCorrect: val === problem.answer,
        normalizedInput: trimmed,
      };
    }
    return { valid: false, numericValue: null, isCorrect: false, normalizedInput: trimmed };
  }

  let parsedNum: number | null = null;
  let isFractionInput = false;

  const fracMatch = trimmed.match(/^(-?\d+)\s*\/\s*([1-9]\d*)$/);
  if (fracMatch) {
    const num = Number.parseInt(fracMatch[1], 10);
    const den = Number.parseInt(fracMatch[2], 10);
    if (den !== 0) {
      parsedNum = hadPct ? (num / den) / 100 : num / den;
      isFractionInput = true;
    }
  } else if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) {
    const n = Number.parseFloat(trimmed);
    if (Number.isFinite(n)) {
      parsedNum = problem.answerKind === "probability" && hadPct ? n / 100 : n;
    }
  }

  if (parsedNum === null || !Number.isFinite(parsedNum)) {
    return { valid: false, numericValue: null, isCorrect: false, normalizedInput: rawCompact };
  }

  if (problem.answerKind === "estimate" && problem.tolerancePct && problem.answer !== 0) {
    const relErr = Math.abs(parsedNum - problem.answer) / Math.abs(problem.answer);
    return {
      valid: true,
      numericValue: roundClean(parsedNum, 6),
      isCorrect: relErr <= problem.tolerancePct,
      errorPct: Number((relErr * 100).toFixed(2)),
      normalizedInput: trimmed,
    };
  }

  const eps =
    problem.answerKind === "probability"
      ? isFractionInput
        ? 1e-6
        : 1e-3
      : problem.answerKind === "fraction"
        ? isFractionInput
          ? 1e-6
          : 1e-3
        : problem.answerKind === "integer" || !problem.answerKind
          ? 1e-9
          : 1e-4;
  return {
    valid: true,
    numericValue: roundClean(parsedNum, 6),
    isCorrect: Math.abs(parsedNum - problem.answer) <= eps,
    normalizedInput: rawCompact,
  };
}

// ---------------------------------------------------------------------------
// SM-2 / Leitner Spaced Repetition Engine
// ---------------------------------------------------------------------------

export function isCardDue(card: SpacedCard, nowMs = Date.now()): boolean {
  const dueMs = Date.parse(card.dueAt);
  if (Number.isNaN(dueMs)) return true;
  return dueMs <= nowMs;
}

const MAX_INTERVAL_DAYS = 365;

export function updateSpacedCard(
  existing: SpacedCard | null,
  meta: {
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
    status: AttemptStatus;
    isSlow: boolean;
  },
  nowIso = new Date().toISOString(),
): SpacedCard {
  const nowMs = Date.parse(nowIso) || Date.now();
  const quality = meta.status !== "correct" ? 1 : meta.isSlow ? 3 : 5;

  let ef = existing?.easeFactor ?? 2.5;
  let reps = existing?.repetitions ?? 0;
  let intervalDays = existing?.intervalDays ?? 0;
  let lapses = existing?.lapses ?? 0;
  let box: 1 | 2 | 3 | 4 | 5 = existing?.box ?? 1;

  if (quality < 3) {
    reps = 0;
    lapses += 1;
    intervalDays = 0;
    box = 1;
    ef = Math.max(1.3, Number((ef - 0.2).toFixed(2)));
  } else if (quality === 3) {
    reps = Math.max(1, reps);
    intervalDays = 1;
    box = Math.max(1, Math.min(2, box)) as 1 | 2;
    ef = Math.max(1.3, Number((ef - 0.08).toFixed(2)));
  } else {
    reps += 1;
    if (reps === 1) intervalDays = 1;
    else if (reps === 2) intervalDays = 3;
    else intervalDays = Math.max(4, Math.round(intervalDays * ef));
    box = Math.min(5, box + 1) as 1 | 2 | 3 | 4 | 5;
    ef = Math.min(3.0, Number((ef + 0.1).toFixed(2)));
  }

  // Without a limit, a long streak pushes the date past what Date can hold and the save fails.
  intervalDays = Math.min(MAX_INTERVAL_DAYS, intervalDays);
  const dueAt = new Date(nowMs + intervalDays * 86_400_000).toISOString();
  return {
    key: meta.key,
    promptText: meta.promptText,
    expectedDisplay: meta.expectedDisplay,
    answer: meta.answer,
    answerKind: meta.answerKind,
    op: meta.op,
    a: meta.a,
    b: meta.b,
    patternTag: meta.patternTag,
    trickSummary: meta.trickSummary,
    intervalDays,
    easeFactor: ef,
    repetitions: reps,
    lapses,
    box,
    dueAt,
    lastReviewedAt: nowIso,
  };
}

export function summarizeSpacedDeck(cards: SpacedCard[], nowMs = Date.now()) {
  const due = cards.filter((c) => isCardDue(c, nowMs));
  const learning = cards.filter((c) => c.box <= 2);
  const mastered = cards.filter((c) => c.box >= 4);
  return {
    total: cards.length,
    dueCount: due.length,
    learningCount: learning.length,
    masteredCount: mastered.length,
    dueCards: [...due].sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
  };
}

// ---------------------------------------------------------------------------
// Minute-by-Minute Fatigue Splits & Industry Benchmarks
// ---------------------------------------------------------------------------

export function computeMinuteSplits(
  attempts: Array<{
    elapsedAtSec?: number | null;
    status: AttemptStatus;
    reactionMs: number;
  }>,
  totalElapsedMs: number,
): MinuteSplit[] {
  if (attempts.length === 0) return [];
  const hasExplicit = attempts.some(
    (a) => a.elapsedAtSec !== undefined && a.elapsedAtSec !== null,
  );
  const buckets = new Map<
    number,
    { attempted: number; correct: number; wrong: number; msSum: number }
  >();

  let runningMs = 0;
  for (const att of attempts) {
    runningMs += att.reactionMs;
    const sec =
      hasExplicit && att.elapsedAtSec !== undefined && att.elapsedAtSec !== null
        ? att.elapsedAtSec
        : (runningMs / Math.max(1000, runningMs)) * Math.min(totalElapsedMs, runningMs) / 1000;
    const minute = Math.max(1, Math.floor(Math.max(0, sec) / 60) + 1);
    const cur = buckets.get(minute) ?? {
      attempted: 0,
      correct: 0,
      wrong: 0,
      msSum: 0,
    };
    cur.attempted += 1;
    if (att.status === "correct") cur.correct += 1;
    if (att.status === "wrong") cur.wrong += 1;
    cur.msSum += att.reactionMs;
    buckets.set(minute, cur);
  }

  return Array.from(buckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([minute, b]) => ({
      minute,
      attempted: b.attempted,
      correct: b.correct,
      wrong: b.wrong,
      accuracyPct:
        b.attempted > 0 ? Math.round((b.correct / b.attempted) * 100) : 0,
      meanMs: b.attempted > 0 ? Math.round(b.msSum / b.attempted) : 0,
    }));
}

export function computeFatigueSummary(splits: MinuteSplit[]): {
  hasMultiMinute: boolean;
  earlyMeanMs: number;
  lateMeanMs: number;
  decayPct: number;
  label: string;
} | null {
  if (splits.length < 2) return null;
  const early = splits[0];
  const late = splits[splits.length - 1];
  const decayPct =
    early.meanMs > 0
      ? Math.round(((late.meanMs - early.meanMs) / early.meanMs) * 100)
      : 0;
  const label =
    decayPct > 12
      ? `Late-session fatigue (+${decayPct}% slower in Min ${late.minute})`
      : decayPct < -10
        ? `Strong warm-up acceleration (${decayPct}% faster by Min ${late.minute})`
        : `Steady endurance (${decayPct >= 0 ? `+${decayPct}` : decayPct}% latency drift)`;
  return {
    hasMultiMinute: true,
    earlyMeanMs: early.meanMs,
    lateMeanMs: late.meanMs,
    decayPct,
    label,
  };
}

export function evaluateIndustryBenchmark(params: {
  preset: string;
  correctCount: number;
  totalAttempts: number;
  netScore?: number | null;
  passTarget?: number | null;
  ppm: number;
  elapsedMs: number;
}): {
  benchmarkName: string;
  tier: string;
  percentileLabel: string;
  meterValue: number;
  meterMax: number;
  passed?: boolean;
  note: string;
} {
  if (params.preset.includes("optiver_80") || params.preset.includes("optiver_20")) {
    const isFull = params.preset.includes("optiver_80");
    const target = params.passTarget ?? (isFull ? 55 : 14);
    const maxScore = isFull ? 80 : 20;
    const score = params.netScore ?? params.correctCount;
    const passed = score >= target;
    const tier = passed ? "Pass Cutoff Cleared" : "Below OT Cutoff";
    const percentileLabel =
      score >= maxScore * 0.85
        ? "Top 5% Trader Desk"
        : passed
          ? "Top 20% (Interview Advancing)"
          : "Developing (< Cutoff)";
    return {
      benchmarkName: isFull ? "Optiver 80-in-8 Standard" : "Optiver 20Q Sprint Standard",
      tier,
      percentileLabel,
      meterValue: Math.max(0, Math.min(maxScore, score)),
      meterMax: maxScore,
      passed,
      note: `Net score ${score} vs pass cutoff ${target}/${maxScore} (+1/−1 rule).`,
    };
  }

  if (params.preset.includes("flow_75") || params.preset.includes("akuna_mixed")) {
    const isFlow = params.preset.includes("flow_75");
    const target = params.passTarget ?? (isFlow ? 52 : 22);
    const maxScore = isFlow ? 75 : 30;
    const score = params.netScore ?? params.correctCount;
    const passed = score >= target;
    return {
      benchmarkName: isFlow ? "Flow Traders 75-in-10" : "Akuna / IMC Mixed OT",
      tier: passed ? "Pass Cutoff Cleared" : "Below OT Cutoff",
      percentileLabel: passed ? "Interview-Ready Pace" : "Needs Higher Accuracy/Speed",
      meterValue: Math.max(0, Math.min(maxScore, score)),
      meterMax: maxScore,
      passed,
      note: `Net score ${score} vs pass cutoff ${target}/${maxScore}.`,
    };
  }

  if (params.preset.includes("prob_interview_gauntlet")) {
    const target = params.passTarget ?? 14;
    const maxScore = 20;
    const score = params.netScore ?? params.correctCount;
    const passed = score >= target;
    return {
      benchmarkName: "Prob & EV Interview Gauntlet",
      tier: passed ? "Pass Cutoff Cleared" : "Below Screen Cutoff",
      percentileLabel:
        score >= 17
          ? "Top 10% Quant Screen"
          : passed
            ? "Interview-Ready Intuition"
            : "Needs Faster Setup Recognition",
      meterValue: Math.max(0, Math.min(maxScore, score)),
      meterMax: maxScore,
      passed,
      note: `Net score ${score} vs pass cutoff ${target}/${maxScore} (+1/−0.5 rule).`,
    };
  }

  if (params.preset === "zetamac_120") {
    const est120 = Math.round(params.ppm * 2);
    const tier =
      est120 >= 75
        ? "Elite Desk (75+)"
        : est120 >= 55
          ? "Quant Final-Round (55–74)"
          : est120 >= 38
            ? "Competitive Screen (38–54)"
            : "Warmup Tier (< 38)";
    const percentileLabel =
      est120 >= 75 ? "Top 5%" : est120 >= 55 ? "Top 20%" : est120 >= 38 ? "Top 50%" : "Baseline";
    return {
      benchmarkName: "Zetamac 120s Industry Benchmark",
      tier,
      percentileLabel,
      meterValue: Math.min(90, est120),
      meterMax: 90,
      passed: est120 >= 55,
      note: `${params.ppm} Q/min (~${est120} per 2m). Standard quant screen target: 55–65+.`,
    };
  }

  const ppm = params.ppm;
  const tier =
    ppm >= 28
      ? "Desk-Ready Throughput"
      : ppm >= 18
        ? "Solid Interview Pace"
        : "Calibration Pace";
  const percentileLabel =
    ppm >= 28 ? "Top 15%" : ppm >= 18 ? "Top 40%" : "Building Fluency";
  return {
    benchmarkName: "DeskMath Throughput Benchmark",
    tier,
    percentileLabel,
    meterValue: Math.min(40, Math.round(ppm)),
    meterMax: 40,
    note: `${ppm} Q/min across ${params.totalAttempts} problems.`,
  };
}
