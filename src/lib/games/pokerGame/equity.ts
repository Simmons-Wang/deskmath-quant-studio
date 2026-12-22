import {
  createSeededRng,
  remainingDeck,
  type PokerCard,
  type Rng,
} from "./cards";
import { evaluateBest5Score } from "./evaluator";

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Required equity (0..1) to break even calling `toCall` into a pot already containing `currentPot`. */
export function potOddsFromCurrentPot(
  currentPot: number,
  toCall: number,
): number {
  if (toCall <= 0) return 0;
  if (currentPot < 0) return 1;
  return toCall / (currentPot + toCall);
}

/** Required equity (0..1) facing `betToCall` into `potBeforeBet` (currentPot = potBeforeBet + betToCall). */
export function potOddsRequiredEquity(
  potBeforeBet: number,
  betToCall: number,
): number {
  if (betToCall <= 0) return 0;
  return betToCall / (potBeforeBet + 2 * betToCall);
}

/** Pot-odds ratio X:1 where X = currentPot / toCall. */
export function potOddsRatio(currentPot: number, toCall: number): number {
  if (toCall <= 0) return Infinity;
  return currentPot / toCall;
}

/**
 * Rule of 2 & 4 estimate (returned as a percentage 0..100).
 * Refined flop formula adjusts for outs > 8: 4 * outs - (outs - 8).
 */
export function ruleOf2And4(
  outs: number,
  street: "flop" | "turn",
  refined = false,
): number {
  const clamped = Math.max(0, Math.min(47, outs));
  if (street === "turn") {
    return round2(Math.min(100, clamped * 2));
  }
  const pct =
    refined && clamped > 8 ? clamped * 4 - (clamped - 8) : clamped * 4;
  return round2(Math.min(100, pct));
}

/** Minimum Defense Frequency (0..1): potBeforeBet / (potBeforeBet + betSize). */
export function minimumDefenseFrequency(
  potBeforeBet: number,
  betSize: number,
): number {
  if (betSize <= 0) return 1;
  return potBeforeBet / (potBeforeBet + betSize);
}

/** Bluff break-even fold frequency (0..1) = alpha = betSize / (potBeforeBet + betSize). */
export function bluffBreakEvenFreq(
  potBeforeBet: number,
  betSize: number,
): number {
  if (betSize <= 0) return 0;
  return betSize / (potBeforeBet + betSize);
}

/** EV of calling `toCall` into `currentPot` (which already includes Villain's bet) with equity (0..1). */
export function callExpectedValue(
  equity: number,
  currentPot: number,
  toCall: number,
): number {
  return equity * currentPot - (1 - equity) * toCall;
}

/**
 * EV of betting/raising `betSize` into `potBeforeBet` (fold wins potBeforeBet;
 * call realizes `equityWhenCalled` of total pot `potBeforeBet + 2 * betSize`, minus `betSize`).
 */
export function betExpectedValue(
  foldEquity: number,
  equityWhenCalled: number,
  potBeforeBet: number,
  betSize: number,
): number {
  return (
    foldEquity * potBeforeBet +
    (1 - foldEquity) *
      (equityWhenCalled * (potBeforeBet + 2 * betSize) - betSize)
  );
}

/** Additional future chips needed when you hit to justify a call right now. */
export function impliedOddsNeeded(
  equity: number,
  currentPot: number,
  toCall: number,
): number {
  if (equity <= 0) return Infinity;
  return Math.max(0, ((1 - equity) * toCall) / equity - currentPot);
}

export interface HeadToHeadEquityResult {
  equity: number; // 0..1
  winPct: number; // 0..100
  tiePct: number; // 0..100
  outs: PokerCard[]; // exact 1-card turn/river outs that put hero strictly ahead
  heroCurrentlyAhead: boolean;
  exact: boolean;
  samples: number;
}

/**
 * Computes exact head-to-head equity on River (1 eval), Turn (44 evals),
 * Flop (990 exact runouts), and deterministic Monte Carlo Preflop (500 trials).
 */
