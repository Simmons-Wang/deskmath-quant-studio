import type { MarketUnit, Randomizer, Rng } from "./randomizer";
import { shuffle, pickHiddenIndices } from "./shuffle";

export type CardSuitKey = "spades" | "hearts" | "clubs" | "diamonds";
export type CardColor = "black" | "red";

export interface SuitInfo {
  key: CardSuitKey;
  symbol: string;
  color: CardColor;
}

export interface RankInfo {
  key: string;
  value: number;
}

export interface CardUnit extends MarketUnit {
  rank: string;
  suit: CardSuitKey;
  symbol: string;
  color: CardColor;
}

export const SUITS: SuitInfo[] = [
  { key: "spades", symbol: "♠", color: "black" },
  { key: "hearts", symbol: "♥", color: "red" },
  { key: "clubs", symbol: "♣", color: "black" },
  { key: "diamonds", symbol: "♦", color: "red" },
];

export const RANKS: RankInfo[] = [
  { key: "2", value: 2 },
  { key: "3", value: 3 },
  { key: "4", value: 4 },
  { key: "5", value: 5 },
  { key: "6", value: 6 },
  { key: "7", value: 7 },
  { key: "8", value: 8 },
  { key: "9", value: 9 },
  { key: "10", value: 10 },
  { key: "J", value: 11 },
  { key: "Q", value: 12 },
  { key: "K", value: 13 },
  { key: "A", value: 14 },
];

const EV_PER_CARD =
  RANKS.reduce((sum, r) => sum + r.value, 0) / RANKS.length; // 8

function freshDeck(): Array<Omit<CardUnit, "hidden">> {
  const deck: Array<Omit<CardUnit, "hidden">> = [];
  for (const s of SUITS) {
    for (const r of RANKS) {
      deck.push({
        rank: r.key,
        value: r.value,
        suit: s.key,
        symbol: s.symbol,
        color: s.color,
      });
    }
  }
  return deck;
}

export const cardsRandomizer: Randomizer<CardUnit> = {
  id: "cards",
  label: "Cards",
  unitLabel: "Cards",
  minUnits: 2,
  maxUnits: 8,
  evPerUnit: EV_PER_CARD,

  deal(numUnits: number, rng: Rng): CardUnit[] {
    const deck = shuffle(freshDeck(), rng);
    const hiddenSet = pickHiddenIndices(numUnits, rng);

    const hand: CardUnit[] = [];
    for (let i = 0; i < numUnits; i++) {
      hand.push({ ...deck[i], hidden: hiddenSet.has(i) });
    }
    return hand;
  },
};
