import {
  createSeededRng,
  formatCardShort,
  formatHandNotation,
  shuffleDeck,
  type PokerCard,
  type Rng,
} from "./cards";
import {
  exactHeadToHeadEquity,
  potOddsFromCurrentPot,
  round2,
} from "./equity";
import { analyzeDraws, evaluateBest5 } from "./evaluator";
import { VILLAIN_ARCHETYPES, type VillainArchetype } from "./spotGenerator";

export type Street = "preflop" | "flop" | "turn" | "river" | "showdown";
export type TableActionType = "fold" | "check" | "call" | "bet" | "raise";

export interface TableAction {
  type: TableActionType;
  /** Target total contribution on the current street for bet/raise actions. */
  toAmount?: number;
}

export interface ActionLogEntry {
  street: Exclude<Street, "showdown">;
  actor: "hero" | "villain";
  label: string;
}

export interface HeroDecisionAudit {
  street: Exclude<Street, "showdown">;
  actionLabel: string;
  grade: "optimal" | "solid" | "leak";
  equityPct: number;
  potOddsPct: number;
  note: string;
}

export interface SizingPreset {
  label: string;
  toAmount: number;
}

export interface LegalActions {
  canFold: boolean;
  canCheck: boolean;
  callAmount: number;
  minRaiseTo: number;
  maxRaiseTo: number;
  sizingPresets: SizingPreset[];
}

export interface LiveHandState {
  handNumber: number;
  heroIsButton: boolean;
  archetype: VillainArchetype;
  startingStackBb: number;
  heroCards: [PokerCard, PokerCard];
  villainCards: [PokerCard, PokerCard];
  fullBoard: [PokerCard, PokerCard, PokerCard, PokerCard, PokerCard];
  visibleBoardCount: number; // 0, 3, 4, or 5
  street: Street;
  heroStack: number;
  villainStack: number;
  pot: number;
  heroStreetInvested: number;
  villainStreetInvested: number;
  currentBet: number;
  minRaiseSize: number;
  actor: "hero" | "villain" | null;
  streetActionsTaken: number;
  finished: boolean;
  winner: "hero" | "villain" | "split" | null;
  handNetBb: number;
  summaryNote: string;
  log: ActionLogEntry[];
  audits: HeroDecisionAudit[];
}

const STARTING_STACK = 100;
const BIG_BLIND = 1;
const SMALL_BLIND = 0.5;
const TOTAL_CHIPS = STARTING_STACK * 2; // 200 bb strictly conserved

export function visibleBoard(state: LiveHandState): PokerCard[] {
  return state.fullBoard.slice(0, state.visibleBoardCount);
}

function boardCountForStreet(street: Street): number {
  if (street === "preflop") return 0;
  if (street === "flop") return 3;
  if (street === "turn") return 4;
  return 5;
}

function assertConservation(state: LiveHandState): void {
  const sum = round2(state.heroStack + state.villainStack + state.pot);
  if (Math.abs(sum - TOTAL_CHIPS) > 0.05) {
    throw new Error(
      `Chip conservation violated: hero=${state.heroStack}, villain=${state.villainStack}, pot=${state.pot}, sum=${sum}`,
    );
  }
}

