import {
  evolvePrices,
  computeNav,
  deriveQuote,
  type BasketStock,
  type EtfMarketEvent,
  type Rng,
} from "./basket";
import {
  correctAction,
  netPnl,
  speedBonusWinner,
  type QuoteContext,
  type TradeAction,
} from "./scoring";
import {
  AI_PERSONALITIES,
  decideAiAction,
  sharpenedAi,
  type AiDecision,
} from "./aiTrader";
import type { EtfDifficulty } from "./difficulty";

export interface EtfRoundSetup {
  stocks: BasketStock[];
  event: EtfMarketEvent | null;
  nav: number;
  bid: number;
  ask: number;
  correct: TradeAction;
}

export interface SimulatedAiDecision extends AiDecision {
  id: string;
  name: string;
}

export interface RoundParticipantInput {
  id: string;
  name?: string;
  action: TradeAction;
  units: number;
  reactionTime: number;
}

export interface RoundParticipantResult extends RoundParticipantInput {
  gross: number;
  netBeforeBonus: number;
  net: number;
  isFirst: boolean;
}

/**
 * Sets up a round's market data (new prices, NAV, bid/ask, optional event).
 * Does NOT resolve anyone's trade yet — that happens once the player acts
 * (or times out), via resolveRound below.
 */
export function setupRound(
  prevStocks: BasketStock[],
  difficulty: EtfDifficulty,
  rng: Rng,
): EtfRoundSetup {
  const { stocks, event } = evolvePrices(prevStocks, {
    eventEnabled: Boolean(difficulty.marketEvents),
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
export function simulateAiDecisions(
  round: EtfRoundSetup,
  difficulty: EtfDifficulty,
  rng: Rng,
): SimulatedAiDecision[] {
  return AI_PERSONALITIES.map((ai) => {
    const sharpened = sharpenedAi(ai, difficulty.aiSharpness);
    const decision = decideAiAction(sharpened, round, rng);
    return { id: ai.id, name: ai.name, ...decision };
  });
}

/**
 * Resolves the round once every participant's action is known: determines
 * the speed-bonus winner and computes each participant's net P&L.
 */
export function resolveRound(
  round: QuoteContext,
  participants: RoundParticipantInput[],
): { winnerId: string | null; results: RoundParticipantResult[] } {
  const winnerId = speedBonusWinner(participants);

  const results: RoundParticipantResult[] = participants.map((p) => {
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
