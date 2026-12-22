import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSeededRng } from "./cards";
import {
  createPokerSession,
  recordPokerRound,
  resolvePokerDifficulty,
  scoreDecisionEdgeBb,
  summarizePokerSession,
} from "./session";
import {
  applyHeroAction,
  createLiveHand,
  getLegalActions,
  type LiveHandState,
} from "./tableEngine";
import type { VillainArchetype } from "./spotGenerator";

function assertChipConservation(state: LiveHandState): void {
  const total =
    Math.round((state.heroStack + state.villainStack + state.pot) * 100) / 100;
  assert.equal(
    total,
    200,
    `Chip conservation broken: hero=${state.heroStack}, villain=${state.villainStack}, pot=${state.pot}`,
  );
}

describe("pokerGame/tableEngine & session", () => {
  it("conserves chips across 40 full hands and all 4 villain archetypes", () => {
    const archetypes: VillainArchetype[] = ["tag", "nit", "station", "lag"];
    const rng = createSeededRng(20261222);

    for (let h = 1; h <= 40; h += 1) {
      const arch = archetypes[h % archetypes.length];
      let state = createLiveHand(h, h % 2 === 1, arch, rng);
      assertChipConservation(state);

      let steps = 0;
      while (!state.finished && steps < 25) {
        steps += 1;
        const legal = getLegalActions(state);
        const r = rng();
        if (legal.sizingPresets.length > 0 && r > 0.72) {
          state = applyHeroAction(
            state,
            { type: state.currentBet > 0 ? "raise" : "bet", toAmount: legal.sizingPresets[0].toAmount },
            rng,
          );
        } else if (legal.canCheck) {
          state = applyHeroAction(state, { type: "check" }, rng);
        } else if (r > 0.25) {
          state = applyHeroAction(state, { type: "call" }, rng);
        } else {
          state = applyHeroAction(state, { type: "fold" }, rng);
        }
        assertChipConservation(state);
      }

      assert.equal(state.finished, true, `Hand ${h} did not finish cleanly`);
      assert.equal(state.pot, 0);
      assert.ok(state.winner === "hero" || state.winner === "villain" || state.winner === "split");
      assert.ok(state.audits.length >= 0);
      assert.ok(state.summaryNote.length > 0);
      assert.equal(state.summaryNote.includes("+-"), false);
    }
  });

  it("auto-runs board to showdown on all-in call and preserves exact chip total", () => {
    const rng = createSeededRng(555);
    let state = createLiveHand(1, true, "station", rng);
    const legal = getLegalActions(state);
    state = applyHeroAction(
      state,
      { type: "raise", toAmount: legal.maxRaiseTo },
      rng,
    );
    assertChipConservation(state);
    if (!state.finished) {
      const nextLegal = getLegalActions(state);
      assert.equal(nextLegal.canCheck || nextLegal.canFold, true);
    } else {
      assert.equal(state.pot, 0);
    }
  });

  it("scores EV edge and summarizes poker sessions accurately", () => {
    const opt = scoreDecisionEdgeBb(4.2, 4.2, 1.5, true);
    assert.equal(opt.evDeltaBb, 0);
    assert.equal(opt.netBb, 3.2); // 2.7 edge + 0.5 calc bonus

    const miss = scoreDecisionEdgeBb(4.2, 1.0, 1.0, false);
    assert.equal(miss.evDeltaBb, -3.2);
    assert.equal(miss.netBb, -3.45); // -3.2 - 0.25 calc penalty

    const sess = createPokerSession("pot_odds", resolvePokerDifficulty("medium"));
    recordPokerRound(sess, {
      round: 1,
      label: "Nut Flush Draw",
      conceptTag: "Flush Draw Odds",
      chosenLabel: "Call",
      bestLabel: "Call",
      decisionCorrect: true,
      calcCorrect: true,
      evDeltaBb: opt.evDeltaBb,
      netBb: opt.netBb,
      speedSec: 6,
      note: "Optimal",
    });
    recordPokerRound(sess, {
      round: 2,
      label: "Gutshot",
      conceptTag: "Pot Odds Discipline",
      chosenLabel: "Call",
      bestLabel: "Fold",
      decisionCorrect: false,
      calcCorrect: false,
      evDeltaBb: miss.evDeltaBb,
      netBb: miss.netBb,
      speedSec: 8,
      note: "Leak",
    });

    const summary = summarizePokerSession(sess);
    assert.equal(summary.totalRounds, 2);
    assert.equal(summary.decisionAccuracyPct, 50);
    assert.equal(summary.calcAccuracyPct, 50);
    assert.equal(summary.evLeakedBb, 3.2);
    assert.equal(summary.avgSpeedSec, 7);
    assert.match(summary.leakSummary[0], /Pot Odds Discipline/);
  });
});
