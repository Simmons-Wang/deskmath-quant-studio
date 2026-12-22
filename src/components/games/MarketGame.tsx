"use client";

import React, {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { AlertTriangle, ChevronDown, Zap } from "lucide-react";
import { attachValidationSync } from "@/lib/client/validation";
import {
  DIFF_PRESETS,
  MARKET_RANDOMIZERS,
  type MarketDifficultyKey,
  type MarketGameId,
  type MarketMode,
  type MarketPresetKey,
} from "@/lib/games/marketGame/catalog";
import type { CardUnit } from "@/lib/games/marketGame/cards";
import type { CoinUnit } from "@/lib/games/marketGame/coin";
import type { DiceUnit } from "@/lib/games/marketGame/dice";
import { getRandomizer, type MarketUnit } from "@/lib/games/marketGame/randomizer";
import {
  applyMarketEvent,
  clamp,
  dealRound,
  isResponsiveMove,
  quoteAround,
  round2,
  simulateCounterparty,
  takingPnl,
} from "@/lib/games/marketGame/roundEngine";
import {
  applyPnl,
  createSession,
  makingResults,
  takingResults,
  type MarketSession,
} from "@/lib/games/marketGame/scoring";
import { fmtPts, pnlToneClass } from "./format";
import { GameTimerBar } from "./GameTimerBar";
import { PlayingTile, type TileUnit } from "./PlayingTile";
import type { GameComponentProps } from "./types";

type Screen = "setup" | "round" | "summary";
type RoundStep = "taking_trade" | "taking_pnl" | "making_quote";

const DIFF_ORDER: MarketDifficultyKey[] = ["easy", "medium", "hard", "custom"];

const DIFF_LABELS: Record<MarketDifficultyKey, string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  custom: "Custom",
};

function toTileUnit(gameId: MarketGameId, unit: MarketUnit): TileUnit {
  if (gameId === "coin") {
    const c = unit as CoinUnit;
    return {
      kind: "coin",
      face: c.face,
      value: c.value,
      hidden: c.hidden,
    };
  }
  if (gameId === "dice") {
    const d = unit as DiceUnit;
    return {
      kind: "dice",
      pips: d.pips,
      value: d.value,
      hidden: d.hidden,
    };
  }
  const card = unit as CardUnit;
  return {
    kind: "card",
    rank: card.rank,
    suit: card.suit,
    symbol: card.symbol,
    color: card.color,
    value: card.value,
    hidden: card.hidden,
  };
}