export function getLegalActions(state: LiveHandState): LegalActions {
  if (state.finished || state.actor !== "hero") {
    return {
      canFold: false,
      canCheck: false,
      callAmount: 0,
      minRaiseTo: 0,
      maxRaiseTo: 0,
      sizingPresets: [],
    };
  }

  const heroInv = state.heroStreetInvested;
  const toCallRaw = Math.max(0, round2(state.currentBet - heroInv));
  const callAmount = Math.min(toCallRaw, state.heroStack);
  const canCheck = callAmount <= 0.001;
  const canFold = !canCheck;
  const maxRaiseTo = round2(heroInv + state.heroStack);
  const minRaiseBase =
    state.currentBet > 0
      ? round2(state.currentBet + state.minRaiseSize)
      : BIG_BLIND;
  const minRaiseTo = Math.min(maxRaiseTo, minRaiseBase);

  const presets: SizingPreset[] = [];
  if (maxRaiseTo > state.currentBet + 0.01 && state.villainStack > 0.01) {
    if (state.street === "preflop" && state.currentBet <= BIG_BLIND) {
      for (const size of [2.5, 3, 4]) {
        const clamped = round2(Math.max(minRaiseTo, Math.min(maxRaiseTo, size)));
        if (!presets.some((p) => Math.abs(p.toAmount - clamped) < 0.05)) {
          presets.push({ label: `${clamped} bb`, toAmount: clamped });
        }
      }
    } else {
      const potAfterCall = state.pot + callAmount;
      for (const [label, frac] of [
        ["33%", 0.33],
        ["67%", 0.67],
        ["100%", 1.0],
      ] as const) {
        const target = round2(state.currentBet + potAfterCall * frac);
        const clamped = round2(
          Math.max(minRaiseTo, Math.min(maxRaiseTo, target)),
        );
        if (
          clamped > state.currentBet + 0.01 &&
          !presets.some((p) => Math.abs(p.toAmount - clamped) < 0.05)
        ) {
          presets.push({ label, toAmount: clamped });
        }
      }
    }
    if (!presets.some((p) => Math.abs(p.toAmount - maxRaiseTo) < 0.05)) {
      presets.push({ label: "All-In", toAmount: maxRaiseTo });
    }
  }

  return {
    canFold,
    canCheck,
    callAmount,
    minRaiseTo,
    maxRaiseTo,
    sizingPresets: presets,
  };
}

function preflopHandScore(cards: readonly [PokerCard, PokerCard]): number {
  const high = Math.max(cards[0].rank, cards[1].rank);
  const low = Math.min(cards[0].rank, cards[1].rank);
  const suited = cards[0].suit === cards[1].suit;
  if (high === low) return 0.52 + (high / 14) * 0.35;
  let score = 0.25 + (high / 14) * 0.28 + (low / 14) * 0.14;
  if (suited) score += 0.06;
  if (high - low <= 2) score += 0.04;
  if (high === 14) score += 0.08;
  return Math.min(0.85, score);
}

function estimateActionStrength(
  cards: readonly [PokerCard, PokerCard],
  board: readonly PokerCard[],
): number {
  if (board.length === 0) return preflopHandScore(cards);
  const analysis = analyzeDraws(cards, board);
  if (analysis.handTier === "monster") return 0.92;
  if (analysis.handTier === "strong") return 0.78;
  if (analysis.handTier === "medium") return 0.56;
  if (analysis.handTier === "draw") {
    return board.length === 3 ? 0.52 : 0.42;
  }
  return 0.22;
}

