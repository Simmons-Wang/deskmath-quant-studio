import {
  getCardById,
  shuffleArray,
  type PokerCard,
  type Rng,
} from "./cards";
import { evaluateBest5 } from "./evaluator";
import type { Position } from "./preflopRanges";

export interface PokerGlossaryEntry {
  term: string;
  standsFor: string;
  plainEnglish: string;
  example: string;
}

export const POKER_GLOSSARY: readonly PokerGlossaryEntry[] = [
  {
    term: "bb",
    standsFor: "Big Blind",
    plainEnglish:
      "Poker's universal unit of chips. Instead of memorizing dollar stakes, bets and stacks are measured as multiples of the big blind.",
    example: "At a $1/$2 table, 1 bb = $2, so a 3 bb raise = $6 and a 100 bb stack = $200.",
  },
  {
    term: "Eq",
    standsFor: "Equity",
    plainEnglish:
      "Your fair percentage chance of winning the pot if no more bets are made and all remaining cards are dealt out.",
    example: "50% Eq means you win the pot half the time on average (coin flip).",
  },
  {
    term: "EV",
    standsFor: "Expected Value",
    plainEnglish:
      "The average profit or loss (in bb) you make if you repeat the exact same decision thousands of times. Folding is always 0 bb.",
    example: "+2.5 bb EV means calling earns 2.5 big blinds on average, even if you lose some individual hands.",
  },
  {
    term: "Outs",
    standsFor: "Winning Cards Left",
    plainEnglish:
      "Unseen cards remaining in the deck that will turn your losing hand into a winning hand.",
    example: "If you hold 4 hearts and need 1 more for a flush, there are 9 hearts left → 9 outs.",
  },
  {
    term: "Pot Odds",
    standsFor: "Break-Even Price to Call",
    plainEnglish:
      "The minimum Equity (Eq) you need to justify calling a bet without losing money long-term.",
    example: "Call 10 bb to win a 40 bb total pot → 10 ÷ 40 = 25% Eq needed.",
  },
  {
    term: "Rule of 2 & 4",
    standsFor: "Fast Outs Shortcut",
    plainEnglish:
      "Multiply your outs by 4 on the Flop (2 cards to come) or by 2 on the Turn (1 card to come) to estimate your Equity %.",
    example: "9 outs on the Turn → 9 × 2 ≈ 18% Eq (exact is 9 ÷ 44 ≈ 20%).",
  },
  {
    term: "SB / BB / BTN / CO / HJ / UTG",
    standsFor: "6-Max Table Seats",
    plainEnglish:
      "SB (Small Blind) & BB (Big Blind) post forced bets. UTG acts first preflop (plays tightest); BTN (Button) acts last after the flop (best seat!).",
    example: "Seat order: UTG → HJ (Hijack) → CO (Cutoff) → BTN → SB → BB.",
  },
  {
    term: "IP / OOP",
    standsFor: "In Position / Out of Position",
    plainEnglish:
      "IP means you act after your opponent after the flop (information advantage). OOP means you must act first.",
    example: "BTN is always IP against every other seat after the flop.",
  },
  {
    term: "Open / 3-Bet / 4-Bet / C-Bet",
    standsFor: "Raise Sequence Terms",
    plainEnglish:
      "Open = first voluntary raise preflop (big blind is bet #1). 3-Bet = re-raise over an Open. 4-Bet = raise over a 3-Bet. C-Bet = flop bet by the preflop raiser.",
    example: "UTG opens to 2.5 bb, BTN 3-bets to 8 bb.",
  },
  {
    term: "MDF",
    standsFor: "Minimum Defense Frequency",
    plainEnglish:
      "How often you should continue (call or raise) vs a bet so your opponent cannot profitably bluff you with any two cards.",
    example: "Against a half-pot bet, MDF = Pot ÷ (Pot + Bet) = 67%.",
  },
  {
    term: "SPR",
    standsFor: "Stack-to-Pot Ratio",
    plainEnglish:
      "Effective remaining stack divided by the current pot size. Low SPR (< 3) rewards top pairs; deep SPR (> 8) rewards suited draws.",
    example: "100 bb stack into a 20 bb pot → SPR = 5.",
  },
] as const;

export type BasicsLessonId =
  | "all"
  | "blinds_bb"
  | "hand_ranks"
  | "positions_terms"
  | "equity_outs"
  | "pot_odds_rule"
  | "ev_bluffing";

export interface BasicsLessonMeta {
  id: Exclude<BasicsLessonId, "all">;
  number: number;
  shortLabel: string;
  title: string;
  desc: string;
}

