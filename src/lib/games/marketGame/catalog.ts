import { registerRandomizer, type MarketUnit, type Randomizer } from "./randomizer";
import { cardsRandomizer } from "./cards";
import { coinRandomizer } from "./coin";
import { diceRandomizer } from "./dice";

export type MarketGameId = "cards" | "coin" | "dice";
export type MarketMode = "taking" | "making";
export type MarketPresetKey = "easy" | "medium" | "hard";
export type MarketDifficultyKey = MarketPresetKey | "custom";

export interface MarketPreset {
  cards: number;
  rounds: number;
  time: number;
}

export const DIFF_PRESETS: Record<MarketPresetKey, MarketPreset> = {
  easy: { cards: 3, rounds: 5, time: 0 },
  medium: { cards: 4, rounds: 8, time: 30 },
  hard: { cards: 6, rounds: 10, time: 15 },
};

export const MARKET_RANDOMIZERS: ReadonlyArray<Randomizer<MarketUnit>> = [
  cardsRandomizer as unknown as Randomizer<MarketUnit>,
  coinRandomizer as unknown as Randomizer<MarketUnit>,
  diceRandomizer as unknown as Randomizer<MarketUnit>,
];

for (const entry of MARKET_RANDOMIZERS) {
  registerRandomizer(entry);
}
