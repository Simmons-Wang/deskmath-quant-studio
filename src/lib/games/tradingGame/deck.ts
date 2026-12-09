export type Rng = () => number;

export type SuitKey = "spades" | "hearts" | "clubs" | "diamonds";
export type CardColor = "black" | "red";

export interface SuitDef {
  key: SuitKey;
  symbol: string;
  color: CardColor;
}

export interface RankDef {
  key: string;
  value: number;
}

export interface TradingCard {
  rank: string;
  value: number;
  suit: SuitKey;
  symbol: string;
  color: CardColor;
  hidden: boolean;
}

export interface CardValueRef {
  value: number;
  hidden: boolean;
}

export interface CardPool {
  ranks: RankDef[];
  suits: SuitDef[];
}

export interface PinnedCardSpec {
  position: number;
  value: number;
}

export const SUITS: SuitDef[] = [
  { key: "spades", symbol: "♠", color: "black" },
  { key: "hearts", symbol: "♥", color: "red" },
  { key: "clubs", symbol: "♣", color: "black" },
  { key: "diamonds", symbol: "♦", color: "red" },
];

export const RANKS: RankDef[] = [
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

export const MIN_CARD_VALUE = 2;
export const MAX_CARD_VALUE = 14;
export const DEFAULT_EXPECTED_VALUE = 8;

function freshDeck(
  ranks: RankDef[] = RANKS,
  suits: SuitDef[] = SUITS,
): Array<Omit<TradingCard, "hidden">> {
  const deck: Array<Omit<TradingCard, "hidden">> = [];
  for (const s of suits) {
    for (const r of ranks) {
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

function shuffle<T>(arr: readonly T[], rng: Rng): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Deals `count` cards for a round, without replacement within this round.
 */
export function dealCards(
  count: number,
  rng: Rng,
  {
    hiddenCount = 1,
    pool = null,
    pinned = null,
  }: {
    hiddenCount?: number;
    pool?: CardPool | null;
    pinned?: PinnedCardSpec | null;
  } = {},
): TradingCard[] {
  const ranks = pool?.ranks ?? RANKS;
  const suits = pool?.suits ?? SUITS;
  const deck = shuffle(freshDeck(ranks, suits), rng);
  const hidden = new Set<number>();
  const positions = shuffle([...Array(count).keys()], rng);
  positions.slice(0, hiddenCount).forEach((p) => hidden.add(p));

  const cards: TradingCard[] = deck
    .slice(0, count)
    .map((card, i) => ({ ...card, hidden: hidden.has(i) }));

  if (pinned && pinned.position < count) {
    const suit = suits[Math.floor(rng() * suits.length)];
    const rank = RANKS.find((r) => r.value === pinned.value) || {
      key: String(pinned.value),
    };
    cards[pinned.position] = {
      rank: rank.key,
      value: pinned.value,
      suit: suit.key,
      symbol: suit.symbol,
      color: suit.color,
      hidden: cards[pinned.position].hidden,
    };
  }

  return cards;
}