export const BASICS_LESSONS: readonly BasicsLessonMeta[] = [
  {
    id: "blinds_bb",
    number: 1,
    shortLabel: "1. Blinds & bb",
    title: "Blinds & Big Blinds (bb)",
    desc: "Learn what 1 bb, 3 bb, and 100 bb mean at any stake.",
  },
  {
    id: "hand_ranks",
    number: 2,
    shortLabel: "2. Hand Ranks",
    title: "Hand Rankings & Best 5",
    desc: "Compare real dealt hands and pick the stronger 5-card hand.",
  },
  {
    id: "positions_terms",
    number: 3,
    shortLabel: "3. Seats & 3-Bet",
    title: "Positions & Action Terms",
    desc: "BTN, UTG, IP vs OOP, Open Raise, 3-Bet, and C-Bet.",
  },
  {
    id: "equity_outs",
    number: 4,
    shortLabel: "4. Equity & Outs",
    title: "Equity (Eq), Outs & Rule of 2/4",
    desc: "Understand % chance to win and estimate draws mentally.",
  },
  {
    id: "pot_odds_rule",
    number: 5,
    shortLabel: "5. Pot Odds",
    title: "Pot Odds: Call or Fold?",
    desc: "Compare the price to call against your Equity with easy numbers.",
  },
  {
    id: "ev_bluffing",
    number: 6,
    shortLabel: "6. EV & Bluffing",
    title: "Expected Value (EV) & Bluffs",
    desc: "Learn +EV vs −EV, Fold = 0 bb, and simple bluff math.",
  },
] as const;

export interface BasicsChoice {
  id: string;
  label: string;
}

export interface BasicsQuestion {
  id: string;
  lessonId: Exclude<BasicsLessonId, "all">;
  lessonNumber: number;
  lessonTitle: string;
  conceptTag: string;
  teachCard: {
    headline: string;
    explanation: string;
    keyFormula?: string;
    example: string;
  };
  heroCards?: [PokerCard, PokerCard];
  villainCards?: [PokerCard, PokerCard];
  board?: PokerCard[];
  highlightSeats?: { hero?: Position; villain?: Position };
  prompt: string;
  choices: BasicsChoice[];
  correctChoiceId: string;
  explanation: string;
}

function card(rank: number, suitIndex: number): PokerCard {
  return getCardById(suitIndex * 13 + (rank - 2));
}

