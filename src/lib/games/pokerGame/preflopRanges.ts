import {
  expandNotationCombos,
  formatHandNotation,
  RANKS_HIGH_TO_LOW,
  type PokerCard,
  type Rng,
} from "./cards";
import type { PokerDifficultyKey } from "./session";

export type Position = "UTG" | "HJ" | "CO" | "BTN" | "SB" | "BB";
export type PreflopAction = "fold" | "call" | "raise";
export type RangeCellAction = "raise" | "call" | "mix" | "fold";

export const SIX_MAX_POSITIONS: readonly Position[] = [
  "UTG",
  "HJ",
  "CO",
  "BTN",
  "SB",
  "BB",
] as const;

export interface RangeCell {
  notation: string;
  action: RangeCellAction;
  suitedness: "pair" | "suited" | "offsuit";
}

export interface PreflopSpotSpec {
  id: string;
  label: string;
  scenario: "rfi" | "vs_open" | "vs_3bet";
  heroPos: Position;
  villainPos: Position | null;
  villainActionLabel: string;
  potBeforeHeroBb: number;
  toCallBb: number;
  raiseToBb: number;
  raiseLabel: string;
  callLabel?: string;
  allowCall: boolean;
  raiseSpec: string;
  callSpec: string;
  mixSpec: string;
  easyExamples: string[];
  difficultyTier: 1 | 2 | 3;
}

export interface PreflopActionOption {
  action: PreflopAction;
  label: string;
  evBb: number;
}

export interface PreflopSpot {
  spotId: string;
  spotLabel: string;
  scenario: "rfi" | "vs_open" | "vs_3bet";
  heroCards: [PokerCard, PokerCard];
  notation: string;
  heroPos: Position;
  villainPos: Position | null;
  villainActionLabel: string;
  stackDepthBb: number;
  potBb: number;
  toCallBb: number;
  options: PreflopActionOption[];
  bestAction: PreflopAction;
  acceptableActions: PreflopAction[];
  cellAction: RangeCellAction;
  mixNote: string | null;
  matrix: RangeCell[][];
  strategyBullets: string[];
}

const RANK_INDEX = new Map<string, number>(
  RANKS_HIGH_TO_LOW.map((r, i) => [r, i]),
);

