import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  recordRound,
  finalRankings,
  humanPlace,
  STARTING_BUDGET,
  HUMAN_ID,
  type TradingSession,
  type SelfReportRecord,
} from "./session";
import { resolveDifficulty } from "./difficulty";
import {
  resolveRound,
  type PlayerId,
  type TraderDecisionInput,
} from "./roundEngine";
import type { TradingCard } from "./deck";

function makeCard(value: number, hidden = false): TradingCard {
  return {
    rank: String(value),
    value,
    suit: "spades",
    symbol: "♠",
    color: "black",
    hidden,
  };
}

function makeAndRecordRound(
  session: TradingSession,
  {
    cards,
    makerId,
    bid,
    ask,
    traders,
    selfReport = null,
  }: {
    cards: TradingCard[];
    makerId: PlayerId;
    bid: number;
    ask: number;
    traders: TraderDecisionInput[];
    selfReport?: SelfReportRecord | null;
  },
) {
  const result = resolveRound({
    cards,
    makerId,
    bid,
    ask,
    traders,
    expectedCardVal: 8,
  });
  recordRound(session, {
    cards,
    event: null,
    makerId,
    bid,
    ask,
    trueValue: result.trueValue,
    theoretical: result.theoretical,
    quality: result.quality,
    makerResult: result.makerResult,
    traderResults: result.traderResults,
    selfReport,
  });
  return result;
}

test("createSession: all 4 players start at the $500 budget", () => {
  const session = createSession(resolveDifficulty("medium", {}));
  for (const id of ["p1", "p2", "p3", "p4"] as const) {
    assert.equal(session.scores[id], STARTING_BUDGET);
  }
});

test("recordRound: applies maker P&L and trader P&L to the right players", () => {
  const session = createSession(resolveDifficulty("medium", {}));
  const cards = [makeCard(4), makeCard(7), makeCard(10)];
  makeAndRecordRound(session, {
    cards,
    makerId: "p2",
    bid: 20,
    ask: 26,
    traders: [
      { id: "p1", side: "buy", size: 2 },
      { id: "p3", side: "sell", size: 1 },
      { id: "p4", side: "sell", size: 1 },
    ],
  });
  assert.equal(session.scores.p2, STARTING_BUDGET + 12);
  assert.equal(session.scores.p1, STARTING_BUDGET - 10);
  assert.equal(session.scores.p3, STARTING_BUDGET - 1);
  assert.equal(session.scores.p4, STARTING_BUDGET - 1);
});

test("recordRound: history entry carries balancesAfter as a snapshot", () => {
  const session = createSession(resolveDifficulty("medium", {}));
  const cards = [makeCard(4), makeCard(7)];
  makeAndRecordRound(session, {
    cards,
    makerId: "p2",
    bid: 5,
    ask: 8,
    traders: [{ id: "p1", side: "skip", size: 0 }],
  });
  assert.equal(session.rounds.length, 1);
  assert.deepEqual(session.rounds[0].balancesAfter, session.scores);
});

test("finalRankings: sorted by score descending, matches the screenshot's final-summary numbers", () => {
  const session = createSession(resolveDifficulty("medium", {}));
  session.scores = { p1: 566, p2: 642, p3: 15, p4: 687 };
  const rankings = finalRankings(session);
  assert.deepEqual(
    rankings.map((r) => r.id),
    ["p4", "p2", "p1", "p3"],
  );
  assert.equal(rankings[0].profit, 187);
  assert.equal(rankings.find((r) => r.id === "p2")!.profit, 142);
});

test("humanPlace: reports HUMAN_ID's 1-indexed rank", () => {
  const session = createSession(resolveDifficulty("medium", {}));
  session.scores = { p1: 566, p2: 642, p3: 15, p4: 687 };
  assert.equal(HUMAN_ID, "p2");
  assert.equal(humanPlace(session), 2);
});
