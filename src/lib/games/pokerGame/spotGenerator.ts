import {
  createSeededRng,
  dealFromRemaining,
  expandNotationCombos,
  formatCardShort,
  getCardById,
  remainingDeck,
  shuffleArray,
  type PokerCard,
  type Rng,
} from "./cards";
import {
  betExpectedValue,
  bluffBreakEvenFreq,
  callExpectedValue,
  evaluateHeroVsRange,
  exactHeadToHeadEquity,
  impliedOddsNeeded,
  minimumDefenseFrequency,
  potOddsRatio,
  potOddsRequiredEquity,
  round2,
  ruleOf2And4,
} from "./equity";
import { analyzeDraws, evaluateBest5 } from "./evaluator";
import type { PokerDifficultyKey } from "./session";

export type VillainArchetype = "tag" | "nit" | "station" | "lag";

export const VILLAIN_ARCHETYPES: Record<
  VillainArchetype,
  { id: VillainArchetype; label: string; shortLabel: string; summary: string }
> = {
  tag: {
    id: "tag",
    label: "Balanced TAG",
    shortLabel: "TAG",
    summary: "Tight-aggressive regular; balanced value-to-bluff ratios.",
  },
  nit: {
    id: "nit",
    label: "Nit (Tight)",
    shortLabel: "Nit",
    summary: "Under-bluffs big bets and over-folds facing river pressure.",
  },
  station: {
    id: "station",
    label: "Calling Station",
    shortLabel: "Station",
    summary: "Calls far too wide; punish with big value bets, rarely bluff.",
  },
  lag: {
    id: "lag",
    label: "LAG / Maniac",
    shortLabel: "LAG",
    summary: "Over-bluffs draws and scares; widen bluff-catching range.",
  },
};

export type OddsCalcKind = "outs" | "req_equity" | "hero_equity" | "call_ev";

export interface OddsCalcPrompt {
  kind: OddsCalcKind;
  label: string;
  unit: string;
  expected: number;
  tolerance: number;
  hintFormula: string;
}

export interface OddsActionOption {
  id: "fold" | "call" | "raise";
  label: string;
  evBb: number;
}

export interface OddsSpot {
  id: string;
  title: string;
  conceptTag: string;
  street: "flop" | "turn";
  heroCards: [PokerCard, PokerCard];
  villainCards: [PokerCard, PokerCard];
  board: PokerCard[];
  potBeforeBetBb: number;
  villainBetBb: number;
  currentPotBb: number; // potBeforeBetBb + villainBetBb
  toCallBb: number;
  raiseToBb: number | null;
  foldEquityPct: number | null;
  calcPrompts: OddsCalcPrompt[];
  actions: OddsActionOption[];
  bestActionId: "fold" | "call" | "raise";
  cleanOuts: PokerCard[];
  cleanOutsCount: number;
  ruleOf24Pct: number;
  ruleOf24RefinedPct: number;
  exactEquityPct: number;
  requiredEquityPct: number;
  potOddsRatioStr: string;
  callEvBb: number;
  impliedOddsNeededBb: number;
  heroHandLabel: string;
  villainHandLabel: string;
  drawNote: string;
  strategyBullets: string[];
}

function makeCard(rank: number, suitIndex: number): PokerCard {
  return getCardById(suitIndex * 13 + (rank - 2));
}

function uniqueCards(cards: readonly PokerCard[]): boolean {
  const seen = new Set<number>();
  for (const c of cards) {
    if (seen.has(c.id)) return false;
    seen.add(c.id);
  }
  return true;
}

interface RawDrawSetup {
  title: string;
  conceptTag: string;
  street: "flop" | "turn";
  hero: [PokerCard, PokerCard];
  villain: [PokerCard, PokerCard];
  board: PokerCard[];
  drawNote: string;
}