function parseSingleRangeToken(token: string): string[] {
  const clean = token.trim();
  if (!clean) return [];

  // Dash range e.g. AA-77, AKs-ATs, KQo-KJo
  if (clean.includes("-")) {
    const [startRaw, endRaw] = clean.split("-");
    if (!startRaw || !endRaw) return [];
    const s = startRaw.trim();
    const e = endRaw.trim();

    // Pair range AA-77
    if (s.length === 2 && e.length === 2 && s[0] === s[1] && e[0] === e[1]) {
      const i1 = RANK_INDEX.get(s[0]);
      const i2 = RANK_INDEX.get(e[0]);
      if (i1 === undefined || i2 === undefined) return [];
      const lo = Math.min(i1, i2);
      const hi = Math.max(i1, i2);
      const out: string[] = [];
      for (let i = lo; i <= hi; i += 1) {
        out.push(`${RANKS_HIGH_TO_LOW[i]}${RANKS_HIGH_TO_LOW[i]}`);
      }
      return out;
    }

    // Suited/offsuit connector or fixed-high-card range e.g. AKs-ATs, QJs-98s
    if (s.length === 3 && e.length === 3 && s[2] === e[2]) {
      const suf = s[2];
      const sh = RANK_INDEX.get(s[0]);
      const sl = RANK_INDEX.get(s[1]);
      const eh = RANK_INDEX.get(e[0]);
      const el = RANK_INDEX.get(e[1]);
      if (
        sh === undefined ||
        sl === undefined ||
        eh === undefined ||
        el === undefined
      ) {
        return [];
      }
      if (sh === eh) {
        const lo = Math.min(sl, el);
        const hi = Math.max(sl, el);
        const out: string[] = [];
        for (let l = lo; l <= hi; l += 1) {
          out.push(`${RANKS_HIGH_TO_LOW[sh]}${RANKS_HIGH_TO_LOW[l]}${suf}`);
        }
        return out;
      }
      if (sl - sh === el - eh) {
        const gap = sl - sh;
        const lo = Math.min(sh, eh);
        const hi = Math.max(sh, eh);
        const out: string[] = [];
        for (let h = lo; h <= hi; h += 1) {
          out.push(`${RANKS_HIGH_TO_LOW[h]}${RANKS_HIGH_TO_LOW[h + gap]}${suf}`);
        }
        return out;
      }
    }
    return [];
  }

  // Plus shorthand e.g. 88+, ATs+, AJo+
  if (clean.endsWith("+")) {
    const base = clean.slice(0, -1);
    if (base.length === 2 && base[0] === base[1]) {
      const idx = RANK_INDEX.get(base[0]);
      if (idx === undefined) return [];
      const out: string[] = [];
      for (let i = 0; i <= idx; i += 1) {
        out.push(`${RANKS_HIGH_TO_LOW[i]}${RANKS_HIGH_TO_LOW[i]}`);
      }
      return out;
    }
    if (base.length === 3) {
      const h = RANK_INDEX.get(base[0]);
      const l = RANK_INDEX.get(base[1]);
      const suf = base[2];
      if (h === undefined || l === undefined) return [];
      const out: string[] = [];
      for (let i = h + 1; i <= l; i += 1) {
        out.push(`${RANKS_HIGH_TO_LOW[h]}${RANKS_HIGH_TO_LOW[i]}${suf}`);
      }
      return out;
    }
  }

  return [clean];
}

export function parseRangeTokens(spec: string): Set<string> {
  const result = new Set<string>();
  for (const part of spec.split(/[\s,]+/)) {
    for (const n of parseSingleRangeToken(part)) {
      if (n.length === 2 || n.length === 3) {
        result.add(n);
      }
    }
  }
  return result;
}

export const ALL_CANONICAL_NOTATIONS: readonly string[] = (() => {
  const list: string[] = [];
  for (let r = 0; r < 13; r += 1) {
    for (let c = 0; c < 13; c += 1) {
      if (r === c) {
        list.push(`${RANKS_HIGH_TO_LOW[r]}${RANKS_HIGH_TO_LOW[c]}`);
      } else if (r < c) {
        list.push(`${RANKS_HIGH_TO_LOW[r]}${RANKS_HIGH_TO_LOW[c]}s`);
      } else {
        list.push(`${RANKS_HIGH_TO_LOW[c]}${RANKS_HIGH_TO_LOW[r]}o`);
      }
    }
  }
  return list;
})();

/**
 * 6-Max 100bb Cash Game GTO/TAG Reference Ranges.
 * Approximate RFI widths: UTG ~16%, HJ ~21%, CO ~28%, BTN ~45%, SB ~42%.
 */
