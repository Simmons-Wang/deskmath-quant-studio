import {
  formatRankLabel,
  formatRankPlural,
  type PokerCard,
} from "./cards";

export enum HandCategory {
  HighCard = 0,
  OnePair = 1,
  TwoPair = 2,
  ThreeOfAKind = 3,
  Straight = 4,
  Flush = 5,
  FullHouse = 6,
  FourOfAKind = 7,
  StraightFlush = 8,
}

export interface HandEvaluation {
  category: HandCategory;
  score: number;
  label: string;
  description: string;
  kickers: number[];
}

export type StraightDrawType = "oesd" | "double_gutshot" | "gutshot" | "none";

export interface BoardTexture {
  paired: boolean;
  tripsOrQuads: boolean;
  monotone: boolean;
  twoTone: boolean;
  rainbow: boolean;
  connected: boolean;
  highCard: number;
  tags: string[];
}

export type HandTier = "monster" | "strong" | "medium" | "draw" | "weak";

export interface DrawAnalysis {
  flushDraw: boolean;
  backdoorFlushDraw: boolean;
  straightDrawType: StraightDrawType;
  estimatedDrawOuts: number;
  overcards: number;
  boardTexture: BoardTexture;
  handTier: HandTier;
  madeHand: HandEvaluation | null;
}

const SUIT_INDEX: Record<PokerCard["suit"], number> = {
  spades: 0,
  hearts: 1,
  clubs: 2,
  diamonds: 3,
};

function packScore(category: HandCategory, kickers: readonly number[]): number {
  const r1 = kickers[0] ?? 0;
  const r2 = kickers[1] ?? 0;
  const r3 = kickers[2] ?? 0;
  const r4 = kickers[3] ?? 0;
  const r5 = kickers[4] ?? 0;
  return (category << 20) | (r1 << 16) | (r2 << 12) | (r3 << 8) | (r4 << 4) | r5;
}

/**
 * Finds the highest 5-card straight high rank from a bitmask of ranks (bits 2..14).
 * Wheel straight A-2-3-4-5 returns 5 (bit 1 is set when bit 14 is set).
 */
function findHighestStraight(rankMask: number): number {
  const mask = (rankMask & (1 << 14)) !== 0 ? rankMask | (1 << 1) : rankMask;
  for (let high = 14; high >= 5; high -= 1) {
    const windowMask = 0b11111 << (high - 4);
    if ((mask & windowMask) === windowMask) {
      return high;
    }
  }
  return 0;
}

function topRanksFromMask(mask: number, count: number): number[] {
  const out: number[] = [];
  for (let r = 14; r >= 2 && out.length < count; r -= 1) {
    if ((mask & (1 << r)) !== 0) {
      out.push(r);
    }
  }
  return out;
}

/**
 * Fast O(N) bitmask evaluator for 5, 6, or 7 cards.
 * Handles wheel straights, strict suit-scoped straight flushes, and 7-card kickers
 * (including AAA KKK 2, AA KK QQ 5, and AAAA KKK).
 */
