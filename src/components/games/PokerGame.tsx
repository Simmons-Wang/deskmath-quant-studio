"use client";

import React, {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { AlertTriangle, Award, CheckCircle2, ChevronDown, Zap } from "lucide-react";
import { attachValidationSync } from "@/lib/client/validation";
import {
  BASICS_LESSONS,
  buildBasicsDeck,
  POKER_GLOSSARY,
  type BasicsLessonId,
  type BasicsQuestion,
} from "@/lib/games/pokerGame/basicsLessons";
import {
  formatCardShort,
  formatHandNotation,
  type PokerCard,
} from "@/lib/games/pokerGame/cards";
import {
  potOddsFromCurrentPot,
  round2,
} from "@/lib/games/pokerGame/equity";
import { analyzeDraws } from "@/lib/games/pokerGame/evaluator";
import {
  generatePreflopSpot,
  SIX_MAX_POSITIONS,
  type PreflopAction,
  type PreflopSpot,
} from "@/lib/games/pokerGame/preflopRanges";
import {
  createPokerSession,
  POKER_DIFFICULTIES,
  recordPokerRound,
  resolvePokerDifficulty,
  scoreDecisionEdgeBb,
  summarizePokerSession,
  type PokerDifficulty,
  type PokerDifficultyKey,
  type PokerMode,
  type PokerSession,
} from "@/lib/games/pokerGame/session";
import {
  generateOddsSpot,
  generatePostflopSpot,
  VILLAIN_ARCHETYPES,
  type OddsSpot,
  type PostflopSpot,
  type VillainArchetype,
} from "@/lib/games/pokerGame/spotGenerator";
import {
  applyHeroAction,
  createLiveHand,
  formatLiveHandConceptLabel,
  getLegalActions,
  visibleBoard,
  type LiveHandState,
  type TableAction,
} from "@/lib/games/pokerGame/tableEngine";
import { fmtBb, pnlToneClass } from "./format";
import { GameTimerBar } from "./GameTimerBar";
import { PlayingTile, type TileUnit } from "./PlayingTile";
import type { GameComponentProps } from "./types";

type Screen = "setup" | "round" | "summary";
type OpponentSelection = VillainArchetype | "mixed";

const MODE_OPTIONS: readonly {
  id: PokerMode;
  label: string;
  desc: string;
}[] = [
  {
    id: "basics",
    label: "1. Poker Basics (Lessons)",
    desc: "Start here! Plain-English lessons on bb, Eq, EV, hand ranks, and pot odds.",
  },
  {
    id: "pot_odds",
    label: "2. Odds & EV Calc",
    desc: "Clean outs, Rule of 2 & 4, pot odds, and exact Call/Raise EV math.",
  },
  {
    id: "preflop_gto",
    label: "3. Preflop Ranges",
    desc: "6-max 100 bb RFI, 3-bet, and 4-bet spots with 13×13 range charts.",
  },
  {
    id: "postflop_spot",
    label: "4. Postflop Decisions",
    desc: "Bluff-catching, MDF, blockers, river sizing, and flop c-bet strategy.",
  },
  {
    id: "live_table",
    label: "5. Live Table",
    desc: "Heads-up 100 bb play vs AI archetypes with post-hand EV audits.",
  },
] as const;

const DIFF_ORDER: readonly PokerDifficultyKey[] = [
  "easy",
  "medium",
  "hard",
  "custom",
] as const;

const DIFF_LABELS: Record<PokerDifficultyKey, string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  custom: "Custom",
};

const OPPONENT_OPTIONS: readonly {
  id: OpponentSelection;
  label: string;
}[] = [
  { id: "mixed", label: "Mixed Table" },
  { id: "tag", label: "Balanced TAG" },
  { id: "station", label: "Calling Station" },
  { id: "nit", label: "Nit (Tight)" },
  { id: "lag", label: "LAG / Maniac" },
] as const;

const ARCHETYPE_LIST: readonly VillainArchetype[] = [
  "tag",
  "nit",
  "station",
  "lag",
] as const;

function toCardTile(card: PokerCard, hidden = false): TileUnit {
  return {
    kind: "card",
    rank: card.rankLabel,
    suit: card.suit,
    symbol: card.symbol,
    color: card.color,
    value: card.rank,
    hidden,
  };
}

interface OddsRevealState {
  chosenActionId: "fold" | "call" | "raise" | "skip";
  decisionCorrect: boolean;
  calcResults: Array<{
    label: string;
    userText: string;
    expectedText: string;
    ok: boolean;
  }>;
  calcAllCorrect: boolean;
  evDeltaBb: number;
  netBb: number;
}

interface PreflopRevealState {
  chosenAction: PreflopAction | "skip";
  decisionCorrect: boolean;
  evDeltaBb: number;
  netBb: number;
}

interface PostflopRevealState {
  chosenActionId: string;
  decisionCorrect: boolean;
  evDeltaBb: number;
  netBb: number;
}