export const PREFLOP_SPOTS: readonly PreflopSpotSpec[] = [
  {
    id: "rfi_utg",
    label: "UTG Open (RFI)",
    scenario: "rfi",
    heroPos: "UTG",
    villainPos: null,
    villainActionLabel: "Folded to you in UTG (first to act)",
    potBeforeHeroBb: 1.5,
    toCallBb: 0,
    raiseToBb: 2.5,
    raiseLabel: "Open Raise 2.5 bb",
    allowCall: false,
    raiseSpec:
      "77+, ATs+, A5s, A4s, KTs+, QTs+, JTs, T9s, 98s, AJo+, KQo",
    callSpec: "",
    mixSpec: "66, A9s, A3s, K9s, 87s, 76s, ATo, KJo",
    easyExamples: ["AA", "KQs", "A5s", "JTs", "K9o", "Q8o", "84s", "A7o", "77", "96s"],
    difficultyTier: 1,
  },
  {
    id: "rfi_hj",
    label: "HJ Open (RFI)",
    scenario: "rfi",
    heroPos: "HJ",
    villainPos: null,
    villainActionLabel: "UTG folded to you in Hijack",
    potBeforeHeroBb: 1.5,
    toCallBb: 0,
    raiseToBb: 2.5,
    raiseLabel: "Open Raise 2.5 bb",
    allowCall: false,
    raiseSpec:
      "66+, A8s+, A5s-A2s, K9s+, Q9s+, J9s+, T9s, 98s, 87s, AJo+, ATo, KQo, KJo",
    callSpec: "",
    mixSpec: "55, A7s, A6s, K8s, Q8s, T8s, 76s, 65s, QJo",
    easyExamples: ["55", "A8s", "K9s", "ATo", "KJo", "Q9o", "J8o", "87s", "A6o", "95s"],
    difficultyTier: 2,
  },
  {
    id: "rfi_co",
    label: "CO Open (RFI)",
    scenario: "rfi",
    heroPos: "CO",
    villainPos: null,
    villainActionLabel: "UTG & HJ folded to you in Cutoff",
    potBeforeHeroBb: 1.5,
    toCallBb: 0,
    raiseToBb: 2.5,
    raiseLabel: "Open Raise 2.5 bb",
    allowCall: false,
    raiseSpec:
      "55+, A5s+, A4s-A2s, K8s+, Q9s+, J9s+, T8s+, 97s+, 87s, 76s, 65s, ATo+, KJo+, QJo",
    callSpec: "",
    mixSpec: "44, 33, K7s, K6s, Q8s, J8s, 54s, A9o, KTo, QTo, JTo",
    easyExamples: ["A2s", "K8s", "T8s", "65s", "ATo", "KTo", "J7o", "Q5o", "83s", "55"],
    difficultyTier: 1,
  },
  {
    id: "rfi_btn",
    label: "BTN Open (RFI)",
    scenario: "rfi",
    heroPos: "BTN",
    villainPos: null,
    villainActionLabel: "Folded to you on the Button",
    potBeforeHeroBb: 1.5,
    toCallBb: 0,
    raiseToBb: 2.5,
    raiseLabel: "Open Raise 2.5 bb",
    allowCall: false,
    raiseSpec:
      "22+, A2s+, K4s+, Q6s+, J7s+, T7s+, 97s+, 86s+, 75s+, 64s+, 54s, A7o+, K9o+, Q9o+, J9o+, T9o, 98o",
    callSpec: "",
    mixSpec: "K3s, K2s, Q5s, J6s, 53s, 43s, A6o-A4o, K8o, Q8o, J8o, T8o",
    easyExamples: ["22", "K5s", "Q7s", "A8o", "K9o", "T9o", "J4o", "93s", "84o", "64s"],
    difficultyTier: 1,
  },
  {
    id: "rfi_sb",
    label: "SB Open (RFI)",
    scenario: "rfi",
    heroPos: "SB",
    villainPos: null,
    villainActionLabel: "Folded to you in Small Blind vs BB",
    potBeforeHeroBb: 1.5,
    toCallBb: 0.5,
    raiseToBb: 3.0,
    raiseLabel: "Open Raise 3 bb",
    allowCall: false,
    raiseSpec:
      "33+, A2s+, K5s+, Q6s+, J7s+, T7s+, 96s+, 86s+, 75s+, 64s+, 54s, A7o+, K9o+, QTo+, JTo",
    callSpec: "",
    mixSpec: "22, K4s-K2s, Q5s, J6s, 53s, A6o-A2o, K8o, Q9o, J9o, T9o",
    easyExamples: ["A2s", "K6s", "Q6s", "96s", "K9o", "QTo", "85o", "J5o", "73s", "33"],
    difficultyTier: 2,
  },
  {
    id: "co_vs_utg",
    label: "CO vs UTG Open (2.5 bb)",
    scenario: "vs_open",
    heroPos: "CO",
    villainPos: "UTG",
    villainActionLabel: "UTG opened to 2.5 bb — action on you in CO",
    potBeforeHeroBb: 4.0,
    toCallBb: 2.5,
    raiseToBb: 8.5,
    raiseLabel: "3-Bet to 8.5 bb",
    callLabel: "Call 2.5 bb",
    allowCall: true,
    raiseSpec: "QQ+, AKs, AQs, A5s, AKo",
    callSpec: "JJ-77, AJs, ATs, KQs, KJs, QJs, JTs",
    mixSpec: "66, KTs, T9s, 98s, AQo, A4s",
    easyExamples: ["QQ", "AKs", "A5s", "JJ", "KQs", "JTs", "AJo", "KTo", "Q8s", "97s"],
    difficultyTier: 2,
  },
  {
    id: "btn_vs_co",
    label: "BTN vs CO Open (2.5 bb)",
    scenario: "vs_open",
    heroPos: "BTN",
    villainPos: "CO",
    villainActionLabel: "CO opened to 2.5 bb — action on you on BTN",
    potBeforeHeroBb: 4.0,
    toCallBb: 2.5,
    raiseToBb: 8.0,
    raiseLabel: "3-Bet to 8 bb",
    callLabel: "Call 2.5 bb",
    allowCall: true,
    raiseSpec: "QQ+, AKs-AJs, A5s, A4s, KQs, AKo, AQo",
    callSpec: "JJ-66, ATs, A9s, KJs, KTs, QJs, QTs, JTs, T9s, 98s, 87s, KQo",
    mixSpec: "55, A8s, A3s, K9s, Q9s, J9s, 76s, AJo, KJo",
    easyExamples: ["AA", "A5s", "KQs", "88", "JTs", "98s", "KQo", "Q8o", "J7s", "A6o"],
    difficultyTier: 1,
  },
  {
    id: "sb_vs_btn",
    label: "SB vs BTN Open (2.5 bb)",
    scenario: "vs_open",
    heroPos: "SB",
    villainPos: "BTN",
    villainActionLabel: "BTN opened to 2.5 bb — action on you in SB (3-bet or fold)",
    potBeforeHeroBb: 4.0,
    toCallBb: 2.0,
    raiseToBb: 11.0,
    raiseLabel: "3-Bet to 11 bb",
    allowCall: false,
    raiseSpec:
      "77+, A9s+, A5s-A2s, K9s+, Q9s+, J9s+, T9s, 98s, AJo+, KQo, KJo",
    callSpec: "",
    mixSpec: "66, A8s, K8s, 87s, 76s, ATo, QJo",
    easyExamples: ["77", "A5s", "K9s", "QJs", "AJo", "KJo", "Q8o", "K7o", "96s", "J6s"],
    difficultyTier: 3,
  },
  {
    id: "bb_vs_utg",
    label: "BB vs UTG Open (2.5 bb)",
    scenario: "vs_open",
    heroPos: "BB",
    villainPos: "UTG",
    villainActionLabel: "UTG opened to 2.5 bb — folded to you in BB",
    potBeforeHeroBb: 4.0,
    toCallBb: 1.5,
    raiseToBb: 11.0,
    raiseLabel: "3-Bet to 11 bb",
    callLabel: "Call 1.5 bb",
    allowCall: true,
    raiseSpec: "QQ+, AKs, A5s, A4s, AKo",
    callSpec:
      "JJ-22, AQs-A2s, KQs-K7s, QJs-Q8s, JTs-J8s, T9s, T8s, 98s, 87s, 76s, 65s, 54s, AQo, AJo, KQo",
    mixSpec: "K6s, K5s, 97s, 86s, ATo, KJo",
    easyExamples: ["KK", "A5s", "22", "76s", "K8s", "AJo", "K9o", "Q6o", "83s", "J4o"],
    difficultyTier: 2,
  },
  {
    id: "bb_vs_btn",
    label: "BB vs BTN Open (2.5 bb)",
    scenario: "vs_open",
    heroPos: "BB",
    villainPos: "BTN",
    villainActionLabel: "BTN opened to 2.5 bb — you get 2.67:1 pot odds in BB",
    potBeforeHeroBb: 4.0,
    toCallBb: 1.5,
    raiseToBb: 10.5,
    raiseLabel: "3-Bet to 10.5 bb",
    callLabel: "Call 1.5 bb",
    allowCall: true,
    raiseSpec: "JJ+, AKs-ATs, A5s-A3s, KQs, KJs, QJs, AKo, AQo, AJo",
    callSpec:
      "TT-22, A9s-A2s, KTs-K2s, QTs-Q4s, JTs-J6s, T9s-T6s, 98s-96s, 87s-85s, 76s-74s, 65s-64s, 54s, 53s, ATo-A6o, KQo-K9o, QJo-Q9o, JTo-J9o, T9o, 98o",
    mixSpec: "Q3s, J5s, 43s, A5o, K8o, 87o",
    easyExamples: ["QQ", "A4s", "K2s", "74s", "J9o", "T9o", "K7o", "93o", "82s", "J3o"],
    difficultyTier: 1,
  },
  {
    id: "utg_vs_btn_3bet",
    label: "UTG vs BTN 3-Bet (8 bb)",
    scenario: "vs_3bet",
    heroPos: "UTG",
    villainPos: "BTN",
    villainActionLabel: "You opened UTG 2.5 bb; BTN 3-bet to 8 bb",
    potBeforeHeroBb: 12.0,
    toCallBb: 5.5,
    raiseToBb: 22.0,
    raiseLabel: "4-Bet to 22 bb",
    callLabel: "Call 5.5 bb",
    allowCall: true,
    raiseSpec: "AA, KK, AKs, A5s, AKo",
    callSpec: "QQ-88, AQs, AJs, ATs, KQs, KJs, QJs, JTs",
    mixSpec: "77, A4s, T9s, 98s, AQo",
    easyExamples: ["AA", "A5s", "QQ", "99", "KQs", "JTs", "AJo", "KQo", "KTs", "A4s"],
    difficultyTier: 3,
  },
  {
    id: "co_vs_btn_3bet",
    label: "CO vs BTN 3-Bet (8 bb)",
    scenario: "vs_3bet",
    heroPos: "CO",
    villainPos: "BTN",
    villainActionLabel: "You opened CO 2.5 bb; BTN 3-bet to 8 bb",
    potBeforeHeroBb: 12.0,
    toCallBb: 5.5,
    raiseToBb: 22.0,
    raiseLabel: "4-Bet to 22 bb",
    callLabel: "Call 5.5 bb",
    allowCall: true,
    raiseSpec: "QQ+, AKs, AQs, A5s, A4s, AKo",
    callSpec: "JJ-77, AJs, ATs, KQs, KJs, KTs, QJs, QTs, JTs, T9s, 98s",
    mixSpec: "66, 87s, 76s, AQo, KQo",
    easyExamples: ["KK", "A4s", "JJ", "T9s", "98s", "AJs", "ATo", "KJo", "QJo", "Q9s"],
    difficultyTier: 3,
  },
  {
    id: "btn_vs_bb_3bet",
    label: "BTN vs BB 3-Bet (10.5 bb)",
    scenario: "vs_3bet",
    heroPos: "BTN",
    villainPos: "BB",
    villainActionLabel: "You opened BTN 2.5 bb; BB 3-bet to 10.5 bb (you are IP)",
    potBeforeHeroBb: 13.5,
    toCallBb: 8.0,
    raiseToBb: 24.0,
    raiseLabel: "4-Bet to 24 bb",
    callLabel: "Call 8 bb",
    allowCall: true,
    raiseSpec: "QQ+, AKs, A5s, A4s, AKo, KQo",
    callSpec:
      "JJ-55, AQs-A9s, KQs-K9s, QJs-Q9s, JTs, J9s, T9s, 98s, 87s, 76s, 65s, AQo, AJo",
    mixSpec: "44, A8s, A3s, 54s, KJo",
    easyExamples: ["AA", "A5s", "KQo", "66", "76s", "K9s", "AJo", "K9o", "Q8o", "J7s"],
    difficultyTier: 3,
  },
];