export function exactHeadToHeadEquity(
  hero: readonly [PokerCard, PokerCard],
  villain: readonly [PokerCard, PokerCard],
  board: readonly PokerCard[],
  rng: Rng = createSeededRng(42),
): HeadToHeadEquityResult {
  const dead = [hero[0], hero[1], villain[0], villain[1], ...board];
  const deck = remainingDeck(dead);

  if (board.length === 5) {
    const hs = evaluateBest5Score([...hero, ...board]);
    const vs = evaluateBest5Score([...villain, ...board]);
    const eq = hs > vs ? 1 : hs === vs ? 0.5 : 0;
    return {
      equity: eq,
      winPct: hs > vs ? 100 : 0,
      tiePct: hs === vs ? 100 : 0,
      outs: [],
      heroCurrentlyAhead: hs > vs,
      exact: true,
      samples: 1,
    };
  }

  if (board.length === 4) {
    const curHs = evaluateBest5Score([...hero, ...board]);
    const curVs = evaluateBest5Score([...villain, ...board]);
    const heroCurrentlyAhead = curHs > curVs;

    let wins = 0;
    let ties = 0;
    const outs: PokerCard[] = [];
    const h7: PokerCard[] = [hero[0], hero[1], board[0], board[1], board[2], board[3], deck[0]];
    const v7: PokerCard[] = [villain[0], villain[1], board[0], board[1], board[2], board[3], deck[0]];

    for (let i = 0; i < deck.length; i += 1) {
      const r = deck[i];
      h7[6] = r;
      v7[6] = r;
      const hs = evaluateBest5Score(h7);
      const vs = evaluateBest5Score(v7);
      if (hs > vs) {
        wins += 1;
        if (!heroCurrentlyAhead) outs.push(r);
      } else if (hs === vs) {
        ties += 1;
      }
    }

    const total = deck.length;
    return {
      equity: (wins + ties * 0.5) / total,
      winPct: round2((wins / total) * 100),
      tiePct: round2((ties / total) * 100),
      outs,
      heroCurrentlyAhead,
      exact: true,
      samples: total,
    };
  }

  if (board.length === 3) {
    const curHs = evaluateBest5Score([...hero, ...board]);
    const curVs = evaluateBest5Score([...villain, ...board]);
    const heroCurrentlyAhead = curHs > curVs;

    const outs: PokerCard[] = [];
    const h6: PokerCard[] = [hero[0], hero[1], board[0], board[1], board[2], deck[0]];
    const v6: PokerCard[] = [villain[0], villain[1], board[0], board[1], board[2], deck[0]];
    if (!heroCurrentlyAhead) {
      for (let i = 0; i < deck.length; i += 1) {
        h6[5] = deck[i];
        v6[5] = deck[i];
        if (evaluateBest5Score(h6) > evaluateBest5Score(v6)) {
          outs.push(deck[i]);
        }
      }
    }

    let wins = 0;
    let ties = 0;
    let total = 0;
    const h7: PokerCard[] = [hero[0], hero[1], board[0], board[1], board[2], deck[0], deck[1]];
    const v7: PokerCard[] = [villain[0], villain[1], board[0], board[1], board[2], deck[0], deck[1]];

    for (let i = 0; i < deck.length; i += 1) {
      h7[5] = deck[i];
      v7[5] = deck[i];
      for (let j = i + 1; j < deck.length; j += 1) {
        h7[6] = deck[j];
        v7[6] = deck[j];
        const hs = evaluateBest5Score(h7);
        const vs = evaluateBest5Score(v7);
        if (hs > vs) wins += 1;
        else if (hs === vs) ties += 1;
        total += 1;
      }
    }

    return {
      equity: (wins + ties * 0.5) / total,
      winPct: round2((wins / total) * 100),
      tiePct: round2((ties / total) * 100),
      outs,
      heroCurrentlyAhead,
      exact: true,
      samples: total,
    };
  }

  // Preflop (or < 3 board cards): deterministic Monte Carlo (500 trials)
  const trials = 500;
  const need = 5 - board.length;
  let wins = 0;
  let ties = 0;
  const n = deck.length;

  for (let t = 0; t < trials; t += 1) {
    const picked: PokerCard[] = [];
    const used = new Set<number>();
    while (picked.length < need) {
      const idx = Math.floor(rng() * n);
      if (!used.has(idx)) {
        used.add(idx);
        picked.push(deck[idx]);
      }
    }
    const fullBoard = [...board, ...picked];
    const hs = evaluateBest5Score([...hero, ...fullBoard]);
    const vs = evaluateBest5Score([...villain, ...fullBoard]);
    if (hs > vs) wins += 1;
    else if (hs === vs) ties += 1;
  }

  return {
    equity: (wins + ties * 0.5) / trials,
    winPct: round2((wins / trials) * 100),
    tiePct: round2((ties / trials) * 100),
    outs: [],
    heroCurrentlyAhead: wins > trials - wins - ties,
    exact: false,
    samples: trials,
  };
}

export interface RangeEquityResult {
  equity: number; // 0..1
  beatsCombos: number;
  tiesCombos: number;
  losesCombos: number;
  unblockedCount: number;
  blockedByHero: number;
}

/**
 * Evaluates Hero against an explicit list of Villain hole-card combos,
 * filtering combos blocked by the board or Hero (and reporting blockedByHero count).
 */
