import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSeededRng } from "./cards";
import { generateOddsSpot, generatePostflopSpot } from "./spotGenerator";

describe("pokerGame/spotGenerator", () => {
  it("generates duplicate-free, EV-consistent pot_odds spots across all difficulties", () => {
    for (const diff of ["easy", "medium", "hard"] as const) {
      const rng = createSeededRng(2026 + diff.length * 17);
      for (let i = 0; i < 30; i += 1) {
        const spot = generateOddsSpot(diff, rng);
        const allCards = [...spot.heroCards, ...spot.villainCards, ...spot.board];
        const ids = new Set(allCards.map((c) => c.id));
        assert.equal(ids.size, allCards.length, `Duplicate card in ${spot.title}`);

        assert.ok(Number.isFinite(spot.exactEquityPct));
        assert.ok(Number.isFinite(spot.requiredEquityPct));
        assert.ok(Number.isFinite(spot.callEvBb));
        assert.ok(spot.calcPrompts.length >= 1);

        const maxEv = Math.max(...spot.actions.map((a) => a.evBb));
        const bestAction = spot.actions.find((a) => a.id === spot.bestActionId);
        assert.ok(bestAction, "bestActionId must exist in actions");
        assert.ok(
          Math.abs(bestAction.evBb - maxEv) < 1e-6,
          `bestAction (${bestAction.evBb}) != maxEv (${maxEv})`,
        );

        if (diff === "easy") {
          assert.ok(
            Math.abs(spot.exactEquityPct - spot.requiredEquityPct) >= 4.0,
            "Easy odds spots should have a clear edge",
          );
        }
      }
    }
  });

  it("generates duplicate-free, EV-consistent postflop_spot decisions", () => {
    for (const diff of ["easy", "medium", "hard"] as const) {
      const rng = createSeededRng(777 + diff.length * 31);
      for (let i = 0; i < 30; i += 1) {
        const spot = generatePostflopSpot(diff, rng);
        const allCards = [...spot.heroCards, ...spot.board];
        const ids = new Set(allCards.map((c) => c.id));
        assert.equal(ids.size, allCards.length, `Duplicate card in ${spot.title}`);

        assert.ok(Number.isFinite(spot.metrics.heroEquityPct));
        assert.ok(spot.actions.length >= 2);

        const maxEv = Math.max(...spot.actions.map((a) => a.evBb));
        const bestAction = spot.actions.find((a) => a.id === spot.bestActionId);
        assert.ok(bestAction, "bestActionId must exist in actions");
        assert.ok(
          Math.abs(bestAction.evBb - maxEv) < 1e-6,
          `bestAction (${bestAction.evBb}) != maxEv (${maxEv})`,
        );
      }
    }
  });
});