const SPOT_BY_ID = new Map<string, PreflopSpotSpec>(
  PREFLOP_SPOTS.map((s) => [s.id, s]),
);

const PARSED_RANGES = new Map<
  string,
  { raise: Set<string>; call: Set<string>; mix: Set<string> }
>();

function getParsedSets(spot: PreflopSpotSpec) {
  let cached = PARSED_RANGES.get(spot.id);
  if (!cached) {
    cached = {
      raise: parseRangeTokens(spot.raiseSpec),
      call: parseRangeTokens(spot.callSpec),
      mix: parseRangeTokens(spot.mixSpec),
    };
    PARSED_RANGES.set(spot.id, cached);
  }
  return cached;
}

export function classifyCellAction(
  spotId: string,
  notation: string,
): RangeCellAction {
  const spot = SPOT_BY_ID.get(spotId);
  if (!spot) return "fold";
  const sets = getParsedSets(spot);
  if (sets.raise.has(notation)) return "raise";
  if (sets.call.has(notation)) return "call";
  if (sets.mix.has(notation)) return "mix";
  return "fold";
}

export function getRangeMatrix(spotId: string): RangeCell[][] {
  const matrix: RangeCell[][] = [];
  for (let r = 0; r < 13; r += 1) {
    const row: RangeCell[] = [];
    for (let c = 0; c < 13; c += 1) {
      let notation: string;
      let suitedness: RangeCell["suitedness"];
      if (r === c) {
        notation = `${RANKS_HIGH_TO_LOW[r]}${RANKS_HIGH_TO_LOW[c]}`;
        suitedness = "pair";
      } else if (r < c) {
        notation = `${RANKS_HIGH_TO_LOW[r]}${RANKS_HIGH_TO_LOW[c]}s`;
        suitedness = "suited";
      } else {
        notation = `${RANKS_HIGH_TO_LOW[c]}${RANKS_HIGH_TO_LOW[r]}o`;
        suitedness = "offsuit";
      }
      row.push({
        notation,
        action: classifyCellAction(spotId, notation),
        suitedness,
      });
    }
    matrix.push(row);
  }
  return matrix;
}

