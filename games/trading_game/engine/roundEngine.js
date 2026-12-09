// Orchestrates one round: determines the market maker, deals cards (applying
// any active market event), and — once a quote and every trader's action are
// known — resolves fills and P&L for all 4 players. Pure logic, no DOM.

import { dealCards, MIN_CARD_VALUE, MAX_CARD_VALUE, DEFAULT_EXPECTED_VALUE } from "./deck.js";
import { maybeTriggerEvent, eligibleRanksAndSuits, expectedCardValue, maxCardValue } from "./marketEvents.js";
import { traderPnl, makerPnl, theoreticalValue, makerOutcomeQuality, round2 } from "./scoring.js";

export const PLAYER_IDS = ["p1", "p2", "p3", "p4"];

/** Rotational mode: the maker role cycles through all 4 players in fixed order. */
export function rotationalMaker(roundIndex) {
  return PLAYER_IDS[roundIndex % PLAYER_IDS.length];
}

/**
 * Sets up a round's cards and active event (does not assign a maker — that's
 * mode-dependent and handled by the caller / Open Outcry race).
 */
export function dealRound(difficulty, rng) {
  const event = maybeTriggerEvent({ enabled: difficulty.marketEvents, numCards: difficulty.numCards, rng });
  const pool = eligibleRanksAndSuits(event);
  const pinned = event?.type === "pin_card" ? { position: event.position, value: event.pinnedValue } : null;

  const cards = dealCards(difficulty.numCards, rng, { hiddenCount: difficulty.hiddenCount, pool, pinned });
  const expectedCardVal = event?.type === "pin_card" ? DEFAULT_EXPECTED_VALUE : expectedCardValue(event);
  const maxCardVal = event?.type === "pin_card" ? MAX_CARD_VALUE : maxCardValue(event);
  const minCardVal = event?.type === "pin_card" ? MIN_CARD_VALUE : Math.min(...pool.ranks.map((r) => r.value));

  return { cards, event, expectedCardVal, maxCardVal, minCardVal };
}

/** True value once every card is revealed: sum of all card values (pinned values already baked in via dealCards). */
export function trueValueOf(cards) {
  return cards.reduce((sum, c) => sum + c.value, 0);
}

/**
 * Resolves a round given the maker's quote and every non-maker player's
 * trade decision. Returns per-player results and the maker's own summary.
 * `traders` is [{ id, side, size }] for the 3 non-maker players.
 */
export function resolveRound({ cards, makerId, bid, ask, traders, expectedCardVal }) {
  const trueValue = trueValueOf(cards);
  const theoretical = theoreticalValue(cards, expectedCardVal);

  const traderResults = traders.map((t) => ({
    id: t.id, side: t.side, size: t.size, price: t.side === "buy" ? ask : t.side === "sell" ? bid : null,
    pnl: traderPnl({ side: t.side, size: t.size, price: t.side === "buy" ? ask : bid, trueValue }),
  }));

  const fills = traderResults.filter((t) => t.side !== "skip").map((t) => ({ side: t.side, size: t.size }));
  const makerNet = makerPnl(fills, { bid, ask, trueValue });
  const quality = makerOutcomeQuality({ bid, ask, trueValue, theoretical });

  return {
    trueValue, theoretical, quality,
    makerResult: { id: makerId, bid, ask, pnl: makerNet, fills: traderResults },
    traderResults,
  };
}
