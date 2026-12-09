import { test } from "node:test";
import assert from "node:assert/strict";
import {
  setupRound,
  simulateAiDecisions,
  resolveRound,
  type RoundParticipantInput,
} from "./roundEngine";
import { resolveDifficulty } from "./difficulty";
import { createBasket } from "./basket";

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

test("setupRound: produces a valid round with 3 stocks for easy difficulty", () => {
  const rng = seeded(10);
  const difficulty = resolveDifficulty("easy", {});
  const basket = createBasket(rng, 0);
  const round = setupRound(basket.stocks, difficulty, rng);
  assert.ok(round.nav > 0);
  assert.ok(round.bid < round.ask);
  assert.ok(["buy", "sell", "skip"].includes(round.correct));
});

test("simulateAiDecisions: returns exactly 3 AI decisions with valid actions", () => {
  const rng = seeded(11);
  const difficulty = resolveDifficulty("medium", {});
  const basket = createBasket(rng, 1);
  const round = setupRound(basket.stocks, difficulty, rng);
  const aiDecisions = simulateAiDecisions(round, difficulty, rng);

  assert.equal(aiDecisions.length, 3);
  for (const d of aiDecisions) {
    assert.ok(["buy", "sell", "skip"].includes(d.action));
    assert.ok(d.reactionTime > 0);
    if (d.action === "skip") assert.equal(d.units, 0);
    else assert.ok(d.units >= 1);
  }
});

test("simulateAiDecisions: higher aiSharpness increases accuracy over many trials", () => {
  const rngEasy = seeded(12);
  const rngHard = seeded(12);
  const easyDiff = resolveDifficulty("easy", {});
  const hardDiff = resolveDifficulty("hard", {});
  const basket = createBasket(seeded(99), 0);
  const round = setupRound(basket.stocks, easyDiff, seeded(100));

  let easyCorrect = 0;
  let hardCorrect = 0;
  const trials = 3000;
  for (let i = 0; i < trials; i++) {
    const easyDecisions = simulateAiDecisions(round, easyDiff, rngEasy);
    const hardDecisions = simulateAiDecisions(round, hardDiff, rngHard);
    easyCorrect += easyDecisions.filter((d) => d.action === round.correct).length;
    hardCorrect += hardDecisions.filter((d) => d.action === round.correct).length;
  }
  assert.ok(
    hardCorrect > easyCorrect,
    `hard AI (${hardCorrect}) should be more accurate than easy AI (${easyCorrect})`,
  );
});

test("resolveRound: computes net P&L for every participant and identifies one speed-bonus winner", () => {
  const round = { nav: 237.5, bid: 233.2, ask: 233.4 };
  const participants: RoundParticipantInput[] = [
    { id: "you", name: "You", action: "buy", units: 10, reactionTime: 4 },
    { id: "skyler", name: "Skyler", action: "buy", units: 12, reactionTime: 2 },
    { id: "parker", name: "Parker", action: "skip", units: 0, reactionTime: 1 },
    { id: "riley", name: "Riley", action: "sell", units: 5, reactionTime: 9 },
  ];
  const { winnerId, results } = resolveRound(round, participants);

  assert.equal(winnerId, "skyler");
  const you = results.find((r) => r.id === "you")!;
  const skyler = results.find((r) => r.id === "skyler")!;
  const parker = results.find((r) => r.id === "parker")!;

  assert.equal(you.isFirst, false);
  assert.equal(skyler.isFirst, true);
  assert.equal(parker.net, 0);
  assert.equal(you.net, you.netBeforeBonus);
  assert.ok(skyler.net > skyler.netBeforeBonus);
});

test("resolveRound: everyone skipping means no winner and all-zero P&L", () => {
  const round = { nav: 100, bid: 99, ask: 101 };
  const participants: RoundParticipantInput[] = [
    { id: "you", action: "skip", units: 0, reactionTime: 3 },
    { id: "skyler", action: "skip", units: 0, reactionTime: 1 },
    { id: "parker", action: "skip", units: 0, reactionTime: 2 },
    { id: "riley", action: "skip", units: 0, reactionTime: 5 },
  ];
  const { winnerId, results } = resolveRound(round, participants);
  assert.equal(winnerId, null);
  assert.ok(results.every((r) => r.net === 0));
});
