"use client";

import React, {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { AlertTriangle, Award, CheckCircle2, ChevronDown, Clock, Zap } from "lucide-react";
import { attachValidationSync } from "@/lib/client/validation";
import {
  botQuote,
  botReactionTime,
  botTradeDecision,
} from "@/lib/games/tradingGame/bots";
import {
  DIFFICULTIES,
  resolveDifficulty,
  type MarketMakingMode,
  type TradingDifficulty,
  type TradingDifficultyKey,
} from "@/lib/games/tradingGame/difficulty";
import { eventLabel } from "@/lib/games/tradingGame/marketEvents";
import {
  resolveOpenOutcryWinner,
  type OpenOutcrySubmission,
} from "@/lib/games/tradingGame/openOutcry";
import {
  dealRound,
  PLAYER_IDS,
  resolveRound,
  rotationalMaker,
  type DealtTradingRound,
  type PlayerId,
  type ResolvedTradingRound,
  type TraderDecisionInput,
} from "@/lib/games/tradingGame/roundEngine";
import {
  isOrderValid,
  isValidQuote,
  round2,
  type TradingSide,
} from "@/lib/games/tradingGame/scoring";
import {
  createSession,
  finalRankings,
  HUMAN_ID,
  humanPlace,
  isHuman,
  playerName,
  recordRound,
  STARTING_BUDGET,
  type SelfReportRecord,
  type TradingSession,
} from "@/lib/games/tradingGame/session";
import { NativeDialog } from "@/components/NativeDialog";
import { fmtPts, ordinal, pnlToneClass } from "./format";
import { GameTimerBar } from "./GameTimerBar";
import { PlayingTile } from "./PlayingTile";
import type { GameComponentProps } from "./types";

type Screen = "setup" | "countdown" | "round" | "summary";
type RoundPhase = "event" | "quoting" | "forfeit" | "trading" | "resolved";

interface OpenOutcryBotSubmission extends OpenOutcrySubmission {
  quote: { bid: number; ask: number };
}

const DIFF_ORDER: TradingDifficultyKey[] = ["easy", "medium", "hard", "custom"];

const DIFF_LABELS: Record<TradingDifficultyKey, string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  custom: "Custom",
};

function outcomeCopy(quality: "good" | "unlucky" | "poor") {
  if (quality === "good") {
    return {
      tone: "feedback-ok",
      title: "Excellent work!",
      body: (theo: number) =>
        `Your quote was well-positioned based on the available information (theoretical value: ${theo.toFixed(1)}) and the realization fell within your spread.`,
    };
  }
  if (quality === "unlucky") {
    return {
      tone: "feedback-warn",
      title: "Unlucky!",
      body: (theo: number) =>
        `Your quote was reasonably centered on the available information (theoretical value: ${theo.toFixed(1)}), but the true value landed outside your spread.`,
    };
  }
  return {
    tone: "feedback-err",
    title: "Room to improve",
    body: (theo: number) =>
      `Your quote was priced well away from the theoretical value (${theo.toFixed(1)}) given the visible cards — re-check your fair-value math next time.`,
  };
}