function buildDrawScenario(
  templateIndex: number,
  street: "flop" | "turn",
  rng: Rng,
): RawDrawSetup {
  const suits = shuffleArray([0, 1, 2, 3], rng);
  const sMain = suits[0];
  const sOff1 = suits[1];
  const sOff2 = suits[2];
  const sOff3 = suits[3];

  const templates = [
    // 0: Nut Flush Draw vs Top Pair
    (): RawDrawSetup => {
      const hero: [PokerCard, PokerCard] = [
        makeCard(14, sMain),
        makeCard(11, sMain),
      ];
      const board: PokerCard[] = [
        makeCard(13, sMain),
        makeCard(8, sMain),
        makeCard(4, sOff1),
      ];
      if (street === "turn") board.push(makeCard(2, sOff2));
      const villain: [PokerCard, PokerCard] = [
        makeCard(13, sOff2),
        makeCard(12, sOff3),
      ];
      return {
        title: "Nut Flush Draw",
        conceptTag: "Flush Draw Odds",
        street,
        hero,
        villain,
        board,
        drawNote:
          "9 flush cards remain; watch whether an Ace or Jack also improves you cleanly.",
      };
    },
    // 1: OESD (Open-Ended Straight Draw) vs Overpair
    (): RawDrawSetup => {
      const hero: [PokerCard, PokerCard] = [
        makeCard(10, sOff1),
        makeCard(9, sOff2),
      ];
      const board: PokerCard[] = [
        makeCard(8, sMain),
        makeCard(7, sOff3),
        makeCard(2, sOff1),
      ];
      if (street === "turn") board.push(makeCard(3, sOff2));
      const villain: [PokerCard, PokerCard] = [
        makeCard(12, sMain),
        makeCard(12, sOff2),
      ];
      return {
        title: "Open-Ended Straight Draw",
        conceptTag: "Straight Draw Odds",
        street,
        hero,
        villain,
        board,
        drawNote:
          "Any 6 or J (8 clean outs) completes a straight against Villain's overpair QQ.",
      };
    },
    // 2: Combo Flush + OESD vs Top Two Pair
    (): RawDrawSetup => {
      const hero: [PokerCard, PokerCard] = [
        makeCard(11, sMain),
        makeCard(10, sMain),
      ];
      const board: PokerCard[] = [
        makeCard(9, sMain),
        makeCard(8, sMain),
        makeCard(3, sOff1),
      ];
      if (street === "turn") board.push(makeCard(2, sOff2));
      const villain: [PokerCard, PokerCard] = [
        makeCard(9, sOff2),
        makeCard(8, sOff3),
      ];
      return {
        title: "Combo Flush + OESD",
        conceptTag: "Combo Draw EV",
        street,
        hero,
        villain,
        board,
        drawNote:
          "Monster combo draw: 9 flush outs + 6 non-flush straight outs = 15 clean outs!",
      };
    },
    // 3: Gutshot + Two Overcards vs Top Pair
    (): RawDrawSetup => {
      const hero: [PokerCard, PokerCard] = [
        makeCard(14, sOff1),
        makeCard(13, sOff2),
      ];
      const board: PokerCard[] = [
        makeCard(12, sMain),
        makeCard(10, sOff3),
        makeCard(5, sOff1),
      ];
      if (street === "turn") board.push(makeCard(2, sMain));
      const villain: [PokerCard, PokerCard] = [
        makeCard(12, sOff2),
        makeCard(9, sOff1),
      ];
      return {
        title: "Gutshot + Overcards",
        conceptTag: "Overcards & Gutshot",
        street,
        hero,
        villain,
        board,
        drawNote:
          "4 Jacks make the nuts, plus Aces & Kings (6 more outs) top-pair beat Q9.",
      };
    },
    // 4: Pure Weak Gutshot vs Set / Overpair
    (): RawDrawSetup => {
      const hero: [PokerCard, PokerCard] = [
        makeCard(10, sOff1),
        makeCard(8, sOff2),
      ];
      const board: PokerCard[] = [
        makeCard(11, sMain),
        makeCard(7, sOff3),
        makeCard(2, sOff1),
      ];
      if (street === "turn") board.push(makeCard(13, sOff2));
      const villain: [PokerCard, PokerCard] = [
        makeCard(13, sMain),
        makeCard(13, sOff3),
      ];
      return {
        title: "Gutshot Draw vs Set/Overpair",
        conceptTag: "Pot Odds Discipline",
        street,
        hero,
        villain,
        board,
        drawNote:
          "Only 4 Nines make the straight — discipline matters when facing a large bet.",
      };
    },
    // 5: Bottom Pair + Flush Draw vs Overpair
    (): RawDrawSetup => {
      const hero: [PokerCard, PokerCard] = [
        makeCard(6, sMain),
        makeCard(5, sMain),
      ];
      const board: PokerCard[] = [
        makeCard(12, sMain),
        makeCard(9, sMain),
        makeCard(5, sOff1),
      ];
      if (street === "turn") board.push(makeCard(2, sOff2));
      const villain: [PokerCard, PokerCard] = [
        makeCard(14, sOff2),
        makeCard(14, sOff3),
      ];
      return {
        title: "Pair + Flush Draw vs AA",
        conceptTag: "Equity vs Made Hand",
        street,
        hero,
        villain,
        board,
        drawNote:
          "9 flush outs + 2 trips outs + 3 two-pair outs (14 outs total) against Aces.",
      };
    },
    // 6: Low Flush Draw vs Overpair (watch card-removal)
    (): RawDrawSetup => {
      const hero: [PokerCard, PokerCard] = [
        makeCard(9, sMain),
        makeCard(7, sMain),
      ];
      const board: PokerCard[] = [
        makeCard(13, sMain),
        makeCard(4, sMain),
        makeCard(2, sOff1),
      ];
      if (street === "turn") board.push(makeCard(11, sOff2));
      const villain: [PokerCard, PokerCard] = [
        makeCard(14, sOff2),
        makeCard(14, sOff3),
      ];
      return {
        title: "Clean 9-Out Flush Draw",
        conceptTag: "Flush Draw Odds",
        street,
        hero,
        villain,
        board,
        drawNote:
          "You only beat Aces by making a flush (9 exact outs); overcards don't help.",
      };
    },
  ];

  const setup = templates[templateIndex % templates.length]();
  if (!uniqueCards([...setup.hero, ...setup.villain, ...setup.board])) {
    return templates[0]();
  }
  return setup;
}

