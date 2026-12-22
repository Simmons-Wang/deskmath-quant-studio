export type Rng = () => number;

export type PokerSuit = "spades" | "hearts" | "clubs" | "diamonds";
export type SuitChar = "s" | "h" | "c" | "d";
export type RankLabel =
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "10"
  | "J"
  | "Q"
  | "K"
  | "A";
export type ShortRank =
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "T"
  | "J"
  | "Q"
  | "K"
  | "A";

export interface PokerCard {
  id: number; // 0..51
  rank: number; // 2..14
  rankLabel: RankLabel;
  shortRank: ShortRank;
  suit: PokerSuit;
  suitChar: SuitChar;
  symbol: string;
  color: "red" | "black";
}

export const SUIT_DEFS: readonly {
  suit: PokerSuit;
  suitChar: SuitChar;
  symbol: string;
  color: "red" | "black";
  index: number;
}[] = [
  { suit: "spades", suitChar: "s", symbol: "♠", color: "black", index: 0 },
  { suit: "hearts", suitChar: "h", symbol: "♥", color: "red", index: 1 },
  { suit: "clubs", suitChar: "c", symbol: "♣", color: "black", index: 2 },
  { suit: "diamonds", suitChar: "d", symbol: "♦", color: "red", index: 3 },
] as const;

export const RANK_DEFS: readonly {
  rank: number;
  rankLabel: RankLabel;
  shortRank: ShortRank;
}[] = [
  { rank: 2, rankLabel: "2", shortRank: "2" },
  { rank: 3, rankLabel: "3", shortRank: "3" },
  { rank: 4, rankLabel: "4", shortRank: "4" },
  { rank: 5, rankLabel: "5", shortRank: "5" },
  { rank: 6, rankLabel: "6", shortRank: "6" },
  { rank: 7, rankLabel: "7", shortRank: "7" },
  { rank: 8, rankLabel: "8", shortRank: "8" },
  { rank: 9, rankLabel: "9", shortRank: "9" },
  { rank: 10, rankLabel: "10", shortRank: "T" },
  { rank: 11, rankLabel: "J", shortRank: "J" },
  { rank: 12, rankLabel: "Q", shortRank: "Q" },
  { rank: 13, rankLabel: "K", shortRank: "K" },
  { rank: 14, rankLabel: "A", shortRank: "A" },
] as const;

export const RANKS_HIGH_TO_LOW: readonly ShortRank[] = [
  "A",
  "K",
  "Q",
  "J",
  "T",
  "9",
  "8",
  "7",
  "6",
  "5",
  "4",
  "3",
  "2",
] as const;

const RANK_BY_SHORT = new Map<string, (typeof RANK_DEFS)[number]>(
  RANK_DEFS.map((r) => [r.shortRank, r]),
);

const SUIT_BY_CHAR = new Map<string, (typeof SUIT_DEFS)[number]>(
  SUIT_DEFS.map((s) => [s.suitChar, s]),
);

const FULL_DECK: readonly PokerCard[] = SUIT_DEFS.flatMap((s) =>
  RANK_DEFS.map((r) => ({
    id: s.index * 13 + (r.rank - 2),
    rank: r.rank,
    rankLabel: r.rankLabel,
    shortRank: r.shortRank,
    suit: s.suit,
    suitChar: s.suitChar,
    symbol: s.symbol,
    color: s.color,
  })),
);

/** Deterministic Mulberry32 PRNG for reproducible tests and simulations. */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDeck(): PokerCard[] {
  return FULL_DECK.slice();
}

export function shuffleArray<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function shuffleDeck(rng: Rng): PokerCard[] {
  return shuffleArray(FULL_DECK, rng);
}

export function getCardById(id: number): PokerCard {
  const card = FULL_DECK[id];
  if (!card) {
    throw new Error(`Invalid card id: ${id}`);
  }
  return card;
}

export function cardFromCode(code: string): PokerCard {
  const trimmed = code.trim();
  if (trimmed.length !== 2) {
    throw new Error(`Invalid card code "${code}" (expected e.g. "As", "Th")`);
  }
  const r = RANK_BY_SHORT.get(trimmed[0].toUpperCase());
  const s = SUIT_BY_CHAR.get(trimmed[1].toLowerCase());
  if (!r || !s) {
    throw new Error(`Invalid card code "${code}"`);
  }
  return FULL_DECK[s.index * 13 + (r.rank - 2)];
}

