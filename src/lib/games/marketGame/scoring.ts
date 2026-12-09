import { round2, type FillSide } from "./roundEngine";

export interface TakingHistoryEntry {
  round: number;
  side: "buy" | "sell" | "skip";
  amt: number;
  price: number | null;
  pnlGiven: number | null;
  pnlActual: number;
  pnlCorrect: boolean;
  timedOut?: boolean;
  spread?: undefined;
  fillSide?: undefined;
}

export interface MakingHistoryEntry {
  round: number;
  bid: number | null;
  ask: number | null;
  fv?: number;
  fillSide: FillSide;
  pnl: number;
  spread?: number;
  timedOut: boolean;
  side?: undefined;
  pnlGiven?: undefined;
  pnlCorrect?: undefined;
}

export type MarketHistoryEntry = TakingHistoryEntry | MakingHistoryEntry;

export interface MarketSession {
  startBudget: number;
  budget: number;
  history: MarketHistoryEntry[];
  position: number;
  fills: number;
  spreadSum: number;
  responsiveHits: number;
  responsiveChecks: number;
}

export interface TakingResults {
  netPnl: number;
  accuracyPct: number;
  trades: number;
}

export interface MakingResults {
  netPnl: number;
  fills: number;
  avgSpread: number;
  responsivenessPct: number;
}

export function createSession(startBudget = 500): MarketSession {
  return {
    startBudget,
    budget: startBudget,
    history: [],
    position: 0,
    fills: 0,
    spreadSum: 0,
    responsiveHits: 0,
    responsiveChecks: 0,
  };
}

export function applyPnl(session: MarketSession, pnl: number): void {
  session.budget = round2(session.budget + pnl);
}

export function takingResults(session: MarketSession): TakingResults {
  const graded = session.history.filter(
    (h): h is TakingHistoryEntry =>
      "pnlGiven" in h && h.pnlGiven != null && !h.timedOut,
  );
  const correct = graded.filter((h) => h.pnlCorrect).length;
  const accuracyPct = graded.length
    ? Math.round((correct / graded.length) * 100)
    : 0;
  const trades = session.history.filter(
    (h) => "side" in h && (h.side === "buy" || h.side === "sell"),
  ).length;
  return {
    netPnl: round2(session.budget - session.startBudget),
    accuracyPct,
    trades,
  };
}

export function makingResults(session: MarketSession): MakingResults {
  const spreadRounds = session.history.filter(
    (h): h is MakingHistoryEntry => h.spread !== undefined,
  );
  const avgSpread = spreadRounds.length
    ? session.spreadSum / spreadRounds.length
    : 0;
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
