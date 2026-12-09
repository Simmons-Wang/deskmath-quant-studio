// Bot decision-making. Bots use the same fair-value estimate a careful
// human would (visible cards + expected value of hidden ones under any
// active market-event constraint), but act imperfectly — noisy quoting,
// and occasional suboptimal trades — so sessions stay varied. Pure logic,
// no DOM/timers.

import { theoreticalValue, isOrderValid } from "./scoring.js";
import { round2 } from "./scoring.js";

/**
 * Bot quotes a bid/ask centered on the fair-value estimate with small random
 * noise, using a randomly chosen spread within [minSpread, maxSpread].
 */
export function botQuote({ cards, expectedCardVal, minSpread, maxSpread, rng }) {
  const fv = theoreticalValue(cards, expectedCardVal);
  const noise = (rng() - 0.5) * 2; // small centering noise
  const center = fv + noise;
  const spread = Math.round(minSpread + rng() * (maxSpread - minSpread));
  const bid = Math.round(center - spread / 2);
  const ask = bid + spread; // guarantees ask - bid === spread exactly, still an integer quote
  return { bid: Math.max(0, bid), ask: Math.max(1, ask) };
}

/**
 * Bot trading decision against a standing quote. Compares fair value to the
 * quote: clear edge above ask -> buy, clear edge below bid -> sell, sized by
 * edge magnitude and a randomized risk appetite; otherwise mostly skips, but
 * occasionally takes a noisy/suboptimal trade.
 */
export function botTradeDecision({ cards, expectedCardVal, bid, ask, budget, maxCardVal, rng }) {
  const fv = theoreticalValue(cards, expectedCardVal);
  const edgeAboveAsk = fv - ask;
  const edgeBelowBid = bid - fv;
  const riskAppetite = 0.5 + rng(); // 0.5 - 1.5

  const noisyTradeRoll = rng();

  let side = "skip";
  if (edgeAboveAsk > 1.5) side = "buy";
  else if (edgeBelowBid > 1.5) side = "sell";
  else if (noisyTradeRoll < 0.08) side = rng() < 0.5 ? "buy" : "sell"; // occasional suboptimal trade

  if (side === "skip") return { side: "skip", size: 0 };

  const edge = side === "buy" ? Math.max(0.5, edgeAboveAsk) : Math.max(0.5, edgeBelowBid);
  let size = Math.max(1, Math.round(edge * riskAppetite));
  size = Math.min(size, 10);

  const price = side === "buy" ? ask : bid;
  while (size > 0 && !isOrderValid({ side, size, price, budget, cards, maxCardVal })) {
    size--;
  }
  if (size === 0) return { side: "skip", size: 0 };
  return { side, size };
}

/** Randomized reaction time in seconds, used for Open Outcry maker races. */
export function botReactionTime(rng, timeToAnswer) {
  const maxFrac = 0.75; // bots rarely wait until the very last moment
  return round2(0.5 + rng() * timeToAnswer * maxFrac);
}
