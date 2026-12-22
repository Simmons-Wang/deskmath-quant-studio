import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BASICS_LESSONS,
  buildBasicsDeck,
  POKER_GLOSSARY,
} from "./basicsLessons";
import { createSeededRng } from "./cards";
import { evaluateBest5 } from "./evaluator";

describe("pokerGame/basicsLessons", () => {
  it("includes plain-English glossary definitions for bb, Eq, and EV", () => {
    const terms = new Set(POKER_GLOSSARY.map((g) => g.term));
    assert.equal(terms.has("bb"), true);
    assert.equal(terms.has("Eq"), true);
    assert.equal(terms.has("EV"), true);
    assert.equal(terms.has("Outs"), true);
    assert.equal(terms.has("Pot Odds"), true);
  });

  it("builds a 12-question guided path ordered strictly from Lesson 1 to 6", () => {
    const deck = buildBasicsDeck("all", createSeededRng(42));
    assert.equal(deck.length, 12);
    for (let i = 1; i < deck.length; i += 1) {
      assert.ok(deck[i].lessonNumber >= deck[i - 1].lessonNumber);
    }
    const lessonNumbers = new Set(deck.map((q) => q.lessonNumber));
    assert.deepEqual(Array.from(lessonNumbers), [1, 2, 3, 4, 5, 6]);
  });

  it("builds 4 valid, duplicate-free questions for every individual lesson", () => {
    for (const meta of BASICS_LESSONS) {
      for (const seed of [1, 7, 99]) {
        const deck = buildBasicsDeck(meta.id, createSeededRng(seed));
        assert.equal(deck.length, 4, `Expected 4 questions for ${meta.id}`);

        for (const q of deck) {
          assert.ok(q.teachCard.headline.length > 0);
          assert.ok(q.teachCard.explanation.length > 0);
          assert.ok(q.teachCard.example.length > 0);
          assert.ok(q.explanation.length > 0);
          assert.ok(q.choices.length >= 2);
          const choiceIds = new Set(q.choices.map((c) => c.id));
          assert.equal(choiceIds.size, q.choices.length);
          assert.equal(choiceIds.has(q.correctChoiceId), true);

          const cards = [
            ...(q.heroCards ?? []),
            ...(q.villainCards ?? []),
            ...(q.board ?? []),
          ];
          const cardIds = new Set(cards.map((c) => c.id));
          assert.equal(cardIds.size, cards.length, `Duplicate card in ${q.id}`);

          if (q.lessonId === "hand_ranks" && q.heroCards && q.villainCards && q.board) {
            const hScore = evaluateBest5([...q.heroCards, ...q.board]).score;
            const vScore = evaluateBest5([...q.villainCards, ...q.board]).score;
            const expectedWinner =
              hScore > vScore ? "hero" : vScore > hScore ? "villain" : "tie";
            assert.equal(q.correctChoiceId, expectedWinner, `Wrong showdown answer in ${q.id}`);
          }
        }
      }
    }
  });
});