export function generateOddsSpot(
  difficulty: PokerDifficultyKey,
  rng: Rng,
): OddsSpot {
  const streetOptions: Array<"flop" | "turn"> =
    difficulty === "easy" ? ["turn", "turn", "flop"] : ["flop", "turn"];

  let chosen: RawDrawSetup | null = null;
  let potBeforeBetBb = 20;
  let villainBetBb = 10;
  let eqResult = null as ReturnType<typeof exactHeadToHeadEquity> | null;

  for (let attempt = 0; attempt < 25; attempt += 1) {
    const templateIdx = Math.floor(rng() * 7);
    const street = streetOptions[Math.floor(rng() * streetOptions.length)];
    const candidate = buildDrawScenario(templateIdx, street, rng);
    const res = exactHeadToHeadEquity(
      candidate.hero,
      candidate.villain,
      candidate.board,
      rng,
    );

    const pots = difficulty === "easy" ? [12, 16, 20, 24] : [14, 18, 20, 26, 30];
    const pot = pots[Math.floor(rng() * pots.length)];
    const sizeFracs =
      difficulty === "easy"
        ? [0.25, 0.33, 0.5, 1.0, 1.5]
        : [0.33, 0.5, 0.67, 0.75, 1.0, 1.25, 1.5];
    const frac = sizeFracs[Math.floor(rng() * sizeFracs.length)];
    const bet = Math.max(2, Math.round(pot * frac));

    const eqPct = res.equity * 100;
    const reqPct = potOddsRequiredEquity(pot, bet) * 100;

    if (difficulty === "easy" && Math.abs(eqPct - reqPct) < 4.5) {
      continue;
    }

    chosen = candidate;
    potBeforeBetBb = pot;
    villainBetBb = bet;
    eqResult = res;
    break;
  }

  if (!chosen || !eqResult) {
    chosen = buildDrawScenario(0, "turn", rng);
    potBeforeBetBb = 20;
    villainBetBb = 10;
    eqResult = exactHeadToHeadEquity(
      chosen.hero,
      chosen.villain,
      chosen.board,
      rng,
    );
  }

  const currentPotBb = round2(potBeforeBetBb + villainBetBb);
  const toCallBb = villainBetBb;
  const reqEq = potOddsRequiredEquity(potBeforeBetBb, villainBetBb);
  const requiredEquityPct = round2(reqEq * 100);
  const exactEquityPct = round2(eqResult.equity * 100);
  const cleanOutsCount = eqResult.outs.length;
  const ruleOf24Pct = ruleOf2And4(cleanOutsCount, chosen.street, false);
  const ruleOf24RefinedPct = ruleOf2And4(cleanOutsCount, chosen.street, true);
  const ratio = potOddsRatio(currentPotBb, toCallBb);
  const potOddsRatioStr = `${round2(ratio)}:1`;
  const callEvBb = round2(
    callExpectedValue(eqResult.equity, currentPotBb, toCallBb),
  );
  const impliedNeedRaw = impliedOddsNeeded(
    eqResult.equity,
    currentPotBb,
    toCallBb,
  );
  const impliedOddsNeededBb = Number.isFinite(impliedNeedRaw)
    ? round2(impliedNeedRaw)
    : 0;

  const actions: OddsActionOption[] = [
    { id: "fold", label: "Fold", evBb: 0 },
    { id: "call", label: `Call ${toCallBb} bb`, evBb: callEvBb },
  ];

  let raiseToBb: number | null = null;
  let foldEquityPct: number | null = null;

  if (difficulty === "hard" && chosen.street === "flop") {
    // Offer a semi-bluff raise with an explicitly stated Villain fold frequency
    raiseToBb = round2(villainBetBb * 3);
    const foldChoices = [25, 35, 45, 55, 65];
    foldEquityPct = foldChoices[Math.floor(rng() * foldChoices.length)];
    const fe = foldEquityPct / 100;
    // When Villain calls the raise, hero invests `raiseToBb` to play for `currentPotBb + raiseToBb + (raiseToBb - villainBetBb)`
    const extraPutIn = raiseToBb - villainBetBb;
    const potIfCalled = currentPotBb + raiseToBb + extraPutIn;
    const raiseEv = round2(
      fe * currentPotBb +
        (1 - fe) * (eqResult.equity * potIfCalled - raiseToBb),
    );
    actions.push({
      id: "raise",
      label: `Raise to ${raiseToBb} bb`,
      evBb: raiseEv,
    });
  }

  let bestActionId: OddsActionOption["id"] = "fold";
  let bestEv = -Infinity;
  for (const a of actions) {
    if (a.evBb > bestEv) {
      bestEv = a.evBb;
      bestActionId = a.id;
    }
  }

  const calcPrompts: OddsCalcPrompt[] = [];
  if (difficulty === "easy") {
    if (rng() < 0.5) {
      calcPrompts.push({
        kind: "outs",
        label: "Exact clean outs to beat Villain",
        unit: "outs",
        expected: cleanOutsCount,
        tolerance: 1,
        hintFormula: `Count unseen cards that put your hand strictly ahead.`,
      });
    } else {
      calcPrompts.push({
        kind: "req_equity",
        label: "Required equity to call (pot odds %)",
        unit: "%",
        expected: requiredEquityPct,
        tolerance: 2.5,
        hintFormula: `${toCallBb} ÷ (${currentPotBb} + ${toCallBb}) × 100`,
      });
    }
  } else if (difficulty === "medium") {
    calcPrompts.push(
      {
        kind: "req_equity",
        label: "Required equity % (pot odds)",
        unit: "%",
        expected: requiredEquityPct,
        tolerance: 2.5,
        hintFormula: `${toCallBb} ÷ (${currentPotBb} + ${toCallBb}) × 100`,
      },
      {
        kind: "hero_equity",
        label:
          chosen.street === "flop"
            ? "Hero equity % (Rule of 4)"
            : "Hero equity % (Rule of 2)",
        unit: "%",
        expected: exactEquityPct,
        tolerance: 4.5,
        hintFormula:
          chosen.street === "flop"
            ? `Outs × 4 (refined: 4×outs − (outs−8) above 8)`
            : `Outs × 2 (exact: outs ÷ 44)`,
      },
    );
  } else {
    calcPrompts.push({
      kind: "call_ev",
      label: "EV(Call) in bb",
      unit: "bb",
      expected: callEvBb,
      tolerance: 0.9,
      hintFormula: `Eq × ${currentPotBb} − (1 − Eq) × ${toCallBb}`,
    });
  }

  const heroHandLabel = evaluateBest5([...chosen.hero, ...chosen.board]).description;
  const villainHandLabel = evaluateBest5([
    ...chosen.villain,
    ...chosen.board,
  ]).description;

  const strategyBullets: string[] = [
    `Pot odds: call ${toCallBb} bb into ${currentPotBb} bb (${potOddsRatioStr}) → need ${requiredEquityPct}% equity to break even.`,
    `${cleanOutsCount} clean outs (${chosen.street === "flop" ? `Rule of 4 ≈ ${ruleOf24Pct}%` : `Rule of 2 ≈ ${ruleOf24Pct}%`}) vs exact runout equity ${exactEquityPct}%.`,
    callEvBb >= 0
      ? `Calling is +${callEvBb} bb EV directly against Villain's exact hand (before implied odds).`
      : `Calling is ${callEvBb} bb EV directly — you would need +${impliedOddsNeededBb} bb extra implied odds on future streets to justify a peel.`,
  ];
  if (foldEquityPct !== null && raiseToBb !== null) {
    const raiseOpt = actions.find((a) => a.id === "raise");
    strategyBullets.push(
      `Semi-bluff EV: with ${foldEquityPct}% fold equity, raising to ${raiseToBb} bb nets ${raiseOpt ? (raiseOpt.evBb >= 0 ? `+${raiseOpt.evBb}` : raiseOpt.evBb) : 0} bb.`,
    );
  }

  return {
    id: `odds-${templateNameSafe(chosen.title)}-${chosen.street}`,
    title: chosen.title,
    conceptTag: chosen.conceptTag,
    street: chosen.street,
    heroCards: chosen.hero,
    villainCards: chosen.villain,
    board: chosen.board,
    potBeforeBetBb,
    villainBetBb,
    currentPotBb,
    toCallBb,
    raiseToBb,
    foldEquityPct,
    calcPrompts,
    actions,
    bestActionId,
    cleanOuts: eqResult.outs,
    cleanOutsCount,
    ruleOf24Pct,
    ruleOf24RefinedPct,
    exactEquityPct,
    requiredEquityPct,
    potOddsRatioStr,
    callEvBb,
    impliedOddsNeededBb,
    heroHandLabel,
    villainHandLabel,
    drawNote: chosen.drawNote,
    strategyBullets,
  };
}