function auditHeroDecision(
  state: LiveHandState,
  action: TableAction,
  actionLabel: string,
): HeroDecisionAudit {
  const street = state.street === "showdown" ? "river" : state.street;
  const board = visibleBoard(state);
  const eqRes = exactHeadToHeadEquity(
    state.heroCards,
    state.villainCards,
    board,
    createSeededRng(state.handNumber * 97 + board.length * 13 + state.log.length),
  );
  const equityPct = round2(eqRes.equity * 100);
  const toCall = Math.max(0, round2(state.currentBet - state.heroStreetInvested));
  const callCapped = Math.min(toCall, state.heroStack);
  const potOddsPct = round2(potOddsFromCurrentPot(state.pot, callCapped) * 100);

  let grade: HeroDecisionAudit["grade"] = "solid";
  let note = "";

  if (action.type === "fold") {
    if (eqRes.equity + 0.06 < potOddsFromCurrentPot(state.pot, callCapped)) {
      grade = "optimal";
      note = `Good fold: equity (~${equityPct}%) sat below required pot odds (${potOddsPct}%).`;
    } else if (eqRes.equity > potOddsFromCurrentPot(state.pot, callCapped) + 0.1) {
      grade = "leak";
      note = `Over-folded: you had ~${equityPct}% equity needing only ${potOddsPct}%.`;
    } else {
      grade = "solid";
      note = `Close fold needing ${potOddsPct}% vs ~${equityPct}% equity.`;
    }
  } else if (action.type === "call") {
    if (eqRes.equity >= potOddsFromCurrentPot(state.pot, callCapped) - 0.02) {
      grade = "optimal";
      note = `+EV call: ~${equityPct}% equity vs ${potOddsPct}% pot odds required.`;
    } else if (eqRes.equity < potOddsFromCurrentPot(state.pot, callCapped) - 0.12) {
      grade = "leak";
      note = `Negative-EV call: ~${equityPct}% equity fell well short of ${potOddsPct}% needed.`;
    } else {
      grade = "solid";
      note = `Marginal peel (~${equityPct}% vs ${potOddsPct}% needed) — relies on implied odds.`;
    }
  } else if (action.type === "check") {
    if (eqRes.equity > 0.78 && state.street === "river") {
      grade = "leak";
      note = `Missed thin/thick value on the river (~${equityPct}% ahead).`;
    } else {
      grade = "optimal";
      note = `Sound check protecting equity/showdown value (~${equityPct}% equity).`;
    }
  } else {
    // bet / raise
    const analysis = analyzeDraws(state.heroCards, board);
    if (eqRes.equity >= 0.62) {
      grade = "optimal";
      note = `Strong value bet/raise (~${equityPct}% equity) building the pot while ahead.`;
    } else if (analysis.handTier === "draw" || state.street === "preflop") {
      grade = "solid";
      note = `Balanced aggression / semi-bluff pressuring Villain's range (~${equityPct}% raw eq).`;
    } else if (eqRes.equity < 0.25 && state.archetype === "station") {
      grade = "leak";
      note = `Bluffing into a Calling Station is low EV — save bluffs for tight opponents.`;
    } else {
      grade = "solid";
      note = `Polarized bluff leveraging fold equity (~${equityPct}% showdown eq).`;
    }
  }

  return {
    street,
    actionLabel,
    grade,
    equityPct,
    potOddsPct,
    note,
  };
}

function refundUncalledExcess(state: LiveHandState): void {
  const diff = round2(state.heroStreetInvested - state.villainStreetInvested);
  if (Math.abs(diff) <= 0.01) return;
  if (diff > 0) {
    state.heroStack = round2(state.heroStack + diff);
    state.heroStreetInvested = round2(state.heroStreetInvested - diff);
    state.pot = round2(state.pot - diff);
  } else {
    const excess = Math.abs(diff);
    state.villainStack = round2(state.villainStack + excess);
    state.villainStreetInvested = round2(state.villainStreetInvested - excess);
    state.pot = round2(state.pot - excess);
  }
}

function awardPot(
  state: LiveHandState,
  winner: "hero" | "villain" | "split",
  reason: string,
): void {
  refundUncalledExcess(state);
  if (winner === "hero") {
    state.heroStack = round2(state.heroStack + state.pot);
  } else if (winner === "villain") {
    state.villainStack = round2(state.villainStack + state.pot);
  } else {
    const half = round2(state.pot / 2);
    const other = round2(state.pot - half);
    state.heroStack = round2(state.heroStack + half);
    state.villainStack = round2(state.villainStack + other);
  }
  state.pot = 0;
  state.finished = true;
  state.actor = null;
  state.winner = winner;
  state.handNetBb = round2(state.heroStack - state.startingStackBb);
  state.summaryNote = reason;
  assertConservation(state);
}

function resolveShowdown(state: LiveHandState): void {
  state.street = "showdown";
  state.visibleBoardCount = 5;
  const hEval = evaluateBest5([...state.heroCards, ...state.fullBoard]);
  const vEval = evaluateBest5([...state.villainCards, ...state.fullBoard]);

  if (hEval.score > vEval.score) {
    awardPot(
      state,
      "hero",
      `You win ${round2(state.pot)} bb with ${hEval.description} vs ${vEval.description}.`,
    );
  } else if (vEval.score > hEval.score) {
    awardPot(
      state,
      "villain",
      `${VILLAIN_ARCHETYPES[state.archetype].shortLabel} wins ${round2(state.pot)} bb with ${vEval.description} vs ${hEval.description}.`,
    );
  } else {
    awardPot(
      state,
      "split",
      `Split pot (${round2(state.pot)} bb) — both hold ${hEval.description}.`,
    );
  }
}