export function MarketGame({
  stats,
  showTimingBar,
  onSessionComplete,
  onActiveChange,
  announce,
}: GameComponentProps) {
  const uid = useId();
  const unitsSliderId = `${uid}-units`;
  const roundsSliderId = `${uid}-rounds`;
  const timeSliderId = `${uid}-time`;
  const showBalId = `${uid}-showbal`;
  const eventsId = `${uid}-events`;
  const customAmtId = `${uid}-custom-amt`;
  const pnlInputId = `${uid}-pnl-input`;
  const pnlErrId = `${uid}-pnl-err`;
  const bidInputId = `${uid}-bid-input`;
  const bidErrId = `${uid}-bid-err`;
  const askInputId = `${uid}-ask-input`;
  const askErrId = `${uid}-ask-err`;

  const [screen, setScreen] = useState<Screen>("setup");
  const [gameId, setGameId] = useState<MarketGameId>("cards");
  const [mode, setMode] = useState<MarketMode>("taking");
  const [difficultyKey, setDifficultyKey] =
    useState<MarketDifficultyKey>("medium");
  const [numUnits, setNumUnits] = useState(DIFF_PRESETS.medium.cards);
  const [numRounds, setNumRounds] = useState(DIFF_PRESETS.medium.rounds);
  const [timeLimit, setTimeLimit] = useState(DIFF_PRESETS.medium.time);
  const [showBalance, setShowBalance] = useState(true);
  const [marketEvents, setMarketEvents] = useState(false);

  const [roundNum, setRoundNum] = useState(0);
  const [step, setStep] = useState<RoundStep>("taking_trade");
  const [hand, setHand] = useState<MarketUnit[]>([]);
  const [flippingSet, setFlippingSet] = useState<Set<number>>(() => new Set());
  const [trueValue, setTrueValue] = useState(0);
  const [eventShock, setEventShock] = useState(0);
  const [currentQuote, setCurrentQuote] = useState({ bid: 0, ask: 0 });
  const [orderAmt, setOrderAmt] = useState(1);
  const [customAmtText, setCustomAmtText] = useState("");
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [sessionSnapshot, setSessionSnapshot] = useState<MarketSession | null>(
    null,
  );
  const [pendingFill, setPendingFill] = useState<{
    side: "buy" | "sell";
    amt: number;
    price: number;
    fvAtFill: number;
  } | null>(null);
  const [pnlValue, setPnlValue] = useState("");
  const [pnlFeedback, setPnlFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [bidText, setBidText] = useState("");
  const [askText, setAskText] = useState("");
  const [makingFeedback, setMakingFeedback] = useState<{
    tone: "ok" | "err" | "neutral";
    text: string;
  } | null>(null);
  const [stepLocked, setStepLocked] = useState(false);

  const pnlFormRef = useRef<HTMLFormElement>(null);
  const pnlInputRef = useRef<HTMLInputElement>(null);
  const makingFormRef = useRef<HTMLFormElement>(null);
  const bidInputRef = useRef<HTMLInputElement>(null);
  const askInputRef = useRef<HTMLInputElement>(null);

  const sessionRef = useRef<MarketSession | null>(null);
  interface ActiveMarketConfig {
    gameId: MarketGameId;
    mode: MarketMode;
    difficultyKey: MarketDifficultyKey;
    numUnits: number;
    numRounds: number;
    timeLimit: number;
    showBalance: boolean;
    marketEvents: boolean;
  }
  const initialConfig: ActiveMarketConfig = {
    gameId: "cards",
    mode: "taking",
    difficultyKey: "medium",
    numUnits: DIFF_PRESETS.medium.cards,
    numRounds: DIFF_PRESETS.medium.rounds,
    timeLimit: DIFF_PRESETS.medium.time,
    showBalance: true,
    marketEvents: false,
  };
  const [activeConfig, setActiveConfig] =
    useState<ActiveMarketConfig>(initialConfig);
  const cfgRef = useRef<ActiveMarketConfig>(initialConfig);
  const roundRef = useRef(0);
  const handRef = useRef<MarketUnit[]>([]);
  const trueValueRef = useRef(0);
  const quoteRef = useRef({ bid: 0, ask: 0 });
  const orderAmtRef = useRef(1);
  const pendingFillRef = useRef<{
    side: "buy" | "sell";
    amt: number;
    price: number;
    fvAtFill: number;
  } | null>(null);
  const lastBidAskRef = useRef<{ bid: number; ask: number } | null>(null);
  const stepLockedRef = useRef(false);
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

  const startCountdownTimer = useCallback(
    (limit: number, onTimeout: () => void) => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setTimeRemaining(limit);
      if (limit <= 0) return;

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

  // Attach deferred validation to active forms
  useEffect(() => {
    if (screen === "round" && step === "taking_pnl" && pnlFormRef.current) {
      return attachValidationSync(pnlFormRef.current);
    }
    return undefined;
  }, [screen, step, roundNum]);

  useEffect(() => {
    if (screen === "round" && step === "making_quote" && makingFormRef.current) {
      return attachValidationSync(makingFormRef.current);
    }
    return undefined;
  }, [screen, step, roundNum]);

  const activeRandomizer = getRandomizer(gameId);

  const handleSelectInstrument = (nextId: MarketGameId) => {
    const r = getRandomizer(nextId);
    setGameId(nextId);
    setNumUnits((prev) => clamp(prev, r.minUnits, r.maxUnits));
  };

  const handleSelectDifficulty = (key: MarketDifficultyKey) => {
    setDifficultyKey(key);
    if (key !== "custom") {
      const p = DIFF_PRESETS[key as MarketPresetKey];
      setNumUnits(
        clamp(p.cards, activeRandomizer.minUnits, activeRandomizer.maxUnits),
      );
      setNumRounds(p.rounds);
      setTimeLimit(p.time);
    }
  };

  const revealHiddenUnits = useCallback(() => {
    const cur = handRef.current;
    const newlyFlipped = new Set<number>();
    const revealed = cur.map((u, idx) => {
      if (u.hidden) {
        newlyFlipped.add(idx);
        return { ...u, hidden: false };
      }
      return u;
    });
    handRef.current = revealed;
    setHand(revealed);
    setFlippingSet(newlyFlipped);
    scheduleTimeout(() => setFlippingSet(new Set()), 520);
  }, [scheduleTimeout]);

  const finishGame = useCallback(() => {
    clearTimers();
    const sess = sessionRef.current;
    const cfg = cfgRef.current;
    if (!sess) return;

    const snap: MarketSession = {
      ...sess,
      history: [...sess.history],
    };
    setSessionSnapshot(snap);
    setScreen("summary");
    onActiveChange(false);

    if (!sessionSavedRef.current) {
      sessionSavedRef.current = true;
      if (cfg.mode === "taking") {
        const res = takingResults(snap);
        void onSessionComplete({
          gameId: "market_game",
          mode: `taking:${cfg.gameId}`,
          difficulty: DIFF_LABELS[cfg.difficultyKey],
          rounds: cfg.numRounds,
          netPnl: res.netPnl,
          unit: "pts",
          place: null,
          accuracyPct: res.accuracyPct,
          avgSpeedSec: null,
          metrics: { trades: res.trades },
        });
      } else {
        const res = makingResults(snap);
        void onSessionComplete({
          gameId: "market_game",
          mode: `making:${cfg.gameId}`,
          difficulty: DIFF_LABELS[cfg.difficultyKey],
          rounds: cfg.numRounds,
          netPnl: res.netPnl,
          unit: "pts",
          place: null,
          accuracyPct: null,
          avgSpeedSec: null,
          metrics: {
            fills: res.fills,
            avgSpread: res.avgSpread,
            responsivenessPct: res.responsivenessPct,
          },
        });
      }
    }
  }, [clearTimers, onActiveChange, onSessionComplete]);

  const advanceRoundRef = useRef<(nextRoundNum: number) => void>(() => {});

  const finishPnlStep = useCallback(
    (given: number | null) => {
      if (stepLockedRef.current) return;
      stepLockedRef.current = true;
      setStepLocked(true);
      clearTimers();

      const sess = sessionRef.current;
      const fill = pendingFillRef.current;
      if (!sess) return;

      const actual = fill ? takingPnl(fill) : 0;
      const correct = given !== null && Math.abs(given - actual) < 0.01;

      applyPnl(sess, actual);
      sess.history.push({
        round: roundRef.current,
        side: fill ? fill.side : "skip",
        amt: fill ? fill.amt : 0,
        price: fill ? fill.price : null,
        pnlGiven: given,
        pnlActual: actual,
        pnlCorrect: correct,
        timedOut: given === null,
      });

      const snap: MarketSession = { ...sess, history: [...sess.history] };
      sessionRef.current = snap;
      setSessionSnapshot(snap);
      setPnlFeedback({
        ok: correct,
        text: correct
          ? "Correct!"
          : `Actual P&L was ${fmtPts(actual, { sign: true })}.`,
      });
      pendingFillRef.current = null;
      setPendingFill(null);
      announce(
        correct
          ? "Correct P&L."
          : `Actual P&L was ${fmtPts(actual, { sign: true })}.`,
      );

      scheduleTimeout(() => {
        advanceRoundRef.current(roundRef.current + 1);
      }, correct ? 500 : 1400);
    },
    [announce, clearTimers, scheduleTimeout],
  );

  const handleTakingTrade = useCallback(
    (side: "buy" | "sell" | "skip") => {
      if (stepLockedRef.current) return;
      const sess = sessionRef.current;
      const cfg = cfgRef.current;
      if (!sess) return;

      clearTimers();

      if (side === "skip") {
        stepLockedRef.current = true;
        setStepLocked(true);
        sess.history.push({
          round: roundRef.current,
          side: "skip",
          amt: 0,
          price: null,
          pnlCorrect: true,
          pnlGiven: 0,
          pnlActual: 0,
        });
        const snap: MarketSession = { ...sess, history: [...sess.history] };
        sessionRef.current = snap;
        setSessionSnapshot(snap);
        advanceRoundRef.current(roundRef.current + 1);
        return;
      }

      const amt = orderAmtRef.current;
      const price =
        side === "buy" ? quoteRef.current.ask : quoteRef.current.bid;
      const fill = {
        side,
        amt,
        price,
        fvAtFill: trueValueRef.current,
      };
      pendingFillRef.current = fill;
      setPendingFill(fill);
      revealHiddenUnits();
      setPnlValue("");
      setPnlFeedback(null);
      stepLockedRef.current = false;
      setStepLocked(false);
      setStep("taking_pnl");

      scheduleTimeout(() => {
        pnlInputRef.current?.focus();
      }, 20);

      startCountdownTimer(cfg.timeLimit, () => finishPnlStep(null));
    },
    [
      clearTimers,
      finishPnlStep,
      revealHiddenUnits,
      scheduleTimeout,
      startCountdownTimer,
    ],
  );

  const skipMakingRound = useCallback(() => {
    if (stepLockedRef.current) return;
    stepLockedRef.current = true;
    setStepLocked(true);
    clearTimers();

    const sess = sessionRef.current;
    if (!sess) return;
    revealHiddenUnits();

    sess.history.push({
      round: roundRef.current,
      bid: null,
      ask: null,
      fillSide: "none",
      pnl: 0,
      timedOut: true,
    });
    const snap: MarketSession = { ...sess, history: [...sess.history] };
    sessionRef.current = snap;
    setSessionSnapshot(snap);
    setMakingFeedback({
      tone: "err",
      text: "Time's up — no quote submitted.",
    });

    scheduleTimeout(() => {
      advanceRoundRef.current(roundRef.current + 1);
    }, 900);
  }, [clearTimers, revealHiddenUnits, scheduleTimeout]);

  const startRound = useCallback(
    (nextNum: number) => {
      const cfg = cfgRef.current;
      if (nextNum > cfg.numRounds) {
        finishGame();
        return;
      }

      clearTimers();
      stepLockedRef.current = false;
      setStepLocked(false);
      roundRef.current = nextNum;
      setRoundNum(nextNum);

      const randomizer = getRandomizer(cfg.gameId);
      const dealt = dealRound(randomizer, cfg.numUnits, Math.random);
      const shocked = applyMarketEvent(dealt.trueValue, {
        enabled: cfg.marketEvents,
        isFirstRound: nextNum === 1,
        rng: Math.random,
      });

      handRef.current = dealt.hand;
      trueValueRef.current = shocked.trueValue;

      const initiallyRevealed = new Set<number>();
      dealt.hand.forEach((u, idx) => {
        if (!u.hidden) initiallyRevealed.add(idx);
      });

      setHand(dealt.hand);
      setFlippingSet(initiallyRevealed);
      scheduleTimeout(() => setFlippingSet(new Set()), 520);
      setTrueValue(shocked.trueValue);
      setEventShock(shocked.shock);

      if (cfg.mode === "taking") {
        const q = quoteAround(shocked.trueValue, Math.random);
        quoteRef.current = q;
        orderAmtRef.current = 1;
        pendingFillRef.current = null;

        setCurrentQuote(q);
        setOrderAmt(1);
        setCustomAmtText("");
        setPendingFill(null);
        setPnlFeedback(null);
        setStep("taking_trade");

        startCountdownTimer(cfg.timeLimit, () => handleTakingTrade("skip"));
      } else {
        setBidText("");
        setAskText("");
        setMakingFeedback(null);
        setStep("making_quote");

        scheduleTimeout(() => {
          bidInputRef.current?.focus();
        }, 20);

        startCountdownTimer(cfg.timeLimit, () => skipMakingRound());
      }
    },
    [
      clearTimers,
      finishGame,
      handleTakingTrade,
      scheduleTimeout,
      skipMakingRound,
      startCountdownTimer,
    ],
  );

  useEffect(() => {
    advanceRoundRef.current = startRound;
  }, [startRound]);

  const startGame = useCallback(() => {
    clearTimers();
    const newSession = createSession(500);
    sessionRef.current = newSession;
    const nextCfg: ActiveMarketConfig = {
      gameId,
      mode,
      difficultyKey,
      numUnits,
      numRounds,
      timeLimit,
      showBalance,
      marketEvents,
    };
    cfgRef.current = nextCfg;
    setActiveConfig(nextCfg);
    lastBidAskRef.current = null;
    sessionSavedRef.current = false;
    setSessionSnapshot(newSession);
    setScreen("round");
    onActiveChange(true);
    startRound(1);
  }, [
    clearTimers,
    difficultyKey,
    gameId,
    marketEvents,
    mode,
    numRounds,
    numUnits,
    onActiveChange,
    showBalance,
    startRound,
    timeLimit,
  ]);

  const handleQuit = useCallback(() => {
    clearTimers();
    onActiveChange(false);
    setScreen("setup");
    announce("Exited Two-Way Market round.");
  }, [announce, clearTimers, onActiveChange]);

  const handlePnlSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (stepLockedRef.current) return;
    const form = e.currentTarget;
    const inputEl = pnlInputRef.current;
    if (inputEl) inputEl.setCustomValidity("");

    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector<HTMLElement>(":invalid");
      firstInvalid?.focus();
      return;
    }

    const parsed = Number.parseFloat(pnlValue.trim());
    if (!Number.isFinite(parsed)) {
      if (inputEl) {
        inputEl.setCustomValidity("Enter a valid numeric P&L.");
        form.checkValidity();
        inputEl.focus();
      }
      return;
    }

    finishPnlStep(parsed);
  };

  const handleMakingSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (stepLockedRef.current) return;
    const form = e.currentTarget;
    const bidEl = bidInputRef.current;
    const askEl = askInputRef.current;
    if (bidEl) bidEl.setCustomValidity("");
    if (askEl) askEl.setCustomValidity("");

    const bid = Number.parseFloat(bidText.trim());
    const ask = Number.parseFloat(askText.trim());

    if (bidEl && bidText.trim() !== "" && !Number.isFinite(bid)) {
      bidEl.setCustomValidity("Enter a valid number for bid.");
    }
    if (askEl && askText.trim() !== "" && !Number.isFinite(ask)) {
      askEl.setCustomValidity("Enter a valid number for ask.");
    }
    if (
      askEl &&
      Number.isFinite(bid) &&
      Number.isFinite(ask) &&
      bid >= ask
    ) {
      askEl.setCustomValidity("Ask must be strictly greater than bid.");
    }

    // Validate BEFORE clearing countdown timer
    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector<HTMLElement>(":invalid");
      firstInvalid?.focus();
      return;
    }

    stepLockedRef.current = true;
    setStepLocked(true);
    clearTimers();

    const sess = sessionRef.current;
    if (!sess) return;

    revealHiddenUnits();
    const fv = trueValueRef.current;
    const spread = round2(ask - bid);
    sess.spreadSum += spread;

    const lastRecord = sess.history[sess.history.length - 1];
    if (lastBidAskRef.current !== null) {
      sess.responsiveChecks += 1;
      const responsive = isResponsiveMove({
        prevBid: lastBidAskRef.current.bid,
        prevAsk: lastBidAskRef.current.ask,
        bid,
        ask,
        lastFillSide:
          lastRecord && "fillSide" in lastRecord && lastRecord.fillSide
            ? lastRecord.fillSide
            : "none",
      });
      if (responsive) sess.responsiveHits += 1;
    }
    lastBidAskRef.current = { bid, ask };

    const { fillSide, amt, pnl } = simulateCounterparty({
      bid,
      ask,
      fv,
      rng: Math.random,
    });
    if (fillSide === "hit_bid") sess.position += amt;
    if (fillSide === "lifted_ask") sess.position -= amt;
    if (fillSide !== "none") sess.fills += 1;

    applyPnl(sess, pnl);
    sess.history.push({
      round: roundRef.current,
      bid,
      ask,
      fv,
      fillSide,
      pnl,
      spread,
      timedOut: false,
    });

    const snap: MarketSession = { ...sess, history: [...sess.history] };
    sessionRef.current = snap;
    setSessionSnapshot(snap);

    let logMsg = "No trade this round — quote held.";
    if (fillSide === "hit_bid") {
      logMsg = `Filled: counterparty sold ${amt} @ ${fmtPts(bid)} (your bid). P&L: ${fmtPts(pnl, { sign: true })}`;
    } else if (fillSide === "lifted_ask") {
      logMsg = `Filled: counterparty bought ${amt} @ ${fmtPts(ask)} (your ask). P&L: ${fmtPts(pnl, { sign: true })}`;
    }

    setMakingFeedback({
      tone: pnl > 0 ? "ok" : pnl < 0 ? "err" : "neutral",
      text: logMsg,
    });
    announce(logMsg);

    scheduleTimeout(() => {
      advanceRoundRef.current(roundRef.current + 1);
    }, fillSide !== "none" ? 900 : 500);
  };

  if (screen === "setup") {
    return (
      <div className="workbench-grid">
        <section className="panel stack-lg" aria-labelledby={`${uid}-setup-h`}>
          <div>
            <h2 id={`${uid}-setup-h`} className="section-title">
              Two-Way Market
            </h2>
            <p className="section-sub">
              Practice EV estimation and two-way market discipline across cards,
              coin flips, and dice in Taking or Making modes.
            </p>
          </div>

          <fieldset className="control-group">
            <legend>Instrument</legend>
            <div className="badge-row">
              {MARKET_RANDOMIZERS.map((r) => (
                <div key={r.id} className="choice-chip">
                  <input
                    type="radio"
                    name={`${uid}-inst`}
                    id={`${uid}-inst-${r.id}`}
                    checked={gameId === r.id}
                    onChange={() =>
                      handleSelectInstrument(r.id as MarketGameId)
                    }
                  />
                  <label htmlFor={`${uid}-inst-${r.id}`}>{r.label}</label>
                </div>
              ))}
            </div>
          </fieldset>

          <fieldset className="control-group">
            <legend>Mode</legend>
            <div className="badge-row">
              <div className="choice-chip">
                <input
                  type="radio"
                  name={`${uid}-mode`}
                  id={`${uid}-mode-taking`}
                  checked={mode === "taking"}
                  onChange={() => setMode("taking")}
                />
                <label htmlFor={`${uid}-mode-taking`}>Market Taking</label>
              </div>
              <div className="choice-chip">
                <input
                  type="radio"
                  name={`${uid}-mode`}
                  id={`${uid}-mode-making`}
                  checked={mode === "making"}
                  onChange={() => setMode("making")}
                />
                <label htmlFor={`${uid}-mode-making`}>Market Making</label>
              </div>
            </div>
          </fieldset>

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
                {numUnits} {activeRandomizer.unitLabel.toLowerCase()} · {numRounds} rounds ·{" "}
                {timeLimit === 0 ? "No timer" : `${timeLimit}s / round`}
              </p>
            )}
          </fieldset>

          {difficultyKey === "custom" ? (
            <div className="divider-top stack-md">
              <div className="range-row">
                <div className="range-head">
                  <label htmlFor={unitsSliderId}>
                    Number of {activeRandomizer.unitLabel}
                  </label>
                  <span className="mono">{numUnits}</span>
                </div>
                <input
                  id={unitsSliderId}
                  type="range"
                  min={activeRandomizer.minUnits}
                  max={activeRandomizer.maxUnits}
                  value={numUnits}
                  onChange={(e) => {
                    setNumUnits(Number(e.target.value));
                    setDifficultyKey("custom");
                  }}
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
                  min={3}
                  max={12}
                  value={numRounds}
                  onChange={(e) => {
                    setNumRounds(Number(e.target.value));
                    setDifficultyKey("custom");
                  }}
                />
              </div>

              <div className="range-row">
                <div className="range-head">
                  <label htmlFor={timeSliderId}>Time to Answer</label>
                  <span className="mono">
                    {timeLimit === 0 ? "No limit" : `${timeLimit}s`}
                  </span>
                </div>
                <input
                  id={timeSliderId}
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={timeLimit}
                  onChange={(e) => {
                    setTimeLimit(Number(e.target.value));
                    setDifficultyKey("custom");
                  }}
                />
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
                  htmlFor={eventsId}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    cursor: "pointer",
                  }}
                >
                  <input
                    id={eventsId}
                    type="checkbox"
                    checked={marketEvents}
                    onChange={(e) => setMarketEvents(e.target.checked)}
                  />
                  <span>Enable market events</span>
                </label>
              </div>
            </div>
          ) : (
            <details className="disclosure-panel">
              <summary>
                <span>More Options</span>
                <span className="disclosure-meta">
                  <span>
                    {showBalance ? "Balance On" : "Balance Hidden"}
                    {marketEvents ? " · Events On" : ""}
                  </span>
                  <span className="disclosure-chevron" aria-hidden="true">
                    <ChevronDown size={16} />
                  </span>
                </span>
              </summary>
              <div className="disclosure-body">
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
                    htmlFor={eventsId}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      id={eventsId}
                      type="checkbox"
                      checked={marketEvents}
                      onChange={(e) => setMarketEvents(e.target.checked)}
                    />
                    <span>Enable market events</span>
                  </label>
                </div>
              </div>
            </details>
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
              <span id={`${uid}-ev-h`}>How to Play &amp; EV Reference</span>
              <span className="disclosure-chevron" aria-hidden="true">
                <ChevronDown size={16} />
              </span>
            </summary>
            <div className="disclosure-body">
              <div className="flat-list">
                <div className="flat-row">
                  <span>
                    <strong>Cards:</strong> values 2–14 (J=11, Q=12, K=13, A=14),{" "}
                    <span className="mono">EV = 8</span>
                  </span>
                </div>
                <div className="flat-row">
                  <span>
                    <strong>Coin Flips:</strong> Heads = 1, Tails = 0,{" "}
                    <span className="mono">EV = 0.5</span>
                  </span>
                </div>
                <div className="flat-row">
                  <span>
                    <strong>Dice:</strong> pips 1–6,{" "}
                    <span className="mono">EV = 3.5</span>
                  </span>
                </div>
              </div>
              <p className="hint">
                {mode === "taking"
                  ? "Market Taking: compare visible + hidden EV against the maker's quote, trade or skip, then compute exact realized P&L."
                  : "Market Making: quote a tight two-way bid/ask around fair value and shade your market after fills."}
              </p>
            </div>
          </details>
        </aside>
      </div>
    );
  }

  if (screen === "round" && sessionSnapshot) {
    const cfg = activeConfig;
    const rnd = getRandomizer(cfg.gameId);
    const hiddenCount = hand.filter((u) => u.hidden).length;
    const revealedCount = hand.length - hiddenCount;
    const revealedSum = hand
      .filter((u) => !u.hidden)
      .reduce((s, u) => s + u.value, 0);
    const budgetDelta = round2(
      sessionSnapshot.budget - sessionSnapshot.startBudget,
    );

    return (
      <div className="stack-lg">
        <div className="game-top-bar">
          <div className="badge-row">
            <span className="status-pill is-neutral">
              {cfg.mode === "taking" ? "Market Taking" : "Market Making"} ·{" "}
              {rnd.label}
            </span>
            <span className="status-pill is-neutral mono">
              Round {roundNum} of {cfg.numRounds}
            </span>
            {cfg.showBalance && (
              <span
                className={`status-pill mono ${budgetDelta > 0 ? "is-ok" : budgetDelta < 0 ? "is-err" : "is-neutral"}`}
              >
                Budget: {fmtPts(sessionSnapshot.budget)}
              </span>
            )}
          </div>
          <button type="button" className="btn btn-sm" onClick={handleQuit}>
            Quit
          </button>
        </div>

        {showTimingBar && (
          <GameTimerBar
            limit={cfg.timeLimit}
            remaining={timeRemaining}
            label="Two-Way Market round time"
          />
        )}

        <section className="panel stack-lg">
          <div className="playing-tile-strip">
            {hand.map((u, idx) => (
              <PlayingTile
                key={`${roundNum}-${idx}`}
                unit={toTileUnit(cfg.gameId, u)}
                variant="compact"
                flipping={flippingSet.has(idx)}
              />
            ))}
          </div>

          {cfg.marketEvents && eventShock !== 0 && (
            <div className="feedback-banner feedback-warn" role="status">
              ⚡ Market event: fair value jumped{" "}
              {eventShock > 0 ? "up" : "down"}{" "}
              {fmtPts(Math.abs(eventShock))}.
            </div>
          )}

          <p className="hint mono">
            {revealedCount} revealed (sum {revealedSum}), {hiddenCount} hidden (
            {hiddenCount}× EV≈{rnd.evPerUnit} each).
          </p>

          {step === "taking_trade" && (
            <div className="stack-lg">
              <div className="quote-pair">
                <div className="quote-card is-bid">
                  <span className="hud-label">Market Bid</span>
                  <span className="quote-price mono">
                    {fmtPts(currentQuote.bid)}
                  </span>
                </div>
                <div className="quote-card is-ask">
                  <span className="hud-label">Market Ask</span>
                  <span className="quote-price mono">
                    {fmtPts(currentQuote.ask)}
                  </span>
                </div>
              </div>

              <div className="field">
                <span className="field-label">Order Amount</span>
                <div className="amount-row">
                  {[1, 5, 10].map((amt) => (
                    <button
                      key={amt}
                      type="button"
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
                  disabled={stepLocked}
                  onClick={() => handleTakingTrade("buy")}
                >
                  Buy ↗
                </button>
                <button
                  type="button"
                  className="btn btn-sell"
                  disabled={stepLocked}
                  onClick={() => handleTakingTrade("sell")}
                >
                  Sell ↘
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={stepLocked}
                  onClick={() => handleTakingTrade("skip")}
                >
                  Skip ⏭
                </button>
              </div>
            </div>
          )}

          {step === "taking_pnl" && pendingFill && (
            <form
              ref={pnlFormRef}
              noValidate
              className="stack-lg"
              onSubmit={handlePnlSubmit}
            >
              <div className="panel-subtle">
                <strong>
                  You {pendingFill.side === "buy" ? "bought" : "sold"}{" "}
                  {pendingFill.amt} unit{pendingFill.amt === 1 ? "" : "s"} at{" "}
                  {fmtPts(pendingFill.price)}.
                </strong>{" "}
                <span className="mono">
                  Revealed true value: {fmtPts(trueValue)}.
                </span>
              </div>

              <div className="field">
                <label htmlFor={pnlInputId}>
                  What was your profit or loss this round?
                </label>
                <span id={`${pnlInputId}-hint`} className="hint">
                  Enter your exact P&amp;L. Use a leading minus sign (-) for
                  losses.
                </span>
                <input
                  ref={pnlInputRef}
                  id={pnlInputId}
                  type="text"
                  inputMode="decimal"
                  required
                  pattern="^-?\d+(\.\d{1,2})?$"
                  autoComplete="off"
                  className="input mono"
                  placeholder="0"
                  aria-describedby={`${pnlInputId}-hint`}
                  data-error={pnlErrId}
                  value={pnlValue}
                  disabled={stepLocked}
                  onChange={(e) => {
                    e.currentTarget.setCustomValidity("");
                    setPnlValue(e.target.value);
                  }}
                />
                <div id={pnlErrId} className="field-error-msg">
                  <AlertTriangle size={14} aria-hidden="true" />
                  <span>Error: enter a valid signed number (e.g. 12.5 or -8).</span>
                </div>
              </div>

              {pnlFeedback && (
                <div
                  className={`feedback-banner ${pnlFeedback.ok ? "feedback-ok" : "feedback-err"}`}
                  role="status"
                >
                  {pnlFeedback.text}
                </div>
              )}

              <div>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={stepLocked}
                >
                  Submit
                </button>
              </div>
            </form>
          )}

          {step === "making_quote" && (
            <form
              ref={makingFormRef}
              noValidate
              className="stack-lg"
              onSubmit={handleMakingSubmit}
            >
              <div className="panel-subtle">
                {roundNum === 1 ? (
                  <span>Set your two-way market for this instrument.</span>
                ) : (
                  <span className="mono">
                    Current Position:{" "}
                    {sessionSnapshot.position >= 0 ? "+" : ""}
                    {sessionSnapshot.position} units
                  </span>
                )}
              </div>

              <span className="hint">
                Enter numeric prices with Bid strictly less than Ask.
              </span>

              <div className="quote-inputs-grid">
                <div className="field">
                  <label htmlFor={bidInputId}>Your Bid</label>
                  <input
                    ref={bidInputRef}
                    id={bidInputId}
                    type="text"
                    inputMode="decimal"
                    required
                    pattern="^-?\d+(\.\d{1,2})?$"
                    autoComplete="off"
                    className="input mono"
                    placeholder="0"
                    data-error={bidErrId}
                    value={bidText}
                    disabled={stepLocked}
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
                    <span>Error: enter a valid numeric bid price.</span>
                  </div>
                </div>

                <div className="field">
                  <label htmlFor={askInputId}>Your Ask</label>
                  <input
                    ref={askInputRef}
                    id={askInputId}
                    type="text"
                    inputMode="decimal"
                    required
                    pattern="^-?\d+(\.\d{1,2})?$"
                    autoComplete="off"
                    className="input mono"
                    placeholder="0"
                    data-error={askErrId}
                    value={askText}
                    disabled={stepLocked}
                    onChange={(e) => {
                      e.currentTarget.setCustomValidity("");
                      setAskText(e.target.value);
                    }}
                  />
                  <div id={askErrId} className="field-error-msg">
                    <AlertTriangle size={14} aria-hidden="true" />
                    <span>Error: ask must be numeric and greater than bid.</span>
                  </div>
                </div>
              </div>

              {makingFeedback && (
                <div
                  className={`feedback-banner ${
                    makingFeedback.tone === "ok"
                      ? "feedback-ok"
                      : makingFeedback.tone === "err"
                        ? "feedback-err"
                        : "feedback-warn"
                  }`}
                  role="status"
                >
                  {makingFeedback.text}
                </div>
              )}

              <div>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={stepLocked}
                >
                  Submit Quote
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    );
  }

  if (screen === "summary" && sessionSnapshot) {
    const cfg = activeConfig;
    const rnd = getRandomizer(cfg.gameId);
    const takingRes =
      cfg.mode === "taking" ? takingResults(sessionSnapshot) : null;
    const makingRes =
      cfg.mode === "making" ? makingResults(sessionSnapshot) : null;

    return (
      <div className="stack-lg">
        <section className="panel stack-lg" aria-labelledby={`${uid}-sum-h`}>
          <div>
            <h2 id={`${uid}-sum-h`} className="section-title">
              {cfg.mode === "taking"
                ? "Market Taking — Complete"
                : "Market Making — Complete"}
            </h2>
            <p className="section-sub">
              {cfg.numRounds} rounds · {rnd.label}, {cfg.numUnits}/hand
            </p>
          </div>

          {takingRes && (
            <div className="hud-strip">
              <div className="hud-metric">
                <span className="hud-label">Net P&amp;L</span>
                <span
                  className={`hud-value pnl-text ${pnlToneClass(takingRes.netPnl)}`}
                >
                  {fmtPts(takingRes.netPnl, { sign: true })} pts
                </span>
              </div>
              <div className="hud-metric">
                <span className="hud-label">P&amp;L Accuracy</span>
                <span className="hud-value">{takingRes.accuracyPct}%</span>
              </div>
              <div className="hud-metric">
                <span className="hud-label">Trades Made</span>
                <span className="hud-value">{takingRes.trades}</span>
              </div>
            </div>
          )}

          {makingRes && (
            <div className="hud-strip">
              <div className="hud-metric">
                <span className="hud-label">Net P&amp;L</span>
                <span
                  className={`hud-value pnl-text ${pnlToneClass(makingRes.netPnl)}`}
                >
                  {fmtPts(makingRes.netPnl, { sign: true })} pts
                </span>
              </div>
              <div className="hud-metric">
                <span className="hud-label">Fills</span>
                <span className="hud-value">{makingRes.fills}</span>
              </div>
              <div className="hud-metric">
                <span className="hud-label">Avg Spread</span>
                <span className="hud-value">{fmtPts(makingRes.avgSpread)}</span>
              </div>
              <div className="hud-metric">
                <span className="hud-label">Responsiveness</span>
                <span className="hud-value">{makingRes.responsivenessPct}%</span>
              </div>
            </div>
          )}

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

        <section className="panel stack-lg" aria-labelledby={`${uid}-hist-h`}>
          <h3 id={`${uid}-hist-h`} className="section-title">
            Round-by-Round Recap
          </h3>
          <div className="stack-lg">
            {sessionSnapshot.history.map((h, i) => (
              <div key={i} className="panel-subtle round-recap-card">
                <div className="game-top-bar">
                  <strong>Round {h.round}</strong>
                  {"side" in h && h.side !== undefined ? (
                    <span
                      className={`mono pnl-text ${pnlToneClass(h.pnlActual)}`}
                      style={{ fontWeight: 700 }}
                    >
                      {h.side === "skip"
                        ? "Skipped"
                        : `${h.side.toUpperCase()} ${h.amt} @ ${fmtPts(h.price)} → ${fmtPts(h.pnlActual, { sign: true })} pts`}
                    </span>
                  ) : (
                    <span
                      className={`mono pnl-text ${pnlToneClass(h.pnl)}`}
                      style={{ fontWeight: 700 }}
                    >
                      {h.timedOut
                        ? "Timed out"
                        : `${fmtPts(h.bid)} / ${fmtPts(h.ask)} · ${h.fillSide === "none" ? "No fill" : h.fillSide === "hit_bid" ? "Hit bid" : "Lifted ask"} → ${fmtPts(h.pnl, { sign: true })} pts`}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return null;
}
