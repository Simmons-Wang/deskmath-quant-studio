import { test } from "node:test";
import assert from "node:assert/strict";
import { dealRound, resolveRound, trueValueOf, rotationalMaker, PLAYER_IDS } from "./roundEngine.js";
import { resolveDifficulty } from "./difficulty.js";

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

test("rotationalMaker: cycles through all 4 players in fixed order", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(rotationalMaker), ["p1", "p2", "p3", "p4", "p1", "p2"]);
});

test("dealRound: produces the configured number of cards for medium difficulty", () => {
  const rng = seeded(1);
  const difficulty = resolveDifficulty("medium", {});
  const { cards } = dealRound(difficulty, rng);
  assert.equal(cards.length, difficulty.numCards);
});

test("dealRound: with events disabled, event is always null", () => {
  const rng = seeded(2);
  const difficulty = { ...resolveDifficulty("easy", {}), marketEvents: false };
  for (let i = 0; i < 200; i++) {
    const { event } = dealRound(difficulty, rng);
    assert.equal(event, null);
  }
});

test("trueValueOf: sums all card values regardless of hidden flag", () => {
  const cards = [{ value: 8, hidden: false }, { value: 5, hidden: true }, { value: 12, hidden: true }];
  assert.equal(trueValueOf(cards), 25);
});

test("resolveRound: matches the spec's worked screenshot example (Round 2)", () => {
  // Cards 4♦ 7♥ 10♦ -> trueValue 21. Quote 20-26.
  const cards = [
    { value: 4, hidden: false }, { value: 7, hidden: false }, { value: 10, hidden: false },
  ];
  const traders = [
    { id: "p1", side: "buy", size: 2 },
    { id: "p3", side: "sell", size: 1 },
    { id: "p4", side: "sell", size: 1 },
  ];
  const result = resolveRound({ cards, makerId: "p2", bid: 20, ask: 26, traders, expectedCardVal: 8 });

  assert.equal(result.trueValue, 21);
  assert.equal(result.makerResult.pnl, 12); // 2*(26-21) + 1*(21-20) + 1*(21-20) = 10+1+1
  assert.equal(result.quality, "good"); // 21 is within [20,26]

  // Player 1 bought at ask 26 when true value was only 21 -- a losing trade for them,
  // even though it's a winning fill for the maker (that's the point: zero-sum per fill).
  const p1 = result.traderResults.find((t) => t.id === "p1");
  assert.equal(p1.pnl, -10); // 2*(21-26)
});

test("resolveRound: trader P&L signs match the maker's counterparty P&L (zero-sum per fill)", () => {
  const cards = [{ value: 4, hidden: false }, { value: 7, hidden: false }, { value: 10, hidden: false }];
  const traders = [{ id: "p1", side: "buy", size: 2 }];
  const result = resolveRound({ cards, makerId: "p2", bid: 20, ask: 26, traders, expectedCardVal: 8 });

  const traderTotal = result.traderResults.reduce((s, t) => s + t.pnl, 0);
  // Maker's gain from a fill and the trader's gain from that same fill should sum to zero
  // (it's a zero-sum transfer at the moment of the trade, before accounting for anyone else).
  assert.equal(Math.round((result.makerResult.pnl + traderTotal) * 100) / 100, 0);
});

test("resolveRound: skip always yields 0 P&L for that trader", () => {
  const cards = [{ value: 4, hidden: false }, { value: 7, hidden: false }];
  const traders = [{ id: "p1", side: "skip", size: 0 }];
  const result = resolveRound({ cards, makerId: "p2", bid: 5, ask: 8, traders, expectedCardVal: 8 });
  assert.equal(result.traderResults[0].pnl, 0);
});

test("PLAYER_IDS: exactly 4 players", () => {
  assert.equal(PLAYER_IDS.length, 4);
});
