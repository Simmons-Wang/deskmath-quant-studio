import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dealRound,
  applyMarketEvent,
  quoteAround,
  takingPnl,
  simulateCounterparty,
  isResponsiveMove,
  clamp,
} from "./roundEngine";
import { cardsRandomizer } from "./cards";
import { coinRandomizer } from "./coin";
import { diceRandomizer } from "./dice";
import type { MarketUnit, Randomizer } from "./randomizer";

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const RANDOMIZERS: ReadonlyArray<Randomizer<MarketUnit>> = [
  cardsRandomizer as unknown as Randomizer<MarketUnit>,
  coinRandomizer as unknown as Randomizer<MarketUnit>,
  diceRandomizer as unknown as Randomizer<MarketUnit>,
];

for (const randomizer of RANDOMIZERS) {
  test(`${randomizer.id}: deal() respects hidden/revealed invariants over many trials`, () => {
    const rng = seeded(42 + randomizer.id.length);
    for (let trial = 0; trial < 5000; trial++) {
      const numUnits =
        randomizer.minUnits +
        (trial % (randomizer.maxUnits - randomizer.minUnits + 1));
      const { hand, trueValue, hiddenCount, revealedSum, estimate } = dealRound(
        randomizer,
        numUnits,
        rng,
      );

      assert.equal(hand.length, numUnits);
      const actualHidden = hand.filter((u) => u.hidden).length;
      assert.equal(actualHidden, hiddenCount, "hiddenCount must match actual hidden units");
      assert.ok(hiddenCount >= 1, "at least one unit must be hidden");
      assert.ok(hiddenCount <= numUnits - 1, "at least one unit must be revealed");

      const sumAll = hand.reduce((s, u) => s + u.value, 0);
      assert.equal(trueValue, sumAll, "trueValue must equal sum of all unit values");

      const sumRevealed = hand
        .filter((u) => !u.hidden)
        .reduce((s, u) => s + u.value, 0);
      assert.equal(
        revealedSum,
        sumRevealed,
        "revealedSum must equal sum of revealed unit values",
      );

      const expectedEstimate = revealedSum + hiddenCount * randomizer.evPerUnit;
      assert.ok(
        Math.abs(estimate - expectedEstimate) < 1e-9,
        "estimate formula must be sum(revealed) + hidden*EV",
      );
    }
  });

  test(`${randomizer.id}: estimate is an unbiased predictor of trueValue`, () => {
    const rng = seeded(7);
    let errSum = 0;
    const trials = 20000;
    const numUnits = randomizer.minUnits + 1;
    for (let i = 0; i < trials; i++) {
      const { trueValue, estimate } = dealRound(randomizer, numUnits, rng);
      errSum += estimate - trueValue;
    }
    const meanErr = errSum / trials;
    const tolerance = Math.max(0.3, randomizer.evPerUnit * 0.15);
    assert.ok(
      Math.abs(meanErr) < tolerance,
      `mean estimate error ${meanErr} exceeds tolerance ${tolerance}`,
    );
  });
}

test("cards: no duplicate cards within a single hand", () => {
  const rng = seeded(99);
  for (let i = 0; i < 2000; i++) {
    const { hand } = dealRound(cardsRandomizer, 8, rng);
    const keys = hand.map((c) => `${c.rank}${c.suit}`);
    assert.equal(
      new Set(keys).size,
      keys.length,
      "hand must not contain duplicate cards",
    );
  }
});

test("quoteAround: bid is always strictly less than ask", () => {
  const rng = seeded(1234);
  for (let i = 0; i < 20000; i++) {
    const { bid, ask } = quoteAround(50 + rng() * 100, rng);
    assert.ok(bid < ask, `bid ${bid} should be < ask ${ask}`);
  }
});

test("applyMarketEvent: disabled or first round never shocks", () => {
  const rng = () => 0;
  assert.equal(
    applyMarketEvent(100, { enabled: false, isFirstRound: false, rng }).shock,
    0,
  );
  assert.equal(
    applyMarketEvent(100, { enabled: true, isFirstRound: true, rng }).shock,
    0,
  );
});

test("applyMarketEvent: enabled + not first round can shock, magnitude in [1,4]", () => {
  const rng = seeded(55);
  let sawShock = false;
  for (let i = 0; i < 2000; i++) {
    const { shock } = applyMarketEvent(100, {
      enabled: true,
      isFirstRound: false,
      rng,
    });
    if (shock !== 0) {
      sawShock = true;
      assert.ok(
        Math.abs(shock) >= 1 && Math.abs(shock) <= 4,
        `shock magnitude ${shock} out of range`,
      );
    }
  }
  assert.ok(sawShock, "expected at least one market event to fire over 2000 rounds");
});