export function PokerGame({
  stats,
  showTimingBar,
  onSessionComplete,
  onActiveChange,
  announce,
}: GameComponentProps) {
  const uid = useId();
  const roundsSliderId = `${uid}-rounds`;
  const timeSliderId = `${uid}-time`;
  const hintsCheckId = `${uid}-hints`;
  const customBetId = `${uid}-custom-bet`;

  const [screen, setScreen] = useState<Screen>("setup");
  const [mode, setMode] = useState<PokerMode>("basics");
  const [basicsLessonId, setBasicsLessonId] = useState<BasicsLessonId>("all");
  const [difficultyKey, setDifficultyKey] =
    useState<PokerDifficultyKey>("medium");
  const [customRounds, setCustomRounds] = useState(6);
  const [customTime, setCustomTime] = useState(30);
  const [customHints, setCustomHints] = useState(true);
  const [opponentSel, setOpponentSel] = useState<OpponentSelection>("mixed");

  const [activeConfig, setActiveConfig] = useState<{
    mode: PokerMode;
    basicsLessonId: BasicsLessonId;
    difficulty: PokerDifficulty;
    opponentSel: OpponentSelection;
  }>({
    mode: "basics",
    basicsLessonId: "all",
    difficulty: POKER_DIFFICULTIES.easy,
    opponentSel: "mixed",
  });

  const [roundNum, setRoundNum] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [sessionSnapshot, setSessionSnapshot] = useState<PokerSession | null>(
    null,
  );
  const [runningNetBb, setRunningNetBb] = useState(0);

  // Mode-specific round states
  const [basicsDeck, setBasicsDeck] = useState<BasicsQuestion[]>([]);
  const [basicsChoiceId, setBasicsChoiceId] = useState<string | null>(null);

  const [oddsSpot, setOddsSpot] = useState<OddsSpot | null>(null);
  const [calcInputs, setCalcInputs] = useState<Record<string, string>>({});
  const [oddsReveal, setOddsReveal] = useState<OddsRevealState | null>(null);

  const [preflopSpot, setPreflopSpot] = useState<PreflopSpot | null>(null);
  const [preflopReveal, setPreflopReveal] = useState<PreflopRevealState | null>(
    null,
  );

  const [postflopSpot, setPostflopSpot] = useState<PostflopSpot | null>(null);
  const [postflopReveal, setPostflopReveal] =
    useState<PostflopRevealState | null>(null);

  const [liveHand, setLiveHand] = useState<LiveHandState | null>(null);
  const [customBetText, setCustomBetText] = useState("");
  const [betError, setBetError] = useState<string | null>(null);

  const oddsFormRef = useRef<HTMLFormElement>(null);
  const sessionRef = useRef<PokerSession | null>(null);
  const cfgRef = useRef(activeConfig);
  const roundNumRef = useRef(0);
  const roundStartRef = useRef(0);
  const lockedRef = useRef(false);
  const sessionSavedRef = useRef(false);
  const intervalRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      onActiveChange(false);
    };
  }, [clearTimers, onActiveChange]);

  useEffect(() => {
    if (
      screen === "round" &&
      activeConfig.mode === "pot_odds" &&
      !oddsReveal &&
      oddsFormRef.current
    ) {
      return attachValidationSync(oddsFormRef.current);
    }
    return undefined;
  }, [screen, activeConfig.mode, oddsReveal, roundNum]);

  const startTimer = useCallback(
    (limitSec: number, onTimeout: () => void) => {
      clearTimers();
      setTimeRemaining(limitSec);
      if (limitSec <= 0) return;

      const startMs = performance.now();
      intervalRef.current = window.setInterval(() => {
        const elapsed = (performance.now() - startMs) / 1000;
        const left = Math.max(0, limitSec - elapsed);
        setTimeRemaining(left);
        if (left <= 0) {
          clearTimers();
          onTimeout();
        }
      }, 100);
    },
    [clearTimers],
  );

  const finalizeSession = useCallback(() => {
    clearTimers();
    const sess = sessionRef.current;
    if (!sess) return;
    const snap: PokerSession = {
      ...sess,
      records: [...sess.records],
    };
    setSessionSnapshot(snap);
    setScreen("summary");
    onActiveChange(false);

    if (!sessionSavedRef.current) {
      sessionSavedRef.current = true;
      const summary = summarizePokerSession(snap);
      void onSessionComplete({
        gameId: "poker_ev",
        mode: snap.mode,
        difficulty: snap.difficulty.label,
        rounds: summary.totalRounds,
        netPnl: summary.netBb,
        unit: "bb",
        place: null,
        accuracyPct: summary.decisionAccuracyPct,
        avgSpeedSec: summary.avgSpeedSec,
        metrics: {
          evLeakedBb: summary.evLeakedBb,
          ...(summary.calcAccuracyPct !== null
            ? { calcAccuracyPct: summary.calcAccuracyPct }
            : {}),
        },
      });
    }
  }, [clearTimers, onActiveChange, onSessionComplete]);

  const appendRecordAndSync = useCallback(
    (record: Parameters<typeof recordPokerRound>[1]) => {
      const sess = sessionRef.current;
      if (!sess) return;
      recordPokerRound(sess, record);
      const snap: PokerSession = { ...sess, records: [...sess.records] };
      sessionRef.current = snap;
      setSessionSnapshot(snap);
      const net = snap.records.reduce((s, r) => s + r.netBb, 0);
      setRunningNetBb(round2(net));
    },
    [],
  );

  const resolveOddsDecision = useCallback(
    (actionId: "fold" | "call" | "raise" | "skip", spot: OddsSpot, inputs: Record<string, string>) => {
      if (lockedRef.current) return;
      lockedRef.current = true;
      clearTimers();

      const speedSec = round2((performance.now() - roundStartRef.current) / 1000);
      const isSkip = actionId === "skip";
      const calcResults = spot.calcPrompts.map((p) => {
        const raw = (inputs[p.kind] ?? "").trim();
        const cleaned = raw.replace(/[%,+]/g, "").trim();
        const parsed = cleaned === "" ? NaN : Number(cleaned);
        const ok =
          !isSkip &&
          Number.isFinite(parsed) &&
          Math.abs(parsed - p.expected) <= p.tolerance;
        return {
          label: p.label,
          userText: raw === "" ? "—" : `${raw}${p.unit === "%" && !raw.includes("%") ? "%" : ""}`,
          expectedText: `${p.expected} ${p.unit}`,
          ok,
        };
      });
      const calcAllCorrect = calcResults.every((c) => c.ok);

      const sorted = [...spot.actions].sort((a, b) => b.evBb - a.evBb);
      const best = sorted[0];
      const secondBest = sorted[1] ?? best;
      const chosen = spot.actions.find((a) => a.id === actionId);
      const chosenEv = isSkip ? Math.min(0, secondBest.evBb - 0.5) : (chosen?.evBb ?? 0);
      const decisionCorrect = !isSkip && actionId === spot.bestActionId;
      const scored = scoreDecisionEdgeBb(
        best.evBb,
        chosenEv,
        secondBest.evBb,
        isSkip ? false : calcAllCorrect,
      );

      setOddsReveal({
        chosenActionId: actionId,
        decisionCorrect,
        calcResults,
        calcAllCorrect,
        evDeltaBb: scored.evDeltaBb,
        netBb: scored.netBb,
      });

      appendRecordAndSync({
        round: roundNumRef.current,
        label: spot.title,
        conceptTag: spot.conceptTag,
        chosenLabel: isSkip ? "Skipped" : (chosen?.label ?? actionId),
        bestLabel: best.label,
        decisionCorrect,
        calcCorrect: isSkip ? false : calcAllCorrect,
        evDeltaBb: scored.evDeltaBb,
        netBb: scored.netBb,
        speedSec,
        note: spot.strategyBullets[0] ?? "",
      });

      announce(
        decisionCorrect
          ? `Correct decision: ${best.label}.`
          : `Best decision was ${best.label}.`,
      );
    },
    [announce, appendRecordAndSync, clearTimers],
  );

  const resolvePreflopDecision = useCallback(
    (action: PreflopAction | "skip", spot: PreflopSpot) => {
      if (lockedRef.current) return;
      lockedRef.current = true;
      clearTimers();

      const speedSec = round2((performance.now() - roundStartRef.current) / 1000);
      const isSkip = action === "skip";
      const sorted = [...spot.options].sort((a, b) => b.evBb - a.evBb);
      const best = sorted[0];
      const secondBest = sorted[1] ?? best;
      const chosen = spot.options.find((o) => o.action === action);
      const decisionCorrect =
        !isSkip && spot.acceptableActions.includes(action);
      const chosenEv = isSkip
        ? secondBest.evBb - 0.35
        : decisionCorrect
          ? best.evBb
          : (chosen?.evBb ?? -0.5);
      const scored = scoreDecisionEdgeBb(
        best.evBb,
        chosenEv,
        secondBest.evBb,
        null,
      );

      setPreflopReveal({
        chosenAction: action,
        decisionCorrect,
        evDeltaBb: scored.evDeltaBb,
        netBb: scored.netBb,
      });

      appendRecordAndSync({
        round: roundNumRef.current,
        label: `${spot.notation} · ${spot.spotLabel}`,
        conceptTag: spot.scenario === "rfi" ? "Preflop RFI Ranges" : spot.scenario === "vs_open" ? "Facing Open Strategy" : "Facing 3-Bet Strategy",
        chosenLabel: isSkip ? "Skipped" : (chosen?.label ?? action),
        bestLabel: best.label,
        decisionCorrect,
        calcCorrect: null,
        evDeltaBb: scored.evDeltaBb,
        netBb: scored.netBb,
        speedSec,
        note: spot.mixNote ?? spot.strategyBullets[0] ?? "",
      });

      announce(
        decisionCorrect
          ? `Optimal preflop play for ${spot.notation}.`
          : `Recommended play was ${best.label} for ${spot.notation}.`,
      );
    },
    [announce, appendRecordAndSync, clearTimers],
  );

  const resolvePostflopDecision = useCallback(
    (actionId: string, spot: PostflopSpot) => {
      if (lockedRef.current) return;
      lockedRef.current = true;
      clearTimers();

      const speedSec = round2((performance.now() - roundStartRef.current) / 1000);
      const isSkip = actionId === "skip";
      const sorted = [...spot.actions].sort((a, b) => b.evBb - a.evBb);
      const best = sorted[0];
      const secondBest = sorted[1] ?? best;
      const chosen = spot.actions.find((a) => a.id === actionId);
      const decisionCorrect = !isSkip && actionId === spot.bestActionId;
      const chosenEv = isSkip ? secondBest.evBb - 0.5 : (chosen?.evBb ?? 0);
      const scored = scoreDecisionEdgeBb(
        best.evBb,
        chosenEv,
        secondBest.evBb,
        null,
      );

      setPostflopReveal({
        chosenActionId: actionId,
        decisionCorrect,
        evDeltaBb: scored.evDeltaBb,
        netBb: scored.netBb,
      });

      appendRecordAndSync({
        round: roundNumRef.current,
        label: spot.title,
        conceptTag: spot.conceptTag,
        chosenLabel: isSkip ? "Skipped" : (chosen?.label ?? actionId),
        bestLabel: best.label,
        decisionCorrect,
        calcCorrect: null,
        evDeltaBb: scored.evDeltaBb,
        netBb: scored.netBb,
        speedSec,
        note: spot.strategyBullets[0] ?? "",
      });

      announce(
        decisionCorrect
          ? `Best postflop line: ${best.label}.`
          : `Highest-EV line was ${best.label}.`,
      );
    },
    [announce, appendRecordAndSync, clearTimers],
  );

  const commitFinishedLiveHand = useCallback(
    (hand: LiveHandState) => {
      clearTimers();
      const speedSec = round2((performance.now() - roundStartRef.current) / 1000);
      const leakCount = hand.audits.filter((a) => a.grade === "leak").length;
      const decisionCorrect = leakCount === 0;
      const firstLeak = hand.audits.find((a) => a.grade === "leak");

      appendRecordAndSync({
        round: roundNumRef.current,
        label: formatLiveHandConceptLabel(hand),
        conceptTag: firstLeak
          ? `Live ${firstLeak.street.toUpperCase()} Decision`
          : `Live Play vs ${VILLAIN_ARCHETYPES[hand.archetype].shortLabel}`,
        chosenLabel: `${hand.audits.length} actions`,
        bestLabel: decisionCorrect ? "Leak-free" : `${leakCount} leak${leakCount > 1 ? "s" : ""}`,
        decisionCorrect,
        calcCorrect: null,
        evDeltaBb: decisionCorrect ? 0 : round2(-leakCount * 1.5),
        netBb: hand.handNetBb,
        speedSec,
        note: hand.summaryNote,
      });
      announce(hand.summaryNote);
    },
    [announce, appendRecordAndSync, clearTimers],
  );

  const startRound = useCallback(
    (nextRoundNum: number) => {
      const cfg = cfgRef.current;
      clearTimers();
      lockedRef.current = false;
      roundNumRef.current = nextRoundNum;
      roundStartRef.current = performance.now();
      setRoundNum(nextRoundNum);
      setOddsReveal(null);
      setPreflopReveal(null);
      setPostflopReveal(null);
      setBasicsChoiceId(null);
      setCalcInputs({});
      setCustomBetText("");
      setBetError(null);

      if (cfg.mode === "basics") {
        setScreen("round");
      } else if (cfg.mode === "pot_odds") {
        const spot = generateOddsSpot(cfg.difficulty.key, Math.random);
        setOddsSpot(spot);
        setScreen("round");
        startTimer(cfg.difficulty.timeLimitSec, () => {
          resolveOddsDecision("skip", spot, {});
        });
      } else if (cfg.mode === "preflop_gto") {
        const spot = generatePreflopSpot(cfg.difficulty.key, Math.random);
        setPreflopSpot(spot);
        setScreen("round");
        startTimer(cfg.difficulty.timeLimitSec, () => {
          resolvePreflopDecision("skip", spot);
        });
      } else if (cfg.mode === "postflop_spot") {
        const spot = generatePostflopSpot(cfg.difficulty.key, Math.random);
        setPostflopSpot(spot);
        setScreen("round");
        startTimer(cfg.difficulty.timeLimitSec, () => {
          resolvePostflopDecision("skip", spot);
        });
      } else {
        const arch: VillainArchetype =
          cfg.opponentSel === "mixed"
            ? ARCHETYPE_LIST[(nextRoundNum - 1) % ARCHETYPE_LIST.length]
            : cfg.opponentSel;
        const heroIsButton = nextRoundNum % 2 === 1;
        const hand = createLiveHand(nextRoundNum, heroIsButton, arch, Math.random);
        setLiveHand(hand);
        setScreen("round");
        if (hand.finished) {
          commitFinishedLiveHand(hand);
        }
      }
    },
    [
      clearTimers,
      commitFinishedLiveHand,
      resolveOddsDecision,
      resolvePostflopDecision,
      resolvePreflopDecision,
      startTimer,
    ],
  );

  const resolveBasicsChoice = useCallback(
    (choiceId: string, q: BasicsQuestion) => {
      if (lockedRef.current) return;
      lockedRef.current = true;
      const speedSec = round2((performance.now() - roundStartRef.current) / 1000);
      const isCorrect = choiceId === q.correctChoiceId;
      const chosen = q.choices.find((c) => c.id === choiceId);
      const best = q.choices.find((c) => c.id === q.correctChoiceId);
      setBasicsChoiceId(choiceId);

      appendRecordAndSync({
        round: roundNumRef.current,
        label: q.teachCard.headline,
        conceptTag: q.conceptTag,
        chosenLabel: chosen?.label ?? choiceId,
        bestLabel: best?.label ?? q.correctChoiceId,
        decisionCorrect: isCorrect,
        calcCorrect: null,
        evDeltaBb: 0,
        netBb: isCorrect ? 1 : 0,
        speedSec,
        note: q.explanation,
      });

      announce(
        isCorrect
          ? `Correct! ${q.explanation}`
          : `Good try — the answer is ${best?.label ?? ""}.`,
      );
    },
    [announce, appendRecordAndSync],
  );

  const startGame = useCallback(() => {
    if (mode === "basics") {
      const deck = buildBasicsDeck(basicsLessonId, Math.random);
      const lessonMeta =
        basicsLessonId === "all"
          ? null
          : BASICS_LESSONS.find((l) => l.id === basicsLessonId);
      const resolved: PokerDifficulty = {
        key: "easy",
        label: lessonMeta ? lessonMeta.shortLabel : "All 6 Lessons",
        rounds: deck.length,
        timeLimitSec: 0,
        showLiveHints: true,
      };
      const nextCfg = {
        mode,
        basicsLessonId,
        difficulty: resolved,
        opponentSel,
      };
      cfgRef.current = nextCfg;
      setActiveConfig(nextCfg);
      setBasicsDeck(deck);
      setBasicsChoiceId(null);

      const newSession = createPokerSession("basics", resolved);
      sessionRef.current = newSession;
      sessionSavedRef.current = false;
      setSessionSnapshot(newSession);
      setRunningNetBb(0);
      setOddsSpot(null);
      setPreflopSpot(null);
      setPostflopSpot(null);
      setLiveHand(null);

      onActiveChange(true);
      startRound(1);
      return;
    }

    const resolved = resolvePokerDifficulty(difficultyKey, {
      rounds: customRounds,
      timeLimitSec: customTime,
      showLiveHints: customHints,
    });
    const nextCfg = { mode, basicsLessonId, difficulty: resolved, opponentSel };
    cfgRef.current = nextCfg;
    setActiveConfig(nextCfg);

    const newSession = createPokerSession(mode, resolved);
    sessionRef.current = newSession;
    sessionSavedRef.current = false;
    setSessionSnapshot(newSession);
    setRunningNetBb(0);
    setBasicsDeck([]);
    setBasicsChoiceId(null);
    setOddsSpot(null);
    setPreflopSpot(null);
    setPostflopSpot(null);
    setLiveHand(null);

    onActiveChange(true);
    startRound(1);
  }, [
    basicsLessonId,
    customHints,
    customRounds,
    customTime,
    difficultyKey,
    mode,
    onActiveChange,
    opponentSel,
    startRound,
  ]);

  const handleNext = useCallback(() => {
    const cfg = cfgRef.current;
    if (roundNumRef.current >= cfg.difficulty.rounds) {
      finalizeSession();
      return;
    }
    startRound(roundNumRef.current + 1);
  }, [finalizeSession, startRound]);

  const handleQuit = useCallback(() => {
    clearTimers();
    onActiveChange(false);
    setScreen("setup");
    announce("Exited Poker Lab.");
  }, [announce, clearTimers, onActiveChange]);

  const handleLiveAction = useCallback(
    (action: TableAction) => {
      if (!liveHand || liveHand.finished || liveHand.actor !== "hero") return;
      setBetError(null);
      const next = applyHeroAction(liveHand, action, Math.random);
      setLiveHand(next);
      setCustomBetText("");
      if (next.finished) {
        commitFinishedLiveHand(next);
      }
    },
    [commitFinishedLiveHand, liveHand],
  );

  const handleCustomBetSubmit = () => {
    if (!liveHand) return;
    const legal = getLegalActions(liveHand);
    const parsed = Number(customBetText.trim());
    if (!Number.isFinite(parsed) || parsed < legal.minRaiseTo || parsed > legal.maxRaiseTo) {
      setBetError(
        `Enter a valid raise between ${legal.minRaiseTo} and ${legal.maxRaiseTo} bb.`,
      );
      return;
    }
    handleLiveAction({
      type: liveHand.currentBet > 0 ? "raise" : "bet",
      toAmount: round2(parsed),
    });
  };

  // Desktop keyboard shortcuts
  useEffect(() => {
    if (screen !== "round") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        return;
      }

      if (activeConfig.mode === "basics") {
        const q = basicsDeck[roundNum - 1];
        if (!q) return;
        if (basicsChoiceId === null) {
          const idx = Number(e.key) - 1;
          if (Number.isInteger(idx) && idx >= 0 && idx < q.choices.length) {
            e.preventDefault();
            resolveBasicsChoice(q.choices[idx].id, q);
          }
        } else if (e.key === "Enter") {
          e.preventDefault();
          handleNext();
        }
      } else if (activeConfig.mode === "preflop_gto" && preflopSpot) {
        if (!preflopReveal) {
          const k = e.key.toLowerCase();
          if (k === "f") {
            e.preventDefault();
            resolvePreflopDecision("fold", preflopSpot);
          } else if (k === "c" && preflopSpot.options.some((o) => o.action === "call")) {
            e.preventDefault();
            resolvePreflopDecision("call", preflopSpot);
          } else if (k === "r") {
            e.preventDefault();
            resolvePreflopDecision("raise", preflopSpot);
          }
        } else if (e.key === "Enter") {
          e.preventDefault();
          handleNext();
        }
      } else if (activeConfig.mode === "postflop_spot" && postflopSpot) {
        if (!postflopReveal) {
          const idx = Number(e.key) - 1;
          if (Number.isInteger(idx) && idx >= 0 && idx < postflopSpot.actions.length) {
            e.preventDefault();
            resolvePostflopDecision(postflopSpot.actions[idx].id, postflopSpot);
          }
        } else if (e.key === "Enter") {
          e.preventDefault();
          handleNext();
        }
      } else if (activeConfig.mode === "pot_odds" && oddsReveal && e.key === "Enter") {
        e.preventDefault();
        handleNext();
      } else if (activeConfig.mode === "live_table" && liveHand?.finished && e.key === "Enter") {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeConfig.mode,
    basicsChoiceId,
    basicsDeck,
    handleNext,
    liveHand,
    oddsReveal,
    postflopReveal,
    postflopSpot,
    preflopReveal,
    preflopSpot,
    resolveBasicsChoice,
    resolvePostflopDecision,
    resolvePreflopDecision,
    roundNum,
    screen,
  ]);

  // =========================================================================
  // SETUP SCREEN
  // =========================================================================
  if (screen === "setup") {
    return (
      <div className="workbench-grid">
        <section className="panel stack-lg" aria-labelledby={`${uid}-setup-h`}>
          <div>
            <h2 id={`${uid}-setup-h`} className="section-title">
              Poker Lab
            </h2>
            <p className="section-sub">
              Train exact Texas Hold&apos;em calculation (outs, pot odds, EV),
              GTO decision-making (MDF, blockers, sizing), and multi-street
              table strategy.
            </p>
          </div>

          <fieldset className="control-group">
            <legend>Training Mode</legend>
            <div className="poker-mode-grid">
              {MODE_OPTIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="poker-mode-card"
                  aria-pressed={mode === m.id}
                  onClick={() => setMode(m.id)}
                >
                  <span className="poker-mode-title">{m.label}</span>
                  <span className="poker-mode-desc">{m.desc}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {mode === "basics" ? (
            <fieldset className="control-group">
              <legend>Choose a Lesson</legend>
              <div className="badge-row">
                <div className="choice-chip">
                  <input
                    type="radio"
                    name={`${uid}-lesson`}
                    id={`${uid}-lesson-all`}
                    checked={basicsLessonId === "all"}
                    onChange={() => setBasicsLessonId("all")}
                  />
                  <label htmlFor={`${uid}-lesson-all`}>
                    All 6 Lessons (Guided)
                  </label>
                </div>
                {BASICS_LESSONS.map((lesson) => (
                  <div key={lesson.id} className="choice-chip">
                    <input
                      type="radio"
                      name={`${uid}-lesson`}
                      id={`${uid}-lesson-${lesson.id}`}
                      checked={basicsLessonId === lesson.id}
                      onChange={() => setBasicsLessonId(lesson.id)}
                    />
                    <label htmlFor={`${uid}-lesson-${lesson.id}`}>
                      {lesson.shortLabel}
                    </label>
                  </div>
                ))}
              </div>
              <p className="hint" style={{ marginBlockStart: "0.45rem" }}>
                {basicsLessonId === "all"
                  ? "12 quick questions walking from blinds & bb → hand ranks → 3-bet → Equity (Eq) → Pot Odds → EV. Untimed with a teach card on every step."
                  : `${
                      BASICS_LESSONS.find((l) => l.id === basicsLessonId)?.desc ?? ""
                    } (4 untimed questions with teach cards.)`}
              </p>
            </fieldset>
          ) : (
            <fieldset className="control-group">
              <legend>Difficulty</legend>
              <div className="badge-row">
                {DIFF_ORDER.map((key) => (
                  <div key={key} className="choice-chip">
                    <input
                      type="radio"
                      name={`${uid}-diff`}
                      id={`${uid}-diff-${key}`}
                      checked={difficultyKey === key}
                      onChange={() => setDifficultyKey(key)}
                    />
                    <label htmlFor={`${uid}-diff-${key}`}>
                      {DIFF_LABELS[key]}
                    </label>
                  </div>
                ))}
              </div>
              {difficultyKey !== "custom" && (
                <p className="hint" style={{ marginBlockStart: "0.4rem" }}>
                  {POKER_DIFFICULTIES[difficultyKey].rounds}{" "}
                  {mode === "live_table" ? "hands" : "spots"} ·{" "}
                  {mode === "live_table" ||
                  POKER_DIFFICULTIES[difficultyKey].timeLimitSec === 0
                    ? "Untimed"
                    : `${POKER_DIFFICULTIES[difficultyKey].timeLimitSec}s / spot`}
                  {POKER_DIFFICULTIES[difficultyKey].showLiveHints
                    ? " · Live hints on"
                    : ""}
                </p>
              )}
            </fieldset>
          )}

          {mode === "live_table" && (
            <fieldset className="control-group">
              <legend>Opponent Style</legend>
              <div className="badge-row">
                {OPPONENT_OPTIONS.map((opt) => (
                  <div key={opt.id} className="choice-chip">
                    <input
                      type="radio"
                      name={`${uid}-opp`}
                      id={`${uid}-opp-${opt.id}`}
                      checked={opponentSel === opt.id}
                      onChange={() => setOpponentSel(opt.id)}
                    />
                    <label htmlFor={`${uid}-opp-${opt.id}`}>{opt.label}</label>
                  </div>
                ))}
              </div>
              {opponentSel !== "mixed" && (
                <p className="hint" style={{ marginBlockStart: "0.4rem" }}>
                  {VILLAIN_ARCHETYPES[opponentSel].summary}
                </p>
              )}
            </fieldset>
          )}

          {mode !== "basics" && difficultyKey === "custom" && (
            <div className="divider-top stack-md">
              <div className="range-row">
                <div className="range-head">
                  <label htmlFor={roundsSliderId}>
                    Number of {mode === "live_table" ? "Hands" : "Rounds"}
                  </label>
                  <span className="mono">{customRounds}</span>
                </div>
                <input
                  id={roundsSliderId}
                  type="range"
                  min={1}
                  max={15}
                  value={customRounds}
                  onChange={(e) => setCustomRounds(Number(e.target.value))}
                />
              </div>

              {mode !== "live_table" && (
                <div className="range-row">
                  <div className="range-head">
                    <label htmlFor={timeSliderId}>Time per Spot</label>
                    <span className="mono">
                      {customTime === 0 ? "No limit" : `${customTime}s`}
                    </span>
                  </div>
                  <input
                    id={timeSliderId}
                    type="range"
                    min={0}
                    max={60}
                    step={5}
                    value={customTime}
                    onChange={(e) => setCustomTime(Number(e.target.value))}
                  />
                </div>
              )}

              <label
                htmlFor={hintsCheckId}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  cursor: "pointer",
                }}
              >
                <input
                  id={hintsCheckId}
                  type="checkbox"
                  checked={customHints}
                  onChange={(e) => setCustomHints(e.target.checked)}
                />
                <span>Show live math hints &amp; formulas</span>
              </label>
            </div>
          )}

          <div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={startGame}
            >
              <Zap size={16} aria-hidden="true" />{" "}
              {mode === "basics" ? "Start Lesson" : "Start Game"}
            </button>
          </div>
        </section>

        <aside className="workbench-sidebar stack-md">
          <section className="panel" aria-labelledby={`${uid}-stats-h`}>
            <h3
              id={`${uid}-stats-h`}
              className="section-title"
              style={{ marginBlockEnd: "0.5rem" }}
            >
              Statistics
            </h3>
            <div className="kpi-strip kpi-strip-inline kpi-strip-3">
              <div className="kpi-cell">
                <span className="kpi-label">Sessions</span>
                <span className="kpi-value">{stats.sessions}</span>
              </div>
              <div className="kpi-cell">
                <span className="kpi-label">Best</span>
                <span
                  className={`kpi-value pnl-text ${pnlToneClass(stats.bestPnl)}`}
                >
                  {fmtBb(stats.bestPnl, { sign: true })}
                </span>
              </div>
              <div className="kpi-cell">
                <span className="kpi-label">Latest</span>
                <span
                  className={`kpi-value pnl-text ${pnlToneClass(stats.latestPnl)}`}
                >
                  {fmtBb(stats.latestPnl, { sign: true })}
                </span>
              </div>
            </div>
          </section>

          <details className="disclosure-panel" open={mode === "basics"}>
            <summary>
              <span>Plain-English Glossary (bb, Eq, EV…)</span>
              <span className="disclosure-chevron" aria-hidden="true">
                <ChevronDown size={16} />
              </span>
            </summary>
            <div className="disclosure-body">
              <div className="poker-glossary-list">
                {POKER_GLOSSARY.map((entry) => (
                  <div key={entry.term} className="poker-glossary-item">
                    <div>
                      <strong className="mono">{entry.term}</strong>{" "}
                      <span className="hint">— {entry.standsFor}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--text-secondary)", lineHeight: 1.4 }}>
                      {entry.plainEnglish}
                    </p>
                    <p className="hint" style={{ margin: 0 }}>
                      e.g. {entry.example}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </details>

          <details className="disclosure-panel">
            <summary>
              <span>Poker Math &amp; Strategy Reference</span>
              <span className="disclosure-chevron" aria-hidden="true">
                <ChevronDown size={16} />
              </span>
            </summary>
            <div className="disclosure-body">
              <div
                tabIndex={0}
                role="region"
                aria-label="Pot odds and MDF cheat sheet"
                className="table-wrapper scroller"
              >
                <table className="data-table">
                  <caption>Bet Size → Pot Odds, MDF &amp; Bluff BE</caption>
                  <thead>
                    <tr>
                      <th scope="col">Bet (% pot)</th>
                      <th scope="col">Need Eq</th>
                      <th scope="col">MDF</th>
                      <th scope="col">Bluff BE</th>
                    </tr>
                  </thead>
                  <tbody className="mono">
                    <tr>
                      <td>33%</td>
                      <td>20%</td>
                      <td>75%</td>
                      <td>25%</td>
                    </tr>
                    <tr>
                      <td>50%</td>
                      <td>25%</td>
                      <td>67%</td>
                      <td>33%</td>
                    </tr>
                    <tr>
                      <td>75%</td>
                      <td>30%</td>
                      <td>57%</td>
                      <td>43%</td>
                    </tr>
                    <tr>
                      <td>100%</td>
                      <td>33%</td>
                      <td>50%</td>
                      <td>50%</td>
                    </tr>
                    <tr>
                      <td>150%</td>
                      <td>37.5%</td>
                      <td>40%</td>
                      <td>60%</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="flat-list">
                <div className="flat-row">
                  <strong style={{ fontSize: "0.84rem" }}>Rule of 2 &amp; 4</strong>
                  <span className="hint mono">
                    Turn→River: outs×2 · Flop→River: outs×4 (above 8 outs: 4×outs − (outs−8))
                  </span>
                </div>
                <div className="flat-row">
                  <strong style={{ fontSize: "0.84rem" }}>Common Outs</strong>
                  <span className="hint">
                    Flush draw 9 · OESD 8 · Gutshot 4 · Combo FD+OESD 15 · Overcards 6 · Set→Boat 7/10
                  </span>
                </div>
                <div className="flat-row">
                  <strong style={{ fontSize: "0.84rem" }}>SPR Quick Guide</strong>
                  <span className="hint">
                    &lt; 3 low (commit top pair+) · 3–8 medium · &gt; 8 deep (implied odds &amp; draws shine)
                  </span>
                </div>
              </div>
            </div>
          </details>
        </aside>
      </div>
    );
  }

  // =========================================================================
  // ACTIVE ROUND SCREEN
  // =========================================================================
  if (screen === "round") {
    const modeLabel =
      MODE_OPTIONS.find((m) => m.id === activeConfig.mode)?.label ?? "Poker Lab";
    const currentBasicsQ =
      activeConfig.mode === "basics" ? basicsDeck[roundNum - 1] ?? null : null;
    const basicsAnswered = basicsChoiceId !== null;
    const basicsCorrect =
      currentBasicsQ !== null && basicsChoiceId === currentBasicsQ.correctChoiceId;

    const renderBoardRow = (cards: readonly PokerCard[], maxSlots = 5) => (
      <div className="poker-cards-row">
        {cards.map((c) => (
          <PlayingTile key={c.id} unit={toCardTile(c, false)} variant="compact" />
        ))}
        {Array.from({ length: Math.max(0, maxSlots - cards.length) }).map(
          (_, idx) => (
            <div
              key={`empty-${idx}`}
              className="poker-card-slot-empty"
              aria-hidden="true"
            />
          ),
        )}
      </div>
    );

    return (
      <div className="stack-lg">
        <div className="game-top-bar">
          <div className="badge-row">
            <span className="status-pill is-neutral">{modeLabel}</span>
            <span className="status-pill is-neutral mono">
              {activeConfig.mode === "live_table" ? "Hand" : "Spot"} {roundNum} of{" "}
              {activeConfig.difficulty.rounds}
            </span>
            <span
              className={`status-pill mono ${runningNetBb > 0 ? "is-ok" : runningNetBb < 0 ? "is-err" : "is-neutral"}`}
            >
              Net: {fmtBb(runningNetBb, { sign: true })}
            </span>
          </div>
          <button type="button" className="btn btn-sm" onClick={handleQuit}>
            Quit
          </button>
        </div>

        {showTimingBar &&
          activeConfig.mode !== "basics" &&
          activeConfig.mode !== "live_table" && (
            <GameTimerBar
              limit={activeConfig.difficulty.timeLimitSec}
              remaining={timeRemaining}
              label="Poker Lab round time"
            />
          )}

        {/* ------------------ MODE 0: POKER BASICS (LESSONS) ------------------ */}
        {activeConfig.mode === "basics" && currentBasicsQ && (
          <section className="panel stack-lg">
            <div className="poker-lesson-card">
              <div className="badge-row">
                <span className="status-pill is-neutral">
                  Lesson {currentBasicsQ.lessonNumber} of 6 · {currentBasicsQ.lessonTitle}
                </span>
              </div>
              <h3 style={{ margin: 0, fontSize: "1.05rem" }}>
                {currentBasicsQ.teachCard.headline}
              </h3>
              <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
                {currentBasicsQ.teachCard.explanation}
              </p>
              {currentBasicsQ.teachCard.keyFormula && (
                <div className="poker-formula-pill mono">
                  {currentBasicsQ.teachCard.keyFormula}
                </div>
              )}
              <p className="hint" style={{ margin: 0 }}>
                <strong>Example:</strong> {currentBasicsQ.teachCard.example}
              </p>
            </div>

            {(currentBasicsQ.highlightSeats ||
              currentBasicsQ.board ||
              currentBasicsQ.heroCards ||
              currentBasicsQ.villainCards) && (
              <div className="poker-table-stage">
                {currentBasicsQ.highlightSeats && (
                  <div className="poker-seat-ring" aria-label="6-max table positions">
                    {SIX_MAX_POSITIONS.map((pos) => {
                      const isHero = pos === currentBasicsQ.highlightSeats?.hero;
                      const isVillain = pos === currentBasicsQ.highlightSeats?.villain;
                      return (
                        <div
                          key={pos}
                          className={`poker-seat-pill${isHero ? " is-hero" : isVillain ? " is-villain" : ""}`}
                        >
                          <span>{pos}</span>
                          <span style={{ fontSize: "0.62rem", fontWeight: 500 }}>
                            {isHero ? "YOU" : isVillain ? "VIL" : "—"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {currentBasicsQ.board && (
                  <div className="poker-hand-group">
                    <span className="hud-label">Community Board</span>
                    {renderBoardRow(currentBasicsQ.board, 5)}
                  </div>
                )}

                {(currentBasicsQ.heroCards || currentBasicsQ.villainCards) && (
                  <div className="poker-hands-split">
                    {currentBasicsQ.heroCards && (
                      <div className="poker-hand-group">
                        <span className="hud-label">Your Hand</span>
                        <div className="poker-cards-row">
                          {currentBasicsQ.heroCards.map((c) => (
                            <PlayingTile
                              key={c.id}
                              unit={toCardTile(c)}
                              variant="compact"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                    {currentBasicsQ.villainCards && (
                      <div className="poker-hand-group">
                        <span className="hud-label">Villain&apos;s Hand</span>
                        <div className="poker-cards-row">
                          {currentBasicsQ.villainCards.map((c) => (
                            <PlayingTile
                              key={c.id}
                              unit={toCardTile(c)}
                              variant="compact"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="stack-md">
              <p style={{ margin: 0, fontWeight: 600, fontSize: "1rem" }}>
                {currentBasicsQ.prompt}
              </p>

              <div className="poker-choice-list">
                {currentBasicsQ.choices.map((c, idx) => {
                  const isPicked = basicsChoiceId === c.id;
                  const isRight = c.id === currentBasicsQ.correctChoiceId;
                  const stateCls = basicsAnswered
                    ? isRight
                      ? " is-correct"
                      : isPicked
                        ? " is-wrong"
                        : ""
                    : "";
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={basicsAnswered}
                      className={`poker-choice-btn${stateCls}`}
                      onClick={() => resolveBasicsChoice(c.id, currentBasicsQ)}
                    >
                      <span className="mcq-key-badge mono">{idx + 1}</span>
                      <span>{c.label}</span>
                    </button>
                  );
                })}
              </div>

              {basicsAnswered && (
                <div className="stack-md">
                  <div
                    className={`feedback-banner ${basicsCorrect ? "feedback-ok" : "feedback-warn"}`}
                    role="status"
                  >
                    {basicsCorrect ? (
                      <CheckCircle2 size={16} aria-hidden="true" />
                    ) : (
                      <AlertTriangle size={16} aria-hidden="true" />
                    )}
                    <span>
                      {basicsCorrect ? "Spot on! (+1 bb)" : "Good try — see why below:"}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
                    {currentBasicsQ.explanation}
                  </p>
                  <div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleNext}
                    >
                      {roundNum >= activeConfig.difficulty.rounds
                        ? "Finish Lesson"
                        : "Next Question"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ------------------ MODE 1: ODDS & EV CALC ------------------ */}
        {activeConfig.mode === "pot_odds" && oddsSpot && (
          <section className="panel stack-lg">
            <div className="poker-table-stage">
              <div className="poker-meta-bar">
                <div className="badge-row">
                  <span className="status-pill is-neutral">
                    {oddsSpot.street.toUpperCase()}
                  </span>
                  <strong>{oddsSpot.title}</strong>
                </div>
                <div className="badge-row mono">
                  <span className="status-pill is-neutral">
                    Pot before bet: {oddsSpot.potBeforeBetBb} bb
                  </span>
                  <span className="status-pill is-warn">
                    Villain bets {oddsSpot.villainBetBb} bb
                  </span>
                  <span className="status-pill is-neutral">
                    Current pot: {oddsSpot.currentPotBb} bb
                  </span>
                </div>
              </div>

              <div className="poker-hand-group">
                <span className="hud-label">Board</span>
                {renderBoardRow(oddsSpot.board, 5)}
              </div>

              <div className="poker-hands-split">
                <div className="poker-hand-group">
                  <span className="hud-label">
                    Your Hand ({oddsSpot.heroHandLabel})
                  </span>
                  <div className="poker-cards-row">
                    {oddsSpot.heroCards.map((c) => (
                      <PlayingTile
                        key={c.id}
                        unit={toCardTile(c)}
                        variant="compact"
                      />
                    ))}
                  </div>
                </div>
                <div className="poker-hand-group">
                  <span className="hud-label">
                    Villain ({oddsSpot.villainHandLabel})
                  </span>
                  <div className="poker-cards-row">
                    {oddsSpot.villainCards.map((c) => (
                      <PlayingTile
                        key={c.id}
                        unit={toCardTile(c)}
                        variant="compact"
                      />
                    ))}
                  </div>
                </div>
              </div>

              <p className="hint" style={{ margin: 0, textAlign: "center" }}>
                {oddsSpot.drawNote}
                {oddsSpot.foldEquityPct !== null &&
                  ` · Assume Villain folds ${oddsSpot.foldEquityPct}% if you semi-bluff raise to ${oddsSpot.raiseToBb} bb.`}
              </p>
            </div>

            {!oddsReveal ? (
              <form
                ref={oddsFormRef}
                className="stack-md"
                onSubmit={(e) => e.preventDefault()}
              >
                <div className="poker-calc-grid">
                  {oddsSpot.calcPrompts.map((p) => {
                    const inputId = `${uid}-calc-${p.kind}`;
                    const errId = `${uid}-err-${p.kind}`;
                    return (
                      <div key={p.kind} className="field">
                        <label htmlFor={inputId}>
                          {p.label}{" "}
                          <span className="hint">
                            (±{p.tolerance} {p.unit})
                          </span>
                        </label>
                        <input
                          id={inputId}
                          type="text"
                          inputMode="decimal"
                          className="input mono"
                          data-error={errId}
                          placeholder={`e.g. ${p.unit === "outs" ? "9" : p.unit === "%" ? "25" : "2.5"}`}
                          value={calcInputs[p.kind] ?? ""}
                          onChange={(e) =>
                            setCalcInputs((prev) => ({
                              ...prev,
                              [p.kind]: e.target.value,
                            }))
                          }
                        />
                        <span id={errId} className="field-error-msg">
                          <AlertTriangle size={14} aria-hidden="true" />
                          Enter a numeric estimate.
                        </span>
                        {activeConfig.difficulty.showLiveHints && (
                          <span className="hint mono">{p.hintFormula}</span>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="poker-action-grid">
                  {oddsSpot.actions.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`btn ${
                        a.id === "fold"
                          ? "btn-sell"
                          : a.id === "call"
                            ? "btn-buy"
                            : "btn-primary"
                      }`}
                      onClick={() =>
                        resolveOddsDecision(a.id, oddsSpot, calcInputs)
                      }
                    >
                      {a.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      resolveOddsDecision("skip", oddsSpot, calcInputs)
                    }
                  >
                    Skip
                  </button>
                </div>
              </form>
            ) : (
              <div className="stack-md">
                <div
                  className={`feedback-banner ${oddsReveal.decisionCorrect ? "feedback-ok" : "feedback-err"}`}
                  role="status"
                >
                  {oddsReveal.decisionCorrect ? (
                    <CheckCircle2 size={16} aria-hidden="true" />
                  ) : (
                    <AlertTriangle size={16} aria-hidden="true" />
                  )}
                  <span>
                    {oddsReveal.decisionCorrect
                      ? `Optimal decision! (${fmtBb(oddsReveal.netBb, { sign: true })})`
                      : `Leak: ${fmtBb(oddsReveal.evDeltaBb, { sign: true })} EV — best was ${
                          oddsSpot.actions.find((a) => a.id === oddsSpot.bestActionId)?.label
                        }.`}
                  </span>
                </div>

                <div className="poker-metrics-strip">
                  <div className="poker-metric-box">
                    <span className="hud-label">Clean Outs</span>
                    <strong className="mono">{oddsSpot.cleanOutsCount}</strong>
                  </div>
                  <div className="poker-metric-box">
                    <span className="hud-label">Rule of 2/4</span>
                    <strong className="mono">{oddsSpot.ruleOf24Pct}%</strong>
                  </div>
                  <div className="poker-metric-box">
                    <span className="hud-label">Exact Equity</span>
                    <strong className="mono">{oddsSpot.exactEquityPct}%</strong>
                  </div>
                  <div className="poker-metric-box">
                    <span className="hud-label">Required Equity</span>
                    <strong className="mono">
                      {oddsSpot.requiredEquityPct}% ({oddsSpot.potOddsRatioStr})
                    </strong>
                  </div>
                </div>

                <div className="poker-ev-list">
                  {oddsReveal.calcResults.map((c) => (
                    <div
                      key={c.label}
                      className={`poker-ev-row ${c.ok ? "is-best" : "is-chosen-bad"}`}
                    >
                      <span>{c.label}</span>
                      <span className="mono">
                        You: <strong>{c.userText}</strong> · Exact:{" "}
                        <strong>{c.expectedText}</strong>
                      </span>
                    </div>
                  ))}
                  {oddsSpot.actions.map((a) => {
                    const isBest = a.id === oddsSpot.bestActionId;
                    const isChosen = a.id === oddsReveal.chosenActionId;
                    return (
                      <div
                        key={a.id}
                        className={`poker-ev-row ${
                          isBest
                            ? "is-best"
                            : isChosen
                              ? "is-chosen-bad"
                              : ""
                        }`}
                      >
                        <span>
                          <strong>{a.label}</strong>
                          {isBest ? " (Best)" : ""}
                          {isChosen && !isBest ? " (Your Pick)" : ""}
                        </span>
                        <span className={`mono pnl-text ${pnlToneClass(a.evBb)}`}>
                          <strong>EV {fmtBb(a.evBb, { sign: true })}</strong>
                        </span>
                      </div>
                    );
                  })}
                </div>

                {oddsSpot.cleanOuts.length > 0 && (
                  <p className="hint mono" style={{ margin: 0 }}>
                    Clean outs ({oddsSpot.cleanOutsCount}):{" "}
                    {oddsSpot.cleanOuts.map(formatCardShort).join(" ")}
                  </p>
                )}

                <ul className="poker-bullets">
                  {oddsSpot.strategyBullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>

                <div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleNext}
                  >
                    {roundNum >= activeConfig.difficulty.rounds
                      ? "Finish Session"
                      : "Next Spot"}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ------------------ MODE 2: PREFLOP RANGES ------------------ */}
        {activeConfig.mode === "preflop_gto" && preflopSpot && (
          <section className="panel stack-lg">
            <div className="poker-table-stage">
              <div className="poker-meta-bar">
                <div className="badge-row">
                  <span className="status-pill is-neutral">
                    6-Max · {preflopSpot.stackDepthBb} bb
                  </span>
                  <strong>{preflopSpot.spotLabel}</strong>
                </div>
                <div className="badge-row mono">
                  <span className="status-pill is-neutral">
                    Pot: {preflopSpot.potBb} bb
                  </span>
                  {preflopSpot.toCallBb > 0 && (
                    <span className="status-pill is-warn">
                      To call: {preflopSpot.toCallBb} bb
                    </span>
                  )}
                </div>
              </div>

              <div className="poker-seat-ring" aria-label="6-max table positions">
                {SIX_MAX_POSITIONS.map((pos) => {
                  const isHero = pos === preflopSpot.heroPos;
                  const isVillain = pos === preflopSpot.villainPos;
                  return (
                    <div
                      key={pos}
                      className={`poker-seat-pill${isHero ? " is-hero" : isVillain ? " is-villain" : ""}`}
                    >
                      <span>{pos}</span>
                      <span style={{ fontSize: "0.62rem", fontWeight: 500 }}>
                        {isHero ? "YOU" : isVillain ? "VIL" : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="poker-hand-group">
                <span className="hud-label">
                  {preflopSpot.villainActionLabel} · You hold{" "}
                  <strong className="mono">{preflopSpot.notation}</strong>
                </span>
                <div className="poker-cards-row">
                  {preflopSpot.heroCards.map((c) => (
                    <PlayingTile
                      key={c.id}
                      unit={toCardTile(c)}
                      variant="compact"
                    />
                  ))}
                </div>
              </div>
            </div>

            {!preflopReveal ? (
              <div className="stack-sm">
                <div className="poker-action-grid">
                  {preflopSpot.options.map((opt) => (
                    <button
                      key={opt.action}
                      type="button"
                      className={`btn ${
                        opt.action === "fold"
                          ? "btn-sell"
                          : opt.action === "call"
                            ? "btn-buy"
                            : "btn-primary"
                      }`}
                      onClick={() =>
                        resolvePreflopDecision(opt.action, preflopSpot)
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      resolvePreflopDecision("skip", preflopSpot)
                    }
                  >
                    Skip
                  </button>
                </div>
                <p className="hint" style={{ margin: 0, textAlign: "center" }}>
                  Shortcuts: <kbd>F</kbd> Fold · <kbd>C</kbd> Call · <kbd>R</kbd> Raise
                </p>
              </div>
            ) : (
              <div className="stack-md">
                <div
                  className={`feedback-banner ${preflopReveal.decisionCorrect ? "feedback-ok" : "feedback-err"}`}
                  role="status"
                >
                  {preflopReveal.decisionCorrect ? (
                    <CheckCircle2 size={16} aria-hidden="true" />
                  ) : (
                    <AlertTriangle size={16} aria-hidden="true" />
                  )}
                  <span>
                    {preflopReveal.decisionCorrect
                      ? `Optimal play! (${fmtBb(preflopReveal.netBb, { sign: true })})`
                      : `Off-range: recommended ${preflopSpot.options.find((o) => o.action === preflopSpot.bestAction)?.label}.`}
                  </span>
                </div>

                {preflopSpot.mixNote && (
                  <p className="hint" style={{ margin: 0 }}>
                    {preflopSpot.mixNote}
                  </p>
                )}

                <ul className="poker-bullets">
                  {preflopSpot.strategyBullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>

                <div className="poker-range-wrap">
                  <div className="poker-range-legend">
                    <span className="poker-legend-item">
                      <span className="poker-legend-swatch is-raise" /> Raise / 3-Bet / 4-Bet
                    </span>
                    <span className="poker-legend-item">
                      <span className="poker-legend-swatch is-call" /> Call
                    </span>
                    <span className="poker-legend-item">
                      <span className="poker-legend-swatch is-mix" /> Mix / Threshold
                    </span>
                    <span className="poker-legend-item">
                      <span className="poker-legend-swatch is-fold" /> Fold
                    </span>
                  </div>

                  <div
                    className="poker-range-matrix"
                    role="region"
                    aria-label={`${preflopSpot.spotLabel} 13 by 13 range chart, highlighting ${preflopSpot.notation}`}
                  >
                    {preflopSpot.matrix.flat().map((cell) => {
                      const isHero = cell.notation === preflopSpot.notation;
                      return (
                        <div
                          key={cell.notation}
                          className={`poker-range-cell is-${cell.action}${isHero ? " is-hero" : ""}`}
                          title={`${cell.notation}: ${cell.action.toUpperCase()}`}
                          aria-label={`${cell.notation}: ${cell.action}${isHero ? " (your hand)" : ""}`}
                        >
                          {cell.notation}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleNext}
                  >
                    {roundNum >= activeConfig.difficulty.rounds
                      ? "Finish Session"
                      : "Next Spot"}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ------------------ MODE 3: POSTFLOP DECISIONS ------------------ */}
        {activeConfig.mode === "postflop_spot" && postflopSpot && (
          <section className="panel stack-lg">
            <div className="poker-table-stage">
              <div className="poker-meta-bar">
                <div className="badge-row">
                  <span className="status-pill is-neutral">
                    {postflopSpot.street.toUpperCase()}
                  </span>
                  <strong>{postflopSpot.title}</strong>
                  <span className="status-pill is-warn">
                    vs {VILLAIN_ARCHETYPES[postflopSpot.archetype].shortLabel}
                  </span>
                </div>
                <div className="badge-row">
                  {postflopSpot.boardTags.map((tag) => (
                    <span key={tag} className="status-pill is-neutral">
                      {tag}
                    </span>
                  ))}
                  <span className="status-pill is-neutral mono">
                    Pot: {postflopSpot.potBeforeActionBb} bb
                  </span>
                </div>
              </div>

              <div className="poker-hand-group">
                <span className="hud-label">Board</span>
                {renderBoardRow(postflopSpot.board, 5)}
              </div>

              <div className="poker-hand-group">
                <span className="hud-label">
                  Your Hand ({postflopSpot.heroPos})
                </span>
                <div className="poker-cards-row">
                  {postflopSpot.heroCards.map((c) => (
                    <PlayingTile
                      key={c.id}
                      unit={toCardTile(c)}
                      variant="compact"
                    />
                  ))}
                </div>
              </div>

              <p style={{ margin: 0, textAlign: "center", fontWeight: 500 }}>
                {postflopSpot.situationText}
              </p>
              <p className="hint" style={{ margin: 0, textAlign: "center" }}>
                {postflopSpot.rangeNote}
              </p>
            </div>

            {!postflopReveal ? (
              <div className="poker-action-grid">
                {postflopSpot.actions.map((a, idx) => (
                  <button
                    key={a.id}
                    type="button"
                    className={`btn ${
                      a.id === "fold"
                        ? "btn-sell"
                        : a.id === "call" || a.id === "check"
                          ? "btn-buy"
                          : "btn-primary"
                    }`}
                    onClick={() => resolvePostflopDecision(a.id, postflopSpot)}
                  >
                    {idx + 1}. {a.label}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn"
                  onClick={() => resolvePostflopDecision("skip", postflopSpot)}
                >
                  Skip
                </button>
              </div>
            ) : (
              <div className="stack-md">
                <div
                  className={`feedback-banner ${postflopReveal.decisionCorrect ? "feedback-ok" : "feedback-err"}`}
                  role="status"
                >
                  {postflopReveal.decisionCorrect ? (
                    <CheckCircle2 size={16} aria-hidden="true" />
                  ) : (
                    <AlertTriangle size={16} aria-hidden="true" />
                  )}
                  <span>
                    {postflopReveal.decisionCorrect
                      ? `Optimal line! (${fmtBb(postflopReveal.netBb, { sign: true })})`
                      : `Leak: ${fmtBb(postflopReveal.evDeltaBb, { sign: true })} EV — best was ${
                          postflopSpot.actions.find((a) => a.id === postflopSpot.bestActionId)?.label
                        }.`}
                  </span>
                </div>

                <div className="poker-metrics-strip">
                  <div className="poker-metric-box">
                    <span className="hud-label">Hero Equity</span>
                    <strong className="mono">
                      {postflopSpot.metrics.heroEquityPct}%
                    </strong>
                  </div>
                  {postflopSpot.metrics.requiredEquityPct !== null && (
                    <div className="poker-metric-box">
                      <span className="hud-label">Required Equity</span>
                      <strong className="mono">
                        {postflopSpot.metrics.requiredEquityPct}%
                      </strong>
                    </div>
                  )}
                  {postflopSpot.metrics.mdfPct !== null && (
                    <div className="poker-metric-box">
                      <span className="hud-label">MDF</span>
                      <strong className="mono">
                        {postflopSpot.metrics.mdfPct}%
                      </strong>
                    </div>
                  )}
                  {postflopSpot.metrics.bluffBePct !== null && (
                    <div className="poker-metric-box">
                      <span className="hud-label">Bluff BE</span>
                      <strong className="mono">
                        {postflopSpot.metrics.bluffBePct}%
                      </strong>
                    </div>
                  )}
                  {postflopSpot.metrics.valueCombos !== null &&
                    postflopSpot.metrics.bluffCombos !== null && (
                      <div className="poker-metric-box">
                        <span className="hud-label">Val / Bluff</span>
                        <strong className="mono">
                          {postflopSpot.metrics.valueCombos} /{" "}
                          {postflopSpot.metrics.bluffCombos}
                        </strong>
                      </div>
                    )}
                  <div className="poker-metric-box">
                    <span className="hud-label">Blocked</span>
                    <strong className="mono">
                      {postflopSpot.metrics.blockedByHero} combos
                    </strong>
                  </div>
                </div>

                <div className="poker-ev-list">
                  {postflopSpot.actions.map((a) => {
                    const isBest = a.id === postflopSpot.bestActionId;
                    const isChosen = a.id === postflopReveal.chosenActionId;
                    return (
                      <div
                        key={a.id}
                        className={`poker-ev-row ${
                          isBest
                            ? "is-best"
                            : isChosen
                              ? "is-chosen-bad"
                              : ""
                        }`}
                      >
                        <span>
                          <strong>{a.label}</strong>
                          {isBest ? " (Best)" : ""}
                          {isChosen && !isBest ? " (Your Pick)" : ""}
                        </span>
                        <span className={`mono pnl-text ${pnlToneClass(a.evBb)}`}>
                          <strong>EV {fmtBb(a.evBb, { sign: true })}</strong>
                        </span>
                      </div>
                    );
                  })}
                </div>

                <ul className="poker-bullets">
                  {postflopSpot.strategyBullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>

                <div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleNext}
                  >
                    {roundNum >= activeConfig.difficulty.rounds
                      ? "Finish Session"
                      : "Next Spot"}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ------------------ MODE 4: LIVE HEADS-UP TABLE ------------------ */}
        {activeConfig.mode === "live_table" && liveHand && (
          <section className="panel stack-lg">
            {(() => {
              const board = visibleBoard(liveHand);
              const legal = getLegalActions(liveHand);
              const draws = analyzeDraws(liveHand.heroCards, board);
              const livePotOddsPct =
                legal.callAmount > 0
                  ? round2(
                      potOddsFromCurrentPot(liveHand.pot, legal.callAmount) *
                        100,
                    )
                  : 0;

              return (
                <>
                  <div className="poker-table-stage">
                    <div className="poker-meta-bar">
                      <div className="badge-row">
                        <span className="status-pill is-neutral">
                          {liveHand.street.toUpperCase()}
                        </span>
                        <span className="status-pill is-neutral">
                          You: {liveHand.heroIsButton ? "BTN/SB" : "BB"}
                        </span>
                        <span className="status-pill is-warn">
                          Villain: {VILLAIN_ARCHETYPES[liveHand.archetype].shortLabel}
                        </span>
                      </div>
                      <div className="badge-row mono">
                        <span className="status-pill is-neutral">
                          Hero: {liveHand.heroStack} bb
                        </span>
                        <span className="status-pill is-neutral">
                          Pot: {liveHand.pot} bb
                        </span>
                        <span className="status-pill is-neutral">
                          Vil: {liveHand.villainStack} bb
                        </span>
                      </div>
                    </div>

                    <div className="poker-hand-group">
                      <span className="hud-label">Community Board</span>
                      {renderBoardRow(board, 5)}
                    </div>

                    <div className="poker-hands-split">
                      <div className="poker-hand-group">
                        <span className="hud-label">
                          Your Hand ({formatHandNotation(liveHand.heroCards[0], liveHand.heroCards[1])}
                          {draws.madeHand ? ` · ${draws.madeHand.label}` : ""})
                        </span>
                        <div className="poker-cards-row">
                          {liveHand.heroCards.map((c) => (
                            <PlayingTile
                              key={c.id}
                              unit={toCardTile(c)}
                              variant="compact"
                            />
                          ))}
                        </div>
                      </div>
                      <div className="poker-hand-group">
                        <span className="hud-label">
                          {VILLAIN_ARCHETYPES[liveHand.archetype].label}
                        </span>
                        <div className="poker-cards-row">
                          {liveHand.villainCards.map((c) => (
                            <PlayingTile
                              key={c.id}
                              unit={toCardTile(c, !liveHand.finished)}
                              variant="compact"
                              flipping={liveHand.finished}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    {activeConfig.difficulty.showLiveHints && !liveHand.finished && (
                      <p className="hint mono" style={{ margin: 0, textAlign: "center" }}>
                        Hint: {draws.handTier.toUpperCase()}
                        {draws.estimatedDrawOuts > 0
                          ? ` · ~${draws.estimatedDrawOuts} draw outs`
                          : ""}
                        {legal.callAmount > 0
                          ? ` · Pot odds need ${livePotOddsPct}%`
                          : ""}
                      </p>
                    )}

                    <div className="poker-action-log" aria-label="Hand action history">
                      {liveHand.log.map((entry, idx) => (
                        <span
                          key={idx}
                          className={`poker-log-chip${entry.actor === "hero" ? " is-hero" : ""}`}
                        >
                          {entry.street.toUpperCase()}: {entry.label}
                        </span>
                      ))}
                    </div>
                  </div>

                  {!liveHand.finished ? (
                    <div className="stack-md">
                      <div className="poker-action-grid">
                        {legal.canFold && (
                          <button
                            type="button"
                            className="btn btn-sell"
                            onClick={() => handleLiveAction({ type: "fold" })}
                          >
                            Fold
                          </button>
                        )}
                        {legal.canCheck ? (
                          <button
                            type="button"
                            className="btn btn-buy"
                            onClick={() => handleLiveAction({ type: "check" })}
                          >
                            Check
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-buy"
                            onClick={() => handleLiveAction({ type: "call" })}
                          >
                            Call {legal.callAmount} bb
                          </button>
                        )}
                      </div>

                      {legal.sizingPresets.length > 0 && (
                        <div className="poker-sizing-row">
                          <span className="field-label">
                            {liveHand.currentBet > 0 ? "Raise to:" : "Bet:"}
                          </span>
                          {legal.sizingPresets.map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() =>
                                handleLiveAction({
                                  type:
                                    liveHand.currentBet > 0 ? "raise" : "bet",
                                  toAmount: preset.toAmount,
                                })
                              }
                            >
                              {preset.label} ({preset.toAmount} bb)
                            </button>
                          ))}
                          <label htmlFor={customBetId} className="visually-hidden">
                            Custom raise size in bb
                          </label>
                          <input
                            id={customBetId}
                            type="text"
                            inputMode="decimal"
                            className="input amount-custom-input mono"
                            placeholder="bb"
                            value={customBetText}
                            onChange={(e) => setCustomBetText(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={handleCustomBetSubmit}
                          >
                            Go
                          </button>
                        </div>
                      )}
                      {betError && (
                        <div className="feedback-banner feedback-err" role="alert">
                          {betError}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="stack-md">
                      <div
                        className={`feedback-banner ${
                          liveHand.handNetBb > 0
                            ? "feedback-ok"
                            : liveHand.handNetBb < 0
                              ? "feedback-err"
                              : "feedback-warn"
                        }`}
                        role="status"
                      >
                        {liveHand.handNetBb >= 0 ? (
                          <CheckCircle2 size={16} aria-hidden="true" />
                        ) : (
                          <AlertTriangle size={16} aria-hidden="true" />
                        )}
                        <span>
                          {liveHand.summaryNote} ({fmtBb(liveHand.handNetBb, { sign: true })})
                        </span>
                      </div>

                      {liveHand.audits.length > 0 && (
                        <div className="poker-audit-list">
                          <strong style={{ fontSize: "0.875rem" }}>
                            Hand Strategy Audit
                          </strong>
                          {liveHand.audits.map((a, idx) => (
                            <div
                              key={idx}
                              className={`poker-audit-row is-${a.grade}`}
                            >
                              <div className="game-top-bar">
                                <span>
                                  <strong>{a.street.toUpperCase()}:</strong>{" "}
                                  {a.actionLabel}
                                </span>
                                <span
                                  className={`status-pill ${
                                    a.grade === "optimal"
                                      ? "is-ok"
                                      : a.grade === "leak"
                                        ? "is-err"
                                        : "is-warn"
                                  }`}
                                >
                                  {a.grade.toUpperCase()}
                                </span>
                              </div>
                              <span className="hint">{a.note}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={handleNext}
                        >
                          {roundNum >= activeConfig.difficulty.rounds
                            ? "Finish Session"
                            : "Next Hand"}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </section>
        )}

        {activeConfig.mode !== "basics" && (
          <details className="disclosure-panel">
            <summary>
              <span>Need a term? Quick Glossary (bb, Eq, EV, 3-Bet…)</span>
              <span className="disclosure-chevron" aria-hidden="true">
                <ChevronDown size={16} />
              </span>
            </summary>
            <div className="disclosure-body">
              <div className="poker-glossary-list">
                {POKER_GLOSSARY.map((entry) => (
                  <div key={entry.term} className="poker-glossary-item">
                    <div>
                      <strong className="mono">{entry.term}</strong>{" "}
                      <span className="hint">— {entry.standsFor}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--text-secondary)", lineHeight: 1.4 }}>
                      {entry.plainEnglish}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </details>
        )}
      </div>
    );
  }

  // =========================================================================
  // SUMMARY SCREEN
  // =========================================================================
  if (screen === "summary" && sessionSnapshot) {
    const summary = summarizePokerSession(sessionSnapshot);
    const modeLabel =
      MODE_OPTIONS.find((m) => m.id === sessionSnapshot.mode)?.label ??
      "Poker Lab";

    return (
      <div className="stack-lg">
        <section className="panel summary-hero-box">
          <Award size={28} aria-hidden="true" />
          <h2 className="section-title">{modeLabel} — Complete</h2>
          <div className={`summary-big-pnl mono pnl-text ${pnlToneClass(summary.netBb)}`}>
            {fmtBb(summary.netBb, { sign: true })}
          </div>
          <p className="hint">
            {sessionSnapshot.difficulty.label} · {summary.totalRounds}{" "}
            {sessionSnapshot.mode === "live_table" ? "hands" : "spots"} saved to Analytics.
          </p>
        </section>

        <section className="kpi-strip">
          <div className="kpi-cell">
            <span className="kpi-label">Decision Accuracy</span>
            <span className="kpi-value">{summary.decisionAccuracyPct}%</span>
          </div>
          <div className="kpi-cell">
            <span className="kpi-label">EV Leaked</span>
            <span className="kpi-value pnl-text is-neg">
              {summary.evLeakedBb > 0
                ? fmtBb(-summary.evLeakedBb, { sign: true })
                : "0 bb"}
            </span>
          </div>
          {summary.calcAccuracyPct !== null && (
            <div className="kpi-cell">
              <span className="kpi-label">Calc Accuracy</span>
              <span className="kpi-value">{summary.calcAccuracyPct}%</span>
            </div>
          )}
          <div className="kpi-cell">
            <span className="kpi-label">Avg Speed</span>
            <span className="kpi-value">{summary.avgSpeedSec}s</span>
          </div>
        </section>

        <section className="panel stack-md">
          <h3 className="section-title">Session Strategy Takeaways</h3>
          <ul className="poker-bullets">
            {summary.leakSummary.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </section>

        <section className="panel stack-md">
          <h3 className="section-title">Round-by-Round Recap</h3>
          <div
            tabIndex={0}
            role="region"
            aria-label="Poker Lab round recap"
            className="table-wrapper responsive-mistakes-table scroller"
          >
            <table
              className="data-table"
              style={
                {
                  "--label-1": '"Round"',
                  "--label-2": '"Spot / Hand"',
                  "--label-3": '"Your Line"',
                  "--label-4": '"Best / Audit"',
                  "--label-5": '"Net bb"',
                } as React.CSSProperties
              }
            >
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Spot / Hand</th>
                  <th scope="col">Your Line</th>
                  <th scope="col">Best / Audit</th>
                  <th scope="col">Net bb</th>
                </tr>
              </thead>
              <tbody>
                {sessionSnapshot.records.map((r) => (
                  <tr key={r.round}>
                    <td className="mono">{r.round}</td>
                    <td>
                      <strong>{r.label}</strong>
                      <div className="hint">{r.conceptTag}</div>
                    </td>
                    <td>{r.chosenLabel}</td>
                    <td>{r.bestLabel}</td>
                    <td className={`mono pnl-text ${pnlToneClass(r.netBb)}`}>
                      <strong>{fmtBb(r.netBb, { sign: true })}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="badge-row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={startGame}
          >
            Play Again
          </button>
          <button type="button" className="btn" onClick={handleQuit}>
            Back to Setup
          </button>
        </div>
      </div>
    );
  }

  return null;
}
