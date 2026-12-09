// Pure game logic — no DOM access anywhere in this file. Given a randomizer
// (see engine/randomizer.js) and settings, this computes everything a round
// needs: the dealt hand, its true value, the player-visible EV estimate,
// maker quotes, simulated counterparty fills (Making mode), and P&L (Taking
// mode). Kept DOM-free so it can run — and be tested — under plain Node.

/**
 * Deals one round's hand and derives the values every mode needs.
 * @param {import("./randomizer.js").Randomizer} randomizer
 * @param {number} numUnits
 * @param {() => number} rng
 */
export function dealRound(randomizer, numUnits, rng) {
  const hand = randomizer.deal(numUnits, rng);
  const trueValue = hand.reduce((sum, u) => sum + u.value, 0);
  const hiddenCount = hand.filter((u) => u.hidden).length;
  const revealedSum = hand.reduce((sum, u) => sum + (u.hidden ? 0 : u.value), 0);
  const estimate = revealedSum + hiddenCount * randomizer.evPerUnit;
  return { hand, trueValue, hiddenCount, revealedSum, estimate };
}

/**
 * Applies a market event shock to a true value, simulating news between
 * rounds. Returns { trueValue, shock } — shock is 0 when no event fires.
 */
export function applyMarketEvent(trueValue, { enabled, isFirstRound, rng }) {
  if (!enabled || isFirstRound || rng() >= 0.25) {
    return { trueValue: round2(trueValue), shock: 0 };
  }
  const shock = round2((rng() < 0.5 ? -1 : 1) * (1 + rng() * 3));
  return { trueValue: round2(trueValue + shock), shock };
}

/**
 * Builds a maker's two-way quote around a (possibly noisy) reference value.
 * Spread is randomized 1-3 wide; the quote is not perfectly centered (skew),
 * simulating a maker who isn't giving away the exact fair value for free.
 */
export function quoteAround(fv, rng) {
  const spread = 1 + rng() * 2;
  const skew = (rng() - 0.5) * 1.5;
  const mid = fv + skew;
  return {
    bid: round2(mid - spread / 2),
    ask: round2(mid + spread / 2),
  };
}

/**
 * Market Taking: player bought/sold at `price` against a quote built around
 * `fvAtFill` (the true value at the moment the quote was shown). Returns the
 * actual P&L for that fill.
 */
export function takingPnl({ side, price, amt, fvAtFill }) {
  const raw = side === "buy" ? (fvAtFill - price) * amt : (price - fvAtFill) * amt;
  return round2(raw);
}

/**
 * Market Making: simulates whether a counterparty trades against the
 * player's bid/ask, weighted toward whichever side is mispriced relative to
 * the true value `fv`. Returns { fillSide, amt, pnl } — fillSide is one of
 * "hit_bid" | "lifted_ask" | "none".
 */
export function simulateCounterparty({ bid, ask, fv, rng }) {
  const noiseFloor = 0.4;
  const bidRich = bid - fv;   // positive -> bid priced above fv, counterparty happy to sell to us
  const askCheap = fv - ask;  // positive -> ask priced below fv, counterparty happy to buy from us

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
 * the direction implied by the previous round's fill (or reasonably hold if
 * there was no fill)? Returns true/false.
 */
export function isResponsiveMove({ prevBid, prevAsk, bid, ask, lastFillSide }) {
  const midMoved = (bid + ask) / 2 - (prevBid + prevAsk) / 2;
  if (lastFillSide === "hit_bid") return midMoved < -0.01;      // got long -> should lower market
  if (lastFillSide === "lifted_ask") return midMoved > 0.01;    // got short -> should raise market
  return true; // no fill last round: any adjustment or hold is fine
}

export function round2(n) {
  return Math.round(n * 100) / 100;
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