function templateNameSafe(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24);
}

// ============================================================================
// Postflop Strategy & Decisions Mode (GTO / MDF / Blockers / Sizing)
// ============================================================================

export type PostflopScenarioType =
  | "river_bluff_catch"
  | "river_sizing"
  | "turn_semibluff"
  | "flop_cbet";

export interface PostflopActionOption {
  id: string;
  label: string;
  evBb: number;
}

export interface PostflopGtoMetrics {
  heroEquityPct: number;
  requiredEquityPct: number | null;
  mdfPct: number | null;
  bluffBePct: number | null;
  valueCombos: number | null;
  bluffCombos: number | null;
  blockedByHero: number;
}

export interface PostflopSpot {
  id: string;
  scenarioType: PostflopScenarioType;
  title: string;
  conceptTag: string;
  street: "flop" | "turn" | "river";
  heroPos: string;
  villainPos: string;
  archetype: VillainArchetype;
  heroCards: [PokerCard, PokerCard];
  board: PokerCard[];
  boardTags: string[];
  potBeforeActionBb: number;
  villainBetBb: number;
  situationText: string;
  rangeNote: string;
  actions: PostflopActionOption[];
  bestActionId: string;
  metrics: PostflopGtoMetrics;
  strategyBullets: string[];
}

function buildRangeCombosFromNotations(
  notations: readonly string[],
  deadIds: ReadonlySet<number>,
): Array<[PokerCard, PokerCard]> {
  const combos: Array<[PokerCard, PokerCard]> = [];
  for (const n of notations) {
    for (const pair of expandNotationCombos(n, deadIds)) {
      combos.push(pair);
    }
  }
  return combos;
}

