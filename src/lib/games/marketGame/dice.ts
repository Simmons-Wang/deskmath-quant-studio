import type { MarketUnit, Randomizer, Rng } from "./randomizer";
import { pickHiddenIndices } from "./shuffle";

export interface DiceUnit extends MarketUnit {
  pips: number;
}

export const diceRandomizer: Randomizer<DiceUnit> = {
  id: "dice",
  label: "Dice",
  unitLabel: "Dice",
  minUnits: 2,
  maxUnits: 12,
  evPerUnit: 3.5,

  deal(numUnits: number, rng: Rng): DiceUnit[] {
    const hiddenSet = pickHiddenIndices(numUnits, rng);
    const hand: DiceUnit[] = [];
    for (let i = 0; i < numUnits; i++) {
      const pips = 1 + Math.floor(rng() * 6);
      hand.push({ value: pips, pips, hidden: hiddenSet.has(i) });
    }
    return hand;
  },
};
