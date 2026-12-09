// Standard 52-card deck: ranks 2-10, J, Q, K, A (values 2-14) across 4 suits.
// Sampling is without replacement within a round, independent across rounds
// (duplicate values/suits across rounds are expected, as in a real recurring
// deal). Pure logic, no DOM — takes an explicit rng for reproducibility.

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

export const MIN_CARD_VALUE = 2;
export const MAX_CARD_VALUE = 14;
export const DEFAULT_EXPECTED_VALUE = 8; // average of 2..14 inclusive

function freshDeck(ranks = RANKS, suits = SUITS) {
  const deck = [];
  for (const s of suits) {
    for (const r of ranks) {
      deck.push({ rank: r.key, value: r.value, suit: s.key, symbol: s.symbol, color: s.color });
    }
  }
  return deck;
}

function shuffle(arr, rng) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Deals `count` cards for a round, without replacement within this round.
 * `hiddenCount` of them are dealt face-down (default: 1, i.e. count-1 face-up).
 * `pool` optionally restricts which ranks/suits are eligible (a market event's
 * suit/value constraint); `pinned` optionally forces one position's card to a
 * specific value ({ position, value }, from a "Card X is worth Y" event) —
 * its suit is still drawn randomly for display purposes.
 */
export function dealCards(count, rng, { hiddenCount = 1, pool = null, pinned = null } = {}) {
  const ranks = pool?.ranks ?? RANKS;
  const suits = pool?.suits ?? SUITS;
  const deck = shuffle(freshDeck(ranks, suits), rng);
  const hidden = new Set();
  const positions = shuffle([...Array(count).keys()], rng);
  positions.slice(0, hiddenCount).forEach((p) => hidden.add(p));

  const cards = deck.slice(0, count).map((card, i) => ({ ...card, hidden: hidden.has(i) }));

  if (pinned && pinned.position < count) {
    const suit = suits[Math.floor(rng() * suits.length)];
    const rank = RANKS.find((r) => r.value === pinned.value) || { key: String(pinned.value) };
    cards[pinned.position] = {
      rank: rank.key, value: pinned.value, suit: suit.key, symbol: suit.symbol, color: suit.color,
      hidden: cards[pinned.position].hidden,
    };
  }

  return cards;
}
