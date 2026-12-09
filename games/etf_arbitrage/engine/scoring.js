// Round scoring — implements the spec's rules exactly. Pure logic, no DOM.

import { round2 } from "./basket.js";

export const TRANSACTION_COST = 10;
export const SPEED_BONUS_MULT = 1.2;

/**
 * Gross P&L for a single trade, before transaction cost or speed bonus.
 * side: "buy" | "sell". Buy fills at ask, Sell fills at bid.
 */
export function grossPnl({ side, nav, bid, ask, units }) {
  if (side === "buy") return round2((nav - ask) * units);
  if (side === "sell") return round2((bid - nav) * units);
  throw new Error(`grossPnl: unknown side "${side}"`);
}

/**
 * Full net P&L for a non-skip trade. `isFirst` marks whether this
 * participant was the first (across all 4) to submit a non-skip trade this
 * round — the speed bonus is a single per-round race, not a per-trader
 * threshold.
 */
export function netPnl({ side, nav, bid, ask, units, isFirst }) {
  const gross = grossPnl({ side, nav, bid, ask, units });
  const netBeforeBonus = round2(gross - TRANSACTION_COST);
  const net = isFirst ? round2(netBeforeBonus * SPEED_BONUS_MULT) : netBeforeBonus;
  return { gross, netBeforeBonus, net };
}

/**
 * Objectively correct action for a round, independent of unit size — the
 * $10 flat fee is treated as if judged at 1 unit (an edge that wouldn't
 * clear the fee even at the smallest possible trade is not worth taking).
 *   Buy  correct iff (nav - ask) > 10
 *   Sell correct iff (bid - nav) > 10
 *   Skip correct otherwise
 */
export function correctAction({ nav, bid, ask }) {
  if (nav - ask > TRANSACTION_COST) return "buy";
  if (bid - nav > TRANSACTION_COST) return "sell";
  return "skip";
}

export function isActionCorrect(action, { nav, bid, ask }) {
  return action === correctAction({ nav, bid, ask });
}

/**
 * Determines who (if anyone) gets the round's speed bonus: the participant
 * with the smallest reactionTime among those who chose a non-skip action.
 * `participants` is an array of { id, action, reactionTime }. Returns the id
 * of the winner, or null if everyone skipped.
 */
export function speedBonusWinner(participants) {
  const traders = participants.filter((p) => p.action === "buy" || p.action === "sell");
  if (traders.length === 0) return null;
  return traders.reduce((fastest, p) => (p.reactionTime < fastest.reactionTime ? p : fastest)).id;
}
