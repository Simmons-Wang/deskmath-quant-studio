import type { CardValueRef } from "./deck";

export type TradingSide = "buy" | "sell" | "skip";
export type MakerOutcomeQuality = "good" | "unlucky" | "poor";

export interface MakerFill {
  side: "buy" | "sell";
  size: number;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** A valid quote requires ask > bid and (ask - bid) within [minSpread, maxSpread]. */
export function isValidQuote({
  bid,
  ask,
  minSpread,
  maxSpread,
}: {
  bid: number;
  ask: number;
  minSpread: number;
  maxSpread: number;
}): boolean {
  if (!(ask > bid)) return false;
  const spread = ask - bid;
  return spread >= minSpread && spread <= maxSpread;
}

/**
 * Worst-case ceiling for the round's true value given what's currently
 * visible: sum of face-up cards + hiddenCount * maxCardValue.
 */
export function maxPossibleValue(
  cards: readonly CardValueRef[],
  maxCardVal: number,
): number {
  const revealedSum = cards
    .filter((c) => !c.hidden)
    .reduce((s, c) => s + c.value, 0);
  const hiddenCount = cards.filter((c) => c.hidden).length;
  return revealedSum + hiddenCount * maxCardVal;
}

/**
 * Order validity. A buy of size N at `ask` must not exceed available budget.
 * A sell (short) of size N at `bid` must be coverable against the worst-case
 * loss: budget must cover N * (maxPossibleValue - bid).
 */
export function isOrderValid({
  side,
  size,
  price,
  budget,
  cards,
  maxCardVal,
}: {
  side: "buy" | "sell";
  size: number;
  price: number;
  budget: number;
  cards: readonly CardValueRef[];
  maxCardVal: number;
}): boolean {
  if (side === "buy") return size * price <= budget;
  if (side === "sell") {
    const worstCaseLoss = size * (maxPossibleValue(cards, maxCardVal) - price);
    return worstCaseLoss <= budget;
  }
  throw new Error(`isOrderValid: unknown side "${String(side)}"`);
}

/** Trader's realized P&L once the round resolves. Skip always nets 0. */
export function traderPnl({
  side,
  size,
  price,
  trueValue,
}: {
  side: TradingSide;
  size: number;
  price: number | null;
  trueValue: number;
}): number {
  if (side === "skip") return 0;
  const fillPrice = price ?? 0;
  if (side === "buy") return round2(size * (trueValue - fillPrice));
  if (side === "sell") return round2(size * (fillPrice - trueValue));
  throw new Error(`traderPnl: unknown side "${String(side)}"`);
}

/**
 * Market maker's total P&L from all filled trades this round.
 */
export function makerPnl(
  fills: readonly MakerFill[],
  { bid, ask, trueValue }: { bid: number; ask: number; trueValue: number },
): number {
  return round2(
    fills.reduce((sum, f) => {
      if (f.side === "buy") return sum + f.size * (ask - trueValue);
      if (f.side === "sell") return sum + f.size * (trueValue - bid);
      return sum;
    }, 0),
  );
}

/**
 * Fair-value ("theoretical value") estimate from visible info only.
 */
export function theoreticalValue(
  cards: readonly CardValueRef[],
  expectedCardVal: number,
): number {
  return cards.reduce(
    (sum, c) => sum + (c.hidden ? expectedCardVal : c.value),
    0,
  );
}

/**
 * Classifies the maker's outcome for flavor text.
 */
export function makerOutcomeQuality({
  bid,
  ask,
  trueValue,
  theoretical,
}: {
  bid: number;
  ask: number;
  trueValue: number;
  theoretical: number;
}): MakerOutcomeQuality {
  if (trueValue >= bid && trueValue <= ask) return "good";
  const center = (bid + ask) / 2;
  const spread = ask - bid;
  const centerOffset = Math.abs(center - theoretical);
  return centerOffset <= spread * 0.3 ? "unlucky" : "poor";
}
