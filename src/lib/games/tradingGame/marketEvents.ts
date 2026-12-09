import {
  RANKS,
  SUITS,
  MIN_CARD_VALUE,
  MAX_CARD_VALUE,
  type CardPool,
  type Rng,
} from "./deck";

export const EVENT_TYPES = [
  "pin_card",
  "min_10",
  "max_7",
  "only_even",
  "only_odd",
  "only_red",
  "only_black",
] as const;

export type TradingEventType = (typeof EVENT_TYPES)[number];

export type TradingMarketEvent =
  | { type: "pin_card"; position: number; pinnedValue: number }
  | {
      type: Exclude<TradingEventType, "pin_card">;
    };

export function eventLabel(event: TradingMarketEvent | null): string {
  if (!event) return "";
  switch (event.type) {
    case "pin_card":
      return `Card ${event.position + 1} is worth ${event.pinnedValue} this round`;
    case "min_10":
      return "Only cards worth 10 or more this round";
    case "max_7":
      return "Only cards worth 7 or less this round";
    case "only_even":
      return "Only even cards this round";
    case "only_odd":
      return "Only odd cards this round";
    case "only_red":
      return "Only red cards this round";
    case "only_black":
      return "Only black cards this round";
  }
}

/** Rolls whether an event fires this round (~25-35%) and, if so, picks one. */
export function maybeTriggerEvent({
  enabled,
  numCards,
  rng,
}: {
  enabled: boolean;
  numCards: number;
  rng: Rng;
}): TradingMarketEvent | null {
  if (!enabled) return null;
  const chance = 0.25 + rng() * 0.1;
  if (rng() >= chance) return null;

  const type = EVENT_TYPES[Math.floor(rng() * EVENT_TYPES.length)];
  if (type === "pin_card") {
    const position = Math.floor(rng() * numCards);
    const pinnedValue =
      MIN_CARD_VALUE +
      Math.floor(rng() * (MAX_CARD_VALUE - MIN_CARD_VALUE + 1));
    return { type, position, pinnedValue };
  }
  return { type };
}

/** Filters the eligible rank pool (value/color) for a suit-or-value-restricting event. */
export function eligibleRanksAndSuits(
  event: TradingMarketEvent | null,
): CardPool {
  let ranks = RANKS;
  let suits = SUITS;

  if (!event) return { ranks, suits };
  switch (event.type) {
    case "min_10":
      ranks = RANKS.filter((r) => r.value >= 10);
      break;
    case "max_7":
      ranks = RANKS.filter((r) => r.value <= 7);
      break;
    case "only_even":
      ranks = RANKS.filter((r) => r.value % 2 === 0);
      break;
    case "only_odd":
      ranks = RANKS.filter((r) => r.value % 2 === 1);
      break;
    case "only_red":
      suits = SUITS.filter((s) => s.color === "red");
      break;
    case "only_black":
      suits = SUITS.filter((s) => s.color === "black");
      break;
    default:
      break;
  }
  return { ranks, suits };
}

/** Expected value of ONE unconstrained-position card under the active event. */
export function expectedCardValue(event: TradingMarketEvent | null): number {
  const { ranks } = eligibleRanksAndSuits(event);
  return ranks.reduce((sum, r) => sum + r.value, 0) / ranks.length;
}

/** Max possible value of one unconstrained-position card under the active event. */
export function maxCardValue(event: TradingMarketEvent | null): number {
  const { ranks } = eligibleRanksAndSuits(event);
  return Math.max(...ranks.map((r) => r.value));
}

/** Min possible value of one unconstrained-position card under the active event. */
export function minCardValue(event: TradingMarketEvent | null): number {
  const { ranks } = eligibleRanksAndSuits(event);
  return Math.min(...ranks.map((r) => r.value));
}