test("takingPnl: buying below fair value is profitable, above is a loss", () => {
  assert.equal(takingPnl({ side: "buy", price: 90, amt: 1, fvAtFill: 100 }), 10);
  assert.equal(takingPnl({ side: "buy", price: 110, amt: 1, fvAtFill: 100 }), -10);
});

test("takingPnl: selling above fair value is profitable, below is a loss", () => {
  assert.equal(takingPnl({ side: "sell", price: 110, amt: 1, fvAtFill: 100 }), 10);
  assert.equal(takingPnl({ side: "sell", price: 90, amt: 1, fvAtFill: 100 }), -10);
});

test("takingPnl: scales linearly with amt", () => {
  assert.equal(takingPnl({ side: "buy", price: 90, amt: 5, fvAtFill: 100 }), 50);
});

test("simulateCounterparty: a rich bid (bid >> fv) is very likely to be hit", () => {
  const rng = seeded(3);
  let hits = 0;
  const trials = 1000;
  for (let i = 0; i < trials; i++) {
    const { fillSide } = simulateCounterparty({
      bid: 110,
      ask: 130,
      fv: 100,
      rng,
    });
    if (fillSide === "hit_bid") hits++;
  }
  assert.ok(
    hits / trials > 0.7,
    `expected most rich-bid rounds to fill, got ${hits}/${trials}`,
  );
});

test("simulateCounterparty: a cheap ask (ask << fv) is very likely to be lifted", () => {
  const rng = seeded(4);
  let lifts = 0;
  const trials = 1000;
  for (let i = 0; i < trials; i++) {
    const { fillSide } = simulateCounterparty({
      bid: 60,
      ask: 90,
      fv: 100,
      rng,
    });
    if (fillSide === "lifted_ask") lifts++;
  }
  assert.ok(
    lifts / trials > 0.7,
    `expected most cheap-ask rounds to fill, got ${lifts}/${trials}`,
  );
});

test("simulateCounterparty: a fair, reasonably wide quote often goes unfilled", () => {
  const rng = seeded(5);
  let none = 0;
  const trials = 1000;
  for (let i = 0; i < trials; i++) {
    const { fillSide } = simulateCounterparty({
      bid: 98,
      ask: 102,
      fv: 100,
      rng,
    });
    if (fillSide === "none") none++;
  }
  assert.ok(
    none / trials > 0.4,
    `expected a fair quote to often go unfilled, got ${none}/${trials} none`,
  );
});

test("simulateCounterparty: pnl sign matches whether the maker was mispriced", () => {
  const rng = seeded(6);
  for (let i = 0; i < 2000; i++) {
    const { fillSide, pnl } = simulateCounterparty({
      bid: 105,
      ask: 115,
      fv: 100,
      rng,
    });
    if (fillSide === "hit_bid") {
      assert.ok(pnl < 0, "overpaying on a rich bid should be a loss");
    }
  }
});

test("isResponsiveMove: lowering market after being hit on the bid is responsive", () => {
  assert.equal(
    isResponsiveMove({
      prevBid: 100,
      prevAsk: 102,
      bid: 98,
      ask: 100,
      lastFillSide: "hit_bid",
    }),
    true,
  );
  assert.equal(
    isResponsiveMove({
      prevBid: 100,
      prevAsk: 102,
      bid: 100,
      ask: 102,
      lastFillSide: "hit_bid",
    }),
    false,
  );
});

test("isResponsiveMove: raising market after being lifted on the ask is responsive", () => {
  assert.equal(
    isResponsiveMove({
      prevBid: 100,
      prevAsk: 102,
      bid: 102,
      ask: 104,
      lastFillSide: "lifted_ask",
    }),
    true,
  );
  assert.equal(
    isResponsiveMove({
      prevBid: 100,
      prevAsk: 102,
      bid: 100,
      ask: 102,
      lastFillSide: "lifted_ask",
    }),
    false,
  );
});

test("isResponsiveMove: no fill last round is always considered responsive", () => {
  assert.equal(
    isResponsiveMove({
      prevBid: 100,
      prevAsk: 102,
      bid: 100,
      ask: 102,
      lastFillSide: "none",
    }),
    true,
  );
});

test("clamp: bounds values correctly", () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(15, 0, 10), 10);
});