function advanceStreetOrShowdown(state: LiveHandState): void {
  refundUncalledExcess(state);
  if (state.street === "river") {
    resolveShowdown(state);
    return;
  }
  const nextStreet: Street =
    state.street === "preflop"
      ? "flop"
      : state.street === "flop"
        ? "turn"
        : "river";
  state.street = nextStreet;
  state.visibleBoardCount = boardCountForStreet(nextStreet);
  state.heroStreetInvested = 0;
  state.villainStreetInvested = 0;
  state.currentBet = 0;
  state.minRaiseSize = BIG_BLIND;
  state.streetActionsTaken = 0;

  // All-in auto-runout directly to showdown
  if (state.heroStack <= 0.01 || state.villainStack <= 0.01) {
    resolveShowdown(state);
    return;
  }

  // Heads-up postflop: BB acts first (OOP)
  state.actor = state.heroIsButton ? "villain" : "hero";
  assertConservation(state);
}

function applyConcreteAction(
  state: LiveHandState,
  who: "hero" | "villain",
  action: TableAction,
): { closedStreet: boolean; label: string } {
  const street = state.street === "showdown" ? "river" : state.street;
  const isHero = who === "hero";
  const myStack = isHero ? state.heroStack : state.villainStack;
  const myInv = isHero ? state.heroStreetInvested : state.villainStreetInvested;
  const oppName = VILLAIN_ARCHETYPES[state.archetype].shortLabel;
  const actorPrefix = isHero ? "You" : oppName;

  if (action.type === "fold") {
    const label = "Fold";
    state.log.push({ street, actor: who, label: `${actorPrefix} folded` });
    awardPot(
      state,
      isHero ? "villain" : "hero",
      isHero
        ? "You folded."
        : `${oppName} folded — you win ${round2(state.pot)} bb!`,
    );
    return { closedStreet: true, label };
  }

  if (action.type === "check") {
    const label = "Check";
    state.log.push({ street, actor: who, label: `${actorPrefix} checked` });
    state.streetActionsTaken += 1;
    // Preflop BB option closes action when checking after BTN limped
    const preflopClosed =
      state.street === "preflop" &&
      Math.abs(state.heroStreetInvested - state.villainStreetInvested) <= 0.01 &&
      state.streetActionsTaken >= 2;
    const postflopClosed =
      state.street !== "preflop" && state.streetActionsTaken >= 2;
    return { closedStreet: preflopClosed || postflopClosed, label };
  }

  if (action.type === "call") {
    const need = Math.max(0, round2(state.currentBet - myInv));
    const put = Math.min(need, myStack);
    if (isHero) {
      state.heroStack = round2(state.heroStack - put);
      state.heroStreetInvested = round2(state.heroStreetInvested + put);
    } else {
      state.villainStack = round2(state.villainStack - put);
      state.villainStreetInvested = round2(state.villainStreetInvested + put);
    }
    state.pot = round2(state.pot + put);
    state.streetActionsTaken += 1;

    const label = put < need - 0.01 ? `Call ${put} bb (All-In)` : `Call ${put} bb`;
    state.log.push({ street, actor: who, label: `${actorPrefix} called ${put} bb` });

    // Preflop SB limp allows BB option to still act
    const isSbLimp =
      state.street === "preflop" &&
      state.streetActionsTaken === 1 &&
      Math.abs(state.currentBet - BIG_BLIND) <= 0.01;
    return { closedStreet: !isSbLimp, label };
  }

  // bet or raise
  const maxTo = round2(myInv + myStack);
  const rawTarget = action.toAmount ?? Math.max(BIG_BLIND, state.currentBet * 2);
  const target = round2(
    Math.min(
      maxTo,
      Math.max(
        state.currentBet > 0 ? state.currentBet + 0.01 : BIG_BLIND,
        rawTarget,
      ),
    ),
  );
  const put = Math.min(myStack, round2(target - myInv));
  const actualTo = round2(myInv + put);
  const raiseSize = round2(actualTo - state.currentBet);

  if (isHero) {
    state.heroStack = round2(state.heroStack - put);
    state.heroStreetInvested = actualTo;
  } else {
    state.villainStack = round2(state.villainStack - put);
    state.villainStreetInvested = actualTo;
  }
  state.pot = round2(state.pot + put);
  if (raiseSize > state.minRaiseSize) {
    state.minRaiseSize = raiseSize;
  }
  const verb = state.currentBet <= 0.001 ? "Bet" : "Raise to";
  state.currentBet = actualTo;
  state.streetActionsTaken += 1;

  const isAllIn = (isHero ? state.heroStack : state.villainStack) <= 0.01;
  const label = `${verb} ${actualTo} bb${isAllIn ? " (All-In)" : ""}`;
  state.log.push({ street, actor: who, label: `${actorPrefix}: ${label}` });
  return { closedStreet: false, label };
}

