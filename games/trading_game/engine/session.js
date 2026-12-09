// Session-level bookkeeping: per-player running score, round history for the
// recap screen, and final rankings. Pure logic, no DOM/localStorage.

import { round2 } from "./scoring.js";

const PLAYER_NAMES = { p1: "Player 1", p2: "Player 2", p3: "Player 3", p4: "Player 4" };
export const HUMAN_ID = "p2"; // matches the screenshots' "Player 2 · You"
export const STARTING_BUDGET = 500;

export function createSession(difficulty) {
  const scores = {};
  for (const id of Object.keys(PLAYER_NAMES)) scores[id] = STARTING_BUDGET;
  return { difficulty, scores, rounds: [] };
}

export function isHuman(id) {
  return id === HUMAN_ID;
}

export function playerName(id) {
  return PLAYER_NAMES[id];
}

/**
 * Applies one round's outcome to the session: the maker's net P&L, and each
 * trader's realized P&L (skip = 0). Records a full history entry for the
 * recap screen.
 */
export function recordRound(session, { cards, event, makerId, bid, ask, trueValue, theoretical, quality, makerResult, traderResults, selfReport }) {
  session.scores[makerId] = round2(session.scores[makerId] + makerResult.pnl);
  for (const t of traderResults) {
    session.scores[t.id] = round2(session.scores[t.id] + t.pnl);
  }

  session.rounds.push({
    cards, event, makerId, bid, ask, trueValue, theoretical, quality,
    makerPnl: makerResult.pnl,
    traderResults,
    selfReport, // { given, actual, matched } when the human traded, else null
    balancesAfter: { ...session.scores },
  });
}

export function finalRankings(session) {
  return Object.entries(session.scores)
    .map(([id, score]) => ({ id, name: playerName(id), score, profit: round2(score - STARTING_BUDGET) }))
    .sort((a, b) => b.score - a.score);
}

export function humanPlace(session) {
  const rankings = finalRankings(session);
  return rankings.findIndex((r) => r.id === HUMAN_ID) + 1;
}
