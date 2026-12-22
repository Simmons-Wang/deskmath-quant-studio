export type PokerMode =
  | "basics"
  | "pot_odds"
  | "preflop_gto"
  | "postflop_spot"
  | "live_table";

export type PokerDifficultyKey = "easy" | "medium" | "hard" | "custom";

export interface PokerDifficulty {
  key: PokerDifficultyKey;
  label: string;
  rounds: number;
  timeLimitSec: number;
  showLiveHints: boolean;
}

export const POKER_DIFFICULTIES: Record<
  Exclude<PokerDifficultyKey, "custom">,
  PokerDifficulty
> = {
  easy: {
    key: "easy",
    label: "Easy",
    rounds: 6,
    timeLimitSec: 0,
    showLiveHints: true,
  },
  medium: {
    key: "medium",
    label: "Medium",
    rounds: 8,
    timeLimitSec: 30,
    showLiveHints: false,
  },
  hard: {
    key: "hard",
    label: "Hard",
    rounds: 10,
    timeLimitSec: 20,
    showLiveHints: false,
  },
};

export function resolvePokerDifficulty(
  key: PokerDifficultyKey,
  custom?: { rounds?: number; timeLimitSec?: number; showLiveHints?: boolean },
): PokerDifficulty {
  if (key !== "custom") {
    return { ...POKER_DIFFICULTIES[key] };
  }
  return {
    key: "custom",
    label: "Custom",
    rounds: Math.max(1, Math.min(15, Math.round(custom?.rounds ?? 6))),
    timeLimitSec: Math.max(
      0,
      Math.min(60, Math.round(custom?.timeLimitSec ?? 30)),
    ),
    showLiveHints: Boolean(custom?.showLiveHints ?? false),
  };
}

export interface PokerRoundRecord {
  round: number;
  label: string;
  conceptTag: string;
  chosenLabel: string;
  bestLabel: string;
  decisionCorrect: boolean;
  calcCorrect: boolean | null;
  evDeltaBb: number; // chosenEv - bestEv (<= 0 for optimal = 0)
  netBb: number; // session P&L contribution in bb
  speedSec: number;
  note: string;
}

export interface PokerSession {
  mode: PokerMode;
  difficulty: PokerDifficulty;
  records: PokerRoundRecord[];
}

export interface PokerSessionSummary {
  totalRounds: number;
  netBb: number;
  evLeakedBb: number;
  decisionCorrectCount: number;
  decisionAccuracyPct: number;
  calcTotal: number;
  calcCorrectCount: number;
  calcAccuracyPct: number | null;
  avgSpeedSec: number;
  leakSummary: string[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function createPokerSession(
  mode: PokerMode,
  difficulty: PokerDifficulty,
): PokerSession {
  return {
    mode,
    difficulty,
    records: [],
  };
}

/**
 * Scores a player's choice relative to the best available action EV.
 * Optimal action captures the edge over the second-best action (+EV),
 * while mistakes record the EV leaked against the best action (-EV).
 */
export function scoreDecisionEdgeBb(
  bestEv: number,
  chosenEv: number,
  secondBestEv: number,
  calcCorrect?: boolean | null,
): { evDeltaBb: number; netBb: number } {
  const evDelta = round2(Math.min(0, chosenEv - bestEv));
  let net = 0;
  if (evDelta >= -0.01) {
    const edge = Math.max(0.25, bestEv - secondBestEv);
    net = edge;
  } else {
    net = evDelta;
  }
  if (calcCorrect === true) net += 0.5;
  else if (calcCorrect === false) net -= 0.25;
  return {
    evDeltaBb: evDelta,
    netBb: round2(net),
  };
}

export function recordPokerRound(
  session: PokerSession,
  record: PokerRoundRecord,
): void {
  session.records.push(record);
}

export function summarizePokerSession(
  session: PokerSession,
): PokerSessionSummary {
  const recs = session.records;
  const totalRounds = recs.length;
  if (totalRounds === 0) {
    return {
      totalRounds: 0,
      netBb: 0,
      evLeakedBb: 0,
      decisionCorrectCount: 0,
      decisionAccuracyPct: 0,
      calcTotal: 0,
      calcCorrectCount: 0,
      calcAccuracyPct: null,
      avgSpeedSec: 0,
      leakSummary: [],
    };
  }

  let netBb = 0;
  let evLeakedBb = 0;
  let decisionCorrectCount = 0;
  let calcTotal = 0;
  let calcCorrectCount = 0;
  let speedSum = 0;
  const leakByTag = new Map<string, { count: number; evLoss: number }>();

  for (const r of recs) {
    netBb += r.netBb;
    if (r.evDeltaBb < 0) evLeakedBb += Math.abs(r.evDeltaBb);
    if (r.decisionCorrect) decisionCorrectCount += 1;
    if (r.calcCorrect !== null) {
      calcTotal += 1;
      if (r.calcCorrect) calcCorrectCount += 1;
    }
    speedSum += r.speedSec;

    if (!r.decisionCorrect || r.calcCorrect === false) {
      const entry = leakByTag.get(r.conceptTag) ?? { count: 0, evLoss: 0 };
      entry.count += 1;
      entry.evLoss += Math.abs(r.evDeltaBb);
      leakByTag.set(r.conceptTag, entry);
    }
  }

  const leakSummary = Array.from(leakByTag.entries())
    .sort((a, b) => b[1].evLoss - a[1].evLoss || b[1].count - a[1].count)
    .slice(0, 3)
    .map(
      ([tag, stats]) =>
        `${tag}: ${stats.count} ${stats.count === 1 ? "miss" : "misses"}${stats.evLoss > 0 ? ` (−${round2(stats.evLoss)} bb EV)` : ""}`,
    );

  if (leakSummary.length === 0) {
    leakSummary.push("Clean run — zero major strategic leaks detected.");
  }

  return {
    totalRounds,
    netBb: round2(netBb),
    evLeakedBb: round2(evLeakedBb),
    decisionCorrectCount,
    decisionAccuracyPct: round2((decisionCorrectCount / totalRounds) * 100),
    calcTotal,
    calcCorrectCount,
    calcAccuracyPct:
      calcTotal > 0 ? round2((calcCorrectCount / calcTotal) * 100) : null,
    avgSpeedSec: round2(speedSum / totalRounds),
    leakSummary,
  };
}