export function countRangeCombos(spotId: string, action: RangeCellAction): number {
  const matrix = getRangeMatrix(spotId);
  let total = 0;
  for (const row of matrix) {
    for (const cell of row) {
      if (cell.action === action) {
        total += cell.suitedness === "pair" ? 6 : cell.suitedness === "suited" ? 4 : 12;
      }
    }
  }
  return total;
}

function buildStrategyBullets(
  spot: PreflopSpotSpec,
  notation: string,
  cellAction: RangeCellAction,
): string[] {
  const bullets: string[] = [];
  const isSuited = notation.endsWith("s");
  const isPair = notation.length === 2;
  const hasAce = notation.startsWith("A");
  const hasKing = notation.startsWith("K");

  if (spot.scenario === "rfi") {
    const posNotes: Record<Position, string> = {
      UTG: "UTG plays tight (~16% of hands) because 5 players still act behind you.",
      HJ: "HJ widens slightly (~21%) with lower pocket pairs and suited Aces/Kings.",
      CO: "CO opens ~28% to contest the blinds with only BTN behind.",
      BTN: "BTN plays ~45% — guaranteed position postflop maximizes equity realization.",
      SB: "SB opens ~42% vs BB using a larger 3 bb size to reduce BB's pot odds.",
      BB: "BB closes preflop action.",
    };
    bullets.push(posNotes[spot.heroPos]);
  } else if (spot.scenario === "vs_open") {
    if (spot.heroPos === "BB") {
      bullets.push(
        `Defending BB vs a 2.5 bb open only costs 1.5 bb into 4.0 bb (27% raw pot odds).`,
      );
    } else if (spot.heroPos === "SB") {
      bullets.push(
        "From SB you are OOP postflop with BB left to act — favor a polarized 3-bet-or-fold strategy.",
      );
    } else {
      bullets.push(
        `In position vs ${spot.villainPos}, strong broadways and pairs realize equity smoothly; mix high-card blockers into 3-bets.`,
      );
    }
  } else {
    bullets.push(
      `Facing a ${spot.villainPos} 3-bet narrows both ranges sharply — reserve 4-bets for premiums and Ace-wheel blockers (${notation.startsWith("A") && isSuited ? "this hand fits!" : "e.g. A5s/A4s"}).`,
    );
  }

  if (isSuited) {
    bullets.push(
      `${notation} is suited (+2–3% raw equity and flush playability), improving postflop equity realization.`,
    );
  } else if (isPair) {
    bullets.push(
      `${notation} has ~12% flop set odds; deep 100 bb stacks reward implied odds when flatting opens.`,
    );
  } else if (hasAce && cellAction === "fold") {
    bullets.push(
      `${notation} is offsuit and frequently dominated by higher Aces, risking reverse implied odds.`,
    );
  } else if ((hasAce || hasKing) && cellAction === "raise" && spot.scenario !== "rfi") {
    bullets.push(
      `${notation} blocks Villain's strongest continuing combos (AA/KK/AK) — valuable blocker leverage when raising.`,
    );
  } else if (cellAction === "mix") {
    bullets.push(
      `${notation} sits right on the range threshold — adjust frequency based on opponent leaks (tighter vs Nits, looser vs wide openers).`,
    );
  }

  return bullets.slice(0, 3);
}

