import type { MarketUnit, Randomizer, Rng } from "./randomizer";
import { pickHiddenIndices } from "./shuffle";

export interface CoinUnit extends MarketUnit {
  face: "H" | "T";
}

export const coinRandomizer: Randomizer<CoinUnit> = {
  id: "coin",
  label: "Coin Flips",
  unitLabel: "Flips",
  minUnits: 2,
  maxUnits: 20,
  evPerUnit: 0.5,

  deal(numUnits: number, rng: Rng): CoinUnit[] {
    const hiddenSet = pickHiddenIndices(numUnits, rng);
    const hand: CoinUnit[] = [];
    for (let i = 0; i < numUnits; i++) {
      const isHeads = rng() < 0.5;
      hand.push({
        value: isHeads ? 1 : 0,
        face: isHeads ? "H" : "T",
        hidden: hiddenSet.has(i),
      });
    }
    return hand;
  },
};
