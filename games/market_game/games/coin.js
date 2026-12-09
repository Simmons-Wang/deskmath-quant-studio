// Coin-flip randomizer. Each unit is one flip, worth 1 (heads) or 0 (tails) —
// a Bernoulli(0.5) trial. EV per unit is 0.5. Deliberately the simplest
// possible randomizer: good for drilling raw EV-of-a-sum intuition without
// card-rank arithmetic in the way.

import { pickHiddenIndices } from "../engine/shuffle.js";

export const coinRandomizer = {
  id: "coin",
  label: "Coin Flips",
  unitLabel: "Flips",
  minUnits: 2,
  maxUnits: 20,
  evPerUnit: 0.5,

  deal(numUnits, rng) {
    const hiddenSet = pickHiddenIndices(numUnits, rng);
    const hand = [];
    for (let i = 0; i < numUnits; i++) {
      const isHeads = rng() < 0.5;
      hand.push({ value: isHeads ? 1 : 0, face: isHeads ? "H" : "T", hidden: hiddenSet.has(i) });
    }
    return hand;
  },
};
