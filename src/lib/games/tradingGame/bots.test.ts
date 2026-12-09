import { test } from "node:test";
import assert from "node:assert/strict";
import { botQuote, botTradeDecision, botReactionTime } from "./bots";
import { isOrderValid } from "./scoring";

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

test("botQuote: always produces ask > bid with the exact chosen spread", () => {
  const rng = seeded(1);
  const cards = [
    { value: 8, hidden: false },
    { value: 0, hidden: true },
  ];
  for (let i = 0; i < 2000; i++) {
    const { bid, ask } = botQuote({
      cards,
      expectedCardVal: 8,
      minSpread: 1,
      maxSpread: 6,
      rng,
    });
    assert.ok(ask > bid, `ask ${ask} should exceed bid ${bid}`);
    const spread = ask - bid;
    assert.ok(spread >= 1 && spread <= 6, `spread ${spread} out of [1,6]`);
  }
});

test("botQuote: bid/ask are non-negative integers", () => {
  const rng = seeded(2);
  const cards = [
    { value: 2, hidden: false },
    { value: 0, hidden: true },
  ];
  for (let i = 0; i < 500; i++) {
    const { bid, ask } = botQuote({
      cards,
      expectedCardVal: 8,
      minSpread: 1,
      maxSpread: 6,
      rng,
    });
    assert.ok(Number.isInteger(bid) && bid >= 0);
    assert.ok(Number.isInteger(ask) && ask >= 1);
  }
});

test("botTradeDecision: buys when fair value clearly exceeds ask", () => {
  const rng = seeded(3);
  const cards = [
    { value: 30, hidden: false },
    { value: 0, hidden: true },
  ];
  let buys = 0;
  const trials = 500;
  for (let i = 0; i < trials; i++) {
    const { side } = botTradeDecision({
      cards,
      expectedCardVal: 8,
      bid: 10,
      ask: 15,
      budget: 500,
      maxCardVal: 14,
      rng,
    });
    if (side === "buy") buys++;
  }
  assert.ok(
    buys / trials > 0.7,
    `expected most decisions to be buy given a huge edge, got ${buys}/${trials}`,
  );
});

test("botTradeDecision: sells when fair value clearly below bid", () => {
  const rng = seeded(4);
  const cards = [
    { value: 2, hidden: false },
    { value: 0, hidden: true },
  ];
  let sells = 0;
  const trials = 500;
  for (let i = 0; i < trials; i++) {
    const { side } = botTradeDecision({
      cards,
      expectedCardVal: 8,
      bid: 40,
      ask: 45,
      budget: 500,
      maxCardVal: 14,
      rng,
    });
    if (side === "sell") sells++;
  }
  assert.ok(
    sells / trials > 0.7,
    `expected most decisions to be sell given a huge negative edge, got ${sells}/${trials}`,
  );
});

test("botTradeDecision: mostly skips when quote is fairly priced", () => {
  const rng = seeded(5);
  const cards = [
    { value: 8, hidden: false },
    { value: 0, hidden: true },
  ];
  let skips = 0;
  const trials = 1000;
  for (let i = 0; i < trials; i++) {
    const { side } = botTradeDecision({
      cards,
      expectedCardVal: 8,
      bid: 15,
      ask: 17,
      budget: 500,
      maxCardVal: 14,
      rng,
    });
    if (side === "skip") skips++;
  }
  assert.ok(
    skips / trials > 0.7,
    `expected mostly skips on a fair quote, got ${skips}/${trials}`,
  );
});

test("botTradeDecision: never returns a decision that violates order-validity rules", () => {
  const rng = seeded(6);
  const cards = [
    { value: 14, hidden: false },
    { value: 0, hidden: true },
    { value: 0, hidden: true },
  ];
  for (let i = 0; i < 2000; i++) {
    const budget = 50;
    const { side, size } = botTradeDecision({
      cards,
      expectedCardVal: 8,
      bid: 10,
      ask: 12,
      budget,
      maxCardVal: 14,
      rng,
    });
    if (side === "skip") continue;
    const price = side === "buy" ? 12 : 10;
    assert.ok(
      isOrderValid({ side, size, price, budget, cards, maxCardVal: 14 }),
      `bot produced an invalid order: ${side} ${size} @ ${price} with budget ${budget}`,
    );
  }
});

test("botReactionTime: always positive and within a sane fraction of the time limit", () => {
  const rng = seeded(7);
  for (let i = 0; i < 1000; i++) {
    const t = botReactionTime(rng, 30);
    assert.ok(t > 0 && t <= 30, `reaction time ${t} out of range for a 30s limit`);
  }
});
