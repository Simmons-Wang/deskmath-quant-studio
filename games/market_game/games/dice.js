// Six-sided die randomizer. Each unit is one die roll, uniform on 1..6.
// EV per unit is 3.5 — the classic number to drill mental EV math against.

import { pickHiddenIndices } from "../engine/shuffle.js";

export const diceRandomizer = {
  id: "dice",
  label: "Dice",
  unitLabel: "Dice",
  minUnits: 2,
  maxUnits: 12,
  evPerUnit: 3.5,

  deal(numUnits, rng) {
    const hiddenSet = pickHiddenIndices(numUnits, rng);
    const hand = [];
    for (let i = 0; i < numUnits; i++) {
      const pips = 1 + Math.floor(rng() * 6);
      hand.push({ value: pips, pips, hidden: hiddenSet.has(i) });
    }
    return hand;
  },
};
