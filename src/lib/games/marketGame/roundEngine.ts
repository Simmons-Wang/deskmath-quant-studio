import type { MarketUnit, Randomizer, Rng } from "./randomizer";

export type FillSide = "hit_bid" | "lifted_ask" | "none";

export interface DealtMarketRound<TUnit extends MarketUnit = MarketUnit> {
  hand: TUnit[];
  trueValue: number;
  hiddenCount: number;
  revealedSum: number;
  estimate: number;
}

/** Deals one round's hand and derives the values every mode needs. */
export function dealRound<TUnit extends MarketUnit>(
  randomizer: Randomizer<TUnit>,
  numUnits: number,
  rng: Rng,
): DealtMarketRound<TUnit> {
  const hand = randomizer.deal(numUnits, rng);
  const trueValue = hand.reduce((sum, u) => sum + u.value, 0);
  const hiddenCount = hand.filter((u) => u.hidden).length;
  const revealedSum = hand.reduce(
    (sum, u) => sum + (u.hidden ? 0 : u.value),
    0,
  );
  const estimate = revealedSum + hiddenCount * randomizer.evPerUnit;
  return { hand, trueValue, hiddenCount, revealedSum, estimate };
}

/**
 * Applies a market event shock to a true value, simulating news between
 * rounds. Returns { trueValue, shock } — shock is 0 when no event fires.
 */
export function applyMarketEvent(
  trueValue: number,
  {
    enabled,
    isFirstRound,
    rng,
  }: { enabled: boolean; isFirstRound: boolean; rng: Rng },
): { trueValue: number; shock: number } {
  if (!enabled || isFirstRound || rng() >= 0.25) {
    return { trueValue: round2(trueValue), shock: 0 };
  }
  const shock = round2((rng() < 0.5 ? -1 : 1) * (1 + rng() * 3));
  return { trueValue: round2(trueValue + shock), shock };
}

/**
 * Builds a maker's two-way quote around a (possibly noisy) reference value.
 */
export function quoteAround(
  fv: number,
  rng: Rng,
): { bid: number; ask: number } {
  const spread = 1 + rng() * 2;
  const skew = (rng() - 0.5) * 1.5;
  const mid = fv + skew;
  return {
    bid: round2(mid - spread / 2),
    ask: round2(mid + spread / 2),
  };
}

/** Market Taking P&L for a fill. */
export function takingPnl({
  side,
  price,
  amt,
  fvAtFill,
}: {
  side: "buy" | "sell";
  price: number;
  amt: number;
  fvAtFill: number;
}): number {
  const raw =
    side === "buy" ? (fvAtFill - price) * amt : (price - fvAtFill) * amt;
  return round2(raw);
}

/**
 * Market Making: simulates whether a counterparty trades against the
 * player's bid/ask.
 */
export function simulateCounterparty({
  bid,
  ask,
  fv,
  rng,
}: {
  bid: number;
  ask: number;
  fv: number;
  rng: Rng;
}): { fillSide: FillSide; amt: number; pnl: number } {
  const noiseFloor = 0.4;
  const bidRich = bid - fv;
  const askCheap = fv - ask;

  const hitBidProb = clamp(0.5 + bidRich * 0.35, 0.05, 0.9);
  const liftAskProb = clamp(0.5 + askCheap * 0.35, 0.05, 0.9);
  const roll = rng();

  if (bidRich > noiseFloor && roll < hitBidProb) {
    const amt = 1 + Math.floor(rng() * 3);
    return { fillSide: "hit_bid", amt, pnl: round2((fv - bid) * amt) };
  }
  if (askCheap > noiseFloor && roll > 1 - liftAskProb) {
    const amt = 1 + Math.floor(rng() * 3);
    return { fillSide: "lifted_ask", amt, pnl: round2((ask - fv) * amt) };
  }
  return { fillSide: "none", amt: 0, pnl: 0 };
}

/**
 * Responsiveness check for Making mode: did the player move their market in
 * the direction implied by the previous round's fill?
 */
export function isResponsiveMove({
  prevBid,
  prevAsk,
  bid,
  ask,
  lastFillSide,
}: {
  prevBid: number;
  prevAsk: number;
  bid: number;
  ask: number;
  lastFillSide: FillSide;
}): boolean {
  const midMoved = (bid + ask) / 2 - (prevBid + prevAsk) / 2;
  if (lastFillSide === "hit_bid") return midMoved < -0.01;
  if (lastFillSide === "lifted_ask") return midMoved > 0.01;
  return true;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
