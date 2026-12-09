import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createBasket,
  randomWeights,
  evolvePrices,
  computeNav,
  deriveQuote,
  BASKET_TEMPLATES,
} from "./basket";

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

test("randomWeights: always sums to exactly 1.0", () => {
  const rng = seeded(1);
  for (let n = 2; n <= 6; n++) {
    for (let trial = 0; trial < 200; trial++) {
      const weights = randomWeights(n, rng);
      const sum = weights.reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(sum - 1) < 1e-9, `weights summed to ${sum}, expected 1.0`);
      assert.equal(weights.length, n);
    }
  }
});

test("randomWeights: all weights are positive", () => {
  const rng = seeded(2);
  for (let trial = 0; trial < 500; trial++) {
    const weights = randomWeights(4, rng);
    for (const w of weights) assert.ok(w > 0, `weight ${w} should be positive`);
  }
});

test("createBasket: honors targetStockCount by selecting a matching template", () => {
  const rng = seeded(20);
  for (let trial = 0; trial < 100; trial++) {
    for (const count of [3, 4, 5, 6]) {
      const basket = createBasket(rng, null, count);
      assert.equal(basket.stocks.length, count, `expected a ${count}-stock basket`);
    }
  }
});

test("createBasket: matches the requested template's tickers and stock count", () => {
  const rng = seeded(3);
  BASKET_TEMPLATES.forEach((template, i) => {
    const basket = createBasket(rng, i);
    assert.equal(basket.name, template.name);
    assert.equal(basket.stocks.length, template.stocks.length);
    assert.deepEqual(
      basket.stocks.map((s) => s.ticker),
      template.stocks.map((s) => s.ticker),
    );
  });
});

test("computeNav: matches the spec's worked example (equal-weight 4-stock basket)", () => {
  const stocks = [
    { ticker: "AAPL", weight: 0.25, price: 200 },
    { ticker: "MSFT", weight: 0.25, price: 400 },
    { ticker: "GOOGL", weight: 0.25, price: 150 },
    { ticker: "AMZN", weight: 0.25, price: 200 },
  ];
  assert.equal(computeNav(stocks), 237.5);
});

test("evolvePrices: prices stay positive and move by a plausible percentage", () => {
  const rng = seeded(4);
  let stocks = [
    { ticker: "AAPL", weight: 0.25, price: 200 },
    { ticker: "MSFT", weight: 0.25, price: 400 },
    { ticker: "GOOGL", weight: 0.25, price: 150 },
    { ticker: "AMZN", weight: 0.25, price: 200 },
  ];
  for (let round = 0; round < 500; round++) {
    const prevStocks = stocks;
    const { stocks: nextStocks } = evolvePrices(stocks, { eventEnabled: false, rng });
    nextStocks.forEach((s, i) => {
      assert.ok(s.price > 0, `price went non-positive: ${s.price}`);
      const pctMove = Math.abs(s.price - prevStocks[i].price) / prevStocks[i].price;
      assert.ok(
        pctMove < 0.1,
        `price moved implausibly far in one round: ${pctMove * 100}%`,
      );
    });
    stocks = nextStocks;
  }
});

test("evolvePrices: with events enabled, sometimes fires an event with a headline", () => {
  const rng = seeded(5);
  let stocks = [
    { ticker: "AAPL", weight: 0.5, price: 200 },
    { ticker: "MSFT", weight: 0.5, price: 400 },
  ];
  let sawEvent = false;
  for (let round = 0; round < 200; round++) {
    const { stocks: next, event } = evolvePrices(stocks, { eventEnabled: true, rng });
    if (event) {
      sawEvent = true;
      assert.ok(typeof event.headline === "string" && event.headline.length > 0);
      assert.ok(typeof event.bullish === "boolean");
    }
    stocks = next;
  }
  assert.ok(sawEvent, "expected at least one market event over 200 rounds");
});

test("evolvePrices: never fires an event when disabled", () => {
  const rng = seeded(6);
  let stocks = [{ ticker: "AAPL", weight: 1, price: 200 }];
  for (let round = 0; round < 200; round++) {
    const { stocks: next, event } = evolvePrices(stocks, { eventEnabled: false, rng });
    assert.equal(event, null);
    stocks = next;
  }
});

test("deriveQuote: bid is always strictly less than ask", () => {
  const rng = seeded(7);
  for (let trial = 0; trial < 5000; trial++) {
    const nav = 50 + rng() * 300;
    const { bid, ask } = deriveQuote(nav, { mispricingPct: 0.02, spreadPct: 0.001, rng });
    assert.ok(bid < ask, `bid ${bid} should be < ask ${ask}`);
  }
});

test("deriveQuote: larger mispricingPct produces larger average |nav - mid|", () => {
  const rngTight = seeded(8);
  const rngWide = seeded(8);
  const nav = 200;
  let tightGapSum = 0;
  let wideGapSum = 0;
  const trials = 2000;
  for (let i = 0; i < trials; i++) {
    const tight = deriveQuote(nav, { mispricingPct: 0.005, spreadPct: 0.001, rng: rngTight });
    const wide = deriveQuote(nav, { mispricingPct: 0.05, spreadPct: 0.001, rng: rngWide });
    tightGapSum += Math.abs(nav - (tight.bid + tight.ask) / 2);
    wideGapSum += Math.abs(nav - (wide.bid + wide.ask) / 2);
  }
  assert.ok(wideGapSum > tightGapSum, "wider mispricingPct should produce larger average gaps");
});