export function cardToCode(card: PokerCard): string {
  return `${card.shortRank}${card.suitChar}`;
}

export function formatCardShort(card: PokerCard): string {
  return `${card.shortRank}${card.symbol}`;
}

export function formatRankLabel(rank: number): string {
  const def = RANK_DEFS[rank - 2];
  return def ? def.rankLabel : String(rank);
}

export function formatRankPlural(rank: number): string {
  if (rank === 6) return "6s";
  return `${formatRankLabel(rank)}s`;
}

export function formatHandNotation(c1: PokerCard, c2: PokerCard): string {
  const high = c1.rank >= c2.rank ? c1 : c2;
  const low = c1.rank >= c2.rank ? c2 : c1;
  if (high.rank === low.rank) {
    return `${high.shortRank}${low.shortRank}`;
  }
  const suffix = high.suit === low.suit ? "s" : "o";
  return `${high.shortRank}${low.shortRank}${suffix}`;
}

export function remainingDeck(deadCards: readonly PokerCard[]): PokerCard[] {
  const dead = new Set<number>();
  for (const c of deadCards) dead.add(c.id);
  return FULL_DECK.filter((c) => !dead.has(c.id));
}

export function expandNotationCombos(
  notation: string,
  deadIds?: ReadonlySet<number>,
): Array<[PokerCard, PokerCard]> {
  const clean = notation.trim();
  if (clean.length < 2 || clean.length > 3) {
    throw new Error(`Invalid hand notation: "${notation}"`);
  }
  const r1 = RANK_BY_SHORT.get(clean[0].toUpperCase());
  const r2 = RANK_BY_SHORT.get(clean[1].toUpperCase());
  if (!r1 || !r2) {
    throw new Error(`Invalid rank in hand notation: "${notation}"`);
  }

  const combos: Array<[PokerCard, PokerCard]> = [];
  if (r1.rank === r2.rank) {
    for (let i = 0; i < SUIT_DEFS.length; i += 1) {
      const c1 = FULL_DECK[i * 13 + (r1.rank - 2)];
      if (deadIds?.has(c1.id)) continue;
      for (let j = i + 1; j < SUIT_DEFS.length; j += 1) {
        const c2 = FULL_DECK[j * 13 + (r2.rank - 2)];
        if (deadIds?.has(c2.id)) continue;
        combos.push([c1, c2]);
      }
    }
    return combos;
  }

  const high = r1.rank > r2.rank ? r1 : r2;
  const low = r1.rank > r2.rank ? r2 : r1;
  const suffix = clean[2]?.toLowerCase();

  if (suffix === "s") {
    for (let i = 0; i < SUIT_DEFS.length; i += 1) {
      const c1 = FULL_DECK[i * 13 + (high.rank - 2)];
      const c2 = FULL_DECK[i * 13 + (low.rank - 2)];
      if (deadIds?.has(c1.id) || deadIds?.has(c2.id)) continue;
      combos.push([c1, c2]);
    }
    return combos;
  }

  if (suffix === "o") {
    for (let i = 0; i < SUIT_DEFS.length; i += 1) {
      const c1 = FULL_DECK[i * 13 + (high.rank - 2)];
      if (deadIds?.has(c1.id)) continue;
      for (let j = 0; j < SUIT_DEFS.length; j += 1) {
        if (i === j) continue;
        const c2 = FULL_DECK[j * 13 + (low.rank - 2)];
        if (deadIds?.has(c2.id)) continue;
        combos.push([c1, c2]);
      }
    }
    return combos;
  }

  // No suffix: both suited and offsuit combos
  for (let i = 0; i < SUIT_DEFS.length; i += 1) {
    const c1 = FULL_DECK[i * 13 + (high.rank - 2)];
    if (deadIds?.has(c1.id)) continue;
    for (let j = 0; j < SUIT_DEFS.length; j += 1) {
      const c2 = FULL_DECK[j * 13 + (low.rank - 2)];
      if (deadIds?.has(c2.id)) continue;
      combos.push([c1, c2]);
    }
  }
  return combos;
}

export function dealFromRemaining(
  pool: readonly PokerCard[],
  count: number,
  rng: Rng,
): PokerCard[] {
  const copy = pool.slice();
  const result: PokerCard[] = [];
  for (let i = 0; i < count && copy.length > 0; i += 1) {
    const idx = Math.floor(rng() * copy.length);
    result.push(copy[idx]);
    copy.splice(idx, 1);
  }
  return result;
}