export function evaluateBest5(cards: readonly PokerCard[]): HandEvaluation {
  if (cards.length < 5 || cards.length > 7) {
    throw new Error(`evaluateBest5 expects 5–7 cards, received ${cards.length}`);
  }

  const rankCounts = new Int8Array(15);
  const suitCounts = new Int8Array(4);
  const suitMasks = new Int32Array(4);
  let allRankMask = 0;

  for (let i = 0; i < cards.length; i += 1) {
    const c = cards[i];
    const bit = 1 << c.rank;
    rankCounts[c.rank] += 1;
    allRankMask |= bit;
    const si = SUIT_INDEX[c.suit];
    suitCounts[si] += 1;
    suitMasks[si] |= bit;
  }

  // Find flush suit if any
  let flushSuitIdx = -1;
  for (let s = 0; s < 4; s += 1) {
    if (suitCounts[s] >= 5) {
      flushSuitIdx = s;
      break;
    }
  }

  // 1. Straight Flush / Royal Flush (computed strictly within flush suit's mask)
  if (flushSuitIdx !== -1) {
    const sfHigh = findHighestStraight(suitMasks[flushSuitIdx]);
    if (sfHigh > 0) {
      const kickers = [sfHigh];
      const isRoyal = sfHigh === 14;
      return {
        category: HandCategory.StraightFlush,
        score: packScore(HandCategory.StraightFlush, kickers),
        label: isRoyal ? "Royal Flush" : "Straight Flush",
        description: isRoyal
          ? "Royal Flush"
          : `Straight Flush, ${formatRankLabel(sfHigh)}-high`,
        kickers,
      };
    }
  }

  // Classify rank multiplicities
  const quads: number[] = [];
  const trips: number[] = [];
  const pairs: number[] = [];
  for (let r = 14; r >= 2; r -= 1) {
    const c = rankCounts[r];
    if (c === 4) quads.push(r);
    else if (c === 3) trips.push(r);
    else if (c === 2) pairs.push(r);
  }

  // 2. Four of a Kind (kicker can come from trips, pairs, or singles in 7-card hands)
  if (quads.length > 0) {
    const q = quads[0];
    let kicker = 0;
    for (let r = 14; r >= 2; r -= 1) {
      if (r !== q && rankCounts[r] > 0) {
        kicker = r;
        break;
      }
    }
    const kickers = [q, kicker];
    return {
      category: HandCategory.FourOfAKind,
      score: packScore(HandCategory.FourOfAKind, kickers),
      label: "Four of a Kind",
      description: `Four of a Kind, ${formatRankPlural(q)}`,
      kickers,
    };
  }

  // 3. Full House (supports dual trips e.g. AAA KKK 2 -> AAA KK)
  if (trips.length > 0 && (trips.length >= 2 || pairs.length > 0)) {
    const t = trips[0];
    const p =
      trips.length >= 2
        ? pairs.length > 0
          ? Math.max(trips[1], pairs[0])
          : trips[1]
        : pairs[0];
    const kickers = [t, p];
    return {
      category: HandCategory.FullHouse,
      score: packScore(HandCategory.FullHouse, kickers),
      label: "Full House",
      description: `Full House, ${formatRankPlural(t)} full of ${formatRankPlural(p)}`,
      kickers,
    };
  }

  // 4. Flush
  if (flushSuitIdx !== -1) {
    const kickers = topRanksFromMask(suitMasks[flushSuitIdx], 5);
    return {
      category: HandCategory.Flush,
      score: packScore(HandCategory.Flush, kickers),
      label: "Flush",
      description: `${formatRankLabel(kickers[0])}-high Flush`,
      kickers,
    };
  }

  // 5. Straight
  const stHigh = findHighestStraight(allRankMask);
  if (stHigh > 0) {
    const kickers = [stHigh];
    return {
      category: HandCategory.Straight,
      score: packScore(HandCategory.Straight, kickers),
      label: "Straight",
      description:
        stHigh === 5
          ? "Straight, 5-high (Wheel)"
          : `Straight, ${formatRankLabel(stHigh)}-high`,
      kickers,
    };
  }

  // 6. Three of a Kind
  if (trips.length > 0) {
    const t = trips[0];
    const extra: number[] = [];
    for (let r = 14; r >= 2 && extra.length < 2; r -= 1) {
      if (r !== t && rankCounts[r] > 0) extra.push(r);
    }
    const kickers = [t, extra[0] ?? 0, extra[1] ?? 0];
    return {
      category: HandCategory.ThreeOfAKind,
      score: packScore(HandCategory.ThreeOfAKind, kickers),
      label: "Three of a Kind",
      description: `Three of a Kind, ${formatRankPlural(t)}`,
      kickers,
    };
  }

  // 7. Two Pair (handles 3 pairs e.g. AA KK QQ 5 -> kicker is Q)
  if (pairs.length >= 2) {
    const p1 = pairs[0];
    const p2 = pairs[1];
    let kicker = 0;
    for (let r = 14; r >= 2; r -= 1) {
      if (r !== p1 && r !== p2 && rankCounts[r] > 0) {
        kicker = r;
        break;
      }
    }
    const kickers = [p1, p2, kicker];
    return {
      category: HandCategory.TwoPair,
      score: packScore(HandCategory.TwoPair, kickers),
      label: "Two Pair",
      description: `Two Pair, ${formatRankPlural(p1)} and ${formatRankPlural(p2)}`,
      kickers,
    };
  }

  // 8. One Pair
  if (pairs.length === 1) {
    const p = pairs[0];
    const extra: number[] = [];
    for (let r = 14; r >= 2 && extra.length < 3; r -= 1) {
      if (r !== p && rankCounts[r] > 0) extra.push(r);
    }
    const kickers = [p, extra[0] ?? 0, extra[1] ?? 0, extra[2] ?? 0];
    return {
      category: HandCategory.OnePair,
      score: packScore(HandCategory.OnePair, kickers),
      label: "One Pair",
      description: `Pair of ${formatRankPlural(p)}`,
      kickers,
    };
  }

  // 9. High Card
  const kickers = topRanksFromMask(allRankMask, 5);
  return {
    category: HandCategory.HighCard,
    score: packScore(HandCategory.HighCard, kickers),
    label: "High Card",
    description: `${formatRankLabel(kickers[0])}-high`,
    kickers,
  };
}

