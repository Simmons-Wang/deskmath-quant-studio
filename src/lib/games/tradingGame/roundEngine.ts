import {
  dealCards,
  MIN_CARD_VALUE,
  MAX_CARD_VALUE,
  DEFAULT_EXPECTED_VALUE,
  type CardValueRef,
  type Rng,
  type TradingCard,
} from "./deck";
import {
  maybeTriggerEvent,
  eligibleRanksAndSuits,
  expectedCardValue,
  maxCardValue,
  type TradingMarketEvent,
} from "./marketEvents";
import {
  traderPnl,
  makerPnl,
  theoreticalValue,
  makerOutcomeQuality,
  type MakerFill,
  type MakerOutcomeQuality,
  type TradingSide,
} from "./scoring";
import type { TradingDifficulty } from "./difficulty";

export const PLAYER_IDS = ["p1", "p2", "p3", "p4"] as const;
export type PlayerId = (typeof PLAYER_IDS)[number];

export interface DealtTradingRound {
  cards: TradingCard[];
  event: TradingMarketEvent | null;
  expectedCardVal: number;
  maxCardVal: number;
  minCardVal: number;
}

export interface TraderDecisionInput {
  id: PlayerId;
  side: TradingSide;
  size: number;
}

export interface TraderResultRecord {
  id: PlayerId;
  side: TradingSide;
  size: number;
  price: number | null;
  pnl: number;
}

export interface MakerResultRecord {
  id: PlayerId;
  bid: number;
  ask: number;
  pnl: number;
  fills: TraderResultRecord[];
}

export interface ResolvedTradingRound {
  trueValue: number;
  theoretical: number;
  quality: MakerOutcomeQuality;
  makerResult: MakerResultRecord;
  traderResults: TraderResultRecord[];
}

/** Rotational mode: the maker role cycles through all 4 players in fixed order. */
export function rotationalMaker(roundIndex: number): PlayerId {
  return PLAYER_IDS[roundIndex % PLAYER_IDS.length];
}

/**
 * Sets up a round's cards and active event.
 */
export function dealRound(
  difficulty: TradingDifficulty,
  rng: Rng,
): DealtTradingRound {
  const event = maybeTriggerEvent({
    enabled: difficulty.marketEvents,
    numCards: difficulty.numCards,
    rng,
  });
  const pool = eligibleRanksAndSuits(event);
  const pinned =
    event?.type === "pin_card"
      ? { position: event.position, value: event.pinnedValue }
      : null;

  const cards = dealCards(difficulty.numCards, rng, {
    hiddenCount: difficulty.hiddenCount,
    pool,
    pinned,
  });
  const expectedCardVal =
    event?.type === "pin_card"
      ? DEFAULT_EXPECTED_VALUE
      : expectedCardValue(event);
  const maxCardVal =
    event?.type === "pin_card" ? MAX_CARD_VALUE : maxCardValue(event);
  const minCardVal =
    event?.type === "pin_card"
      ? MIN_CARD_VALUE
      : Math.min(...pool.ranks.map((r) => r.value));

  return { cards, event, expectedCardVal, maxCardVal, minCardVal };
}

/** True value once every card is revealed. */
export function trueValueOf(cards: readonly CardValueRef[]): number {
  return cards.reduce((sum, c) => sum + c.value, 0);
}

/**
 * Resolves a round given the maker's quote and every non-maker player's
 * trade decision.
 */
export function resolveRound({
  cards,
  makerId,
  bid,
  ask,
  traders,
  expectedCardVal,
}: {
  cards: readonly CardValueRef[];
  makerId: PlayerId;
  bid: number;
  ask: number;
  traders: readonly TraderDecisionInput[];
  expectedCardVal: number;
}): ResolvedTradingRound {
  const trueValue = trueValueOf(cards);
  const theoretical = theoreticalValue(cards, expectedCardVal);

  const traderResults: TraderResultRecord[] = traders.map((t) => ({
    id: t.id,
    side: t.side,
    size: t.size,
    price: t.side === "buy" ? ask : t.side === "sell" ? bid : null,
    pnl: traderPnl({
      side: t.side,
      size: t.size,
      price: t.side === "buy" ? ask : bid,
      trueValue,
    }),
  }));

  const fills: MakerFill[] = traderResults
    .filter(
      (t): t is TraderResultRecord & { side: "buy" | "sell" } =>
        t.side !== "skip",
    )
    .map((t) => ({ side: t.side, size: t.size }));
  const makerNet = makerPnl(fills, { bid, ask, trueValue });
  const quality = makerOutcomeQuality({ bid, ask, trueValue, theoretical });

  return {
    trueValue,
    theoretical,
    quality,
    makerResult: {
      id: makerId,
      bid,
      ask,
      pnl: makerNet,
      fills: traderResults,
    },
    traderResults,
  };
}