function estimatePreflopEvs(
  spot: PreflopSpotSpec,
  cellAction: RangeCellAction,
): {
  options: PreflopActionOption[];
  bestAction: PreflopAction;
  acceptableActions: PreflopAction[];
} {
  const options: PreflopActionOption[] = [];
  let bestAction: PreflopAction = "fold";
  let acceptableActions: PreflopAction[] = ["fold"];

  const foldEv = 0;
  let callEv = -0.75;
  let raiseEv = -0.9;

  if (cellAction === "raise") {
    bestAction = "raise";
    acceptableActions = ["raise"];
    raiseEv = spot.scenario === "rfi" ? 0.45 : spot.scenario === "vs_open" ? 0.85 : 1.15;
    callEv = spot.allowCall ? 0.15 : -0.9;
  } else if (cellAction === "call") {
    bestAction = "call";
    acceptableActions = ["call"];
    callEv = spot.heroPos === "BB" ? 0.4 : 0.65;
    raiseEv = -0.25;
  } else if (cellAction === "mix") {
    if (spot.allowCall) {
      bestAction = "call";
      acceptableActions = ["call", "raise", "fold"];
      callEv = 0.08;
      raiseEv = 0.02;
    } else {
      bestAction = "raise";
      acceptableActions = ["raise", "fold"];
      raiseEv = 0.06;
    }
  } else {
    bestAction = "fold";
    acceptableActions = ["fold"];
    callEv = -0.65;
    raiseEv = -0.85;
  }

  options.push({ action: "fold", label: "Fold", evBb: foldEv });
  if (spot.allowCall) {
    options.push({
      action: "call",
      label: spot.callLabel ?? `Call ${spot.toCallBb} bb`,
      evBb: callEv,
    });
  }
  options.push({
    action: "raise",
    label: spot.raiseLabel,
    evBb: raiseEv,
  });

  return { options, bestAction, acceptableActions };
}