function fmtMoney(n: number): string {
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

// ============================================================================
// Lesson 1: Blinds & Big Blinds (bb)
// ============================================================================
function buildBlindsQuestions(rng: Rng): BasicsQuestion[] {
  const stakes = [
    { sb: 0.5, bb: 1 },
    { sb: 1, bb: 2 },
    { sb: 2, bb: 5 },
    { sb: 5, bb: 10 },
  ];
  const st1 = stakes[Math.floor(rng() * stakes.length)];
  const st2 = stakes[(stakes.indexOf(st1) + 1) % stakes.length];

  return [
    {
      id: "bb-what-is-3bb",
      lessonId: "blinds_bb",
      lessonNumber: 1,
      lessonTitle: "Blinds & Big Blinds (bb)",
      conceptTag: "Big Blinds (bb)",
      teachCard: {
        headline: "What does 3 bb mean?",
        explanation:
          "Before cards are dealt, two players post forced bets: the Small Blind (SB) and Big Blind (BB). Poker uses 'bb' (big blinds) so strategies work at every dollar stake.",
        keyFormula: "Dollar amount = (number of bb) × (1 Big Blind)",
        example: "At a $1/$2 table, 1 bb = $2 → a 3 bb raise is 3 × $2 = $6.",
      },
      prompt: `At a ${fmtMoney(st1.sb)}/${fmtMoney(st1.bb)} table, how much is a 3 bb raise?`,
      choices: [
        { id: "a", label: fmtMoney(st1.bb * 2) },
        { id: "b", label: fmtMoney(st1.bb * 3) },
        { id: "c", label: fmtMoney(st1.bb * 4) },
        { id: "d", label: fmtMoney(st1.sb * 3) },
      ],
      correctChoiceId: "b",
      explanation: `1 bb is ${fmtMoney(st1.bb)}, so 3 bb is 3 × ${fmtMoney(st1.bb)} = ${fmtMoney(st1.bb * 3)}. (Note: players always multiply by the Big Blind, never the Small Blind.)`,
    },
    {
      id: "bb-starting-stack",
      lessonId: "blinds_bb",
      lessonNumber: 1,
      lessonTitle: "Blinds & Big Blinds (bb)",
      conceptTag: "Stack Depth (bb)",
      teachCard: {
        headline: "Why do cash games say '100 bb deep'?",
        explanation:
          "A standard cash-game buy-in is 100 big blinds. Measuring stacks in bb tells you immediately if you are playing deep-stacked or short-stacked.",
        keyFormula: "100 bb stack = 100 × (1 Big Blind)",
        example: "At $1/$2, a standard 100 bb stack is $200.",
      },
      prompt: `At a ${fmtMoney(st2.sb)}/${fmtMoney(st2.bb)} table, what is a 100 bb starting stack?`,
      choices: [
        { id: "a", label: fmtMoney(st2.bb * 50) },
        { id: "b", label: fmtMoney(st2.bb * 100) },
        { id: "c", label: fmtMoney(st2.sb * 100) },
        { id: "d", label: fmtMoney(st2.bb * 200) },
      ],
      correctChoiceId: "b",
      explanation: `100 × ${fmtMoney(st2.bb)} = ${fmtMoney(st2.bb * 100)}. Even if stakes jump from $1/$2 to $5/$10, the same '100 bb' math applies!`,
    },
    {
      id: "bb-starting-pot",
      lessonId: "blinds_bb",
      lessonNumber: 1,
      lessonTitle: "Blinds & Big Blinds (bb)",
      conceptTag: "Blinds & Starting Pot",
      teachCard: {
        headline: "What is in the pot before anyone acts?",
        explanation:
          "The Small Blind (SB) is usually half a big blind (0.5 bb), and the Big Blind (BB) is 1 bb. Together they create the starting pot you are fighting for.",
        keyFormula: "Starting pot = SB (0.5 bb) + BB (1 bb) = 1.5 bb",
        example: "If someone raises to 2.5 bb, the pot becomes 1.5 + 2.5 = 4 bb.",
      },
      prompt: "Before any raises, if everyone folds to you, how many bb are already in the pot (SB + BB)?",
      choices: [
        { id: "a", label: "0.5 bb" },
        { id: "b", label: "1 bb" },
        { id: "c", label: "1.5 bb" },
        { id: "d", label: "2.5 bb" },
      ],
      correctChoiceId: "c",
      explanation: "SB (0.5 bb) + BB (1 bb) = 1.5 bb. That dead money is why players fight to steal the blinds!",
    },
    {
      id: "bb-half-pot",
      lessonId: "blinds_bb",
      lessonNumber: 1,
      lessonTitle: "Blinds & Big Blinds (bb)",
      conceptTag: "Bet Sizing in bb",
      teachCard: {
        headline: "Reading bets relative to the pot",
        explanation:
          "Poker players describe bets as a % of the pot (half-pot, full-pot) because a 5 bb bet means something totally different into a 6 bb pot vs a 40 bb pot.",
        keyFormula: "50% pot bet = Pot ÷ 2",
        example: "Into a 20 bb pot, a half-pot bet is 10 bb.",
      },
      prompt: "The pot is 16 bb. Your opponent bets 50% of the pot. How many bb did they bet?",
      choices: [
        { id: "a", label: "4 bb" },
        { id: "b", label: "8 bb" },
        { id: "c", label: "12 bb" },
        { id: "d", label: "16 bb" },
      ],
      correctChoiceId: "b",
      explanation: "Half (50%) of 16 bb is 8 bb. After their bet, the total pot in the middle becomes 16 + 8 = 24 bb.",
    },
  ];
}

// ============================================================================
// Lesson 2: Hand Rankings & Best 5-of-7 (real cards + evaluator verified)
// ============================================================================
function buildHandRankQuestions(rng: Rng): BasicsQuestion[] {
  const s = shuffleArray([0, 1, 2, 3], rng);
  const sA = s[0];
  const sB = s[1];
  const sC = s[2];
  const sD = s[3];

  // Showdown 1: Flush vs Straight
  const b1 = [card(13, sA), card(9, sA), card(6, sA), card(5, sB), card(2, sC)];
  const h1: [PokerCard, PokerCard] = [card(14, sA), card(4, sA)]; // Ace-high flush
  const v1: [PokerCard, PokerCard] = [card(7, sD), card(8, sC)]; // 9-high straight
  const evalH1 = evaluateBest5([...h1, ...b1]);
  const evalV1 = evaluateBest5([...v1, ...b1]);
  const h1Wins = evalH1.score > evalV1.score;

  // Showdown 2: Full House vs Flush
  const b2 = [card(12, sA), card(12, sB), card(7, sA), card(3, sA), card(2, sC)];
  const h2: [PokerCard, PokerCard] = [card(11, sA), card(10, sA)]; // Q-high flush
  const v2: [PokerCard, PokerCard] = [card(7, sB), card(7, sC)]; // Full house 7s full of Qs
  const evalH2 = evaluateBest5([...h2, ...b2]);
  const evalV2 = evaluateBest5([...v2, ...b2]);
  const h2Wins = evalH2.score > evalV2.score;

  // Showdown 3: Trips vs Two Pair
  const b3 = [card(14, sA), card(10, sB), card(6, sC), card(6, sD), card(2, sA)];
  const h3: [PokerCard, PokerCard] = [card(6, sA), card(9, sB)]; // Three of a kind, 6s
  const v3: [PokerCard, PokerCard] = [card(14, sB), card(10, sC)]; // Two pair, As and 10s
  const evalH3 = evaluateBest5([...h3, ...b3]);
  const evalV3 = evaluateBest5([...v3, ...b3]);
  const h3Wins = evalH3.score > evalV3.score;

  return [
    {
      id: "rank-flush-vs-straight",
      lessonId: "hand_ranks",
      lessonNumber: 2,
      lessonTitle: "Hand Rankings & Best 5",
      conceptTag: "Flush vs Straight",
      teachCard: {
        headline: "Hand strength ladder (weakest → strongest)",
        explanation:
          "High Card < Pair < Two Pair < Three of a Kind < Straight (5 consecutive ranks) < Flush (5 same suit) < Full House (3+2) < Four of a Kind < Straight Flush.",
        example: "Any 5 cards of the same suit (Flush) always beats any Straight.",
      },
      board: b1,
      heroCards: h1,
      villainCards: v1,
      prompt: "At showdown on this 5-card board, which hand wins?",
      choices: [
        { id: "hero", label: `Your hand (${evalH1.label})` },
        { id: "villain", label: `Villain's hand (${evalV1.label})` },
        { id: "tie", label: "Split pot (tie)" },
      ],
      correctChoiceId: h1Wins ? "hero" : "villain",
      explanation: `Your hand makes ${evalH1.description}, which beats Villain's ${evalV1.description}. A Flush ranks above a Straight!`,
    },
    {
      id: "rank-fullhouse-vs-flush",
      lessonId: "hand_ranks",
      lessonNumber: 2,
      lessonTitle: "Hand Rankings & Best 5",
      conceptTag: "Full House vs Flush",
      teachCard: {
        headline: "Watch for a 'paired board'!",
        explanation:
          "When two cards on the community board share the same rank, Full Houses become possible — and ANY Full House beats ANY Flush (even an Ace-high Flush).",
        example: "Three 7s + two Queens beats a Queen-high Flush.",
      },
      board: b2,
      heroCards: h2,
      villainCards: v2,
      prompt: "Both hands look huge. Which player takes the pot?",
      choices: [
        { id: "hero", label: `Your hand (${evalH2.label})` },
        { id: "villain", label: `Villain's hand (${evalV2.label})` },
        { id: "tie", label: "Split pot (tie)" },
      ],
      correctChoiceId: h2Wins ? "hero" : "villain",
      explanation: `Villain makes ${evalV2.description}, beating your ${evalH2.description}. A Full House is rarer than a Flush, so it wins!`,
    },
    {
      id: "rank-trips-vs-twopair",
      lessonId: "hand_ranks",
      lessonNumber: 2,
      lessonTitle: "Hand Rankings & Best 5",
      conceptTag: "Trips vs Two Pair",
      teachCard: {
        headline: "Three of a Kind beats Two Pair (even Aces Up)",
        explanation:
          "Beginners often think Aces & Tens beats three Sixes. It doesn't! The hand category always comes first before comparing ranks.",
        example: "Three 6s beats Aces and Kings (Two Pair).",
      },
      board: b3,
      heroCards: h3,
      villainCards: v3,
      prompt: "Which hand wins at showdown?",
      choices: [
        { id: "hero", label: `Your hand (${evalH3.label})` },
        { id: "villain", label: `Villain's hand (${evalV3.label})` },
        { id: "tie", label: "Split pot (tie)" },
      ],
      correctChoiceId: h3Wins ? "hero" : "villain",
      explanation: `Your hand makes ${evalH3.description}, which always beats ${evalV3.description} regardless of rank.`,
    },
    {
      id: "rank-best-five",
      lessonId: "hand_ranks",
      lessonNumber: 2,
      lessonTitle: "Hand Rankings & Best 5",
      conceptTag: "Best 5-Card Rule",
      teachCard: {
        headline: "You always play your best 5 out of 7 cards",
        explanation:
          "Texas Hold'em combines your 2 private hole cards + 5 board cards = 7 total cards. You pick ANY 5 of them — you don't even have to use both of your hole cards.",
        example: "Even 'three pair' doesn't exist — only your highest 2 pairs + 1 kicker count.",
      },
      prompt: "Does 'Three Pair' count as a stronger hand than Two Pair in Texas Hold'em?",
      choices: [
        { id: "yes", label: "Yes — it beats Three of a Kind" },
        { id: "no", label: "No — you only play your best 5 cards (top 2 pairs + 1 kicker)" },
        { id: "tie", label: "It only wins if one pair is Aces" },
      ],
      correctChoiceId: "no",
      explanation: "Only 5 cards can ever form a poker hand, so the 3rd (lowest) pair is ignored and only your best Two Pair + highest kicker counts.",
    },
  ];
}

// ============================================================================
// Lesson 3: Positions & Poker Terms (BTN, UTG, IP/OOP, Open, 3-Bet, C-Bet)
// ============================================================================
function buildPositionsQuestions(): BasicsQuestion[] {
  return [
    {
      id: "pos-btn-advantage",
      lessonId: "positions_terms",
      lessonNumber: 3,
      lessonTitle: "Positions & Action Terms",
      conceptTag: "Position (IP vs OOP)",
      teachCard: {
        headline: "Why is BTN (the Button) the best seat?",
        explanation:
          "After the flop, players act clockwise starting from SB. The Button (BTN) always acts LAST, which means you see everyone else's action before you decide — called being In Position (IP).",
        example: "Information = power: you control pot size, bluff better, and value-bet safely when IP.",
      },
      highlightSeats: { hero: "BTN", villain: "UTG" },
      prompt: "Which seat acts LAST on the Flop, Turn, and River (best advantage)?",
      choices: [
        { id: "utg", label: "UTG (Under the Gun)" },
        { id: "sb", label: "SB (Small Blind)" },
        { id: "bb", label: "BB (Big Blind)" },
        { id: "btn", label: "BTN (Button)" },
      ],
      correctChoiceId: "btn",
      explanation: "BTN (the Button) always acts last after the flop — you get full information before putting chips in.",
    },
    {
      id: "pos-utg-tight",
      lessonId: "positions_terms",
      lessonNumber: 3,
      lessonTitle: "Positions & Action Terms",
      conceptTag: "Early Position Strategy",
      teachCard: {
        headline: "UTG plays tightest; BTN plays widest",
        explanation:
          "UTG (first to act before the flop) has 5 opponents still left to act behind them who might wake up with AA/KK. So UTG plays only ~16% of hands, while BTN plays ~45%.",
        example: "K9o is usually a fold in UTG, but a clear raise on the Button.",
      },
      highlightSeats: { hero: "UTG" },
      prompt: "Why should you fold marginal hands in UTG that you would gladly raise on the BTN?",
      choices: [
        { id: "a", label: "Because UTG has 5 players left to act behind you and acts OOP postflop" },
        { id: "b", label: "Because UTG is forced to post the Big Blind" },
        { id: "c", label: "Because UTG cards are worth fewer points" },
      ],
      correctChoiceId: "a",
      explanation: "With 5 players still behind you, the chance someone holds a strong hand is much higher — and you'll also often be Out of Position (OOP) postflop.",
    },
    {
      id: "pos-3bet-meaning",
      lessonId: "positions_terms",
      lessonNumber: 3,
      lessonTitle: "Positions & Action Terms",
      conceptTag: "Open & 3-Bet",
      teachCard: {
        headline: "What is a '3-Bet'?",
        explanation:
          "Preflop, the forced Big Blind counts as bet #1. The first player to raise ('Open Raise') is bet #2. Anyone who RE-raises that open is making a '3-Bet'!",
        keyFormula: "BB (1) → Open Raise (2) → 3-Bet (3) → 4-Bet (4)",
        example: "CO opens to 2.5 bb, BTN re-raises to 8 bb → BTN made a 3-Bet.",
      },
      highlightSeats: { hero: "BTN", villain: "CO" },
      prompt: "CO opens to 2.5 bb. You re-raise from the Button to 8 bb. What is your move called?",
      choices: [
        { id: "a", label: "A C-Bet (Continuation Bet)" },
        { id: "b", label: "A 3-Bet" },
        { id: "c", label: "A 4-Bet" },
        { id: "d", label: "A Limp" },
      ],
      correctChoiceId: "b",
      explanation: "The Big Blind is bet #1, CO's open raise is bet #2, so your re-raise to 8 bb is a 3-Bet!",
    },
    {
      id: "pos-cbet-meaning",
      lessonId: "positions_terms",
      lessonNumber: 3,
      lessonTitle: "Positions & Action Terms",
      conceptTag: "C-Bet",
      teachCard: {
        headline: "What is a 'C-Bet' (Continuation Bet)?",
        explanation:
          "If you were the aggressor who raised before the flop, and you bet again on the flop, that bet is called a Continuation Bet (C-Bet).",
        example: "You raise preflop on BTN, BB calls, flop comes A-7-2, BB checks, you bet 33% pot → C-Bet!",
      },
      prompt: "When is a flop bet called a 'C-Bet'?",
      choices: [
        { id: "a", label: "When the player who raised preflop bets again on the flop" },
        { id: "b", label: "Only when you make a flush on the flop" },
        { id: "c", label: "When someone goes all-in on the river" },
      ],
      correctChoiceId: "a",
      explanation: "C-Bet = Continuation Bet: continuing the aggression you started with a preflop raise.",
    },
  ];
}

// ============================================================================
// Lesson 4: Equity (Eq), Outs & Rule of 2 & 4
// ============================================================================
function buildEquityQuestions(rng: Rng): BasicsQuestion[] {
  const s = shuffleArray([0, 1, 2, 3], rng);
  const sMain = s[0];
  const s1 = s[1];
  const s2 = s[2];
  const s3 = s[3];

  const fdBoard = [card(13, sMain), card(8, sMain), card(4, s1), card(2, s2)];
  const fdHero: [PokerCard, PokerCard] = [card(14, sMain), card(11, sMain)];

  const oesdBoard = [card(8, sMain), card(7, s1), card(3, s2)];
  const oesdHero: [PokerCard, PokerCard] = [card(10, s3), card(9, s1)];

  return [
    {
      id: "eq-plain-english",
      lessonId: "equity_outs",
      lessonNumber: 4,
      lessonTitle: "Equity (Eq), Outs & Rule of 2/4",
      conceptTag: "What is Equity (Eq)?",
      teachCard: {
        headline: "What is 'Eq' (Equity)?",
        explanation:
          "Equity (Eq) is simply your fair percentage chance of winning the pot if no more bets happen and the remaining cards are dealt out.",
        keyFormula: "Eq = (Chance to win) + ½ × (Chance to tie)",
        example: "If the pot is 100 bb and you have 30% Eq, your fair share of that pot is 30 bb.",
      },
      prompt: "If your hand has 25% Equity (Eq) in a 100 bb pot, what does that mean?",
      choices: [
        { id: "a", label: "You will win roughly 1 out of 4 times (fair share = 25 bb)" },
        { id: "b", label: "You must bet 25 bb on the next street" },
        { id: "c", label: "You are guaranteed to lose 75 bb" },
      ],
      correctChoiceId: "a",
      explanation: "Equity = your percentage share of the pot over the long run. 25% Eq means you win about 1 in 4 times, worth 25 bb out of a 100 bb pot.",
    },
    {
      id: "eq-flush-outs",
      lessonId: "equity_outs",
      lessonNumber: 4,
      lessonTitle: "Equity (Eq), Outs & Rule of 2/4",
      conceptTag: "Counting Flush Outs",
      teachCard: {
        headline: "Counting Flush Draw Outs",
        explanation:
          "A deck has 13 cards of each suit. If you see 4 cards of your suit (2 in your hand + 2 on the board), subtract 4 from 13 to get your outs!",
        keyFormula: "13 cards of suit − 4 you already see = 9 outs",
        example: "9 flush cards remain unseen in the deck.",
      },
      board: fdBoard,
      heroCards: fdHero,
      prompt: "You hold 2 cards of the flush suit and 2 more are on the Turn board. How many flush outs remain?",
      choices: [
        { id: "a", label: "4 outs" },
        { id: "b", label: "8 outs" },
        { id: "c", label: "9 outs" },
        { id: "d", label: "13 outs" },
      ],
      correctChoiceId: "c",
      explanation: "13 − 4 = 9 flush cards left in the deck. Every single one of those 9 cards completes your Ace-high flush!",
    },
    {
      id: "eq-rule-of-2",
      lessonId: "equity_outs",
      lessonNumber: 4,
      lessonTitle: "Equity (Eq), Outs & Rule of 2/4",
      conceptTag: "Rule of 2 (Turn)",
      teachCard: {
        headline: "Rule of 2 (Turn → River)",
        explanation:
          "On the Turn, only 1 card is left to come. Multiply your outs by 2 to instantly estimate your Equity (%) — no calculator needed!",
        keyFormula: "Turn → River Eq ≈ Outs × 2%",
        example: "Flush draw (9 outs) on the Turn → 9 × 2 = 18% (exact is ~20%).",
      },
      board: fdBoard,
      heroCards: fdHero,
      prompt: "Using the Rule of 2, about what Equity % does a 9-out flush draw have on the Turn?",
      choices: [
        { id: "a", label: "~9%" },
        { id: "b", label: "~18%" },
        { id: "c", label: "~36%" },
        { id: "d", label: "~50%" },
      ],
      correctChoiceId: "b",
      explanation: "On the Turn (1 card left): 9 outs × 2 = ~18% Equity (exact is 9 ÷ 44 ≈ 20.5%, super close!).",
    },
    {
      id: "eq-rule-of-4",
      lessonId: "equity_outs",
      lessonNumber: 4,
      lessonTitle: "Equity (Eq), Outs & Rule of 2/4",
      conceptTag: "Rule of 4 (Flop)",
      teachCard: {
        headline: "Rule of 4 (Flop → River)",
        explanation:
          "On the Flop, you get TWO chances to hit (Turn + River), so multiply your outs by 4! An Open-Ended Straight Draw (like 9-T on 8-7-3) has 8 outs (four 6s + four Js).",
        keyFormula: "Flop → River Eq ≈ Outs × 4%",
        example: "Open-Ended Straight Draw (8 outs) on the Flop → 8 × 4 = ~32% Eq.",
      },
      board: oesdBoard,
      heroCards: oesdHero,
      prompt: "You flop an Open-Ended Straight Draw (8 outs: any 6 or J). Using Rule of 4, what is your Flop→River Eq?",
      choices: [
        { id: "a", label: "~16%" },
        { id: "b", label: "~24%" },
        { id: "c", label: "~32%" },
        { id: "d", label: "~48%" },
      ],
      correctChoiceId: "c",
      explanation: "On the Flop (2 cards to come): 8 outs × 4 = ~32% Equity (exact is ~31.5%).",
    },
  ];
}

// ============================================================================
// Lesson 5: Pot Odds & Golden Call/Fold Rule
// ============================================================================
function buildPotOddsQuestions(): BasicsQuestion[] {
  return [
    {
      id: "po-half-pot",
      lessonId: "pot_odds_rule",
      lessonNumber: 5,
      lessonTitle: "Pot Odds: Call or Fold?",
      conceptTag: "Pot Odds Formula",
      teachCard: {
        headline: "What are Pot Odds?",
        explanation:
          "Pot Odds tell you the exact break-even Equity % you need to call a bet. Always divide what you must pay by the FINAL pot size (including your call!).",
        keyFormula: "Required Eq % = Call ÷ (Pot Now + Call)",
        example: "Pot is 15 bb (after Villain's 5 bb bet). You pay 5 bb → 5 ÷ (15 + 5) = 5 ÷ 20 = 25%.",
      },
      prompt: "Pot before bet is 10 bb. Villain bets 5 bb (pot is now 15 bb). What Eq % do you need to call 5 bb?",
      choices: [
        { id: "a", label: "20%" },
        { id: "b", label: "25%" },
        { id: "c", label: "33%" },
        { id: "d", label: "50%" },
      ],
      correctChoiceId: "b",
      explanation: "You pay 5 bb into a final pot of 15 + 5 = 20 bb. 5 ÷ 20 = 25% Equity needed! (Half-pot bet always = 25%.)",
    },
    {
      id: "po-full-pot",
      lessonId: "pot_odds_rule",
      lessonNumber: 5,
      lessonTitle: "Pot Odds: Call or Fold?",
      conceptTag: "Full-Pot Bet Odds",
      teachCard: {
        headline: "Memorize the big 3 bet sizes",
        explanation:
          "Instead of dividing every hand at the table, memorize these three golden numbers:",
        keyFormula: "33% pot → 20% Eq · 50% pot → 25% Eq · 100% pot → 33% Eq",
        example: "Full-pot bet of 10 bb into 10 bb: final pot is 30 bb, 10 ÷ 30 = 33%.",
      },
      prompt: "Villain bets FULL POT (10 bb into a 10 bb pot). What Equity % do you need to call?",
      choices: [
        { id: "a", label: "20%" },
        { id: "b", label: "25%" },
        { id: "c", label: "33%" },
        { id: "d", label: "50%" },
      ],
      correctChoiceId: "c",
      explanation: "Final pot = 10 + 10 + 10 = 30 bb. You pay 10 bb: 10 ÷ 30 = 33.3% Equity needed!",
    },
    {
      id: "po-golden-call",
      lessonId: "pot_odds_rule",
      lessonNumber: 5,
      lessonTitle: "Pot Odds: Call or Fold?",
      conceptTag: "Call vs Fold Rule",
      teachCard: {
        headline: "The Golden Rule: Compare Eq vs Required Eq",
        explanation:
          "If your hand's Equity is HIGHER than the Pot Odds % needed, calling makes money long-term. If it's LOWER, folding saves chips.",
        keyFormula: "Eq > Required Eq → CALL · Eq < Required Eq → FOLD",
        example: "Need 20% Eq and have a 32% draw → Easy CALL!",
      },
      prompt: "You need 20% Eq to call a small bet. Your flush draw on the Turn has ~20.5% Eq (plus implied odds). What's the play?",
      choices: [
        { id: "a", label: "Call (your Eq beats the price!)" },
        { id: "b", label: "Fold (you only win 1 in 5 times)" },
      ],
      correctChoiceId: "a",
      explanation: "You don't need to win most of the time! Winning ~20.5% when the price only demands 20% is already profitable — even before winning extra chips on the River.",
    },
    {
      id: "po-golden-fold",
      lessonId: "pot_odds_rule",
      lessonNumber: 5,
      lessonTitle: "Pot Odds: Call or Fold?",
      conceptTag: "Pot Odds Discipline",
      teachCard: {
        headline: "Don't chase weak draws against huge bets",
        explanation:
          "A gutshot straight draw only has 4 outs (~8% on the Turn). Facing a full-pot bet (needing 33% Eq), calling burns money rapidly.",
        example: "8% Eq vs 33% needed → Clear FOLD!",
      },
      prompt: "You have a gutshot on the Turn (~8% Eq) and Villain bets full pot (requiring 33% Eq). What's the play?",
      choices: [
        { id: "a", label: "Call and hope to hit" },
        { id: "b", label: "Fold (8% is far below 33%)" },
      ],
      correctChoiceId: "b",
      explanation: "8% is 4× lower than the 33% needed. Discipline — folding weak draws vs big bets — is where winning players make most of their edge.",
    },
  ];
}

// ============================================================================
// Lesson 6: Expected Value (EV) & Bluffing Basics
// ============================================================================
function buildEvQuestions(): BasicsQuestion[] {
  return [
    {
      id: "ev-meaning",
      lessonId: "ev_bluffing",
      lessonNumber: 6,
      lessonTitle: "Expected Value (EV) & Bluffs",
      conceptTag: "What is EV?",
      teachCard: {
        headline: "What is 'EV' (Expected Value)?",
        explanation:
          "EV measures the AVERAGE bb you win or lose if you repeat a play many times. Good poker isn't about winning every hand — it's about picking the highest-EV play.",
        keyFormula: "EV(Fold) = 0 bb · Positive (+EV) earns money · Negative (−EV) loses money",
        example: "Calling with +3 bb EV beats folding (0 bb EV), even though you still lose some individual pots.",
      },
      prompt: "A call has +3 bb EV, while folding is 0 bb EV. You make the call and lose this one hand. Was calling a mistake?",
      choices: [
        { id: "a", label: "Yes — any play that loses a hand is a mistake" },
        { id: "b", label: "No — judge decisions by EV, not one lucky or unlucky result" },
      ],
      correctChoiceId: "b",
      explanation: "Correct! In poker, variance causes short-term losses. Always choose the highest-EV play — over hundreds of hands, +EV decisions print profit.",
    },
    {
      id: "ev-call-calc",
      lessonId: "ev_bluffing",
      lessonNumber: 6,
      lessonTitle: "Expected Value (EV) & Bluffs",
      conceptTag: "Simple Call EV",
      teachCard: {
        headline: "How to calculate EV(Call)",
        explanation:
          "Multiply the chance you win by the pot you win, then subtract the chance you lose times the call cost.",
        keyFormula: "EV(Call) = (Eq × Pot Now) − ((1 − Eq) × Call)",
        example: "50% Eq, call 10 bb into 30 bb: (0.5 × 30) − (0.5 × 10) = 15 − 5 = +10 bb.",
      },
      prompt: "You have 50% Eq (coin flip). The pot in the middle is 30 bb, and you call 10 bb. What is EV(Call)?",
      choices: [
        { id: "a", label: "0 bb" },
        { id: "b", label: "+5 bb" },
        { id: "c", label: "+10 bb" },
        { id: "d", label: "+20 bb" },
      ],
      correctChoiceId: "c",
      explanation: "Half the time you win 30 bb (+15 bb). Half the time you lose 10 bb (−5 bb). Net EV = +15 − 5 = +10 bb!",
    },
    {
      id: "ev-bluff-be",
      lessonId: "ev_bluffing",
      lessonNumber: 6,
      lessonTitle: "Expected Value (EV) & Bluffs",
      conceptTag: "Bluff Break-Even %",
      teachCard: {
        headline: "How often must a pure bluff work?",
        explanation:
          "When you bet with 0% chance to win if called, your bluff breaks even when Villain folds at least Bet ÷ (Pot + Bet) of the time.",
        keyFormula: "Bluff Break-Even % = Bet ÷ (Pot + Bet)",
        example: "Bet 10 bb into 10 bb (full pot) → 10 ÷ 20 = 50% folds needed.",
      },
      prompt: "You bluff 10 bb (full pot) into a 10 bb pot with zero showdown chance. How often must Villain fold to break even?",
      choices: [
        { id: "a", label: "25%" },
        { id: "b", label: "33%" },
        { id: "c", label: "50%" },
        { id: "d", label: "75%" },
      ],
      correctChoiceId: "c",
      explanation: "Risk 10 bb to win 10 bb: 10 ÷ (10 + 10) = 50%. Notice a smaller half-pot bluff only needs 33% folds!",
    },
    {
      id: "ev-station-exploit",
      lessonId: "ev_bluffing",
      lessonNumber: 6,
      lessonTitle: "Expected Value (EV) & Bluffs",
      conceptTag: "Exploiting Opponents",
      teachCard: {
        headline: "Match strategy to opponent type",
        explanation:
          "A Calling Station calls far too wide (almost never folds). A Nit folds too much. Profit comes from exploiting the exact mistake they make!",
        example: "Never bluff a Calling Station — bet BIG with strong hands for value.",
      },
      prompt: "You're facing a 'Calling Station' who calls almost every bet on the river. How should you adjust?",
      choices: [
        { id: "a", label: "Bluff way more often to scare them" },
        { id: "b", label: "Stop bluffing and bet larger with your good hands for value" },
        { id: "c", label: "Check down even your strongest flushes" },
      ],
      correctChoiceId: "b",
      explanation: "Against someone who won't fold, bluffs burn bb while big value bets print huge EV!",
    },
  ];
}

export function buildBasicsDeck(
  lessonId: BasicsLessonId,
  rng: Rng,
): BasicsQuestion[] {
  const byLesson: Record<Exclude<BasicsLessonId, "all">, BasicsQuestion[]> = {
    blinds_bb: buildBlindsQuestions(rng),
    hand_ranks: buildHandRankQuestions(rng),
    positions_terms: buildPositionsQuestions(),
    equity_outs: buildEquityQuestions(rng),
    pot_odds_rule: buildPotOddsQuestions(),
    ev_bluffing: buildEvQuestions(),
  };

  if (lessonId !== "all") {
    return byLesson[lessonId];
  }

  // Guided path: 2 core questions from each lesson in exact order (12 total)
  return [
    byLesson.blinds_bb[0],
    byLesson.blinds_bb[1],
    byLesson.hand_ranks[0],
    byLesson.hand_ranks[1],
    byLesson.positions_terms[0],
    byLesson.positions_terms[2],
    byLesson.equity_outs[0],
    byLesson.equity_outs[2],
    byLesson.pot_odds_rule[0],
    byLesson.pot_odds_rule[2],
    byLesson.ev_bluffing[0],
    byLesson.ev_bluffing[1],
  ];
}