/** Fast numeric-only score helper for hot equity loops. */
export function evaluateBest5Score(cards: readonly PokerCard[]): number {
  const len = cards.length;
  const rankCounts = new Int8Array(15);
  const suitCounts = new Int8Array(4);
  const suitMasks = new Int32Array(4);
  let allRankMask = 0;

  for (let i = 0; i < len; i += 1) {
    const c = cards[i];
    const bit = 1 << c.rank;
    rankCounts[c.rank] += 1;
    allRankMask |= bit;
    const si = SUIT_INDEX[c.suit];
    suitCounts[si] += 1;
    suitMasks[si] |= bit;
  }

  let flushSuitIdx = -1;
  for (let s = 0; s < 4; s += 1) {
    if (suitCounts[s] >= 5) {
      flushSuitIdx = s;
      break;
    }
  }

  if (flushSuitIdx !== -1) {
    const sfHigh = findHighestStraight(suitMasks[flushSuitIdx]);
    if (sfHigh > 0) {
      return (HandCategory.StraightFlush << 20) | (sfHigh << 16);
    }
  }

  let q = 0;
  let t1 = 0;
  let t2 = 0;
  let p1 = 0;
  let p2 = 0;
  for (let r = 14; r >= 2; r -= 1) {
    const c = rankCounts[r];
    if (c === 4) {
      if (q === 0) q = r;
    } else if (c === 3) {
      if (t1 === 0) t1 = r;
      else if (t2 === 0) t2 = r;
    } else if (c === 2) {
      if (p1 === 0) p1 = r;
      else if (p2 === 0) p2 = r;
    }
  }

  if (q !== 0) {
    let k = 0;
    for (let r = 14; r >= 2; r -= 1) {
      if (r !== q && rankCounts[r] > 0) {
        k = r;
        break;
      }
    }
    return (HandCategory.FourOfAKind << 20) | (q << 16) | (k << 12);
  }

  if (t1 !== 0 && (t2 !== 0 || p1 !== 0)) {
    const p = t2 !== 0 ? (p1 > t2 ? p1 : t2) : p1;
    return (HandCategory.FullHouse << 20) | (t1 << 16) | (p << 12);
  }

  if (flushSuitIdx !== -1) {
    const mask = suitMasks[flushSuitIdx];
    let score = HandCategory.Flush << 20;
    let shift = 16;
    for (let r = 14; r >= 2 && shift >= 0; r -= 1) {
      if ((mask & (1 << r)) !== 0) {
        score |= r << shift;
        shift -= 4;
      }
    }
    return score;
  }

  const stHigh = findHighestStraight(allRankMask);
  if (stHigh > 0) {
    return (HandCategory.Straight << 20) | (stHigh << 16);
  }

  if (t1 !== 0) {
    let k1 = 0;
    let k2 = 0;
    for (let r = 14; r >= 2; r -= 1) {
      if (r !== t1 && rankCounts[r] > 0) {
        if (k1 === 0) k1 = r;
        else {
          k2 = r;
          break;
        }
      }
    }
    return (HandCategory.ThreeOfAKind << 20) | (t1 << 16) | (k1 << 12) | (k2 << 8);
  }

  if (p1 !== 0 && p2 !== 0) {
    let k = 0;
    for (let r = 14; r >= 2; r -= 1) {
      if (r !== p1 && r !== p2 && rankCounts[r] > 0) {
        k = r;
        break;
      }
    }
    return (HandCategory.TwoPair << 20) | (p1 << 16) | (p2 << 12) | (k << 8);
  }

  if (p1 !== 0) {
    let score = (HandCategory.OnePair << 20) | (p1 << 16);
    let shift = 12;
    for (let r = 14; r >= 2 && shift >= 0; r -= 1) {
      if (r !== p1 && rankCounts[r] > 0) {
        score |= r << shift;
        shift -= 4;
      }
    }
    return score;
  }

  let score = HandCategory.HighCard << 20;
  let shift = 16;
  for (let r = 14; r >= 2 && shift >= 0; r -= 1) {
    if ((allRankMask & (1 << r)) !== 0) {
      score |= r << shift;
      shift -= 4;
    }
  }
  return score;
}

