"use client";

import React, {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Award, CheckCircle2, ChevronDown, Clock, Lock, Zap } from "lucide-react";
import {
  createBasket,
  round2,
  type Basket,
  type BasketStock,
} from "@/lib/games/etfArbitrage/basket";
import {
  DIFFICULTIES,
  resolveDifficulty,
  type EtfDifficulty,
  type EtfDifficultyKey,
} from "@/lib/games/etfArbitrage/difficulty";
import {
  resolveRound,
  setupRound,
  simulateAiDecisions,
  type EtfRoundSetup,
  type RoundParticipantResult,
  type SimulatedAiDecision,
} from "@/lib/games/etfArbitrage/roundEngine";
import {
  createSession,
  finalRankings,
  playerPlace,
  recordRound,
  summarize,
  type EtfSession,
} from "@/lib/games/etfArbitrage/session";
import type { TradeAction } from "@/lib/games/etfArbitrage/scoring";
import { fmtUsd, ordinal, pnlToneClass } from "./format";
import { GameTimerBar } from "./GameTimerBar";
import type { GameComponentProps } from "./types";

type Screen = "setup" | "countdown" | "round" | "summary";

const DIFF_ORDER: EtfDifficultyKey[] = ["easy", "medium", "hard", "custom"];

const DIFF_META: Record<EtfDifficultyKey, string> = {
  easy: `${DIFFICULTIES.easy.numStocks} stocks · ${DIFFICULTIES.easy.rounds} rounds · ${DIFFICULTIES.easy.timePerRound}s`,
  medium: `${DIFFICULTIES.medium.numStocks} stocks · ${DIFFICULTIES.medium.rounds} rounds · ${DIFFICULTIES.medium.timePerRound}s`,
  hard: `${DIFFICULTIES.hard.numStocks} stocks · ${DIFFICULTIES.hard.rounds} rounds · ${DIFFICULTIES.hard.timePerRound}s`,
  custom: "Configure rounds, timer, and market events",
};

const QUICK_UNITS = [1, 5, 10, 20];

