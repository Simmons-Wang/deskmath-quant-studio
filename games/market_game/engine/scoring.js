// Session-level bookkeeping: running budget, per-round history, and the
// aggregate stats shown on the results screen. Pure logic, no DOM.

import { round2 } from "./roundEngine.js";

export function createSession(startBudget = 500) {
  return {
    startBudget,
    budget: startBudget,
    history: [],
    // Making-mode extras
    position: 0,
    fills: 0,
    spreadSum: 0,
    responsiveHits: 0,
    responsiveChecks: 0,
  };
}

export function applyPnl(session, pnl) {
  session.budget = round2(session.budget + pnl);
}

export function takingResults(session) {
  const graded = session.history.filter((h) => h.pnlGiven != null && !h.timedOut);
  const correct = graded.filter((h) => h.pnlCorrect).length;
  const accuracyPct = graded.length ? Math.round((correct / graded.length) * 100) : 0;
  const trades = session.history.filter((h) => h.side === "buy" || h.side === "sell").length;
  return {
    netPnl: round2(session.budget - session.startBudget),
    accuracyPct,
    trades,
  };
}

export function makingResults(session) {
  const spreadRounds = session.history.filter((h) => h.spread !== undefined);
  const avgSpread = spreadRounds.length ? session.spreadSum / spreadRounds.length : 0;
  const responsivenessPct = session.responsiveChecks
    ? Math.round((session.responsiveHits / session.responsiveChecks) * 100)
    : 100;
  return {
    netPnl: round2(session.budget - session.startBudget),
    fills: session.fills,
    avgSpread: round2(avgSpread),
    responsivenessPct,
  };
}
