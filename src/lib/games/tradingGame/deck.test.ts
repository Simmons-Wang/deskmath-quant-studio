import { test } from "node:test";
import assert from "node:assert/strict";
import { dealCards, RANKS, SUITS } from "./deck";

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

test("dealCards: deals the requested count, no duplicates within a hand", () => {
  const rng = seeded(1);
  for (let trial = 0; trial < 500; trial++) {
    const cards = dealCards(5, rng, { hiddenCount: 1 });
    assert.equal(cards.length, 5);
    const keys = cards.map((c) => `${c.rank}${c.suit}`);
    assert.equal(new Set(keys).size, keys.length);
  }
});

test("dealCards: exactly hiddenCount cards are marked hidden", () => {
  const rng = seeded(2);
  for (const hiddenCount of [0, 1, 2, 3]) {
    const cards = dealCards(5, rng, { hiddenCount });
    const actualHidden = cards.filter((c) => c.hidden).length;
    assert.equal(actualHidden, hiddenCount);
  }
});

test("dealCards: values always in [2,14]", () => {
  const rng = seeded(3);
  for (let trial = 0; trial < 1000; trial++) {
    const cards = dealCards(6, rng, { hiddenCount: 1 });
    for (const c of cards) {
      assert.ok(c.value >= 2 && c.value <= 14, `value ${c.value} out of range`);
    }
  }
});

test("dealCards: pool restriction limits values to the eligible ranks", () => {
  const rng = seeded(4);
  const pool = { ranks: RANKS.filter((r) => r.value >= 10), suits: SUITS };
  for (let trial = 0; trial < 500; trial++) {
    const cards = dealCards(4, rng, { hiddenCount: 1, pool });
    for (const c of cards) {
      assert.ok(c.value >= 10, `expected value >=10, got ${c.value}`);
    }
  }
});

test("dealCards: pool restriction limits suits to the eligible colors", () => {
  const rng = seeded(5);
  const pool = { ranks: RANKS, suits: SUITS.filter((s) => s.color === "red") };
  for (let trial = 0; trial < 500; trial++) {
    const cards = dealCards(4, rng, { hiddenCount: 1, pool });
    for (const c of cards) assert.equal(c.color, "red");
  }
});

test("dealCards: pinned position always gets the pinned value regardless of pool", () => {
  const rng = seeded(6);
  for (let trial = 0; trial < 200; trial++) {
    const cards = dealCards(4, rng, {
      hiddenCount: 1,
      pinned: { position: 1, value: 7 },
    });
    assert.equal(cards[1].value, 7);
  }
});