function buildRiverBluffCatchSpot(
  difficulty: PokerDifficultyKey,
  rng: Rng,
): PostflopSpot {
  const suits = shuffleArray([0, 1, 2, 3], rng);
  const sMain = suits[0];
  const s1 = suits[1];
  const s2 = suits[2];
  const s3 = suits[3];

  const archPool: VillainArchetype[] =
    difficulty === "easy" ? ["nit", "lag"] : ["tag", "nit", "lag"];
  const archetype = archPool[Math.floor(rng() * archPool.length)];

  // Two distinct bluff-catching boards: A-K-8-4-2 rainbow or Q-J-6-3-2 two-tone busted flush draw
  const variant = Math.floor(rng() * 2);
  let hero: [PokerCard, PokerCard];
  let board: PokerCard[];
  let valueNotations: string[];
  let bluffNotations: string[];

  if (variant === 0) {
    // Hero holds K-T (second pair) or A-9 (weak top pair) blocking value or bluffs
    const holdBlocker = rng() < 0.5;
    hero = holdBlocker
      ? [makeCard(13, s1), makeCard(10, sMain)] // blocks AK/KK/KQ value slightly, good bluff-catcher
      : [makeCard(12, sMain), makeCard(11, sMain)]; // QJs busted flush/straight draw? Actually let's give Top Pair weak kicker vs missed draw
    if (!holdBlocker) {
      hero = [makeCard(14, s1), makeCard(9, s2)];
    }
    board = [
      makeCard(14, sMain),
      makeCard(13, s2),
      makeCard(8, s3),
      makeCard(4, sMain),
      makeCard(2, s1),
    ];
    valueNotations = ["AK", "AA", "KK", "88"];
    bluffNotations =
      archetype === "lag"
        ? ["QJs", "QTs", "JTs", "97s", "76s", "65s", "T9o", "J9s", "Q9s", "75s", "53s"]
        : archetype === "nit"
          ? ["QJs", "JTs"]
          : ["QJs", "QTs", "JTs", "97s", "76s", "65s"];
  } else {
    hero = [makeCard(12, s1), makeCard(10, sMain)]; // Top pair holding spade/main-suit blocker
    board = [
      makeCard(12, s2),
      makeCard(11, sMain),
      makeCard(6, sMain),
      makeCard(3, s3),
      makeCard(2, s1),
    ];
    valueNotations = ["QQ", "JJ", "66", "QJ", "KQ"];
    bluffNotations =
      archetype === "lag"
        ? ["ATs", "A9s", "KTs", "K9s", "T9s", "98s", "T8s", "97s", "87s", "54s"]
        : archetype === "nit"
          ? ["T9s", "98s"]
          : ["ATs", "KTs", "T9s", "98s", "T8s", "87s"];
  }

  const boardIds = new Set<number>(board.map((c) => c.id));
  const valueCombosRaw = buildRangeCombosFromNotations(valueNotations, boardIds);
  const bluffCombosRaw = buildRangeCombosFromNotations(bluffNotations, boardIds);
  const combined = [...valueCombosRaw, ...bluffCombosRaw];

  const rangeEval = evaluateHeroVsRange(hero, combined, board, createSeededRng(101));
  const valEval = evaluateHeroVsRange(hero, valueCombosRaw, board, createSeededRng(102));
  const bluffEval = evaluateHeroVsRange(hero, bluffCombosRaw, board, createSeededRng(103));

  const potBeforeBetBb = 30;
  const betMults = [0.5, 0.75, 1.0, 1.33];
  const betMult = betMults[Math.floor(rng() * betMults.length)];
  const villainBetBb = round2(potBeforeBetBb * betMult);
  const currentPotBb = round2(potBeforeBetBb + villainBetBb);
  const reqEq = potOddsRequiredEquity(potBeforeBetBb, villainBetBb);
  const mdf = minimumDefenseFrequency(potBeforeBetBb, villainBetBb);
  const bluffBe = bluffBreakEvenFreq(potBeforeBetBb, villainBetBb);
  const callEv = round2(
    callExpectedValue(rangeEval.equity, currentPotBb, villainBetBb),
  );

  const actions: PostflopActionOption[] = [
    { id: "fold", label: "Fold", evBb: 0 },
    { id: "call", label: `Call ${villainBetBb} bb`, evBb: callEv },
  ];
  const bestActionId = callEv >= 0 ? "call" : "fold";

  const actualBluffShare =
    valEval.unblockedCount + bluffEval.unblockedCount > 0
      ? round2(
          (bluffEval.unblockedCount /
            (valEval.unblockedCount + bluffEval.unblockedCount)) *
            100,
        )
      : 0;
  const heroEqPct = round2(rangeEval.equity * 100);
  const reqEqPct = round2(reqEq * 100);

  return {
    id: `post-bc-${variant}-${archetype}`,
    scenarioType: "river_bluff_catch",
    title: "River Bluff-Catch",
    conceptTag: "MDF & Bluff-Catching",
    street: "river",
    heroPos: "BB",
    villainPos: "BTN",
    archetype,
    heroCards: hero,
    board,
    boardTags: analyzeDraws(hero, board).boardTexture.tags,
    potBeforeActionBb: potBeforeBetBb,
    villainBetBb,
    situationText: `Pot is ${potBeforeBetBb} bb. ${VILLAIN_ARCHETYPES[archetype].label} bets ${villainBetBb} bb (${Math.round(betMult * 100)}% pot) on the river.`,
    rangeNote: `Villain value (${valEval.unblockedCount} combos): ${valueNotations.join(", ")}. Bluffs (${bluffEval.unblockedCount} combos): ${bluffNotations.slice(0, 5).join(", ")}${bluffNotations.length > 5 ? "…" : ""}.`,
    actions,
    bestActionId,
    metrics: {
      heroEquityPct: heroEqPct,
      requiredEquityPct: reqEqPct,
      mdfPct: round2(mdf * 100),
      bluffBePct: round2(bluffBe * 100),
      valueCombos: valEval.unblockedCount,
      bluffCombos: bluffEval.unblockedCount,
      blockedByHero: rangeEval.blockedByHero,
    },
    strategyBullets: [
      `Required equity: ${reqEqPct}% (pot odds). Hero's exact equity vs unblocked range is ${heroEqPct}%.`,
      `MDF = ${round2(mdf * 100)}% — vs GTO sizing, Villain needs ${reqEqPct}% bluffs; actual range contains ${actualBluffShare}% bluffs (${bluffEval.unblockedCount}/${valEval.unblockedCount + bluffEval.unblockedCount}).`,
      `Card removal: your hand blocks ${rangeEval.blockedByHero} combos from Villain's river range.`,
    ],
  };
}

