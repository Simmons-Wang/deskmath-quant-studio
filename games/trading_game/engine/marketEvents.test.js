import { test } from "node:test";
import assert from "node:assert/strict";
import { maybeTriggerEvent, eligibleRanksAndSuits, expectedCardValue, maxCardValue, minCardValue, EVENT_TYPES } from "./marketEvents.js";

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

test("maybeTriggerEvent: never fires when disabled", () => {
  const rng = seeded(1);
  for (let i = 0; i < 500; i++) {
    assert.equal(maybeTriggerEvent({ enabled: false, numCards: 4, rng }), null);
  }
});

test("maybeTriggerEvent: fires roughly 25-35% of the time when enabled", () => {
  const rng = seeded(2);
  let fired = 0;
  const trials = 5000;
  for (let i = 0; i < trials; i++) {
    if (maybeTriggerEvent({ enabled: true, numCards: 4, rng })) fired++;
  }
  const rate = fired / trials;
  assert.ok(rate > 0.2 && rate < 0.4, `fire rate ${rate} outside expected [0.2, 0.4] band`);
});

test("maybeTriggerEvent: pin_card event has a valid position and value", () => {
  const rng = seeded(3);
  for (let i = 0; i < 2000; i++) {
    const event = maybeTriggerEvent({ enabled: true, numCards: 4, rng });
    if (event?.type === "pin_card") {
      assert.ok(event.position >= 0 && event.position < 4);
      assert.ok(event.pinnedValue >= 2 && event.pinnedValue <= 14);
    }
  }
});

test("eligibleRanksAndSuits: min_10 keeps only ranks >= 10", () => {
  const { ranks } = eligibleRanksAndSuits({ type: "min_10" });
  assert.ok(ranks.every((r) => r.value >= 10));
  assert.equal(ranks.length, 5); // 10, J, Q, K, A
});

test("eligibleRanksAndSuits: max_7 keeps only ranks <= 7", () => {
  const { ranks } = eligibleRanksAndSuits({ type: "max_7" });
  assert.ok(ranks.every((r) => r.value <= 7));
  assert.equal(ranks.length, 6); // 2..7
});

test("eligibleRanksAndSuits: only_even / only_odd partition correctly", () => {
  const even = eligibleRanksAndSuits({ type: "only_even" }).ranks;
  const odd = eligibleRanksAndSuits({ type: "only_odd" }).ranks;
  assert.ok(even.every((r) => r.value % 2 === 0));
  assert.ok(odd.every((r) => r.value % 2 === 1));
  assert.equal(even.length + odd.length, 13);
});

test("eligibleRanksAndSuits: only_red / only_black restrict suit color", () => {
  const red = eligibleRanksAndSuits({ type: "only_red" }).suits;
  const black = eligibleRanksAndSuits({ type: "only_black" }).suits;
  assert.ok(red.every((s) => s.color === "red"));
  assert.ok(black.every((s) => s.color === "black"));
});

test("expectedCardValue: matches the spec's worked examples", () => {
  assert.equal(expectedCardValue(null), 8); // unconstrained average of 2..14
  assert.equal(expectedCardValue({ type: "min_10" }), 12); // avg(10,11,12,13,14)
  assert.equal(expectedCardValue({ type: "only_even" }), 8); // avg(2,4,...,14)
});

test("maxCardValue / minCardValue: respect the active constraint", () => {
  assert.equal(maxCardValue(null), 14);
  assert.equal(minCardValue(null), 2);
  assert.equal(maxCardValue({ type: "max_7" }), 7);
  assert.equal(minCardValue({ type: "min_10" }), 10);
});

test("EVENT_TYPES: pin_card is a known event type", () => {
  assert.ok(EVENT_TYPES.includes("pin_card"));
});
