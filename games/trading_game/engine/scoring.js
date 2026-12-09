// Quote validation, order validity, and P&L formulas. Pure logic, no DOM.

export function round2(n) {
  return Math.round(n * 100) / 100;
}

/** A valid quote requires ask > bid and (ask - bid) within [minSpread, maxSpread]. */
export function isValidQuote({ bid, ask, minSpread, maxSpread }) {
  if (!(ask > bid)) return false;
  const spread = ask - bid;
  return spread >= minSpread && spread <= maxSpread;
}

/**
 * Worst-case ceiling for the round's true value given what's currently
 * visible: sum of face-up cards + hiddenCount * maxCardValue (the highest a
 * single unconstrained-position card could be under the active event).
 */
export function maxPossibleValue(cards, maxCardVal) {
  const revealedSum = cards.filter((c) => !c.hidden).reduce((s, c) => s + c.value, 0);
  const hiddenCount = cards.filter((c) => c.hidden).length;
  return revealedSum + hiddenCount * maxCardVal;
}

/**
 * Order validity. A buy of size N at `ask` must not exceed available budget.
 * A sell (short) of size N at `bid` must be coverable against the worst-case
 * loss: budget must cover N * (maxPossibleValue - bid).
 */
export function isOrderValid({ side, size, price, budget, cards, maxCardVal }) {
  if (side === "buy") return size * price <= budget;
  if (side === "sell") {
    const worstCaseLoss = size * (maxPossibleValue(cards, maxCardVal) - price);
    return worstCaseLoss <= budget;
  }
  throw new Error(`isOrderValid: unknown side "${side}"`);
}

/** Trader's realized P&L once the round resolves. Skip always nets 0. */
export function traderPnl({ side, size, price, trueValue }) {
  if (side === "skip") return 0;
  if (side === "buy") return round2(size * (trueValue - price));
  if (side === "sell") return round2(size * (price - trueValue));
  throw new Error(`traderPnl: unknown side "${side}"`);
}

/**
 * Market maker's total P&L from all filled trades this round. Each fill is
 * { side, size } from the counterparty's perspective (a trader "buy" means
 * they bought from the maker at ask; a trader "sell" means they sold to the
 * maker at bid).
 */
export function makerPnl(fills, { bid, ask, trueValue }) {
  return round2(fills.reduce((sum, f) => {
    if (f.side === "buy") return sum + f.size * (ask - trueValue);
    if (f.side === "sell") return sum + f.size * (trueValue - bid);
    return sum;
  }, 0));
}

/**
 * Fair-value ("theoretical value") estimate from visible info only: sum of
 * face-up cards + hiddenCount * expectedCardValue, where expectedCardValue
 * accounts for any active market-event constraint (and a pinned card
 * contributes its exact pinned value instead of the average).
 */
export function theoreticalValue(cards, expectedCardVal) {
  return cards.reduce((sum, c) => sum + (c.hidden ? expectedCardVal : c.value), 0);
}

/**
 * Classifies the maker's outcome for flavor text: "good" when the true
 * value landed inside [bid, ask]; otherwise "unlucky" when the quote was
 * well-centered on the theoretical value (center within 30% of the spread
 * width of the theoretical estimate), or "poor" when the quote itself was
 * mispriced relative to the theoretical estimate.
 */
export function makerOutcomeQuality({ bid, ask, trueValue, theoretical }) {
  if (trueValue >= bid && trueValue <= ask) return "good";
  const center = (bid + ask) / 2;
  const spread = ask - bid;
  const centerOffset = Math.abs(center - theoretical);
  return centerOffset <= spread * 0.3 ? "unlucky" : "poor";
}
