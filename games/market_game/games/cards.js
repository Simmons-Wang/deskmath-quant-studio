// Standard 52-card deck randomizer. Each round shuffles a fresh deck and deals
// numUnits cards; a random subset (at least 1, at most numUnits - 1) is dealt
// face-down. Values: 2-10 face value, J=11, Q=12, K=13, A=14 (uniform 2..14).

import { shuffle, pickHiddenIndices } from "../engine/shuffle.js";

export const SUITS = [
  { key: "spades", symbol: "♠", color: "black" },
  { key: "hearts", symbol: "♥", color: "red" },
  { key: "clubs", symbol: "♣", color: "black" },
  { key: "diamonds", symbol: "♦", color: "red" },
];

export const RANKS = [
  { key: "2", value: 2 }, { key: "3", value: 3 }, { key: "4", value: 4 },
  { key: "5", value: 5 }, { key: "6", value: 6 }, { key: "7", value: 7 },
  { key: "8", value: 8 }, { key: "9", value: 9 }, { key: "10", value: 10 },
  { key: "J", value: 11 }, { key: "Q", value: 12 }, { key: "K", value: 13 },
  { key: "A", value: 14 },
];

const EV_PER_CARD = RANKS.reduce((sum, r) => sum + r.value, 0) / RANKS.length; // 8

function freshDeck() {
  const deck = [];
  for (const s of SUITS) {
    for (const r of RANKS) {
      deck.push({ rank: r.key, value: r.value, suit: s.key, symbol: s.symbol, color: s.color });
    }
  }
  return deck;
}

export const cardsRandomizer = {
  id: "cards",
  label: "Cards",
  unitLabel: "Cards",
  minUnits: 2,
  maxUnits: 8,
  evPerUnit: EV_PER_CARD,

  deal(numUnits, rng) {
    const deck = shuffle(freshDeck(), rng);
    const hiddenSet = pickHiddenIndices(numUnits, rng);

    const hand = [];
    for (let i = 0; i < numUnits; i++) {
      hand.push({ ...deck[i], hidden: hiddenSet.has(i) });
    }
    return hand;
  },
};