function buildRiverSizingSpot(
  difficulty: PokerDifficultyKey,
  rng: Rng,
): PostflopSpot {
  const suits = shuffleArray([0, 1, 2, 3], rng);
  const sMain = suits[0];
  const s1 = suits[1];
  const s2 = suits[2];
  const s3 = suits[3];

  const archPool: VillainArchetype[] =
    difficulty === "easy" ? ["station", "nit"] : ["tag", "station", "nit", "lag"];
  const archetype = archPool[Math.floor(rng() * archPool.length)];
  const roleRoll = rng();

  const potBb = 24;
  const halfPot = 12;
  const fullPot = 24;

  let hero: [PokerCard, PokerCard];
  let board: PokerCard[];
  let title: string;
  let conceptTag: string;
  let situationText: string;
  let rangeNote: string;
  let evCheck = 0;
  let evHalf = 0;
  let evFull = 0;
  let heroEquityPct = 50;
  let blockedByHero = 0;

  if (roleRoll < 0.45) {
    // Nutted value hand -> maximize value sizing based on archetype calling elasticity
    title = "River Value Sizing";
    conceptTag = "Value Bet Sizing";
    hero = [makeCard(14, sMain), makeCard(11, sMain)]; // Nut flush
    board = [
      makeCard(13, sMain),
      makeCard(9, sMain),
      makeCard(5, sMain),
      makeCard(8, s1),
      makeCard(2, s2),
    ];
    situationText = `Checked to you IP on the river with the Nut Flush (pot ${potBb} bb). Pick the highest-EV sizing vs ${VILLAIN_ARCHETYPES[archetype].label}.`;
    rangeNote = `Opponent tendency: ${VILLAIN_ARCHETYPES[archetype].summary}`;
    heroEquityPct = 98;
    blockedByHero = 2;

    const callHalf = archetype === "station" ? 0.72 : archetype === "nit" ? 0.34 : 0.55;
    const callFull = archetype === "station" ? 0.58 : archetype === "nit" ? 0.14 : 0.36;
    evCheck = round2(potBb * 0.96);
    evHalf = round2((1 - callHalf) * potBb + callHalf * (0.98 * (potBb + halfPot)));
    evFull = round2((1 - callFull) * potBb + callFull * (0.97 * (potBb + fullPot)));
  } else if (roleRoll < 0.75) {
    // Busted draw with nut blocker -> Polarized Bluff vs Check
    title = "River Bluff Opportunity";
    conceptTag = "Blockers & Bluffing";
    hero = [makeCard(14, sMain), makeCard(10, s1)]; // Missed straight/flush bluff holding Nut Flush blocker A of sMain!
    board = [
      makeCard(13, sMain),
      makeCard(9, sMain),
      makeCard(5, sMain),
      makeCard(8, s2),
      makeCard(2, s3),
    ];
    situationText = `You hold ${formatCardShort(hero[0])} (nut flush blocker) with Ace-high on a 3-flush river. Pot is ${potBb} bb, checked to you.`;
    rangeNote = `Villain folds more to larger sizing unless they are a Calling Station.`;
    heroEquityPct = 10;
    blockedByHero = 4;

    const foldHalf = archetype === "nit" ? 0.62 : archetype === "station" ? 0.18 : 0.42;
    const foldFull = archetype === "nit" ? 0.76 : archetype === "station" ? 0.25 : 0.58;
    evCheck = round2(potBb * 0.1);
    evHalf = round2(foldHalf * potBb + (1 - foldHalf) * (-halfPot));
    evFull = round2(foldFull * potBb + (1 - foldFull) * (-fullPot));
  } else {
    // Medium showdown value -> Check back beats thin betting into a tough/nit range
    title = "Thin Value vs Check Back";
    conceptTag = "Showdown Value";
    hero = [makeCard(10, s1), makeCard(10, s2)]; // Pocket tens on A-K-7-4-2
    board = [
      makeCard(14, sMain),
      makeCard(13, s3),
      makeCard(7, s1),
      makeCard(4, s2),
      makeCard(2, sMain),
    ];
    situationText = `Checked to you IP on the river with Pocket Tens (pot ${potBb} bb). You beat busted draws but lose to any Ax/Kx.`;
    rangeNote = `Opponent tendency: ${VILLAIN_ARCHETYPES[archetype].summary}`;
    heroEquityPct = 52;
    blockedByHero = 0;

    evCheck = round2(potBb * 0.54);
    evHalf =
      archetype === "station"
        ? round2(0.35 * potBb + 0.65 * (0.48 * (potBb + halfPot) - 0.52 * halfPot))
        : round2(0.45 * potBb + 0.55 * (0.28 * (potBb + halfPot) - 0.72 * halfPot));
    evFull = round2(0.55 * potBb + 0.45 * (0.18 * (potBb + fullPot) - 0.82 * fullPot));
  }

  const actions: PostflopActionOption[] = [
    { id: "check", label: "Check Back", evBb: evCheck },
    { id: "bet_50", label: `Bet ${halfPot} bb (50%)`, evBb: evHalf },
    { id: "bet_100", label: `Bet ${fullPot} bb (100%)`, evBb: evFull },
  ];
  let bestActionId = actions[0].id;
  let bestEv = actions[0].evBb;
  for (const a of actions) {
    if (a.evBb > bestEv) {
      bestEv = a.evBb;
      bestActionId = a.id;
    }
  }

  return {
    id: `post-rs-${archetype}-${hero[0].rank}`,
    scenarioType: "river_sizing",
    title,
    conceptTag,
    street: "river",
    heroPos: "BTN",
    villainPos: "BB",
    archetype,
    heroCards: hero,
    board,
    boardTags: analyzeDraws(hero, board).boardTexture.tags,
    potBeforeActionBb: potBb,
    villainBetBb: 0,
    situationText,
    rangeNote,
    actions,
    bestActionId,
    metrics: {
      heroEquityPct,
      requiredEquityPct: null,
      mdfPct: round2(minimumDefenseFrequency(potBb, fullPot) * 100),
      bluffBePct: round2(bluffBreakEvenFreq(potBb, fullPot) * 100),
      valueCombos: null,
      bluffCombos: null,
      blockedByHero,
    },
    strategyBullets: [
      `Exploitative anchor: vs ${VILLAIN_ARCHETYPES[archetype].label}, match bet sizing directly to Villain's calling/folding elasticity.`,
      `Full-pot bluff needs ${(bluffBreakEvenFreq(potBb, fullPot) * 100).toFixed(0)}% folds to break even; half-pot bluff only needs ${(bluffBreakEvenFreq(potBb, halfPot) * 100).toFixed(0)}%.`,
      `Notice Check Back EV (${evCheck} bb) acts as your baseline — only bet when it clears your showdown value!`,
    ],
  };
}