export function EtfArbitrageGame({
  stats,
  showTimingBar,
  onSessionComplete,
  onActiveChange,
  announce,
}: GameComponentProps) {
  const uid = useId();
  const basketCaptionId = `${uid}-basket-cap`;
  const roundsSliderId = `${uid}-rounds-slider`;
  const timeSliderId = `${uid}-time-slider`;
  const eventsCheckId = `${uid}-events-check`;
  const unitsSliderId = `${uid}-units-slider`;

  const [screen, setScreen] = useState<Screen>("setup");
  const [difficultyKey, setDifficultyKey] =
    useState<EtfDifficultyKey>("medium");
  const [customRounds, setCustomRounds] = useState(6);
  const [customTime, setCustomTime] = useState(20);
  const [customEvents, setCustomEvents] = useState(false);

  const [difficulty, setDifficulty] = useState<EtfDifficulty | null>(null);
  const [basket, setBasket] = useState<Basket | null>(null);
  const [session, setSession] = useState<EtfSession | null>(null);
  const [roundNum, setRoundNum] = useState(0);
  const [currentRound, setCurrentRound] = useState<EtfRoundSetup | null>(null);
  const [prevRoundStocks, setPrevRoundStocks] = useState<BasketStock[] | null>(
    null,
  );
  const [aiDecisions, setAiDecisions] = useState<SimulatedAiDecision[]>([]);
  const [aiRevealed, setAiRevealed] = useState<boolean[]>([]);
  const [units, setUnits] = useState(5);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [roundResults, setRoundResults] = useState<
    RoundParticipantResult[] | null
  >(null);
  const [playerActed, setPlayerActed] = useState<{
    action: TradeAction;
    units: number;
    decideSeconds: number;
    timedOut: boolean;
  } | null>(null);

  const sessionRef = useRef<EtfSession | null>(null);
  const difficultyRef = useRef<EtfDifficulty | null>(null);
  const roundNumRef = useRef(0);
  const currentStocksRef = useRef<BasketStock[] | null>(null);
  const currentRoundRef = useRef<EtfRoundSetup | null>(null);
  const aiDecisionsRef = useRef<SimulatedAiDecision[]>([]);
  const roundStartRef = useRef(0);
  const actedLockRef = useRef(false);
  const sessionSavedRef = useRef(false);
  const unitsRef = useRef(5);
  const intervalRef = useRef<number | null>(null);
  const timeoutsRef = useRef<number[]>([]);

  useEffect(() => {
    unitsRef.current = units;
  }, [units]);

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

  const finishRoundAction = useCallback(
    (action: TradeAction, timedOut = false) => {
      if (actedLockRef.current) return;
      const round = currentRoundRef.current;
      const sess = sessionRef.current;
      const diff = difficultyRef.current;
      if (!round || !sess || !diff) return;

      actedLockRef.current = true;
      clearTimers();

      const decideSeconds = timedOut
        ? diff.timePerRound
        : round2((performance.now() - roundStartRef.current) / 1000);
      const chosenUnits = action === "skip" ? 0 : unitsRef.current;

      const participants = [
        {
          id: "you",
          name: "You",
          action,
          units: chosenUnits,
          reactionTime: decideSeconds,
        },
        ...aiDecisionsRef.current.map((d) => ({
          id: d.id,
          name: d.name,
          action: d.action,
          units: d.units,
          reactionTime: d.reactionTime,
        })),
      ];

      const { results } = resolveRound(round, participants);
      const playerResult = results.find((r) => r.id === "you")!;
      const aiResults = results.filter((r) => r.id !== "you");

      recordRound(sess, {
        round,
        playerResult,
        decideSeconds,
        aiResults,
      });

      const updatedSession: EtfSession = {
        ...sess,
        rounds: [...sess.rounds],
      };
      sessionRef.current = updatedSession;
      setSession(updatedSession);
      setPlayerActed({
        action,
        units: chosenUnits,
        decideSeconds,
        timedOut,
      });
      setRoundResults(results);
      setAiRevealed(aiDecisionsRef.current.map(() => true));

      announce(
        action === "skip"
          ? `Round resolved: skipped. True NAV was ${fmtUsd(round.nav)}.`
          : `Round resolved: ${action} ${chosenUnits} units, net ${fmtUsd(playerResult.net, { sign: true })}.`,
      );
    },
    [announce, clearTimers],
  );

  const beginRound = useCallback(
    (nextNum: number) => {
      const diff = difficultyRef.current;
      const prevStocks = currentStocksRef.current;
      if (!diff || !prevStocks) return;

      clearTimers();
      actedLockRef.current = false;

      const round = setupRound(prevStocks, diff, Math.random);
      const aiDecs = simulateAiDecisions(round, diff, Math.random);

      setPrevRoundStocks(nextNum === 1 ? null : prevStocks);
      currentStocksRef.current = round.stocks;
      currentRoundRef.current = round;
      aiDecisionsRef.current = aiDecs;
      roundNumRef.current = nextNum;
      roundStartRef.current = performance.now();

      setRoundNum(nextNum);
      setCurrentRound(round);
      setAiDecisions(aiDecs);
      setAiRevealed(aiDecs.map(() => false));
      setRoundResults(null);
      setPlayerActed(null);
      setUnits(5);
      unitsRef.current = 5;
      setTimeRemaining(diff.timePerRound);
      setScreen("round");

      const startMs = performance.now();
      const limit = diff.timePerRound;
      intervalRef.current = window.setInterval(() => {
        const elapsed = (performance.now() - startMs) / 1000;
        const left = Math.max(0, limit - elapsed);
        setTimeRemaining(left);
        if (left <= 0) {
          finishRoundAction("skip", true);
        }
      }, 100);

      aiDecs.forEach((d, idx) => {
        scheduleTimeout(() => {
          setAiRevealed((prev) =>
            prev.map((val, i) => (i === idx ? true : val)),
          );
        }, d.reactionTime * 1000);
      });
    },
    [clearTimers, finishRoundAction, scheduleTimeout],
  );

  const startCountdownForRound = useCallback(
    (targetRoundNum: number) => {
      clearTimers();
      roundNumRef.current = targetRoundNum;
      setRoundNum(targetRoundNum);
      setScreen("countdown");
      onActiveChange(true);
      scheduleTimeout(() => {
        beginRound(targetRoundNum);
      }, 900);
    },
    [beginRound, clearTimers, onActiveChange, scheduleTimeout],
  );

  const startGame = useCallback(() => {
    clearTimers();
    const resolved = resolveDifficulty(difficultyKey, {
      rounds: customRounds,
      timePerRound: customTime,
      marketEvents: customEvents,
    });
    const newBasket = createBasket(Math.random, null, resolved.numStocks);
    const newSession = createSession(resolved);

    difficultyRef.current = resolved;
    sessionRef.current = newSession;
    currentStocksRef.current = newBasket.stocks;
    currentRoundRef.current = null;
    sessionSavedRef.current = false;

    setDifficulty(resolved);
    setBasket(newBasket);
    setSession(newSession);
    setPrevRoundStocks(null);
    setCurrentRound(null);
    setRoundResults(null);
    setPlayerActed(null);

    startCountdownForRound(1);
  }, [
    clearTimers,
    customEvents,
    customRounds,
    customTime,
    difficultyKey,
    startCountdownForRound,
  ]);

  const handleNextRound = useCallback(() => {
    const diff = difficultyRef.current;
    const sess = sessionRef.current;
    if (!diff || !sess) return;

    if (roundNumRef.current >= diff.rounds) {
      clearTimers();
      setScreen("summary");
      onActiveChange(false);

      if (!sessionSavedRef.current) {
        sessionSavedRef.current = true;
        const sum = summarize(sess);
        const place = playerPlace(sess);
        const accuracyPct =
          sum.totalRounds > 0
            ? Math.round((sum.correctCount / sum.totalRounds) * 100)
            : 0;
        void onSessionComplete({
          gameId: "etf_arbitrage",
          mode: "standard",
          difficulty: diff.label,
          rounds: sum.totalRounds,
          netPnl: sum.totalPnl,
          unit: "usd",
          place,
          accuracyPct,
          avgSpeedSec: sum.avgSpeed,
          metrics: {
            correctCount: sum.correctCount,
            skipped: sum.skipped,
          },
        });
      }
      return;
    }

    startCountdownForRound(roundNumRef.current + 1);
  }, [clearTimers, onActiveChange, onSessionComplete, startCountdownForRound]);

  const handleQuit = useCallback(() => {
    clearTimers();
    onActiveChange(false);
    setScreen("setup");
    announce("Exited ETF Arbitrage round.");
  }, [announce, clearTimers, onActiveChange]);

  // Desktop keyboard shortcuts while on round screen
  useEffect(() => {
    if (screen !== "round") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        tag === "BUTTON"
      ) {
        return;
      }
      if (!actedLockRef.current) {
        const k = e.key.toLowerCase();
        if (k === "b") {
          e.preventDefault();
          finishRoundAction("buy", false);
        } else if (k === "s") {
          e.preventDefault();
          finishRoundAction("sell", false);
        } else if (k === "k") {
          e.preventDefault();
          finishRoundAction("skip", false);
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        handleNextRound();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [finishRoundAction, handleNextRound, screen]);

  if (screen === "setup") {
    return (
      <div className="workbench-grid">
        <section className="panel stack-lg" aria-labelledby={`${uid}-setup-h`}>
          <div>
            <h2 id={`${uid}-setup-h`} className="section-title">
              ETF Arbitrage Game
            </h2>
            <p className="section-sub">
              Calculate NAV from weighted stock baskets, spot mispricings
              between ETF bid/ask prices, and race three AI traders to the edge.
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
                    onChange={() => setDifficultyKey(key)}
                  />
                  <label htmlFor={`${uid}-diff-${key}`}>
                    {key === "custom" ? "Custom" : DIFFICULTIES[key].label}
                  </label>
                </div>
              ))}
            </div>
            <p className="hint" style={{ marginBlockStart: "0.45rem" }}>
              {DIFF_META[difficultyKey]}
            </p>
          </fieldset>

          {difficultyKey === "custom" && (
            <div className="divider-top stack-md">
              <div className="range-row">
                <div className="range-head">
                  <label htmlFor={roundsSliderId}>Number of Rounds</label>
                  <span className="mono">{customRounds}</span>
                </div>
                <input
                  id={roundsSliderId}
                  type="range"
                  min={3}
                  max={12}
                  value={customRounds}
                  onChange={(e) => setCustomRounds(Number(e.target.value))}
                />
              </div>

              <div className="range-row">
                <div className="range-head">
                  <label htmlFor={timeSliderId}>Time per Round</label>
                  <span className="mono">{customTime}s</span>
                </div>
                <input
                  id={timeSliderId}
                  type="range"
                  min={10}
                  max={60}
                  value={customTime}
                  onChange={(e) => setCustomTime(Number(e.target.value))}
                />
              </div>

              <label
                htmlFor={eventsCheckId}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.55rem",
                  cursor: "pointer",
                }}
              >
                <input
                  id={eventsCheckId}
                  type="checkbox"
                  checked={customEvents}
                  onChange={(e) => setCustomEvents(e.target.checked)}
                />
                <span>Enable market events</span>
              </label>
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
                  {fmtUsd(stats.bestPnl, { sign: true })}
                </span>
              </div>
              <div className="kpi-cell">
                <span className="kpi-label">Latest</span>
                <span
                  className={`kpi-value pnl-text ${pnlToneClass(stats.latestPnl)}`}
                >
                  {fmtUsd(stats.latestPnl, { sign: true })}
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
              <p className="section-sub" style={{ margin: 0 }}>
                NAV is the weighted sum of basket constituents. Trade when the
                ETF ask is well below NAV or bid is well above NAV to clear the
                $10 flat fee.
              </p>

              <div
                tabIndex={0}
                role="region"
                aria-labelledby={`${uid}-ex-cap`}
                className="table-wrapper scroller"
              >
                <table className="data-table">
                  <caption id={`${uid}-ex-cap`}>Worked NAV Example ($237.50)</caption>
                  <thead>
                    <tr>
                      <th scope="col">Ticker</th>
                      <th scope="col">Weight</th>
                      <th scope="col">Price</th>
                      <th scope="col">W×P</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row" className="mono">
                        AAPL
                      </th>
                      <td className="mono">0.25</td>
                      <td className="mono">$200.00</td>
                      <td className="mono">$50.00</td>
                    </tr>
                    <tr>
                      <th scope="row" className="mono">
                        MSFT
                      </th>
                      <td className="mono">0.25</td>
                      <td className="mono">$400.00</td>
                      <td className="mono">$100.00</td>
                    </tr>
                    <tr>
                      <th scope="row" className="mono">
                        GOOGL
                      </th>
                      <td className="mono">0.25</td>
                      <td className="mono">$150.00</td>
                      <td className="mono">$37.50</td>
                    </tr>
                    <tr>
                      <th scope="row" className="mono">
                        AMZN
                      </th>
                      <td className="mono">0.25</td>
                      <td className="mono">$200.00</td>
                      <td className="mono">$50.00</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <p className="hint">
                Example: ETF bid $233.20 / ask $233.40 vs NAV $237.50 → buy 10
                units @ $233.40 = +$41.00 gross − $10 fee = +$31.00 (+20% speed
                bonus = +$37.20 if fastest).
              </p>
            </div>
          </details>
        </aside>
      </div>
    );
  }

  if (screen === "countdown" && difficulty && basket) {
    return (
      <section className="panel countdown-card" aria-live="polite">
        <div className="countdown-title">Get ready…</div>
        <p className="mono">
          Round {roundNum} of {difficulty.rounds} · {difficulty.timePerRound}s
          per round · {basket.name}
        </p>
        <div>
          <button type="button" className="btn btn-sm" onClick={handleQuit}>
            Cancel
          </button>
        </div>
      </section>
    );
  }

  if (screen === "round" && difficulty && basket && session && currentRound) {
    const resolved = roundResults !== null;
    const playerRes = roundResults?.find((r) => r.id === "you") ?? null;

    const opponentRows = resolved
      ? roundResults
          .filter((r) => r.id !== "you")
          .map((r) => ({
            ...r,
            cumPnl: round2(
              session.rounds.reduce(
                (sum, rnd) =>
                  sum + (rnd.aiResults.find((a) => a.id === r.id)?.net ?? 0),
                0,
              ),
            ),
          }))
          .sort((a, b) => b.cumPnl - a.cumPnl)
      : aiDecisions.map((d, idx) => ({
          id: d.id,
          name: d.name,
          revealed: aiRevealed[idx] ?? false,
          cumPnl: round2(
            session.rounds.reduce(
              (sum, rnd) =>
                sum + (rnd.aiResults.find((a) => a.id === d.id)?.net ?? 0),
              0,
            ),
          ),
        }));

    return (
      <div className="stack-lg">
        <div className="game-top-bar">
          <div className="badge-row">
            <span className="status-pill is-neutral mono">
              Round {roundNum} of {difficulty.rounds}
            </span>
            <span className="status-pill is-neutral">{basket.name}</span>
            <span
              className={`status-pill mono ${session.pnl > 0 ? "is-ok" : session.pnl < 0 ? "is-err" : "is-neutral"}`}
            >
              P&amp;L: {fmtUsd(session.pnl, { sign: true })}
            </span>
          </div>
          <button type="button" className="btn btn-sm" onClick={handleQuit}>
            Quit
          </button>
        </div>

        {showTimingBar && (
          <GameTimerBar
            limit={difficulty.timePerRound}
            remaining={timeRemaining}
            label="ETF round time remaining"
          />
        )}

        {currentRound.event && !resolved && (
          <div
            className={`feedback-banner ${currentRound.event.bullish ? "feedback-ok" : "feedback-err"}`}
            role="status"
          >
            <span>{currentRound.event.bullish ? "▲" : "▼"}</span>
            <span className="mono">{currentRound.event.ticker}</span>
            <span>{currentRound.event.headline}</span>
          </div>
        )}

        <div className="workbench-grid">
          <section className="panel stack-lg" aria-labelledby={basketCaptionId}>
            <div
              tabIndex={0}
              role="region"
              aria-labelledby={basketCaptionId}
              className="table-wrapper etf-basket-wrap scroller"
            >
              <table className="data-table etf-basket-table">
                <caption id={basketCaptionId}>
                  {basket.name} Basket ({currentRound.stocks.length} constituents)
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Ticker</th>
                    <th scope="col">Price</th>
                    <th scope="col">Chg</th>
                    <th scope="col">Weight</th>
                    <th scope="col">W×P</th>
                  </tr>
                </thead>
                <tbody>
                  {currentRound.stocks.map((s) => {
                    const prev = prevRoundStocks?.find(
                      (p) => p.ticker === s.ticker,
                    )?.price;
                    const change =
                      prev !== undefined ? round2(s.price - prev) : null;
                    const pct =
                      prev !== undefined && change !== null
                        ? round2((change / prev) * 100)
                        : null;
                    return (
                      <tr key={s.ticker}>
                        <th scope="row" className="mono">
                          {s.ticker}
                        </th>
                        <td className="mono">${s.price.toFixed(2)}</td>
                        <td
                          className={`mono ${change === null ? "" : pnlToneClass(change)}`}
                        >
                          {change === null || pct === null ? (
                            "—"
                          ) : (
                            <>
                              <span>
                                {change >= 0 ? "+" : ""}
                                {change.toFixed(2)}
                              </span>{" "}
                              <span className="hint">
                                ({pct >= 0 ? "+" : ""}
                                {pct.toFixed(2)}%)
                              </span>
                            </>
                          )}
                        </td>
                        <td className="mono">
                          {(s.weight * 100).toFixed(1)}%
                        </td>
                        <td className="mono">
                          ${(s.weight * s.price).toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="panel-subtle nav-reveal-row">
              <span className="field-label">True Basket NAV</span>
              {resolved ? (
                <span className="mono nav-revealed-value">
                  ${currentRound.nav.toFixed(2)}
                </span>
              ) : (
                <span className="status-pill is-neutral">
                  <Lock size={14} aria-hidden="true" />
                  <span>Hidden until submitted</span>
                </span>
              )}
            </div>

            <div className="quote-pair">
              <div className="quote-card is-bid">
                <span className="hud-label">ETF Bid</span>
                <span className="quote-price mono">
                  ${currentRound.bid.toFixed(2)}
                </span>
              </div>
              <div className="quote-card is-ask">
                <span className="hud-label">ETF Ask</span>
                <span className="quote-price mono">
                  ${currentRound.ask.toFixed(2)}
                </span>
              </div>
              <div className="quote-fee-note">
                <span className="hud-label">Fee</span>
                <span className="hint">$10 flat / trade</span>
              </div>
            </div>

            {!resolved ? (
              <div className="stack-lg">
                <div className="range-row">
                  <div className="range-head">
                    <label htmlFor={unitsSliderId}>Units</label>
                    <span className="mono">{units} units</span>
                  </div>
                  <input
                    id={unitsSliderId}
                    type="range"
                    min={1}
                    max={20}
                    value={units}
                    onChange={(e) => setUnits(Number(e.target.value))}
                  />
                  <div className="amount-row">
                    {QUICK_UNITS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        className={`amount-pill${units === q ? " is-active" : ""}`}
                        onClick={() => setUnits(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="action-row-3">
                  <button
                    type="button"
                    className="btn btn-buy"
                    onClick={() => finishRoundAction("buy", false)}
                  >
                    Buy ↗
                  </button>
                  <button
                    type="button"
                    className="btn btn-sell"
                    onClick={() => finishRoundAction("sell", false)}
                  >
                    Sell ↘
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => finishRoundAction("skip", false)}
                  >
                    Skip ⏭
                  </button>
                </div>
                <p className="hint">
                  Desktop shortcuts: <kbd>B</kbd> Buy, <kbd>S</kbd> Sell,{" "}
                  <kbd>K</kbd> Skip
                </p>
              </div>
            ) : (
              playerRes &&
              playerActed && (
                <div className="stack-lg">
                  <div
                    className={`feedback-banner ${
                      playerRes.action === "skip"
                        ? currentRound.correct === "skip"
                          ? "feedback-ok"
                          : "feedback-warn"
                        : playerRes.net >= 0
                          ? "feedback-ok"
                          : "feedback-err"
                    }`}
                    role="status"
                  >
                    {playerRes.action === "skip" ? (
                      <span>
                        {playerActed.timedOut
                          ? "Time expired — skipped round."
                          : "Skipped this round."}{" "}
                        Optimal move:{" "}
                        <strong>{currentRound.correct.toUpperCase()}</strong>.
                      </span>
                    ) : (
                      <span>
                        {playerRes.action === "buy" ? "Bought" : "Sold"}{" "}
                        {playerRes.units} @ $
                        {(playerRes.action === "buy"
                          ? currentRound.ask
                          : currentRound.bid
                        ).toFixed(2)}{" "}
                        · Gross {fmtUsd(playerRes.gross, { sign: true })} − $10
                        fee
                        {playerRes.isFirst ? " · +20% speed bonus" : ""} →{" "}
                        <strong>{fmtUsd(playerRes.net, { sign: true })}</strong>{" "}
                        (Optimal: {currentRound.correct.toUpperCase()})
                      </span>
                    )}
                  </div>

                  <div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleNextRound}
                    >
                      {roundNum >= difficulty.rounds
                        ? "View Summary"
                        : "Next Round"}
                    </button>
                  </div>
                </div>
              )
            )}
          </section>

          <aside className="workbench-sidebar">
            <section className="panel stack-lg" aria-labelledby={`${uid}-opp-h`}>
              <h3 id={`${uid}-opp-h`} className="section-title">
                Opponents
              </h3>
              <div className="opponent-list">
                {opponentRows.map((row) => (
                  <div key={row.id} className="panel-subtle opponent-card">
                    <div className="opponent-who">
                      {"revealed" in row ? (
                        row.revealed ? (
                          <CheckCircle2
                            size={16}
                            aria-hidden="true"
                            className="pnl-text is-pos"
                          />
                        ) : (
                          <Clock size={16} aria-hidden="true" />
                        )
                      ) : (
                        <CheckCircle2
                          size={16}
                          aria-hidden="true"
                          className="pnl-text is-pos"
                        />
                      )}
                      <div>
                        <div className="opponent-name">{row.name}</div>
                        <div className="hint">
                          {"revealed" in row
                            ? row.revealed
                              ? "Acted"
                              : "Thinking…"
                            : row.action === "skip"
                              ? "Passed"
                              : `${row.action === "buy" ? "Bought" : "Sold"} ${row.units}u${row.isFirst ? " · ⚡ Fastest" : ""}`}
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: "end" }}>
                      <div
                        className={`mono pnl-text ${pnlToneClass(row.cumPnl)}`}
                        style={{ fontWeight: 700 }}
                      >
                        {fmtUsd(row.cumPnl, { sign: true })}
                      </div>
                      {"net" in row && (
                        <div
                          className={`hint mono pnl-text ${pnlToneClass(row.net)}`}
                        >
                          {fmtUsd(row.net, { sign: true })}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </aside>
        </div>
      </div>
    );
  }

  if (screen === "summary" && difficulty && session) {
    const summary = summarize(session);
    const rankings = finalRankings(session);
    const place = playerPlace(session);

    return (
      <div className="stack-lg">
        <section className="panel stack-lg" aria-labelledby={`${uid}-sum-h`}>
          <div className="summary-hero-box">
            <span className="status-pill is-neutral">Market Closed</span>
            <h2 id={`${uid}-sum-h`} className="section-title">
              ETF Arbitrage Game
            </h2>
            <div
              className={`summary-big-pnl mono pnl-text ${pnlToneClass(summary.totalPnl)}`}
            >
              {fmtUsd(summary.totalPnl, { sign: true })}
            </div>
            <p className="section-sub">
              Realized P&amp;L · Finished {ordinal(place)}
            </p>
          </div>

          <div className="hud-strip">
            <div className="hud-metric">
              <span className="hud-label">Correct Trades</span>
              <span className="hud-value">
                {summary.correctCount}/{summary.totalRounds}
              </span>
            </div>
            <div className="hud-metric">
              <span className="hud-label">Avg Speed</span>
              <span className="hud-value">{summary.avgSpeed}s</span>
            </div>
            <div className="hud-metric">
              <span className="hud-label">Skipped</span>
              <span className="hud-value">{summary.skipped}</span>
            </div>
            <div className="hud-metric">
              <span className="hud-label">Place</span>
              <span className="hud-value">{ordinal(place)}</span>
            </div>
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
              const isYou = r.id === "you";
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
                        {isYou ? "You" : r.name}
                      </div>
                      <div className="hint">
                        {r.pnl >= 0 ? "Profit" : "Loss"} of{" "}
                        {fmtUsd(Math.abs(r.pnl))}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`mono pnl-text ${pnlToneClass(r.pnl)}`}
                    style={{ fontWeight: 700 }}
                  >
                    {fmtUsd(r.pnl, { sign: true })}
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
            {session.rounds.map((r, idx) => (
              <div key={idx} className="panel-subtle round-recap-card">
                <div className="game-top-bar">
                  <strong>Round {idx + 1}</strong>
                  <span className="hint mono">
                    {r.action === "skip" ? "Skipped" : `${r.decideSeconds}s`}
                  </span>
                </div>
                {r.event && (
                  <div
                    className={`feedback-banner ${r.event.bullish ? "feedback-ok" : "feedback-err"}`}
                  >
                    {r.event.bullish ? "▲" : "▼"} {r.event.ticker}:{" "}
                    {r.event.headline}
                  </div>
                )}
                <div className="badge-row mono" style={{ fontSize: "0.86rem" }}>
                  <span>True NAV: ${r.nav.toFixed(2)}</span>
                  <span>
                    · ETF: ${r.bid.toFixed(2)} / ${r.ask.toFixed(2)}
                  </span>
                </div>
                {r.action === "skip" ? (
                  <p className="hint">Skipped this round.</p>
                ) : (
                  <div>
                    <div className="game-top-bar">
                      <span>
                        {r.action === "buy" ? "Bought" : "Sold"} {r.units} units
                        at ${(r.action === "buy" ? r.ask : r.bid).toFixed(2)}
                      </span>
                      <span
                        className={`mono pnl-text ${pnlToneClass(r.net)}`}
                        style={{ fontWeight: 700 }}
                      >
                        {fmtUsd(r.net, { sign: true })}
                      </span>
                    </div>
                    <div className="hint">
                      Gross {fmtUsd(r.gross, { sign: true })} − $10 transaction
                      cost{r.isFirst ? " · +20% speed bonus" : ""}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return null;
}
