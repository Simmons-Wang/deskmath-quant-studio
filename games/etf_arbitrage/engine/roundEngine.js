// Orchestrates one round: evolves prices, derives the quote, simulates all
// 3 AI decisions, and (once the player's action is known) resolves the
// speed-bonus race and every participant's net P&L. Pure logic, no DOM.

import { evolvePrices, computeNav, deriveQuote, round2 } from "./basket.js";
import { correctAction, netPnl, speedBonusWinner, TRANSACTION_COST } from "./scoring.js";
import { AI_PERSONALITIES, decideAiAction, sharpenedAi } from "./aiTrader.js";

/**
 * Sets up a round's market data (new prices, NAV, bid/ask, optional event).
 * Does NOT resolve anyone's trade yet — that happens once the player acts
 * (or times out), via resolveRound below.
 */
export function setupRound(prevStocks, difficulty, rng) {
  const { stocks, event } = evolvePrices(prevStocks, {
    eventEnabled: !!difficulty.marketEvents,
    rng,
  });
  const nav = computeNav(stocks);
  const quote = deriveQuote(nav, {
    mispricingPct: difficulty.mispricingPct,
    spreadPct: difficulty.spreadPct,
    rng,
  });
  const correct = correctAction({ nav, bid: quote.bid, ask: quote.ask });
  return { stocks, event, nav, bid: quote.bid, ask: quote.ask, correct };
}

/**
 * Simulates all 3 AI traders' decisions for the round (action, reaction
 * time, units), given the round's market data and difficulty sharpness.
 */
export function simulateAiDecisions(round, difficulty, rng) {
  return AI_PERSONALITIES.map((ai) => {
    const sharpened = sharpenedAi(ai, difficulty.aiSharpness);
    const decision = decideAiAction(sharpened, round, rng);
    return { id: ai.id, name: ai.name, ...decision };
  });
}

/**
 * Resolves the round once every participant's action is known: determines
 * the speed-bonus winner and computes each participant's net P&L.
 * `participants` is [{ id, name, action, units, reactionTime }, ...] and
 * must include the player (conventionally id: "you").
 */
export function resolveRound(round, participants) {
  const winnerId = speedBonusWinner(participants);

  const results = participants.map((p) => {
    if (p.action === "skip") {
      return { ...p, gross: 0, netBeforeBonus: 0, net: 0, isFirst: false };
    }
    const isFirst = p.id === winnerId;
    const { gross, netBeforeBonus, net } = netPnl({
      side: p.action,
      nav: round.nav,
      bid: round.bid,
      ask: round.ask,
      units: p.units,
      isFirst,
    });
    return { ...p, gross, netBeforeBonus, net, isFirst };
  });

  return { winnerId, results };
}