function buildTurnSemiBluffSpot(rng: Rng): PostflopSpot {
  const suits = shuffleArray([0, 1, 2, 3], rng);
  const sMain = suits[0];
  const s1 = suits[1];
  const s2 = suits[2];

  const hero: [PokerCard, PokerCard] = [
    makeCard(11, sMain),
    makeCard(10, sMain),
  ];
  const board: PokerCard[] = [
    makeCard(13, sMain),
    makeCard(9, sMain),
    makeCard(4, s1),
    makeCard(2, s2),
  ];
  const potBb = 18;
  const betBb = 12; // 67% pot
  const foldChoices = [22, 38, 52];
  const foldPct = foldChoices[Math.floor(rng() * foldChoices.length)];
  const fe = foldPct / 100;

  // Against a realistic calling range (AK, KQ, KJ, 99, 44)
  const boardIds = new Set(board.map((c) => c.id));
  const callingCombos = buildRangeCombosFromNotations(
    ["AK", "KQ", "KJ", "K9s", "99"],
    boardIds,
  );
  const res = evaluateHeroVsRange(hero, callingCombos, board, createSeededRng(77));
  const eqWhenCalled = res.equity;

  const evCheck = round2(potBb * 0.28); // free river realizes draw equity without bloating pot
  const evBet = round2(betExpectedValue(fe, eqWhenCalled, potBb, betBb));

  const actions: PostflopActionOption[] = [
    { id: "check", label: "Check Behind", evBb: evCheck },
    { id: "bet_67", label: `Semi-Bluff ${betBb} bb (67%)`, evBb: evBet },
  ];
  const bestActionId = evBet >= evCheck ? "bet_67" : "check";
  const bluffBe = round2(bluffBreakEvenFreq(potBb, betBb) * 100);

  return {
    id: `post-tsb-${foldPct}`,
    scenarioType: "turn_semibluff",
    title: "Turn Semi-Bluff",
    conceptTag: "Fold Equity & Semi-Bluffs",
    street: "turn",
    heroPos: "BTN",
    villainPos: "BB",
    archetype: foldPct >= 50 ? "nit" : foldPct <= 25 ? "station" : "tag",
    heroCards: hero,
    board,
    boardTags: analyzeDraws(hero, board).boardTexture.tags,
    potBeforeActionBb: potBb,
    villainBetBb: 0,
    situationText: `Turn pot ${potBb} bb. BB checks. You hold Flush Draw + Gutshot. Estimate: BB folds ${foldPct}% of the time to a 12 bb (67% pot) bet.`,
    rangeNote: `When called, Hero has ${round2(eqWhenCalled * 100)}% equity vs BB's continuing range (AK, KQ, KJ, K9s, 99).`,
    actions,
    bestActionId,
    metrics: {
      heroEquityPct: round2(eqWhenCalled * 100),
      requiredEquityPct: null,
      mdfPct: round2(minimumDefenseFrequency(potBb, betBb) * 100),
      bluffBePct: bluffBe,
      valueCombos: res.losesCombos,
      bluffCombos: null,
      blockedByHero: res.blockedByHero,
    },
    strategyBullets: [
      `Pure-bluff break-even for a 67% pot bet is ${bluffBe}% folds — your ${round2(eqWhenCalled * 100)}% backup equity reduces the folds needed.`,
      `EV(Semi-Bluff) = ${foldPct}% × ${potBb} + ${100 - foldPct}% × (${round2(eqWhenCalled * 100)}% × ${potBb + 2 * betBb} − ${betBb}) = ${evBet} bb.`,
      `Compare against Check Behind (${evCheck} bb) — take free cards when Villain never folds.`,
    ],
  };
}

