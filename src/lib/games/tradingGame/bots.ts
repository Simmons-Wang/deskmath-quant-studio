import type { CardValueRef, Rng } from "./deck";
import {
  theoreticalValue,
  isOrderValid,
  round2,
  type TradingSide,
} from "./scoring";

/**
 * Bot quotes a bid/ask centered on the fair-value estimate with small random
 * noise, using a randomly chosen spread within [minSpread, maxSpread].
 */
export function botQuote({
  cards,
  expectedCardVal,
  minSpread,
  maxSpread,
  rng,
}: {
  cards: readonly CardValueRef[];
  expectedCardVal: number;
  minSpread: number;
  maxSpread: number;
  rng: Rng;
}): { bid: number; ask: number } {
  const fv = theoreticalValue(cards, expectedCardVal);
  const noise = (rng() - 0.5) * 2;
  const center = fv + noise;
  const spread = Math.round(minSpread + rng() * (maxSpread - minSpread));
  const bid = Math.round(center - spread / 2);
  const ask = bid + spread;
  return { bid: Math.max(0, bid), ask: Math.max(1, ask) };
}

/**
 * Bot trading decision against a standing quote.
 */
export function botTradeDecision({
  cards,
  expectedCardVal,
  bid,
  ask,
  budget,
  maxCardVal,
  rng,
}: {
  cards: readonly CardValueRef[];
  expectedCardVal: number;
  bid: number;
  ask: number;
  budget: number;
  maxCardVal: number;
  rng: Rng;
}): { side: TradingSide; size: number } {
  const fv = theoreticalValue(cards, expectedCardVal);
  const edgeAboveAsk = fv - ask;
  const edgeBelowBid = bid - fv;
  const riskAppetite = 0.5 + rng();

  const noisyTradeRoll = rng();

  let side: TradingSide = "skip";
  if (edgeAboveAsk > 1.5) side = "buy";
  else if (edgeBelowBid > 1.5) side = "sell";
  else if (noisyTradeRoll < 0.08) side = rng() < 0.5 ? "buy" : "sell";

  if (side === "skip") return { side: "skip", size: 0 };

  const edge =
    side === "buy" ? Math.max(0.5, edgeAboveAsk) : Math.max(0.5, edgeBelowBid);
  let size = Math.max(1, Math.round(edge * riskAppetite));
  size = Math.min(size, 10);

  const price = side === "buy" ? ask : bid;
  while (
    size > 0 &&
    !isOrderValid({ side, size, price, budget, cards, maxCardVal })
  ) {
    size--;
  }
  if (size === 0) return { side: "skip", size: 0 };
  return { side, size };
}

/** Randomized reaction time in seconds, used for Open Outcry maker races. */
export function botReactionTime(rng: Rng, timeToAnswer: number): number {
  const maxFrac = 0.75;
  return round2(0.5 + rng() * timeToAnswer * maxFrac);
}
