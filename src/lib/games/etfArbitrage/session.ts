import { isActionCorrect, type TradeAction } from "./scoring";
import { round2, type EtfMarketEvent } from "./basket";
import type { EtfDifficulty } from "./difficulty";

export interface RecordedParticipantSummary {
  id: string;
  name?: string;
  action: TradeAction;
  units: number;
  gross?: number;
  net: number;
  isFirst?: boolean;
}

export interface EtfSessionRoundRecord {
  nav: number;
  bid: number;
  ask: number;
  event: EtfMarketEvent | null;
  action: TradeAction;
  units: number;
  gross: number;
  net: number;
  isFirst: boolean;
  decideSeconds: number | null;
  correct: boolean;
  aiResults: RecordedParticipantSummary[];
}

export interface EtfSession {
  difficulty: EtfDifficulty;
  pnl: number;
  rounds: EtfSessionRoundRecord[];
}

export function createSession(difficulty: EtfDifficulty): EtfSession {
  return {
    difficulty,
    pnl: 0,
    rounds: [],
  };
}

/**
 * Records a resolved round into the session.
 */
export function recordRound(
  session: EtfSession,
  {
    round,
    playerResult,
    decideSeconds,
    aiResults,
  }: {
    round: {
      nav: number;
      bid: number;
      ask: number;
      event: EtfMarketEvent | null;
    };
    playerResult: {
      action: TradeAction;
      units: number;
      gross: number;
      net: number;
      isFirst: boolean;
    };
    decideSeconds: number | null;
    aiResults: RecordedParticipantSummary[];
  },
): void {
  session.pnl = round2(session.pnl + playerResult.net);
  session.rounds.push({
    nav: round.nav,
    bid: round.bid,
    ask: round.ask,
    event: round.event,
    action: playerResult.action,
    units: playerResult.units,
    gross: playerResult.gross,
    net: playerResult.net,
    isFirst: playerResult.isFirst,
    decideSeconds,
    correct: isActionCorrect(playerResult.action, round),
    aiResults,
  });
}

export function summarize(session: EtfSession): {
  totalPnl: number;
  correctCount: number;
  totalRounds: number;
  avgSpeed: number;
  skipped: number;
} {
  const traded = session.rounds.filter((r) => r.action !== "skip");
  const correctCount = session.rounds.filter((r) => r.correct).length;
  const avgSpeed = traded.length
    ? round2(
        traded.reduce((sum, r) => sum + (r.decideSeconds || 0), 0) /
          traded.length,
      )
    : 0;
  const skipped = session.rounds.filter((r) => r.action === "skip").length;

  return {
    totalPnl: session.pnl,
    correctCount,
    totalRounds: session.rounds.length,
    avgSpeed,
    skipped,
  };
}

/** Ranks all 4 participants (player + 3 AIs) by cumulative P&L, descending. */
export function finalRankings(
  session: EtfSession,
): Array<{ id: string; name: string; pnl: number }> {
  const totals: Record<string, number> = { you: 0 };
  for (const ai of ["skyler", "parker", "riley"]) totals[ai] = 0;
  const names: Record<string, string> = { you: "You" };

  for (const round of session.rounds) {
    totals.you = round2(totals.you + round.net);
    for (const ai of round.aiResults) {
      totals[ai.id] = round2((totals[ai.id] || 0) + ai.net);
      if (ai.name) names[ai.id] = ai.name;
    }
  }

  return Object.entries(totals)
    .map(([id, pnl]) => ({ id, name: names[id] || id, pnl }))
    .sort((a, b) => b.pnl - a.pnl);
}

export function playerPlace(session: EtfSession): number {
  const rankings = finalRankings(session);
  return rankings.findIndex((r) => r.id === "you") + 1;
}