function buildFlopCbetSpot(rng: Rng): PostflopSpot {
  const suits = shuffleArray([0, 1, 2, 3], rng);
  const sMain = suits[0];
  const s1 = suits[1];
  const s2 = suits[2];

  const isDry = rng() < 0.5;
  const potBb = 10;

  if (isDry) {
    // Dry high rainbow board: BTN PFR strongly favors small high-frequency range c-bet (33%)
    const hero: [PokerCard, PokerCard] = [
      makeCard(13, sMain),
      makeCard(10, s1),
    ];
    const board: PokerCard[] = [
      makeCard(14, s2),
      makeCard(7, s1),
      makeCard(2, sMain),
    ];
    return {
      id: "post-cbet-dry",
      scenarioType: "flop_cbet",
      title: "Flop C-Bet (Dry High)",
      conceptTag: "C-Bet Sizing Strategy",
      street: "flop",
      heroPos: "BTN",
      villainPos: "BB",
      archetype: "tag",
      heroCards: hero,
      board,
      boardTags: analyzeDraws(hero, board).boardTexture.tags,
      potBeforeActionBb: potBb,
      villainBetBb: 0,
      situationText: `You opened BTN and BB defended. Flop comes A-7-2 rainbow (pot ${potBb} bb), checked to you. Pick the best c-bet plan.`,
      rangeNote: `As the preflop raiser, you hold AA, AK, AQ, AJ far more often than BB — huge nut & range advantage.`,
      actions: [
        { id: "check", label: "Check Back", evBb: 3.1 },
        { id: "bet_33", label: "Bet 3.3 bb (33% pot)", evBb: 4.4 },
        { id: "bet_75", label: "Bet 7.5 bb (75% pot)", evBb: 3.6 },
      ],
      bestActionId: "bet_33",
      metrics: {
        heroEquityPct: 62,
        requiredEquityPct: null,
        mdfPct: round2(minimumDefenseFrequency(potBb, 3.3) * 100),
        bluffBePct: round2(bluffBreakEvenFreq(potBb, 3.3) * 100),
        valueCombos: null,
        bluffCombos: null,
        blockedByHero: 0,
      },
      strategyBullets: [
        `On dry Ace-high boards you hold a massive range advantage — small 33% pot c-bets deny equity cheaply across your entire range.`,
        `Large 75% bets unnecessarily fold out BB's dominated air while isolating yourself against Ax/sets.`,
        `Save large sizes for polarized wet boards where draws need to be charged.`,
      ],
    };
  }

  // Wet connected middle board: BB hits two-pairs/straights/combos harder -> check high freq with marginal showdown
  const hero: [PokerCard, PokerCard] = [
    makeCard(14, sMain),
    makeCard(12, s1),
  ];
  const board: PokerCard[] = [
    makeCard(9, sMain),
    makeCard(8, sMain),
    makeCard(6, s2),
  ];
  return {
    id: "post-cbet-wet",
    scenarioType: "flop_cbet",
    title: "Flop C-Bet (Wet Connected)",
    conceptTag: "C-Bet Sizing Strategy",
    street: "flop",
    heroPos: "BTN",
    villainPos: "BB",
    archetype: "tag",
    heroCards: hero,
    board,
    boardTags: analyzeDraws(hero, board).boardTexture.tags,
    potBeforeActionBb: potBb,
    villainBetBb: 0,
    situationText: `You opened BTN and BB defended. Flop comes 9-8-6 two-tone (pot ${potBb} bb), checked to you. You hold AQo with no pair or draw.`,
    rangeNote: `BB's calling range smashes 9-8-6 (sets, two pairs, T7/75 straights, combo draws).`,
    actions: [
      { id: "check", label: "Check Back", evBb: 3.4 },
      { id: "bet_33", label: "Bet 3.3 bb (33% pot)", evBb: 2.3 },
      { id: "bet_75", label: "Bet 7.5 bb (75% pot)", evBb: 1.9 },
    ],
    bestActionId: "check",
    metrics: {
      heroEquityPct: 39,
      requiredEquityPct: null,
      mdfPct: round2(minimumDefenseFrequency(potBb, 7.5) * 100),
      bluffBePct: round2(bluffBreakEvenFreq(potBb, 7.5) * 100),
      valueCombos: null,
      bluffCombos: null,
      blockedByHero: 0,
    },
    strategyBullets: [
      `On wet, low-middle connected boards BB closes the nut advantage gap — c-bet far less frequently and polarize.`,
      `AQo without a flush draw or pair has decent Ace/Queen overcard equity and benefits enormously from realizing it for free.`,
      `Range-betting small gets hammered by BB check-raises.`,
    ],
  };
}

export function generatePostflopSpot(
  difficulty: PokerDifficultyKey,
  rng: Rng,
): PostflopSpot {
  const roll = rng();
  if (difficulty === "easy") {
    if (roll < 0.45) return buildRiverBluffCatchSpot(difficulty, rng);
    if (roll < 0.75) return buildFlopCbetSpot(rng);
    return buildRiverSizingSpot(difficulty, rng);
  }
  if (roll < 0.35) return buildRiverBluffCatchSpot(difficulty, rng);
  if (roll < 0.65) return buildRiverSizingSpot(difficulty, rng);
  if (roll < 0.85) return buildTurnSemiBluffSpot(rng);
  return buildFlopCbetSpot(rng);
}

/** Convenience helper returning a fresh card draw if ever needed elsewhere. */
export function dealRandomBoardCards(
  deadCards: readonly PokerCard[],
  count: number,
  rng: Rng,
): PokerCard[] {
  return dealFromRemaining(remainingDeck(deadCards), count, rng);
}