export function evaluateHeroVsRange(
  hero: readonly [PokerCard, PokerCard],
  villainCombos: ReadonlyArray<readonly [PokerCard, PokerCard]>,
  board: readonly PokerCard[],
  rng: Rng = createSeededRng(1337),
): RangeEquityResult {
  const boardIds = new Set<number>(board.map((c) => c.id));
  const heroIds = new Set<number>([hero[0].id, hero[1].id]);

  let blockedByHero = 0;
  const unblocked: Array<readonly [PokerCard, PokerCard]> = [];

  for (const combo of villainCombos) {
    const [c1, c2] = combo;
    if (boardIds.has(c1.id) || boardIds.has(c2.id)) {
      continue;
    }
    if (heroIds.has(c1.id) || heroIds.has(c2.id)) {
      blockedByHero += 1;
      continue;
    }
    unblocked.push(combo);
  }

  if (unblocked.length === 0) {
    return {
      equity: 0.5,
      beatsCombos: 0,
      tiesCombos: 0,
      losesCombos: 0,
      unblockedCount: 0,
      blockedByHero,
    };
  }

  if (board.length === 5) {
    const hs = evaluateBest5Score([...hero, ...board]);
    let beatsCombos = 0;
    let tiesCombos = 0;
    let losesCombos = 0;
    for (const [c1, c2] of unblocked) {
      const vs = evaluateBest5Score([c1, c2, ...board]);
      if (hs > vs) beatsCombos += 1;
      else if (hs === vs) tiesCombos += 1;
      else losesCombos += 1;
    }
    return {
      equity: (beatsCombos + tiesCombos * 0.5) / unblocked.length,
      beatsCombos,
      tiesCombos,
      losesCombos,
      unblockedCount: unblocked.length,
      blockedByHero,
    };
  }

  if (board.length === 4) {
    if (unblocked.length <= 60) {
      let wins = 0;
      let ties = 0;
      let total = 0;
      for (const [c1, c2] of unblocked) {
        const deck = remainingDeck([hero[0], hero[1], c1, c2, ...board]);
        const h7: PokerCard[] = [hero[0], hero[1], board[0], board[1], board[2], board[3], deck[0]];
        const v7: PokerCard[] = [c1, c2, board[0], board[1], board[2], board[3], deck[0]];
        for (let i = 0; i < deck.length; i += 1) {
          h7[6] = deck[i];
          v7[6] = deck[i];
          const hs = evaluateBest5Score(h7);
          const vs = evaluateBest5Score(v7);
          if (hs > vs) wins += 1;
          else if (hs === vs) ties += 1;
          total += 1;
        }
      }
      const eq = total > 0 ? (wins + ties * 0.5) / total : 0.5;
      return {
        equity: eq,
        beatsCombos: Math.round((wins / total) * unblocked.length),
        tiesCombos: Math.round((ties / total) * unblocked.length),
        losesCombos: Math.max(
          0,
          unblocked.length -
            Math.round((wins / total) * unblocked.length) -
            Math.round((ties / total) * unblocked.length),
        ),
        unblockedCount: unblocked.length,
        blockedByHero,
      };
    }

    const samples = 1200;
    let wins = 0;
    let ties = 0;
    for (let s = 0; s < samples; s += 1) {
      const [c1, c2] = unblocked[Math.floor(rng() * unblocked.length)];
      const deck = remainingDeck([hero[0], hero[1], c1, c2, ...board]);
      const r = deck[Math.floor(rng() * deck.length)];
      const hs = evaluateBest5Score([...hero, ...board, r]);
      const vs = evaluateBest5Score([c1, c2, ...board, r]);
      if (hs > vs) wins += 1;
      else if (hs === vs) ties += 1;
    }
    return {
      equity: (wins + ties * 0.5) / samples,
      beatsCombos: Math.round((wins / samples) * unblocked.length),
      tiesCombos: Math.round((ties / samples) * unblocked.length),
      losesCombos: Math.max(
        0,
        unblocked.length -
          Math.round((wins / samples) * unblocked.length) -
          Math.round((ties / samples) * unblocked.length),
      ),
      unblockedCount: unblocked.length,
      blockedByHero,
    };
  }

  // Flop (3 board cards) or preflop: deterministic 600-sample evaluation
  const samples = 600;
  const need = 5 - board.length;
  let wins = 0;
  let ties = 0;
  for (let s = 0; s < samples; s += 1) {
    const [c1, c2] = unblocked[Math.floor(rng() * unblocked.length)];
    const deck = remainingDeck([hero[0], hero[1], c1, c2, ...board]);
    const picked: PokerCard[] = [];
    const used = new Set<number>();
    while (picked.length < need) {
      const idx = Math.floor(rng() * deck.length);
      if (!used.has(idx)) {
        used.add(idx);
        picked.push(deck[idx]);
      }
    }
    const fullBoard = [...board, ...picked];
    const hs = evaluateBest5Score([...hero, ...fullBoard]);
    const vs = evaluateBest5Score([c1, c2, ...fullBoard]);
    if (hs > vs) wins += 1;
    else if (hs === vs) ties += 1;
  }

  return {
    equity: (wins + ties * 0.5) / samples,
    beatsCombos: Math.round((wins / samples) * unblocked.length),
    tiesCombos: Math.round((ties / samples) * unblocked.length),
    losesCombos: Math.max(
      0,
      unblocked.length -
        Math.round((wins / samples) * unblocked.length) -
        Math.round((ties / samples) * unblocked.length),
    ),
    unblockedCount: unblocked.length,
    blockedByHero,
  };
}