function decideVillainAction(state: LiveHandState, rng: Rng): TableAction {
  const board = visibleBoard(state);
  const strength = estimateActionStrength(state.villainCards, board);
  const toCall = Math.max(
    0,
    round2(state.currentBet - state.villainStreetInvested),
  );
  const maxTo = round2(state.villainStreetInvested + state.villainStack);
  const canCheck = toCall <= 0.001;
  const arch = state.archetype;

  // Personality tuning
  const bluffBias =
    arch === "lag" ? 0.34 : arch === "nit" ? 0.07 : arch === "station" ? 0.1 : 0.18;
  const foldShift =
    arch === "station" ? -0.22 : arch === "nit" ? 0.12 : arch === "lag" ? -0.06 : 0;

  const roll = rng();

  if (canCheck) {
    // Open bet or preflop raise
    if (state.street === "preflop") {
      if (strength >= 0.42 || roll < bluffBias + 0.15) {
        const size = Math.min(maxTo, 2.5);
        return { type: "raise", toAmount: size };
      }
      return { type: "check" };
    }
    if (strength >= 0.72 || roll < bluffBias) {
      const frac = strength >= 0.85 ? 0.75 : 0.5;
      const target = Math.min(maxTo, round2(state.pot * frac));
      if (target >= BIG_BLIND) return { type: "bet", toAmount: target };
    }
    return { type: "check" };
  }

  // Facing a bet or raise
  const potOdds = potOddsFromCurrentPot(state.pot, Math.min(toCall, state.villainStack));
  const continueThreshold = Math.max(0.12, potOdds + 0.08 + foldShift);

  if (strength >= 0.84 && maxTo > state.currentBet + BIG_BLIND && roll < 0.65) {
    const target = Math.min(
      maxTo,
      round2(state.currentBet + (state.pot + toCall) * 0.75),
    );
    return { type: "raise", toAmount: target };
  }
  if (
    arch === "lag" &&
    strength < 0.45 &&
    maxTo > state.currentBet + BIG_BLIND &&
    roll < 0.18
  ) {
    const target = Math.min(
      maxTo,
      round2(state.currentBet + (state.pot + toCall) * 0.65),
    );
    return { type: "raise", toAmount: target };
  }
  if (strength >= continueThreshold || (arch === "station" && strength >= 0.25)) {
    return { type: "call" };
  }
  return { type: "fold" };
}

function advanceVillainTurns(state: LiveHandState, rng: Rng): void {
  let guard = 0;
  while (!state.finished && state.actor === "villain" && guard < 12) {
    guard += 1;
    const vAction = decideVillainAction(state, rng);
    const { closedStreet } = applyConcreteAction(state, "villain", vAction);
    if (state.finished) break;
    if (closedStreet) {
      advanceStreetOrShowdown(state);
    } else {
      state.actor = "hero";
    }
    assertConservation(state);
  }
}