function dealNotationCards(notation: string, rng: Rng): [PokerCard, PokerCard] {
  const combos = expandNotationCombos(notation);
  return combos[Math.floor(rng() * combos.length)];
}

export function generatePreflopSpot(
  difficulty: PokerDifficultyKey,
  rng: Rng,
): PreflopSpot {
  const maxTier = difficulty === "easy" ? 1 : difficulty === "medium" ? 2 : 3;
  const eligible = PREFLOP_SPOTS.filter((s) => s.difficultyTier <= maxTier);
  const spot = eligible[Math.floor(rng() * eligible.length)];
  const sets = getParsedSets(spot);

  let chosenNotation: string;
  const roll = rng();

  if (difficulty === "easy") {
    // Clear curated examples avoiding murky mix hands
    const clean = spot.easyExamples.filter((n) => !sets.mix.has(n));
    chosenNotation = clean[Math.floor(rng() * clean.length)] ?? "AKs";
  } else if (difficulty === "hard") {
    // Bias toward borderline mix hands, 3-bet bluffs, and close folds
    const raisePool = Array.from(sets.raise);
    const mixPool = Array.from(sets.mix);
    const callPool = Array.from(sets.call);
    const foldPool = ALL_CANONICAL_NOTATIONS.filter(
      (n) => !sets.raise.has(n) && !sets.call.has(n) && !sets.mix.has(n),
    );
    if (roll < 0.25 && mixPool.length > 0) {
      chosenNotation = mixPool[Math.floor(rng() * mixPool.length)];
    } else if (roll < 0.55 && raisePool.length > 0) {
      chosenNotation = raisePool[Math.floor(rng() * raisePool.length)];
    } else if (roll < 0.8 && callPool.length > 0) {
      chosenNotation = callPool[Math.floor(rng() * callPool.length)];
    } else {
      chosenNotation = foldPool[Math.floor(rng() * foldPool.length)];
    }
  } else {
    // Medium: balanced raise / call / fold with occasional mix
    const raisePool = Array.from(sets.raise);
    const callPool = Array.from(sets.call);
    const mixPool = Array.from(sets.mix);
    const foldPool = ALL_CANONICAL_NOTATIONS.filter(
      (n) => !sets.raise.has(n) && !sets.call.has(n) && !sets.mix.has(n),
    );
    if (roll < 0.35 && raisePool.length > 0) {
      chosenNotation = raisePool[Math.floor(rng() * raisePool.length)];
    } else if (roll < 0.65 && callPool.length > 0) {
      chosenNotation = callPool[Math.floor(rng() * callPool.length)];
    } else if (roll < 0.78 && mixPool.length > 0) {
      chosenNotation = mixPool[Math.floor(rng() * mixPool.length)];
    } else {
      chosenNotation = foldPool[Math.floor(rng() * foldPool.length)];
    }
  }

  const heroCards = dealNotationCards(chosenNotation, rng);
  const notation = formatHandNotation(heroCards[0], heroCards[1]);
  const cellAction = classifyCellAction(spot.id, notation);
  const { options, bestAction, acceptableActions } = estimatePreflopEvs(
    spot,
    cellAction,
  );
  const mixNote =
    cellAction === "mix"
      ? `${notation} is a borderline mixed-frequency hand in this spot — ${acceptableActions.join(" / ").toUpperCase()} are all reasonable.`
      : null;

  return {
    spotId: spot.id,
    spotLabel: spot.label,
    scenario: spot.scenario,
    heroCards,
    notation,
    heroPos: spot.heroPos,
    villainPos: spot.villainPos,
    villainActionLabel: spot.villainActionLabel,
    stackDepthBb: 100,
    potBb: spot.potBeforeHeroBb,
    toCallBb: spot.toCallBb,
    options,
    bestAction,
    acceptableActions,
    cellAction,
    mixNote,
    matrix: getRangeMatrix(spot.id),
    strategyBullets: buildStrategyBullets(spot, notation, cellAction),
  };
}
