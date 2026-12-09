// Session-level bookkeeping: cumulative P&L, round history, and the final
// summary stats. Pure logic, no DOM/localStorage — the UI layer owns actual
// persistence, this module just shapes the data.

import { isActionCorrect } from "./scoring.js";
import { round2 } from "./basket.js";

export function createSession(difficulty) {
  return {
    difficulty,
    pnl: 0,
    rounds: [], // one entry per resolved round
  };
}

/**
 * Records a resolved round into the session. `playerResult` is the
 * player's entry from resolveRound's `results` array; `round` is the
 * round's market data (nav/bid/ask/event); `decideSeconds` is how long the
 * player took to act (or null if they skipped via timeout with no action).
 */
export function recordRound(session, { round, playerResult, decideSeconds, aiResults }) {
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

export function summarize(session) {
  const traded = session.rounds.filter((r) => r.action !== "skip");
  const correctCount = session.rounds.filter((r) => r.correct).length;
  const avgSpeed = traded.length
    ? round2(traded.reduce((sum, r) => sum + (r.decideSeconds || 0), 0) / traded.length)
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
export function finalRankings(session) {
  const totals = { you: 0 };
  for (const ai of ["skyler", "parker", "riley"]) totals[ai] = 0;
  const names = { you: "You" };

  for (const round of session.rounds) {
    totals.you = round2(totals.you + round.net);
    for (const ai of round.aiResults) {
      totals[ai.id] = round2((totals[ai.id] || 0) + ai.net);
      names[ai.id] = ai.name;
    }
  }

  return Object.entries(totals)
    .map(([id, pnl]) => ({ id, name: names[id] || id, pnl }))
    .sort((a, b) => b.pnl - a.pnl);
}

export function playerPlace(session) {
  const rankings = finalRankings(session);
  return rankings.findIndex((r) => r.id === "you") + 1;
}
