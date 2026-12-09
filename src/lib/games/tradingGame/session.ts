import type { TradingCard } from "./deck";
import type { TradingDifficulty } from "./difficulty";
import type { TradingMarketEvent } from "./marketEvents";
import type { MakerResultRecord, PlayerId, TraderResultRecord } from "./roundEngine";
import { round2, type MakerOutcomeQuality } from "./scoring";

const PLAYER_NAMES: Record<PlayerId, string> = {
  p1: "Player 1",
  p2: "Player 2",
  p3: "Player 3",
  p4: "Player 4",
};

export const HUMAN_ID: PlayerId = "p2";
export const STARTING_BUDGET = 500;

export interface SelfReportRecord {
  given: number;
  actual: number;
  matched: boolean;
}

export interface TradingSessionRoundRecord {
  cards: TradingCard[];
  event: TradingMarketEvent | null;
  makerId: PlayerId;
  bid: number;
  ask: number;
  trueValue: number;
  theoretical: number;
  quality: MakerOutcomeQuality;
  makerPnl: number;
  traderResults: TraderResultRecord[];
  selfReport: SelfReportRecord | null;
  balancesAfter: Record<PlayerId, number>;
}

export interface TradingSession {
  difficulty: TradingDifficulty;
  scores: Record<PlayerId, number>;
  rounds: TradingSessionRoundRecord[];
}

export function createSession(difficulty: TradingDifficulty): TradingSession {
  return {
    difficulty,
    scores: {
      p1: STARTING_BUDGET,
      p2: STARTING_BUDGET,
      p3: STARTING_BUDGET,
      p4: STARTING_BUDGET,
    },
    rounds: [],
  };
}

export function isHuman(id: string): boolean {
  return id === HUMAN_ID;
}

export function playerName(id: PlayerId): string {
  return PLAYER_NAMES[id];
}

/**
 * Applies one round's outcome to the session.
 */
export function recordRound(
  session: TradingSession,
  {
    cards,
    event,
    makerId,
    bid,
    ask,
    trueValue,
    theoretical,
    quality,
    makerResult,
    traderResults,
    selfReport,
  }: {
    cards: TradingCard[];
    event: TradingMarketEvent | null;
    makerId: PlayerId;
    bid: number;
    ask: number;
    trueValue: number;
    theoretical: number;
    quality: MakerOutcomeQuality;
    makerResult: Pick<MakerResultRecord, "pnl">;
    traderResults: TraderResultRecord[];
    selfReport: SelfReportRecord | null;
  },
): void {
  session.scores[makerId] = round2(session.scores[makerId] + makerResult.pnl);
  for (const t of traderResults) {
    session.scores[t.id] = round2(session.scores[t.id] + t.pnl);
  }

  session.rounds.push({
    cards,
    event,
    makerId,
    bid,
    ask,
    trueValue,
    theoretical,
    quality,
    makerPnl: makerResult.pnl,
    traderResults,
    selfReport,
    balancesAfter: { ...session.scores },
  });
}

export function finalRankings(
  session: TradingSession,
): Array<{ id: PlayerId; name: string; score: number; profit: number }> {
  return (Object.entries(session.scores) as Array<[PlayerId, number]>)
    .map(([id, score]) => ({
      id,
      name: playerName(id),
      score,
      profit: round2(score - STARTING_BUDGET),
    }))
    .sort((a, b) => b.score - a.score);
}

export function humanPlace(session: TradingSession): number {
  const rankings = finalRankings(session);
  return rankings.findIndex((r) => r.id === HUMAN_ID) + 1;
}