export function createLiveHand(
  handNumber: number,
  heroIsButton: boolean,
  archetype: VillainArchetype,
  rng: Rng,
): LiveHandState {
  const deck = shuffleDeck(rng);
  const heroCards: [PokerCard, PokerCard] = [deck[0], deck[1]];
  const villainCards: [PokerCard, PokerCard] = [deck[2], deck[3]];
  const fullBoard: [PokerCard, PokerCard, PokerCard, PokerCard, PokerCard] = [
    deck[4],
    deck[5],
    deck[6],
    deck[7],
    deck[8],
  ];

  const heroPost = heroIsButton ? SMALL_BLIND : BIG_BLIND;
  const villainPost = heroIsButton ? BIG_BLIND : SMALL_BLIND;

  const state: LiveHandState = {
    handNumber,
    heroIsButton,
    archetype,
    startingStackBb: STARTING_STACK,
    heroCards,
    villainCards,
    fullBoard,
    visibleBoardCount: 0,
    street: "preflop",
    heroStack: round2(STARTING_STACK - heroPost),
    villainStack: round2(STARTING_STACK - villainPost),
    pot: round2(heroPost + villainPost),
    heroStreetInvested: heroPost,
    villainStreetInvested: villainPost,
    currentBet: BIG_BLIND,
    minRaiseSize: BIG_BLIND,
    actor: heroIsButton ? "hero" : "villain",
    streetActionsTaken: 0,
    finished: false,
    winner: null,
    handNetBb: 0,
    summaryNote: "",
    log: [
      {
        street: "preflop",
        actor: heroIsButton ? "hero" : "villain",
        label: `${heroIsButton ? "You" : VILLAIN_ARCHETYPES[archetype].shortLabel} (BTN/SB) posted 0.5 bb`,
      },
      {
        street: "preflop",
        actor: heroIsButton ? "villain" : "hero",
        label: `${heroIsButton ? VILLAIN_ARCHETYPES[archetype].shortLabel : "You"} (BB) posted 1 bb`,
      },
    ],
    audits: [],
  };

  assertConservation(state);
  if (state.actor === "villain") {
    advanceVillainTurns(state, rng);
  }
  return state;
}

function cloneHandState(state: LiveHandState): LiveHandState {
  return {
    ...state,
    log: state.log.map((l) => ({ ...l })),
    audits: state.audits.map((a) => ({ ...a })),
  };
}

export function applyHeroAction(
  prevState: LiveHandState,
  action: TableAction,
  rng: Rng,
): LiveHandState {
  if (prevState.finished || prevState.actor !== "hero") {
    return prevState;
  }
  const state = cloneHandState(prevState);

  const preVerb =
    action.type === "fold"
      ? "Fold"
      : action.type === "check"
        ? "Check"
        : action.type === "call"
          ? "Call"
          : state.currentBet <= 0
            ? `Bet ${action.toAmount ?? BIG_BLIND} bb`
            : `Raise to ${action.toAmount ?? state.currentBet * 2} bb`;

  const audit = auditHeroDecision(state, action, preVerb);
  const { closedStreet, label } = applyConcreteAction(state, "hero", action);
  audit.actionLabel = label;
  state.audits.push(audit);

  if (state.finished) {
    return state;
  }
  if (closedStreet) {
    advanceStreetOrShowdown(state);
  } else {
    state.actor = "villain";
  }
  assertConservation(state);

  if (!state.finished && state.actor === "villain") {
    advanceVillainTurns(state, rng);
  }
  return state;
}

export function formatLiveHandConceptLabel(state: LiveHandState): string {
  const notation = formatHandNotation(state.heroCards[0], state.heroCards[1]);
  const cards = `${formatCardShort(state.heroCards[0])}${formatCardShort(state.heroCards[1])}`;
  return `${notation} (${cards}) vs ${VILLAIN_ARCHETYPES[state.archetype].shortLabel}`;
}
