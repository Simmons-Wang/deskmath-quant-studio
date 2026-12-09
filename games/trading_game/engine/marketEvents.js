// Market events constrain the pool of possible card values/suits for a
// round, and (for the "Card X is worth Y" event) pin one specific card's
// value outright. Pure logic, no DOM.

import { RANKS, SUITS, MIN_CARD_VALUE, MAX_CARD_VALUE } from "./deck.js";

export const EVENT_TYPES = [
  "pin_card",
  "min_10",
  "max_7",
  "only_even",
  "only_odd",
  "only_red",
  "only_black",
];

const EVENT_LABELS = {
  pin_card: (e) => `Card ${e.position + 1} is worth ${e.pinnedValue} this round`,
  min_10: () => "Only cards worth 10 or more this round",
  max_7: () => "Only cards worth 7 or less this round",
  only_even: () => "Only even cards this round",
  only_odd: () => "Only odd cards this round",
  only_red: () => "Only red cards this round",
  only_black: () => "Only black cards this round",
};

export function eventLabel(event) {
  if (!event) return "";
  return EVENT_LABELS[event.type](event);
}

/** Rolls whether an event fires this round (~25-35%) and, if so, picks one. */
export function maybeTriggerEvent({ enabled, numCards, rng }) {
  if (!enabled) return null;
  const chance = 0.25 + rng() * 0.1;
  if (rng() >= chance) return null;

  const type = EVENT_TYPES[Math.floor(rng() * EVENT_TYPES.length)];
  if (type === "pin_card") {
    const position = Math.floor(rng() * numCards);
    const pinnedValue = MIN_CARD_VALUE + Math.floor(rng() * (MAX_CARD_VALUE - MIN_CARD_VALUE + 1));
    return { type, position, pinnedValue };
  }
  return { type };
}

/** Filters the eligible rank pool (value/color) for a suit-or-value-restricting event. */
export function eligibleRanksAndSuits(event) {
  let ranks = RANKS;
  let suits = SUITS;

  if (!event) return { ranks, suits };
  switch (event.type) {
    case "min_10": ranks = RANKS.filter((r) => r.value >= 10); break;
    case "max_7": ranks = RANKS.filter((r) => r.value <= 7); break;
    case "only_even": ranks = RANKS.filter((r) => r.value % 2 === 0); break;
    case "only_odd": ranks = RANKS.filter((r) => r.value % 2 === 1); break;
    case "only_red": suits = SUITS.filter((s) => s.color === "red"); break;
    case "only_black": suits = SUITS.filter((s) => s.color === "black"); break;
    default: break; // pin_card doesn't restrict the general pool
  }
  return { ranks, suits };
}

/** Expected value of ONE unconstrained-position card under the active event. */
export function expectedCardValue(event) {
  const { ranks } = eligibleRanksAndSuits(event);
  return ranks.reduce((sum, r) => sum + r.value, 0) / ranks.length;
}

/** Max possible value of one unconstrained-position card under the active event. */
export function maxCardValue(event) {
  const { ranks } = eligibleRanksAndSuits(event);
  return Math.max(...ranks.map((r) => r.value));
}

/** Min possible value of one unconstrained-position card under the active event. */
export function minCardValue(event) {
  const { ranks } = eligibleRanksAndSuits(event);
  return Math.min(...ranks.map((r) => r.value));
}