export function TradingGame({
  stats,
  showTimingBar,
  onSessionComplete,
  onActiveChange,
  announce,
}: GameComponentProps) {
  const uid = useId();
  const modeSelectId = `${uid}-mode-select`;
  const cardsSliderId = `${uid}-cards-slider`;
  const roundsSliderId = `${uid}-rounds-slider`;
  const timeSliderId = `${uid}-time-slider`;
  const minSpreadSliderId = `${uid}-min-spread`;
  const maxSpreadSliderId = `${uid}-max-spread`;
  const showBalId = `${uid}-show-bal`;
  const eventsCheckId = `${uid}-events-check`;
  const eventDialogTitleId = `${uid}-event-dialog-title`;
  const bidInputId = `${uid}-bid-input`;
  const bidErrId = `${uid}-bid-err`;
  const askInputId = `${uid}-ask-input`;
  const askErrId = `${uid}-ask-err`;
  const customAmtId = `${uid}-custom-amt`;
  const selfReportInputId = `${uid}-self-report`;
  const selfReportErrId = `${uid}-self-report-err`;

  const [screen, setScreen] = useState<Screen>("setup");
  const [difficultyKey, setDifficultyKey] =
    useState<TradingDifficultyKey>("easy");
  const [marketMakingMode, setMarketMakingMode] =
    useState<MarketMakingMode>("rotational");
  const [numCards, setNumCards] = useState(DIFFICULTIES.easy.numCards);
  const [numRounds, setNumRounds] = useState(DIFFICULTIES.easy.rounds);
  const [timeToAnswer, setTimeToAnswer] = useState(
    DIFFICULTIES.easy.timeToAnswer,
  );
  const [minSpread, setMinSpread] = useState(DIFFICULTIES.easy.minSpread);
  const [maxSpread, setMaxSpread] = useState(DIFFICULTIES.easy.maxSpread);
  const [showBalance, setShowBalance] = useState(DIFFICULTIES.easy.showBalance);
  const [marketEvents, setMarketEvents] = useState(
    DIFFICULTIES.easy.marketEvents,
  );

  const [difficulty, setDifficulty] = useState<TradingDifficulty | null>(null);
  const [session, setSession] = useState<TradingSession | null>(null);
  const [roundIndex, setRoundIndex] = useState(0);
  const [phase, setPhase] = useState<RoundPhase>("quoting");
  const [dealt, setDealt] = useState<DealtTradingRound | null>(null);
  const [flippingSet, setFlippingSet] = useState<Set<number>>(() => new Set());
  const [makerId, setMakerId] = useState<PlayerId | null>(null);
  const [roundQuote, setRoundQuote] = useState<{
    bid: number;
    ask: number;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [bidText, setBidText] = useState("");
  const [askText, setAskText] = useState("");
  const [quoteSubmitted, setQuoteSubmitted] = useState(false);
  const [orderAmt, setOrderAmt] = useState(1);
  const [customAmtText, setCustomAmtText] = useState("");
  const [orderError, setOrderError] = useState<string | null>(null);
  const [traderDecisions, setTraderDecisions] = useState<
    Partial<Record<PlayerId, { side: TradingSide; size: number }>>
  >({});
  const [resolvedRound, setResolvedRound] =
    useState<ResolvedTradingRound | null>(null);
  const [selfReportText, setSelfReportText] = useState("");
  const [selfReportRecord, setSelfReportRecord] =
    useState<SelfReportRecord | null>(null);

  const quoteFormRef = useRef<HTMLFormElement>(null);
  const bidInputRef = useRef<HTMLInputElement>(null);
  const askInputRef = useRef<HTMLInputElement>(null);
  const selfReportFormRef = useRef<HTMLFormElement>(null);
  const selfReportInputRef = useRef<HTMLInputElement>(null);

  const difficultyRef = useRef<TradingDifficulty | null>(null);
  const sessionRef = useRef<TradingSession | null>(null);
  const roundIndexRef = useRef(0);
  const phaseRef = useRef<RoundPhase>("quoting");
  const dealtRef = useRef<DealtTradingRound | null>(null);
  const makerIdRef = useRef<PlayerId | null>(null);
  const roundQuoteRef = useRef<{ bid: number; ask: number } | null>(null);
  const quoteSubmittedRef = useRef(false);
  const openOutcrySubsRef = useRef<OpenOutcryBotSubmission[]>([]);
  const pendingTradersRef = useRef<PlayerId[]>([]);
  const traderDecisionsRef = useRef<
    Partial<Record<PlayerId, { side: TradingSide; size: number }>>
  >({});
  const resolvedRef = useRef<ResolvedTradingRound | null>(null);
  const roundRecordedRef = useRef(false);
  const phaseStartRef = useRef(0);
  const orderAmtRef = useRef(1);
  const sessionSavedRef = useRef(false);

  const intervalRef = useRef<number | null>(null);
  const timeoutsRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    for (const id of timeoutsRef.current) {
      window.clearTimeout(id);
    }
    timeoutsRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      onActiveChange(false);
    };
  }, [clearTimers, onActiveChange]);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timeoutsRef.current.push(id);
    return id;
  }, []);

  const startPhaseTimer = useCallback(
    (limit: number, onTimeout: () => void) => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setTimeRemaining(limit);
      const startMs = performance.now();
      intervalRef.current = window.setInterval(() => {
        const elapsed = (performance.now() - startMs) / 1000;
        const left = Math.max(0, limit - elapsed);
        setTimeRemaining(left);
        if (left <= 0) {
          if (intervalRef.current !== null) {
            window.clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
          onTimeout();
        }
      }, 100);
    },
    [],
  );

  useEffect(() => {
    if (screen === "round" && phase === "quoting" && quoteFormRef.current) {
      return attachValidationSync(quoteFormRef.current);
    }
    return undefined;
  }, [screen, phase, roundIndex, makerId]);

  useEffect(() => {
    if (
      screen === "round" &&
      phase === "resolved" &&
      selfReportRecord === null &&
      selfReportFormRef.current
    ) {
      return attachValidationSync(selfReportFormRef.current);
    }
    return undefined;
  }, [screen, phase, selfReportRecord, roundIndex]);

  const handleSelectDifficulty = (key: TradingDifficultyKey) => {
    setDifficultyKey(key);
    if (key !== "custom") {
      const p = DIFFICULTIES[key];
      setNumCards(p.numCards);
      setNumRounds(p.rounds);
      setTimeToAnswer(p.timeToAnswer);
      setMinSpread(p.minSpread);
      setMaxSpread(p.maxSpread);
      setShowBalance(p.showBalance);
      setMarketEvents(p.marketEvents);
    }
  };

  const commitRecordedRound = useCallback(
    (result: ResolvedTradingRound, selfReport: SelfReportRecord | null) => {
      if (roundRecordedRef.current) return;
      const sess = sessionRef.current;
      const d = dealtRef.current;
      const mId = makerIdRef.current;
      const q = roundQuoteRef.current;
      if (!sess || !d || !mId || !q) return;

      roundRecordedRef.current = true;
      recordRound(sess, {
        cards: d.cards,
        event: d.event,
        makerId: mId,
        bid: q.bid,
        ask: q.ask,
        trueValue: result.trueValue,
        theoretical: result.theoretical,
        quality: result.quality,
        makerResult: result.makerResult,
        traderResults: result.traderResults,
        selfReport,
      });

      const snap: TradingSession = {
        ...sess,
        scores: { ...sess.scores },
        rounds: [...sess.rounds],
      };
      sessionRef.current = snap;
      setSession(snap);
    },
    [],
  );

  const resolveTheRound = useCallback(() => {
    clearTimers();
    const d = dealtRef.current;
    const mId = makerIdRef.current;
    const q = roundQuoteRef.current;
    if (!d || !mId || !q) return;

    const traders: TraderDecisionInput[] = pendingTradersRef.current.map(
      (id) => ({
        id,
        ...(traderDecisionsRef.current[id] ?? { side: "skip", size: 0 }),
      }),
    );

    const result = resolveRound({
      cards: d.cards,
      makerId: mId,
      bid: q.bid,
      ask: q.ask,
      traders,
      expectedCardVal: d.expectedCardVal,
    });

    const newlyFlipped = new Set<number>();
    const revealedCards = d.cards.map((c, idx) => {
      if (c.hidden) newlyFlipped.add(idx);
      return { ...c, hidden: false };
    });
    const revealedDealt: DealtTradingRound = { ...d, cards: revealedCards };
    dealtRef.current = revealedDealt;
    resolvedRef.current = result;

    setDealt(revealedDealt);
    setFlippingSet(newlyFlipped);
    scheduleTimeout(() => setFlippingSet(new Set()), 520);
    setResolvedRound(result);
    setSelfReportText("");
    setSelfReportRecord(null);
    phaseRef.current = "resolved";
    setPhase("resolved");
    setStatusMessage(`Round resolved. True value: ${result.trueValue}.`);

    if (isHuman(mId)) {
      commitRecordedRound(result, null);
    } else {
      const humanRes = result.traderResults.find((t) => t.id === HUMAN_ID);
      if (!humanRes || humanRes.side === "skip") {
        commitRecordedRound(result, null);
      } else {
        scheduleTimeout(() => {
          selfReportInputRef.current?.focus();
        }, 20);
      }
    }
  }, [clearTimers, commitRecordedRound, scheduleTimeout]);

  const recordTraderDecision = useCallback(
    (id: PlayerId, decision: { side: TradingSide; size: number }) => {
      if (traderDecisionsRef.current[id]) return;
      const next = { ...traderDecisionsRef.current, [id]: decision };
      traderDecisionsRef.current = next;
      setTraderDecisions(next);

      const allDone = pendingTradersRef.current.every((pid) => Boolean(next[pid]));
      if (allDone) {
        resolveTheRound();
      } else if (id === HUMAN_ID) {
        setStatusMessage("Order submitted — waiting for remaining players…");
      }
    },
    [resolveTheRound],
  );

  const startTradingPhase = useCallback(
    (
      mId: PlayerId,
      quote: { bid: number; ask: number },
      customAnnouncement?: string,
    ) => {
      clearTimers();
      const diff = difficultyRef.current;
      const d = dealtRef.current;
      const sess = sessionRef.current;
      if (!diff || !d || !sess) return;

      makerIdRef.current = mId;
      roundQuoteRef.current = quote;
      const pending = PLAYER_IDS.filter((id) => id !== mId);
      pendingTradersRef.current = pending;
      traderDecisionsRef.current = {};
      orderAmtRef.current = 1;

      setMakerId(mId);
      setRoundQuote(quote);
      setTraderDecisions({});
      setOrderAmt(1);
      setCustomAmtText("");
      setOrderError(null);
      phaseRef.current = "trading";
      setPhase("trading");
      phaseStartRef.current = performance.now();

      const humanIsMaker = isHuman(mId);
      const baseMsg = humanIsMaker
        ? "Waiting for the other players to trade…"
        : "Trading phase: you can buy, sell, or skip.";
      const fullMsg = customAnnouncement
        ? `${customAnnouncement} ${baseMsg}`
        : baseMsg;
      setStatusMessage(fullMsg);
      announce(fullMsg);

      pending
        .filter((id) => !isHuman(id))
        .forEach((id) => {
          const delay = 400 + Math.random() * (diff.timeToAnswer * 1000 * 0.6);
          scheduleTimeout(() => {
            const currentSess = sessionRef.current;
            const currentDealt = dealtRef.current;
            const currentQuote = roundQuoteRef.current;
            if (!currentSess || !currentDealt || !currentQuote) return;
            const decision = botTradeDecision({
              cards: currentDealt.cards,
              expectedCardVal: currentDealt.expectedCardVal,
              bid: currentQuote.bid,
              ask: currentQuote.ask,
              budget: currentSess.scores[id],
              maxCardVal: currentDealt.maxCardVal,
              rng: Math.random,
            });
            recordTraderDecision(id, decision);
          }, delay);
        });

      startPhaseTimer(diff.timeToAnswer, () => {
        clearTimers();
        for (const pid of pendingTradersRef.current) {
          if (!traderDecisionsRef.current[pid]) {
            traderDecisionsRef.current[pid] = { side: "skip", size: 0 };
          }
        }
        setTraderDecisions({ ...traderDecisionsRef.current });
        resolveTheRound();
      });
    },
    [
      announce,
      clearTimers,
      recordTraderDecision,
      resolveTheRound,
      scheduleTimeout,
      startPhaseTimer,
    ],
  );

  const countdownRunnerRef = useRef<(targetIndex: number) => void>(() => {});

  const finalizeOpenOutcry = useCallback(() => {
    clearTimers();
    const diff = difficultyRef.current;
    const d = dealtRef.current;
    if (!diff || !d) return;

    const winnerId = resolveOpenOutcryWinner(
      openOutcrySubsRef.current,
      diff.timeToAnswer,
    );

    if (!winnerId) {
      const revealedCards = d.cards.map((c) => ({ ...c, hidden: false }));
      const revealedDealt: DealtTradingRound = { ...d, cards: revealedCards };
      dealtRef.current = revealedDealt;
      setDealt(revealedDealt);
      phaseRef.current = "forfeit";
      setPhase("forfeit");
      setStatusMessage(
        "Nobody submitted a valid quote in time — round forfeited.",
      );
      scheduleTimeout(() => {
        countdownRunnerRef.current(roundIndexRef.current + 1);
      }, 1600);
      return;
    }

    const winnerSub = openOutcrySubsRef.current.find((s) => s.id === winnerId);
    if (!winnerSub) return;

    const winnerMsg = `${playerName(winnerId as PlayerId)}${isHuman(winnerId) ? " (You)" : ""} won the Open Outcry race!`;
    startTradingPhase(winnerId as PlayerId, winnerSub.quote, winnerMsg);
  }, [clearTimers, scheduleTimeout, startTradingPhase]);

  const startQuotingOrOutcry = useCallback(() => {
    const diff = difficultyRef.current;
    const d = dealtRef.current;
    if (!diff || !d) return;

    clearTimers();
    quoteSubmittedRef.current = false;
    setQuoteSubmitted(false);
    setBidText("");
    setAskText("");
    setRoundQuote(null);
    roundQuoteRef.current = null;
    phaseRef.current = "quoting";
    setPhase("quoting");
    phaseStartRef.current = performance.now();

    if (diff.marketMakingMode === "rotational") {
      const mId = rotationalMaker(roundIndexRef.current);
      makerIdRef.current = mId;
      setMakerId(mId);

      if (isHuman(mId)) {
        setStatusMessage(
          `You are the market maker for round ${roundIndexRef.current + 1}. Enter your bid and ask prices.`,
        );
        scheduleTimeout(() => {
          bidInputRef.current?.focus();
        }, 20);
        startPhaseTimer(diff.timeToAnswer, () => {
          if (quoteSubmittedRef.current) return;
          const mid = d.expectedCardVal * d.cards.length;
          const spread = diff.minSpread;
          const fallbackQuote = {
            bid: Math.max(0, Math.round(mid - spread / 2)),
            ask: Math.round(mid + spread / 2),
          };
          startTradingPhase(mId, fallbackQuote);
        });
      } else {
        setStatusMessage(`${playerName(mId)} is setting the market…`);
        const quote = botQuote({
          cards: d.cards,
          expectedCardVal: d.expectedCardVal,
          minSpread: diff.minSpread,
          maxSpread: diff.maxSpread,
          rng: Math.random,
        });
        setTimeRemaining(diff.timeToAnswer);
        scheduleTimeout(() => {
          startTradingPhase(mId, quote);
        }, 700);
      }
    } else {
      makerIdRef.current = null;
      setMakerId(null);
      setStatusMessage(
        "Open Outcry: submit your bid and ask before a bot does.",
      );
      const subs: OpenOutcryBotSubmission[] = PLAYER_IDS.filter(
        (id) => !isHuman(id),
      ).map((id) => ({
        id,
        timeSeconds: botReactionTime(Math.random, diff.timeToAnswer),
        valid: true,
        quote: botQuote({
          cards: d.cards,
          expectedCardVal: d.expectedCardVal,
          minSpread: diff.minSpread,
          maxSpread: diff.maxSpread,
          rng: Math.random,
        }),
      }));
      openOutcrySubsRef.current = subs;
      scheduleTimeout(() => {
        bidInputRef.current?.focus();
      }, 20);
      startPhaseTimer(diff.timeToAnswer, finalizeOpenOutcry);
    }
  }, [
    clearTimers,
    finalizeOpenOutcry,
    scheduleTimeout,
    startPhaseTimer,
    startTradingPhase,
  ]);

  const beginRound = useCallback(
    (idx: number) => {
      const diff = difficultyRef.current;
      if (!diff) return;

      clearTimers();
      const nextDealt = dealRound(diff, Math.random);
      roundIndexRef.current = idx;
      dealtRef.current = nextDealt;
      resolvedRef.current = null;
      roundRecordedRef.current = false;

      setRoundIndex(idx);
      setDealt(nextDealt);
      setFlippingSet(new Set());
      setResolvedRound(null);
      setSelfReportRecord(null);
      setSelfReportText("");
      setScreen("round");

      if (nextDealt.event) {
        phaseRef.current = "event";
        setPhase("event");
        setMakerId(
          diff.marketMakingMode === "rotational"
            ? rotationalMaker(idx)
            : null,
        );
        setStatusMessage(`Market Event: ${eventLabel(nextDealt.event)}`);
        setTimeRemaining(diff.timeToAnswer);
      } else {
        startQuotingOrOutcry();
      }
    },
    [clearTimers, startQuotingOrOutcry],
  );

  const enterRoundCountdown = useCallback(
    (targetIdx: number) => {
      const diff = difficultyRef.current;
      const sess = sessionRef.current;
      if (!diff || !sess) return;

      if (targetIdx >= diff.rounds) {
        clearTimers();
        setScreen("summary");
        onActiveChange(false);

        if (!sessionSavedRef.current) {
          sessionSavedRef.current = true;
          const finalScore = sess.scores[HUMAN_ID];
          const profit = round2(finalScore - STARTING_BUDGET);
          const place = humanPlace(sess);
          const reports = sess.rounds
            .map((r) => r.selfReport)
            .filter((sr): sr is SelfReportRecord => sr !== null);
          const accuracyPct =
            reports.length > 0
              ? Math.round(
                  (reports.filter((r) => r.matched).length / reports.length) *
                    100,
                )
              : null;

          void onSessionComplete({
            gameId: "trading_game",
            mode: diff.marketMakingMode,
            difficulty: diff.label,
            rounds: sess.rounds.length,
            netPnl: profit,
            unit: "pts",
            place,
            accuracyPct,
            avgSpeedSec: null,
            metrics: { finalScore: Math.round(finalScore) },
          });
        }
        return;
      }

      clearTimers();
      roundIndexRef.current = targetIdx;
      setRoundIndex(targetIdx);
      setScreen("countdown");
      onActiveChange(true);
      scheduleTimeout(() => {
        beginRound(targetIdx);
      }, 800);
    },
    [beginRound, clearTimers, onActiveChange, onSessionComplete, scheduleTimeout],
  );

  useEffect(() => {
    countdownRunnerRef.current = enterRoundCountdown;
  }, [enterRoundCountdown]);

  const startGame = useCallback(() => {
    clearTimers();
    const resolved =
      difficultyKey === "custom"
        ? resolveDifficulty("custom", {
            numCards,
            rounds: numRounds,
            timeToAnswer,
            minSpread,
            maxSpread,
            showBalance,
            marketEvents,
            marketMakingMode,
          })
        : resolveDifficulty(difficultyKey, { marketMakingMode });

    const newSession = createSession(resolved);
    difficultyRef.current = resolved;
    sessionRef.current = newSession;
    sessionSavedRef.current = false;

    setDifficulty(resolved);
    setSession(newSession);
    enterRoundCountdown(0);
  }, [
    clearTimers,
    difficultyKey,
    enterRoundCountdown,
    marketEvents,
    marketMakingMode,
    maxSpread,
    minSpread,
    numCards,
    numRounds,
    showBalance,
    timeToAnswer,
  ]);

  const dismissEventAndStart = useCallback(() => {
    if (phaseRef.current !== "event") return;
    startQuotingOrOutcry();
  }, [startQuotingOrOutcry]);

  const handleQuoteSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (quoteSubmittedRef.current) return;
    const diff = difficultyRef.current;
    if (!diff) return;

    const form = e.currentTarget;
    const bidEl = bidInputRef.current;
    const askEl = askInputRef.current;
    if (bidEl) bidEl.setCustomValidity("");
    if (askEl) askEl.setCustomValidity("");

    const bid = Number.parseFloat(bidText.trim());
    const ask = Number.parseFloat(askText.trim());

    if (bidEl && bidText.trim() !== "" && (!Number.isFinite(bid) || bid < 0)) {
      bidEl.setCustomValidity("Enter a non-negative number for bid.");
    }
    if (askEl && askText.trim() !== "" && (!Number.isFinite(ask) || ask < 0)) {
      askEl.setCustomValidity("Enter a non-negative number for ask.");
    }
    if (
      askEl &&
      Number.isFinite(bid) &&
      Number.isFinite(ask) &&
      !isValidQuote({
        bid,
        ask,
        minSpread: diff.minSpread,
        maxSpread: diff.maxSpread,
      })
    ) {
      askEl.setCustomValidity(
        `Ask must exceed bid with spread between ${diff.minSpread} and ${diff.maxSpread}.`,
      );
    }

    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector<HTMLElement>(":invalid");
      firstInvalid?.focus();
      return;
    }

    quoteSubmittedRef.current = true;
    setQuoteSubmitted(true);
    const decideSeconds = round2((performance.now() - phaseStartRef.current) / 1000);

    if (diff.marketMakingMode === "rotational" && makerIdRef.current) {
      clearTimers();
      startTradingPhase(makerIdRef.current, { bid, ask });
    } else {
      openOutcrySubsRef.current.push({
        id: HUMAN_ID,
        timeSeconds: decideSeconds,
        valid: true,
        quote: { bid, ask },
      });
      finalizeOpenOutcry();
    }
  };

  const handleHumanTrade = (side: TradingSide) => {
    if (traderDecisionsRef.current[HUMAN_ID]) return;
    const sess = sessionRef.current;
    const d = dealtRef.current;
    const q = roundQuoteRef.current;
    if (!sess || !d || !q) return;

    if (side === "skip") {
      setOrderError(null);
      recordTraderDecision(HUMAN_ID, { side: "skip", size: 0 });
      return;
    }

    const size = orderAmtRef.current;
    const price = side === "buy" ? q.ask : q.bid;
    const valid = isOrderValid({
      side,
      size,
      price,
      budget: sess.scores[HUMAN_ID],
      cards: d.cards,
      maxCardVal: d.maxCardVal,
    });

    if (!valid) {
      setOrderError(
        side === "buy"
          ? "That order costs more than your available budget."
          : "That short position isn't coverable against the worst-case loss with your budget.",
      );
      return;
    }

    setOrderError(null);
    recordTraderDecision(HUMAN_ID, { side, size });
  };

  const handleSelfReportSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (selfReportRecord !== null) return;
    const result = resolvedRef.current;
    if (!result) return;

    const form = e.currentTarget;
    const inputEl = selfReportInputRef.current;
    if (inputEl) inputEl.setCustomValidity("");

    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector<HTMLElement>(":invalid");
      firstInvalid?.focus();
      return;
    }

    const given = Number.parseFloat(selfReportText.trim());
    if (!Number.isFinite(given)) {
      if (inputEl) {
        inputEl.setCustomValidity("Enter a valid numeric P&L.");
        form.checkValidity();
        inputEl.focus();
      }
      return;
    }

    const humanRes = result.traderResults.find((t) => t.id === HUMAN_ID);
    if (!humanRes) return;

    const matched = Math.abs(given - humanRes.pnl) < 0.01;
    const report: SelfReportRecord = {
      given,
      actual: humanRes.pnl,
      matched,
    };
    setSelfReportRecord(report);
    commitRecordedRound(result, report);
    announce(
      matched
        ? "Mental tracking matched actual result."
        : `Mental tracking off: actual P&L was ${fmtPts(humanRes.pnl, { sign: true })}.`,
    );
  };

  const handleQuit = useCallback(() => {
    clearTimers();
    onActiveChange(false);
    setScreen("setup");
    announce("Exited Trading Game round.");
  }, [announce, clearTimers, onActiveChange]);

  if (screen === "setup") {
    const locked = difficultyKey !== "custom";
    return (
      <div className="workbench-grid">
        <section className="panel stack-lg" aria-labelledby={`${uid}-setup-h`}>
          <div>
            <h2 id={`${uid}-setup-h`} className="section-title">
              Trading Game
            </h2>
            <p className="section-sub">
              Quote two-way markets and trade a partially hidden hand of cards
              against three bots in Rotational or Open Outcry mode.
            </p>
          </div>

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
                    onChange={() => handleSelectDifficulty(key)}
                  />
                  <label htmlFor={`${uid}-diff-${key}`}>
                    {DIFF_LABELS[key]}
                  </label>
                </div>
              ))}
            </div>
            {difficultyKey !== "custom" && (
              <p className="hint" style={{ marginBlockStart: "0.45rem" }}>
                {numCards} cards · {numRounds} rounds · {timeToAnswer}s / turn · Spread {minSpread}–{maxSpread}
                {marketEvents ? " · Events On" : ""}
              </p>
            )}
          </fieldset>

          <div className="field">
            <label htmlFor={modeSelectId}>Market Making Mode</label>
            <select
              id={modeSelectId}
              className="select"
              value={marketMakingMode}
              onChange={(e) =>
                setMarketMakingMode(e.target.value as MarketMakingMode)
              }
            >
              <option value="rotational">Rotational</option>
              <option value="open_outcry">Open Outcry</option>
            </select>
          </div>

          {!locked && (
            <div className="divider-top stack-md">
              <div className="range-pair">
                <div className="range-row">
                  <div className="range-head">
                    <label htmlFor={cardsSliderId}>Number of Cards</label>
                    <span className="mono">{numCards}</span>
                  </div>
                  <input
                    id={cardsSliderId}
                    type="range"
                    min={2}
                    max={6}
                    value={numCards}
                    onChange={(e) => setNumCards(Number(e.target.value))}
                  />
                </div>

                <div className="range-row">
                  <div className="range-head">
                    <label htmlFor={roundsSliderId}>Number of Rounds</label>
                    <span className="mono">{numRounds}</span>
                  </div>
                  <input
                    id={roundsSliderId}
                    type="range"
                    min={1}
                    max={10}
                    value={numRounds}
                    onChange={(e) => setNumRounds(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="range-row">
                <div className="range-head">
                  <label htmlFor={timeSliderId}>Time to Answer</label>
                  <span className="mono">{timeToAnswer}s</span>
                </div>
                <input
                  id={timeSliderId}
                  type="range"
                  min={10}
                  max={90}
                  value={timeToAnswer}
                  onChange={(e) => setTimeToAnswer(Number(e.target.value))}
                />
              </div>

              <div className="range-pair">
                <div className="range-row">
                  <div className="range-head">
                    <label htmlFor={minSpreadSliderId}>Min Spread</label>
                    <span className="mono">{minSpread}</span>
                  </div>
                  <input
                    id={minSpreadSliderId}
                    type="range"
                    min={1}
                    max={10}
                    value={minSpread}
                    onChange={(e) => {
                      const nextMin = Number(e.target.value);
                      setMinSpread(nextMin);
                      if (maxSpread < nextMin) setMaxSpread(nextMin);
                    }}
                  />
                </div>

                <div className="range-row">
                  <div className="range-head">
                    <label htmlFor={maxSpreadSliderId}>Max Spread</label>
                    <span className="mono">{maxSpread}</span>
                  </div>
                  <input
                    id={maxSpreadSliderId}
                    type="range"
                    min={1}
                    max={10}
                    value={maxSpread}
                    onChange={(e) => {
                      const nextMax = Number(e.target.value);
                      setMaxSpread(Math.max(minSpread, nextMax));
                    }}
                  />
                </div>
              </div>

              <div className="badge-row">
                <label
                  htmlFor={showBalId}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    cursor: "pointer",
                  }}
                >
                  <input
                    id={showBalId}
                    type="checkbox"
                    checked={showBalance}
                    onChange={(e) => setShowBalance(e.target.checked)}
                  />
                  <span>Show balance</span>
                </label>

                <label
                  htmlFor={eventsCheckId}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    cursor: "pointer",
                  }}
                >
                  <input
                    id={eventsCheckId}
                    type="checkbox"
                    checked={marketEvents}
                    onChange={(e) => setMarketEvents(e.target.checked)}
                  />
                  <span>Enable market events</span>
                </label>
              </div>
            </div>
          )}

          <div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={startGame}
            >
              <Zap size={16} aria-hidden="true" /> Start Game
            </button>
          </div>
        </section>

        <aside className="workbench-sidebar stack-md">
          <section className="panel" aria-labelledby={`${uid}-stats-h`}>
            <h3 id={`${uid}-stats-h`} className="section-title" style={{ marginBlockEnd: "0.5rem" }}>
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
                  {stats.bestPnl === null
                    ? "--"
                    : `${fmtPts(stats.bestPnl, { sign: true })} pts`}
                </span>
              </div>
              <div className="kpi-cell">
                <span className="kpi-label">Latest</span>
                <span
                  className={`kpi-value pnl-text ${pnlToneClass(stats.latestPnl)}`}
                >
                  {stats.latestPnl === null
                    ? "--"
                    : `${fmtPts(stats.latestPnl, { sign: true })} pts`}
                </span>
              </div>
            </div>
          </section>

          <details className="disclosure-panel">
            <summary>
              <span id={`${uid}-how-h`}>How to Play</span>
              <span className="disclosure-chevron" aria-hidden="true">
                <ChevronDown size={16} />
              </span>
            </summary>
            <div className="disclosure-body">
              <p className="hint">
                Card values run 2–14 (J=11, Q=12, K=13, A=14). Each round deals a
                hand with at least one hidden card.
              </p>
              <p className="hint">
                <strong>Rotational:</strong> the market maker rotates across all 4
                players. <strong>Open Outcry:</strong> everyone races to submit a
                valid quote first.
              </p>
              <p className="hint">
                Buys cannot exceed your budget; short sells must cover the
                worst-case realization of remaining hidden cards.
              </p>
            </div>
          </details>
        </aside>
      </div>
    );
  }

  if (screen === "countdown" && difficulty) {
    return (
      <section className="panel countdown-card" aria-live="polite">
        <div className="countdown-title">Get ready…</div>
        <p className="mono">
          Round {roundIndex + 1} of {difficulty.rounds} ·{" "}
          {difficulty.timeToAnswer}s to answer
        </p>
        <div>
          <button type="button" className="btn btn-sm" onClick={handleQuit}>
            Cancel
          </button>
        </div>
      </section>
    );
  }

  if (screen === "round" && difficulty && session && dealt) {
    const showQuote = phase === "trading" || phase === "resolved";
    const humanIsMaker = isHuman(makerId ?? "");
    const humanTraderResult =
      resolvedRound?.traderResults.find((t) => t.id === HUMAN_ID) ?? null;
    const needsSelfReport =
      phase === "resolved" &&
      !humanIsMaker &&
      humanTraderResult !== null &&
      humanTraderResult.side !== "skip";
    const canContinue =
      phase === "resolved" && (!needsSelfReport || selfReportRecord !== null);

    return (
      <div className="stack-lg">
        <div className="game-top-bar">
          <div className="badge-row">
            <span className="status-pill is-neutral mono">
              Round {roundIndex + 1} of {difficulty.rounds}
            </span>
            <span className="status-pill is-neutral">
              {difficulty.marketMakingMode === "rotational"
                ? "Rotational"
                : "Open Outcry"}
            </span>
            {dealt.event && phase !== "event" && (
              <span className="status-pill is-warn">
                ⚡ {eventLabel(dealt.event)}
              </span>
            )}
          </div>
          <button type="button" className="btn btn-sm" onClick={handleQuit}>
            Quit
          </button>
        </div>

        <div className="player-grid-4">
          {PLAYER_IDS.map((id) => {
            const isMaker = id === makerId;
            const you = isHuman(id);
            const decision =
              phase === "resolved"
                ? (resolvedRound?.traderResults.find((t) => t.id === id) ?? null)
                : (traderDecisions[id] ?? null);
            const score = session.scores[id];
            const scoreMasked = !difficulty.showBalance && you;

            return (
              <div
                key={id}
                className={`panel-subtle player-tile${isMaker ? " is-maker" : ""}${you ? " is-you" : ""}`}
              >
                <div className="game-top-bar">
                  <strong>{playerName(id)}</strong>
                  <span
                    className={`status-pill ${you ? "is-ok" : "is-neutral"}`}
                  >
                    {you ? "You" : "Bot"}
                  </span>
                </div>

                {isMaker && showQuote && roundQuote && (
                  <div className="player-maker-box">
                    <span className="hud-label">Market Maker</span>
                    <span className="mono" style={{ fontWeight: 700 }}>
                      {roundQuote.bid} / {roundQuote.ask}
                    </span>
                  </div>
                )}

                {phase !== "event" && (
                  <div className="hint" style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                    {isMaker ? (
                      <span>{showQuote ? "Quoted" : "Quoting"}</span>
                    ) : decision ? (
                      <>
                        <CheckCircle2
                          size={14}
                          aria-hidden="true"
                          className="pnl-text is-pos"
                        />
                        <span>Done</span>
                      </>
                    ) : (
                      <>
                        <Clock size={14} aria-hidden="true" />
                        <span>Thinking…</span>
                      </>
                    )}
                  </div>
                )}

                <div className="mono" style={{ fontSize: "0.85rem" }}>
                  Score:{" "}
                  {scoreMasked ? (
                    <span className="masked-value">••••</span>
                  ) : (
                    <strong>{Math.round(score)}</strong>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <section className="panel stack-lg">
          <div className="playing-tile-strip">
            {dealt.cards.map((card, idx) => (
              <PlayingTile
                key={`${roundIndex}-${idx}`}
                unit={{ kind: "card", ...card }}
                variant="detailed"
                flipping={flippingSet.has(idx)}
              />
            ))}
          </div>

          {statusMessage && (
            <div className="panel-subtle" role="status">
              {statusMessage}
            </div>
          )}

          {phase === "quoting" &&
            (difficulty.marketMakingMode === "open_outcry" || humanIsMaker) && (
              <form
                ref={quoteFormRef}
                noValidate
                className="stack-lg"
                onSubmit={handleQuoteSubmit}
              >
                <span className="hint">
                  Required spread: {difficulty.minSpread} to{" "}
                  {difficulty.maxSpread} (Ask &gt; Bid).
                </span>

                <div className="quote-inputs-grid">
                  <div className="field">
                    <label htmlFor={bidInputId}>Bid</label>
                    <input
                      ref={bidInputRef}
                      id={bidInputId}
                      type="text"
                      inputMode="decimal"
                      required
                      pattern="^\d+(\.\d{1,2})?$"
                      autoComplete="off"
                      className="input mono"
                      placeholder="0"
                      data-error={bidErrId}
                      disabled={quoteSubmitted}
                      value={bidText}
                      onChange={(e) => {
                        e.currentTarget.setCustomValidity("");
                        askInputRef.current?.setCustomValidity("");
                        setBidText(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          askInputRef.current?.focus();
                        }
                      }}
                    />
                    <div id={bidErrId} className="field-error-msg">
                      <AlertTriangle size={14} aria-hidden="true" />
                      <span>Error: enter a non-negative numeric bid.</span>
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor={askInputId}>Ask</label>
                    <input
                      ref={askInputRef}
                      id={askInputId}
                      type="text"
                      inputMode="decimal"
                      required
                      pattern="^\d+(\.\d{1,2})?$"
                      autoComplete="off"
                      className="input mono"
                      placeholder="0"
                      data-error={askErrId}
                      disabled={quoteSubmitted}
                      value={askText}
                      onChange={(e) => {
                        e.currentTarget.setCustomValidity("");
                        setAskText(e.target.value);
                      }}
                    />
                    <div id={askErrId} className="field-error-msg">
                      <AlertTriangle size={14} aria-hidden="true" />
                      <span>
                        Error: ask must exceed bid with spread{" "}
                        {difficulty.minSpread}–{difficulty.maxSpread}.
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={quoteSubmitted}
                  >
                    Submit Quote
                  </button>
                </div>
              </form>
            )}

          {phase === "trading" && !humanIsMaker && roundQuote && (
            <div className="stack-lg">
              <div className="field">
                <span className="field-label">Order Amount</span>
                <div className="amount-row">
                  {[1, 5, 10].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      disabled={Boolean(traderDecisions[HUMAN_ID])}
                      className={`amount-pill${customAmtText === "" && orderAmt === amt ? " is-active" : ""}`}
                      onClick={() => {
                        setOrderAmt(amt);
                        orderAmtRef.current = amt;
                        setCustomAmtText("");
                      }}
                    >
                      {amt}
                    </button>
                  ))}
                  <label htmlFor={customAmtId} className="visually-hidden">
                    Custom order amount
                  </label>
                  <input
                    id={customAmtId}
                    type="text"
                    inputMode="numeric"
                    disabled={Boolean(traderDecisions[HUMAN_ID])}
                    className="input amount-custom-input"
                    placeholder="Custom"
                    value={customAmtText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomAmtText(val);
                      const parsed = Number.parseInt(val, 10);
                      if (parsed > 0) {
                        setOrderAmt(parsed);
                        orderAmtRef.current = parsed;
                      }
                    }}
                  />
                </div>
              </div>

              <div className="action-row-3">
                <button
                  type="button"
                  className="btn btn-buy"
                  disabled={Boolean(traderDecisions[HUMAN_ID])}
                  onClick={() => handleHumanTrade("buy")}
                >
                  Buy @ {roundQuote.ask} ↗
                </button>
                <button
                  type="button"
                  className="btn btn-sell"
                  disabled={Boolean(traderDecisions[HUMAN_ID])}
                  onClick={() => handleHumanTrade("sell")}
                >
                  Sell @ {roundQuote.bid} ↘
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={Boolean(traderDecisions[HUMAN_ID])}
                  onClick={() => handleHumanTrade("skip")}
                >
                  Skip ⏭
                </button>
              </div>

              {orderError && (
                <div className="feedback-banner feedback-err" role="alert">
                  <AlertTriangle size={16} aria-hidden="true" />
                  <span>{orderError}</span>
                </div>
              )}
            </div>
          )}

          {phase === "resolved" && resolvedRound && roundQuote && (
            <div className="stack-lg">
              {humanIsMaker && (
                <div className="stack-lg">
                  <div className="hud-strip">
                    <div className="hud-metric">
                      <span className="hud-label">Your Quote</span>
                      <span className="hud-value">
                        {roundQuote.bid} – {roundQuote.ask}
                      </span>
                    </div>
                    <div className="hud-metric">
                      <span className="hud-label">True Value</span>
                      <span className="hud-value">{resolvedRound.trueValue}</span>
                    </div>
                    <div className="hud-metric">
                      <span className="hud-label">Within Spread</span>
                      <span className="hud-value">
                        {resolvedRound.trueValue >= roundQuote.bid &&
                        resolvedRound.trueValue <= roundQuote.ask
                          ? "Yes"
                          : "No"}
                      </span>
                    </div>
                    <div className="hud-metric">
                      <span className="hud-label">Your P&amp;L</span>
                      <span
                        className={`hud-value pnl-text ${pnlToneClass(resolvedRound.makerResult.pnl)}`}
                      >
                        {fmtPts(resolvedRound.makerResult.pnl, { sign: true })}
                      </span>
                    </div>
                  </div>

                  <div className="panel-subtle stack-lg" style={{ gap: "0.4rem" }}>
                    <strong>Counterparty Fills</strong>
                    {resolvedRound.traderResults.filter(
                      (t) => t.side !== "skip",
                    ).length === 0 ? (
                      <span className="hint">No trades this round.</span>
                    ) : (
                      resolvedRound.traderResults
                        .filter((t) => t.side !== "skip")
                        .map((t) => {
                          const makerGain = round2(
                            t.side === "buy"
                              ? t.size *
                                  (roundQuote.ask - resolvedRound.trueValue)
                              : t.size *
                                  (resolvedRound.trueValue - roundQuote.bid),
                          );
                          return (
                            <div key={t.id} className="hint mono">
                              {playerName(t.id)}{" "}
                              {t.side === "buy" ? "bought" : "sold"} {t.size} @{" "}
                              {t.price} (you made{" "}
                              {fmtPts(makerGain, { sign: true })})
                            </div>
                          );
                        })
                    )}
                  </div>

                  {(() => {
                    const copy = outcomeCopy(resolvedRound.quality);
                    return (
                      <div className={`feedback-banner ${copy.tone}`}>
                        <span>
                          <strong>{copy.title}</strong>{" "}
                          {copy.body(resolvedRound.theoretical)}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              )}

              {needsSelfReport && humanTraderResult && (
                <div className="stack-lg">
                  <div className="panel-subtle">
                    You{" "}
                    {humanTraderResult.side === "buy" ? "bought" : "sold"}{" "}
                    {humanTraderResult.size} unit
                    {humanTraderResult.size === 1 ? "" : "s"} at{" "}
                    {humanTraderResult.price}.
                  </div>

                  {selfReportRecord === null ? (
                    <form
                      ref={selfReportFormRef}
                      noValidate
                      className="stack-lg"
                      onSubmit={handleSelfReportSubmit}
                    >
                      <div className="field">
                        <label htmlFor={selfReportInputId}>
                          What was your profit or loss this round?
                        </label>
                        <span id={`${selfReportInputId}-hint`} className="hint">
                          Use a leading minus sign (-) for losses.
                        </span>
                        <input
                          ref={selfReportInputRef}
                          id={selfReportInputId}
                          type="text"
                          inputMode="decimal"
                          required
                          pattern="^-?\d+(\.\d{1,2})?$"
                          autoComplete="off"
                          className="input mono"
                          placeholder="0"
                          aria-describedby={`${selfReportInputId}-hint`}
                          data-error={selfReportErrId}
                          value={selfReportText}
                          onChange={(e) => {
                            e.currentTarget.setCustomValidity("");
                            setSelfReportText(e.target.value);
                          }}
                        />
                        <div id={selfReportErrId} className="field-error-msg">
                          <AlertTriangle size={14} aria-hidden="true" />
                          <span>
                            Error: enter a valid signed P&amp;L number.
                          </span>
                        </div>
                      </div>
                      <div>
                        <button type="submit" className="btn btn-primary">
                          Submit
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div
                      className={`feedback-banner ${selfReportRecord.matched ? "feedback-ok" : "feedback-err"}`}
                      role="status"
                    >
                      {selfReportRecord.matched
                        ? "Correct! Your mental tracking matched the actual result."
                        : `Your mental tracking was off — actual P&L was ${fmtPts(selfReportRecord.actual, { sign: true })}.`}
                    </div>
                  )}
                </div>
              )}

              {canContinue && (
                <div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => enterRoundCountdown(roundIndex + 1)}
                  >
                    Continue
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="game-footer-bar">
            {showTimingBar && (
              <div style={{ flex: "1 1 220px" }}>
                <GameTimerBar
                  limit={difficulty.timeToAnswer}
                  remaining={timeRemaining}
                  label="Trading Game timer"
                />
              </div>
            )}
            <span className="mono">
              Budget:{" "}
              {!difficulty.showBalance ? (
                <span className="masked-value">••••</span>
              ) : (
                <strong>{Math.round(session.scores[HUMAN_ID])}</strong>
              )}
            </span>
          </div>
        </section>

        <NativeDialog
          open={phase === "event"}
          onClose={dismissEventAndStart}
          titleId={eventDialogTitleId}
          title="Market Event!"
          closedBy="closerequest"
        >
          <p>{eventLabel(dealt.event)}</p>
          <div className="dialog-footer">
            <button
              type="button"
              className="btn btn-primary"
              autoFocus
              onClick={dismissEventAndStart}
            >
              Start Round
            </button>
          </div>
        </NativeDialog>
      </div>
    );
  }

  if (screen === "summary" && difficulty && session) {
    const finalScore = session.scores[HUMAN_ID];
    const profit = round2(finalScore - STARTING_BUDGET);
    const place = humanPlace(session);
    const rankings = finalRankings(session);

    return (
      <div className="stack-lg">
        <section className="panel stack-lg" aria-labelledby={`${uid}-sum-h`}>
          <div className="summary-hero-box">
            <span className="status-pill is-neutral">Market Closed</span>
            <h2 id={`${uid}-sum-h`} className="section-title">
              Trading Game
            </h2>
            <div
              className={`summary-big-pnl mono pnl-text ${pnlToneClass(profit)}`}
            >
              {fmtPts(profit, { sign: true })} pts
            </div>
            <p className="section-sub">
              Realized P&amp;L · Finished {ordinal(place)}
            </p>
          </div>

          <div className="hud-strip">
            <div className="hud-metric">
              <span className="hud-label">Final Score</span>
              <span className="hud-value">{Math.round(finalScore)}</span>
            </div>
            <div className="hud-metric">
              <span className="hud-label">Starting Budget</span>
              <span className="hud-value">{STARTING_BUDGET}</span>
            </div>
            <div className="hud-metric">
              <span className="hud-label">Rounds</span>
              <span className="hud-value">{session.rounds.length}</span>
            </div>
            <div className="hud-metric">
              <span className="hud-label">Place</span>
              <span className="hud-value">{ordinal(place)}</span>
            </div>
          </div>

          <div className="panel-subtle">
            <p>
              Your final balance after the last round was{" "}
              <strong>{Math.round(finalScore)}</strong> points.
            </p>
            <p className="hint" style={{ marginBlockStart: "0.25rem" }}>
              After subtracting your starting budget of {STARTING_BUDGET}, you
              realized a total {profit >= 0 ? "profit" : "loss"} of{" "}
              {fmtPts(profit, { sign: true })} points.
            </p>
          </div>

          <div className="toolbar">
            <button
              type="button"
              className="btn btn-primary"
              onClick={startGame}
            >
              Play Again
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setScreen("setup")}
            >
              Change Settings
            </button>
          </div>
        </section>

        <section className="panel stack-lg" aria-labelledby={`${uid}-rank-h`}>
          <h3 id={`${uid}-rank-h`} className="section-title">
            Final Rankings
          </h3>
          <div className="ranking-list">
            {rankings.map((r, i) => {
              const rank = i + 1;
              const isYou = r.id === HUMAN_ID;
              return (
                <div
                  key={r.id}
                  className={`ranking-row${isYou ? " is-you" : ""}`}
                >
                  <div className="ranking-left">
                    <span className="rank-badge mono">
                      {rank === 1 ? (
                        <Award size={15} aria-hidden="true" />
                      ) : (
                        rank
                      )}
                    </span>
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        {r.name}
                        {isYou ? " (You)" : ""}
                      </div>
                      <div className="hint">
                        {r.profit >= 0 ? "Profit" : "Loss"} of{" "}
                        {Math.abs(r.profit)} points
                      </div>
                    </div>
                  </div>
                  <div
                    className={`mono pnl-text ${pnlToneClass(r.profit)}`}
                    style={{ fontWeight: 700 }}
                  >
                    {Math.round(r.score)} pts
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="panel stack-lg" aria-labelledby={`${uid}-recap-h`}>
          <h3 id={`${uid}-recap-h`} className="section-title">
            Round-by-Round Breakdown
          </h3>
          <div className="stack-lg">
            {session.rounds.map((r, i) => {
              const startBal =
                i === 0
                  ? STARTING_BUDGET
                  : session.rounds[i - 1].balancesAfter[HUMAN_ID];
              const endBal = r.balancesAfter[HUMAN_ID];
              const delta = round2(endBal - startBal);

              return (
                <div key={i} className="panel-subtle round-recap-card">
                  <div className="game-top-bar">
                    <strong>Round {i + 1}</strong>
                    <span className="mono hint">
                      {playerName(r.makerId)}
                      {isHuman(r.makerId) ? " (You)" : ""} quoted {r.bid} at{" "}
                      {r.ask} · True: {r.trueValue}
                    </span>
                  </div>

                  <div className="playing-tile-strip">
                    {r.cards.map((c, idx) => (
                      <PlayingTile
                        key={idx}
                        unit={{ kind: "card", ...c, hidden: false }}
                        variant="small"
                      />
                    ))}
                  </div>

                  {r.event && (
                    <div className="feedback-banner feedback-warn">
                      ⚡ {eventLabel(r.event)}
                    </div>
                  )}

                  {isHuman(r.makerId) && (
                    <p className={`mono pnl-text ${pnlToneClass(r.makerPnl)}`}>
                      You made the market and netted{" "}
                      {fmtPts(r.makerPnl, { sign: true })} pts.
                    </p>
                  )}

                  <div className="stack-lg" style={{ gap: "0.25rem" }}>
                    {r.traderResults.map((t) => (
                      <div key={t.id} className="hint">
                        {playerName(t.id)}
                        {isHuman(t.id) ? " (You)" : ""}{" "}
                        {t.side === "skip"
                          ? "did not trade."
                          : `${t.side === "buy" ? "bought" : "sold"} ${t.size} @ ${t.price} (${fmtPts(t.pnl, { sign: true })} pts).`}
                      </div>
                    ))}
                  </div>

                  {r.selfReport && (
                    <div
                      className={`feedback-banner ${r.selfReport.matched ? "feedback-ok" : "feedback-err"}`}
                    >
                      Self-report: {fmtPts(r.selfReport.given, { sign: true })}{" "}
                      vs actual {fmtPts(r.selfReport.actual, { sign: true })}
                    </div>
                  )}

                  <div className="game-top-bar hint mono">
                    <span>Start: {Math.round(startBal)}</span>
                    <span>
                      New balance: {Math.round(endBal)} (
                      {fmtPts(delta, { sign: true })})
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  return null;
}
