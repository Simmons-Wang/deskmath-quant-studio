import { test } from "node:test";
import assert from "node:assert/strict";
import { updateSpacedCard } from "./quantDrills";
import type { SpacedCard } from "./math";

const NOW = "2026-01-05T09:00:00.000Z";
const DAY = 86_400_000;

function answer(card: SpacedCard | null, status: "correct" | "wrong"): SpacedCard {
  return updateSpacedCard(
    card,
    {
      key: "mul:12:13",
      promptText: "12 × 13",
      expectedDisplay: "156",
      answer: 156,
      answerKind: "integer",
      op: "mul",
      a: 12,
      b: 13,
      patternTag: "mul_2x2",
      trickSummary: "12 × 13 = 156",
      status,
      isSlow: false,
    },
    NOW,
  );
}

test("a card answered correctly again and again stays reviewable, at most a year away", () => {
  let card = answer(null, "wrong");
  const intervals: number[] = [];
  for (let i = 0; i < 40; i += 1) {
    card = answer(card, "correct");
    intervals.push(card.intervalDays);
  }
  assert.deepEqual(intervals.slice(0, 3), [1, 3, 8]);
  assert.deepEqual(intervals, [...intervals].sort((a, b) => a - b));
  assert.equal(card.intervalDays, 365);
  assert.equal(card.dueAt, new Date(Date.parse(NOW) + 365 * DAY).toISOString());
});

test("a card whose interval already grew too long comes back within a year", () => {
  const card = answer({ ...answer(null, "wrong"), repetitions: 18, intervalDays: 80_000_000 }, "correct");
  assert.equal(card.intervalDays, 365);
});