export function analyzeBoardTexture(board: readonly PokerCard[]): BoardTexture {
  if (board.length === 0) {
    return {
      paired: false,
      tripsOrQuads: false,
      monotone: false,
      twoTone: false,
      rainbow: false,
      connected: false,
      highCard: 0,
      tags: ["Preflop"],
    };
  }

  const rankCounts = new Int8Array(15);
  const suitCounts = new Int8Array(4);
  let highCard = 0;
  const ranks: number[] = [];

  for (const c of board) {
    rankCounts[c.rank] += 1;
    suitCounts[SUIT_INDEX[c.suit]] += 1;
    if (c.rank > highCard) highCard = c.rank;
    ranks.push(c.rank);
  }

  let maxRankCount = 0;
  for (let r = 2; r <= 14; r += 1) {
    if (rankCounts[r] > maxRankCount) maxRankCount = rankCounts[r];
  }
  const paired = maxRankCount >= 2;
  const tripsOrQuads = maxRankCount >= 3;

  let maxSuitCount = 0;
  let distinctSuits = 0;
  for (let s = 0; s < 4; s += 1) {
    if (suitCounts[s] > 0) distinctSuits += 1;
    if (suitCounts[s] > maxSuitCount) maxSuitCount = suitCounts[s];
  }

  const monotone = board.length >= 3 && maxSuitCount >= 3;
  const twoTone = board.length >= 3 && !monotone && maxSuitCount === 2;
  const rainbow = board.length >= 3 && distinctSuits >= 3 && maxSuitCount === 1;

  // Check connectedness: >= 3 unique ranks within a 5-rank window
  let uniqueMask = 0;
  for (const r of ranks) {
    uniqueMask |= 1 << r;
    if (r === 14) uniqueMask |= 1 << 1;
  }
  let connected = false;
  for (let low = 1; low <= 10; low += 1) {
    let inWindow = 0;
    for (let k = 0; k < 5; k += 1) {
      if ((uniqueMask & (1 << (low + k))) !== 0) inWindow += 1;
    }
    if (inWindow >= 3) {
      connected = true;
      break;
    }
  }

  const tags: string[] = [];
  if (tripsOrQuads) tags.push("Trips+");
  else if (paired) tags.push("Paired");
  if (monotone) tags.push("Monotone");
  else if (twoTone) tags.push("Two-Tone");
  else if (rainbow) tags.push("Rainbow");
  if (connected) tags.push("Connected");
  if (highCard >= 13 && !connected && !monotone && !paired) tags.push("Dry High");
  else if (connected && (twoTone || monotone)) tags.push("Wet");

  return {
    paired,
    tripsOrQuads,
    monotone,
    twoTone,
    rainbow,
    connected,
    highCard,
    tags,
  };
}

function detectStraightDrawRanks(
  allRankMask: number,
  boardRankMask: number,
): { type: StraightDrawType; outs: number } {
  // Already have a straight?
  if (findHighestStraight(allRankMask) > 0) {
    return { type: "none", outs: 0 };
  }
  const straightOuts = new Set<number>();
  for (let r = 2; r <= 14; r += 1) {
    if ((allRankMask & (1 << r)) !== 0) continue;
    const withR = allRankMask | (1 << r);
    const boardWithR = boardRankMask | (1 << r);
    if (
      findHighestStraight(withR) > 0 &&
      findHighestStraight(withR) > findHighestStraight(boardWithR)
    ) {
      straightOuts.add(r);
    }
  }
  const count = straightOuts.size;
  if (count === 0) return { type: "none", outs: 0 };
  if (count >= 2) {
    // Distinguish OESD (2 consecutive ranks completing 5-window) vs double gutshot
    const sorted = Array.from(straightOuts).sort((a, b) => a - b);
    const span = sorted[sorted.length - 1] - sorted[0];
    // For OESD like 5-6-7-8, outs are 4 and 9 (span = 5). Double gutshot e.g. 5-7-8-9-J has outs 6 and T (span = 4).
    const isDoubleGut = count === 2 && span !== 5;
    return {
      type: isDoubleGut ? "double_gutshot" : "oesd",
      outs: count * 4,
    };
  }
  return { type: "gutshot", outs: 4 };
}

