import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cardFromCode, createSeededRng, expandNotationCombos } from "./cards";
import {
  betExpectedValue,
  bluffBreakEvenFreq,
  callExpectedValue,
  evaluateHeroVsRange,
  exactHeadToHeadEquity,
  impliedOddsNeeded,
  minimumDefenseFrequency,
  potOddsFromCurrentPot,
  potOddsRequiredEquity,
  ruleOf2And4,
} from "./equity";

describe("pokerGame/equity", () => {
  it("satisfies fundamental pot odds, MDF, alpha, and EV identities", () => {
    // Pot-sized bet: pot=20, bet=20 -> currentPot=40, reqEq = 20/60 = 33.33%
    assert.ok(Math.abs(potOddsRequiredEquity(20, 20) - 1 / 3) < 1e-9);
    assert.ok(Math.abs(potOddsFromCurrentPot(40, 20) - 1 / 3) < 1e-9);

    // MDF + alpha (bluff break-even freq) === 1
    for (const [pot, bet] of [
      [20, 6.6],
      [20, 10],
      [20, 20],
      [20, 30],
    ]) {
      const mdf = minimumDefenseFrequency(pot, bet);
      const alpha = bluffBreakEvenFreq(pot, bet);
      assert.ok(Math.abs(mdf + alpha - 1) < 1e-9);
    }

    // Call EV at exact break-even equity = 0
    const req = potOddsFromCurrentPot(30, 10);
    assert.ok(Math.abs(callExpectedValue(req, 30, 10)) < 1e-9);

    // Pure bluff EV at exact alpha = 0
    const alpha = bluffBreakEvenFreq(20, 10);
    assert.ok(Math.abs(betExpectedValue(alpha, 0, 20, 10)) < 1e-9);

    // Implied odds needed when equity < required
    const imp = impliedOddsNeeded(0.2, 30, 10); // (0.8 * 10) / 0.2 - 30 = 10
    assert.ok(Math.abs(imp - 10) < 1e-9);

    // Rule of 2 & 4
    assert.equal(ruleOf2And4(9, "turn"), 18);
    assert.equal(ruleOf2And4(9, "flop", false), 36);
    assert.equal(ruleOf2And4(15, "flop", true), 53); // 60 - (15 - 8)
  });

  it("computes exact Turn and Flop flush-draw equities and clean outs", () => {
    const hero: [ReturnType<typeof cardFromCode>, ReturnType<typeof cardFromCode>] = [
      cardFromCode("9s"),
      cardFromCode("7s"),
    ];
    const villain: [ReturnType<typeof cardFromCode>, ReturnType<typeof cardFromCode>] = [
      cardFromCode("Ad"),
      cardFromCode("Ac"),
    ];
    const turnBoard = [
      cardFromCode("Ks"),
      cardFromCode("4s"),
      cardFromCode("2d"),
      cardFromCode("Jh"),
    ];
    const turnRes = exactHeadToHeadEquity(hero, villain, turnBoard);
    assert.equal(turnRes.exact, true);
    assert.equal(turnRes.samples, 44);
    assert.equal(turnRes.outs.length, 9);
    assert.ok(Math.abs(turnRes.equity - 9 / 44) < 1e-6);

    const flopBoard = [
      cardFromCode("Ks"),
      cardFromCode("4s"),
      cardFromCode("2d"),
    ];
    const flopRes = exactHeadToHeadEquity(hero, villain, flopBoard);
    assert.equal(flopRes.exact, true);
    assert.equal(flopRes.samples, 990); // C(45, 2)
    assert.equal(flopRes.outs.length, 9);
    assert.ok(flopRes.equity > 0.33 && flopRes.equity < 0.37);
  });

  it("counts blocker removals accurately in evaluateHeroVsRange", () => {
    const board = [
      cardFromCode("Ks"),
      cardFromCode("9s"),
      cardFromCode("5s"),
      cardFromCode("8d"),
      cardFromCode("2c"),
    ];
    const boardIds = new Set(board.map((c) => c.id));
    // Villain range: AsXs flush combos (AsQs, AsJs, AsTs) + pocket Aces (AA)
    const combos = [
      ...expandNotationCombos("AQs", boardIds),
      ...expandNotationCombos("AA", boardIds),
    ];
    // Hero holds AsTd -> blocks AsQs AND blocks 3 AA combos (total 4 blocked combos)
    const hero: [ReturnType<typeof cardFromCode>, ReturnType<typeof cardFromCode>] = [
      cardFromCode("As"),
      cardFromCode("Td"),
    ];
    const res = evaluateHeroVsRange(hero, combos, board, createSeededRng(7));
    assert.equal(res.blockedByHero, 4);
    assert.equal(res.unblockedCount, combos.length - 4);
  });
});
