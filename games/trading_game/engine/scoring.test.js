import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidQuote, maxPossibleValue, isOrderValid, traderPnl, makerPnl, theoreticalValue, makerOutcomeQuality } from "./scoring.js";

test("isValidQuote: ask must exceed bid", () => {
  assert.equal(isValidQuote({ bid: 20, ask: 26, minSpread: 1, maxSpread: 6 }), true);
  assert.equal(isValidQuote({ bid: 26, ask: 20, minSpread: 1, maxSpread: 6 }), false);
  assert.equal(isValidQuote({ bid: 20, ask: 20, minSpread: 1, maxSpread: 6 }), false);
});

test("isValidQuote: spread must fall within [minSpread, maxSpread]", () => {
  assert.equal(isValidQuote({ bid: 20, ask: 20.5, minSpread: 1, maxSpread: 6 }), false); // spread 0.5, too tight
  assert.equal(isValidQuote({ bid: 20, ask: 40, minSpread: 1, maxSpread: 6 }), false); // spread 20, too wide
  assert.equal(isValidQuote({ bid: 20, ask: 21, minSpread: 1, maxSpread: 6 }), true); // spread 1, at min
  assert.equal(isValidQuote({ bid: 20, ask: 26, minSpread: 1, maxSpread: 6 }), true); // spread 6, at max
});

test("maxPossibleValue: matches the spec's worst-case formula", () => {
  const cards = [
    { value: 8, hidden: false },
    { value: 10, hidden: false },
    { value: 0, hidden: true },
  ];
  assert.equal(maxPossibleValue(cards, 14), 18 + 14); // revealedSum(18) + 1 hidden * 14
});

test("isOrderValid: buy blocked when cost exceeds budget", () => {
  assert.equal(isOrderValid({ side: "buy", size: 10, price: 26, budget: 500, cards: [], maxCardVal: 14 }), true); // 260 <= 500
  assert.equal(isOrderValid({ side: "buy", size: 20, price: 26, budget: 500, cards: [], maxCardVal: 14 }), false); // 520 > 500
});

test("isOrderValid: sell blocked when worst-case loss exceeds budget", () => {
  const cards = [{ value: 8, hidden: false }, { value: 0, hidden: true }, { value: 0, hidden: true }];
  // maxPossibleValue = 8 + 2*14 = 36. Selling 10 at bid=20 -> worst loss = 10*(36-20) = 160 <= 500 -> valid
  assert.equal(isOrderValid({ side: "sell", size: 10, price: 20, budget: 500, cards, maxCardVal: 14 }), true);
  // Selling 40 at bid=20 -> worst loss = 40*16 = 640 > 500 -> invalid
  assert.equal(isOrderValid({ side: "sell", size: 40, price: 20, budget: 500, cards, maxCardVal: 14 }), false);
});

test("traderPnl: matches the spec's formulas exactly", () => {
  assert.equal(traderPnl({ side: "buy", size: 10, price: 20, trueValue: 21 }), 10); // 10*(21-20)
  assert.equal(traderPnl({ side: "sell", size: 10, price: 26, trueValue: 22 }), 40); // 10*(26-22)
  assert.equal(traderPnl({ side: "skip", size: 0, price: null, trueValue: 21 }), 0);
});

test("traderPnl: losing trades produce negative P&L", () => {
  assert.equal(traderPnl({ side: "buy", size: 5, price: 30, trueValue: 20 }), -50);
  assert.equal(traderPnl({ side: "sell", size: 5, price: 20, trueValue: 30 }), -50);
});

test("makerPnl: matches the spec's formulas and the worked screenshot example", () => {
  // Round 2 screenshot: quote 20-26, trueValue 21.
  // Player 1 bought 2 (maker made 10 -> 2*(26-21)=10), Player 4 sold 1 (maker made 1 -> 1*(21-20)=1), Player 3 sold 1 (made 1). Total +12.
  const fills = [
    { side: "buy", size: 2 },
    { side: "sell", size: 1 },
    { side: "sell", size: 1 },
  ];
  assert.equal(makerPnl(fills, { bid: 20, ask: 26, trueValue: 21 }), 12);
});

test("makerPnl: no fills means zero P&L", () => {
  assert.equal(makerPnl([], { bid: 20, ask: 26, trueValue: 21 }), 0);
});

test("theoreticalValue: sums revealed cards plus expected value of hidden ones", () => {
  const cards = [{ value: 8, hidden: false }, { value: 0, hidden: true }, { value: 0, hidden: true }];
  assert.equal(theoreticalValue(cards, 8), 8 + 8 + 8); // 8 revealed + 2 hidden * EV(8) = 24
});

test("makerOutcomeQuality: 'good' when true value lands within the spread", () => {
  assert.equal(makerOutcomeQuality({ bid: 20, ask: 26, trueValue: 21, theoretical: 23 }), "good");
});

test("makerOutcomeQuality: 'unlucky' when quote well-centered but true value landed outside", () => {
  // center = 23, theoretical = 23 -> centerOffset 0, well within 30% of spread(6)=1.8
  assert.equal(makerOutcomeQuality({ bid: 20, ask: 26, trueValue: 30, theoretical: 23 }), "unlucky");
});

test("makerOutcomeQuality: 'poor' when the quote itself was mispriced relative to theoretical", () => {
  // center = 23, theoretical = 40 -> centerOffset 17, way beyond 30% of spread(6)=1.8
  assert.equal(makerOutcomeQuality({ bid: 20, ask: 26, trueValue: 30, theoretical: 40 }), "poor");
});