export function analyzeDraws(
  hole: readonly [PokerCard, PokerCard],
  board: readonly PokerCard[],
): DrawAnalysis {
  const boardTexture = analyzeBoardTexture(board);
  const all = [...hole, ...board];
  const madeHand = all.length >= 5 ? evaluateBest5(all) : null;

  if (board.length === 0) {
    const isPair = hole[0].rank === hole[1].rank;
    const high = Math.max(hole[0].rank, hole[1].rank);
    const low = Math.min(hole[0].rank, hole[1].rank);
    let handTier: HandTier = "weak";
    if (isPair && high >= 12) handTier = "monster";
    else if ((isPair && high >= 8) || (high === 14 && low >= 12)) handTier = "strong";
    else if (isPair || (high >= 12 && low >= 10) || (hole[0].suit === hole[1].suit && high >= 10)) {
      handTier = "medium";
    }
    return {
      flushDraw: false,
      backdoorFlushDraw: false,
      straightDrawType: "none",
      estimatedDrawOuts: 0,
      overcards: 0,
      boardTexture,
      handTier,
      madeHand: null,
    };
  }

  const suitCounts = new Int8Array(4);
  const heroSuitCounts = new Int8Array(4);
  let allRankMask = 0;
  let boardRankMask = 0;
  for (const c of board) {
    suitCounts[SUIT_INDEX[c.suit]] += 1;
    boardRankMask |= 1 << c.rank;
    allRankMask |= 1 << c.rank;
  }
  for (const c of hole) {
    suitCounts[SUIT_INDEX[c.suit]] += 1;
    heroSuitCounts[SUIT_INDEX[c.suit]] += 1;
    allRankMask |= 1 << c.rank;
  }

  let hasFlush = false;
  let flushDraw = false;
  let backdoorFlushDraw = false;
  for (let s = 0; s < 4; s += 1) {
    if (suitCounts[s] >= 5) hasFlush = true;
    else if (board.length <= 4 && suitCounts[s] === 4 && heroSuitCounts[s] >= 1) {
      flushDraw = true;
    } else if (board.length === 3 && suitCounts[s] === 3 && heroSuitCounts[s] >= 1) {
      backdoorFlushDraw = true;
    }
  }

  const stDraw =
    board.length <= 4 && !hasFlush
      ? detectStraightDrawRanks(allRankMask, boardRankMask)
      : { type: "none" as StraightDrawType, outs: 0 };

  let estimatedDrawOuts = 0;
  if (flushDraw && stDraw.outs > 0) {
    // Subtract overlapping flush+straight outs (~2 cards for OESD, ~1 for gutshot)
    estimatedDrawOuts = 9 + stDraw.outs - (stDraw.outs >= 8 ? 2 : 1);
  } else if (flushDraw) {
    estimatedDrawOuts = 9;
  } else {
    estimatedDrawOuts = stDraw.outs;
  }

  const overcards = hole.filter((c) => c.rank > boardTexture.highCard).length;

  let handTier: HandTier = "weak";
  if (madeHand) {
    const boardEval = board.length >= 5 ? evaluateBest5(board) : null;
    const isBoardPair =
      madeHand.category === HandCategory.OnePair &&
      boardTexture.paired &&
      hole[0].rank !== hole[1].rank &&
      board.every((b) => b.rank !== hole[0].rank && b.rank !== hole[1].rank);

    if (madeHand.category >= HandCategory.ThreeOfAKind) {
      handTier = "monster";
    } else if (madeHand.category === HandCategory.TwoPair) {
      const heroPairedBoth =
        hole[0].rank !== hole[1].rank &&
        board.some((b) => b.rank === hole[0].rank) &&
        board.some((b) => b.rank === hole[1].rank);
      handTier = heroPairedBoth || !boardTexture.paired ? "monster" : "strong";
    } else if (madeHand.category === HandCategory.OnePair && !isBoardPair) {
      const pairRank = madeHand.kickers[0];
      const isOverpair =
        hole[0].rank === hole[1].rank && hole[0].rank > boardTexture.highCard;
      const isTopPair = pairRank === boardTexture.highCard;
      const topKicker = Math.max(hole[0].rank, hole[1].rank);
      if (isOverpair || (isTopPair && topKicker >= 12)) handTier = "strong";
      else if (isTopPair || pairRank >= boardTexture.highCard - 2) handTier = "medium";
      else handTier = flushDraw || stDraw.outs >= 8 ? "draw" : "medium";
    } else if (
      boardEval &&
      madeHand.score === boardEval.score
    ) {
      handTier = "weak";
    } else if (flushDraw || stDraw.outs >= 8) {
      handTier = "draw";
    } else if (stDraw.type === "gutshot" && overcards >= 1) {
      handTier = "draw";
    } else if (overcards === 2 && hole[0].rank >= 13) {
      handTier = "weak";
    } else {
      handTier = "weak";
    }
  }

  return {
    flushDraw,
    backdoorFlushDraw,
    straightDrawType: stDraw.type,
    estimatedDrawOuts,
    overcards,
    boardTexture,
    handTier,
    madeHand,
  };
}
