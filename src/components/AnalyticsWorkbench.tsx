"use client";

import { Eye, Headphones, Play, TrendingUp } from "lucide-react";
import {
  ERROR_CATEGORY_LABEL,
  formatPatternLabel,
  formatPresetLabel,
  OP_LABEL,
  OP_SYMBOL,
  type Operation,
  type OverviewStats,
} from "@/lib/math";
import {
  computeFatigueSummary,
  evaluateIndustryBenchmark,
} from "@/lib/quantDrills";
import {
  GAME_IDS,
  GAME_META,
  type GameStatsSummary,
} from "@/lib/games/types";
import { fmtGameValue, ordinal, pnlToneClass } from "./games/format";

interface AnalyticsWorkbenchProps {
  overview: OverviewStats | null;
  gameStats: GameStatsSummary | null;
  onInspectSession: (sessionId: string) => void;
  onDrillPattern?: (patternTag: string, op: Operation) => void;
}

export function AnalyticsWorkbench({
  overview,
  gameStats,
  onInspectSession,
  onDrillPattern,
}: AnalyticsWorkbenchProps) {
  if (!overview) {
    return (
      <section className="panel">
        <p className="hint">Loading analytics…</p>
      </section>
    );
  }

  const maxOpLatency = Math.max(1000, ...overview.opStats.map((s) => s.meanMs));
  const chronoSessions = [...overview.recentSessions].reverse();
  const maxPpm = Math.max(20, ...chronoSessions.map((s) => s.ppm));
  const chartW = 560;
  const chartH = 160;
  const padX = 28;
  const padY = 22;

  const points = chronoSessions.map((s, idx) => {
    const x =
      chronoSessions.length <= 1
        ? chartW / 2
        : padX + (idx / (chronoSessions.length - 1)) * (chartW - padX * 2);
    const y = chartH - padY - (s.ppm / maxPpm) * (chartH - padY * 2);
    return { x, y, session: s };
  });

  const polyline = points
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");

  const visualStat = overview.modeStats.find((m) => m.bucket === "visual");
  const voiceStat = overview.modeStats.find((m) => m.bucket === "voice");
  const probStats = (overview.probTopicStats ?? []).filter((t) => t.total > 0);
  const maxProbLatency = Math.max(1000, ...probStats.map((s) => s.meanMs));

  const zetamacBest = overview.recentSessions
    .filter((s) => s.preset === "zetamac_120")
    .sort((a, b) => b.ppm - a.ppm)[0];
  const otBest = overview.recentSessions
    .filter((s) => s.netScore !== undefined && s.netScore !== null)
    .sort((a, b) => (b.netScore ?? 0) - (a.netScore ?? 0))[0];
  const latestFatigueSession = overview.recentSessions.find(
    (s) => s.minuteSplits && s.minuteSplits.length >= 2,
  );
  const latestFatigue = latestFatigueSession?.minuteSplits
    ? computeFatigueSummary(latestFatigueSession.minuteSplits)
    : null;
  const zetamacBench = zetamacBest
    ? evaluateIndustryBenchmark({
        preset: "zetamac_120",
        correctCount: zetamacBest.correctCount,
        totalAttempts: zetamacBest.totalAttempts,
        ppm: zetamacBest.ppm,
        elapsedMs: zetamacBest.elapsedMs,
      })
    : null;

  return (
    <div className="stack-lg">
      <section className="hud-strip" aria-label="Overall quant readiness metrics">
        <div className="hud-metric">
          <span className="hud-label">Sessions</span>
          <span className="hud-value tabular">{overview.totalSessions}</span>
        </div>
        <div className="hud-metric">
          <span className="hud-label">Total Problems</span>
          <span className="hud-value tabular">{overview.totalAttempts}</span>
        </div>
        <div className="hud-metric">
          <span className="hud-label">Accuracy</span>
          <span className="hud-value tabular">
            {overview.overallAccuracyPct}%
          </span>
        </div>
        <div className="hud-metric">
          <span className="hud-label">Mean Speed</span>
          <span className="hud-value tabular">
            {overview.overallMeanMs > 0
              ? `${(overview.overallMeanMs / 1000).toFixed(2)}s`
              : "—"}
          </span>
        </div>
        <div className="hud-metric">
          <span className="hud-label">Peak Throughput</span>
          <span className="hud-value tabular">{overview.bestPpm} Q/min</span>
        </div>
        <div className="hud-metric">
          <span className="hud-label">Unreviewed Issues</span>
          <span className="hud-value tabular">
            {overview.unreviewedIssuesCount}
          </span>
        </div>
        {(overview.spacedTotalCount ?? 0) > 0 && (
          <div className="hud-metric">
            <span className="hud-label">Spaced Review Due</span>
            <span className="hud-value tabular">
              {overview.dueReviewCount ?? 0} / {overview.spacedTotalCount}
            </span>
          </div>
        )}
      </section>

      {(zetamacBench || otBest || latestFatigue) && (
        <section className="panel stack-lg" aria-labelledby="benchmarks-heading">
          <div>
            <h2 id="benchmarks-heading" className="section-title">
              Industry Readiness &amp; Endurance
            </h2>
            <p className="section-sub">
              Benchmarked against Zetamac 120s screen cutoffs, Optiver/Flow OT net-score bars, and multi-minute fatigue drift.
            </p>
          </div>
          <div className="auto-card-grid">
            {zetamacBench && (
              <div className="benchmark-card">
                <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem", flexWrap: "wrap" }}>
                  <strong>{zetamacBench.benchmarkName}</strong>
                  <span className="status-pill is-ok">{zetamacBench.percentileLabel}</span>
                </div>
                <p className="hint">{zetamacBench.note}</p>
                <progress
                  className="benchmark-progress"
                  value={zetamacBench.meterValue}
                  max={zetamacBench.meterMax}
                  aria-label="Zetamac 120s benchmark meter"
                />
              </div>
            )}
            {otBest && (
              <div className="benchmark-card">
                <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem", flexWrap: "wrap" }}>
                  <strong>Best OT Exam: {formatPresetLabel(otBest.preset)}</strong>
                  <span className={`status-pill ${otBest.passed ? "is-ok" : "is-warn"}`}>
                    Net {otBest.netScore} {otBest.passTarget ? `/ ${otBest.passTarget}` : ""}
                  </span>
                </div>
                <p className="hint">
                  Rule: {otBest.scoringRule ?? "+1 / −1"} · {otBest.correctCount}/{otBest.totalAttempts} correct
                </p>
                {otBest.passTarget && (
                  <progress
                    className="benchmark-progress"
                    value={Math.max(0, otBest.netScore ?? 0)}
                    max={otBest.passTarget}
                    aria-label="Best OT exam net score progress"
                  />
                )}
              </div>
            )}
            {latestFatigue && latestFatigueSession && (
              <div className="benchmark-card">
                <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem", flexWrap: "wrap" }}>
                  <strong>Multi-Minute Endurance</strong>
                  <span className={`status-pill ${latestFatigue.decayPct > 12 ? "is-warn" : "is-ok"}`}>
                    {latestFatigue.decayPct >= 0 ? `+${latestFatigue.decayPct}%` : `${latestFatigue.decayPct}%`} drift
                  </span>
                </div>
                <p className="hint">
                  {formatPresetLabel(latestFatigueSession.preset)}: {latestFatigue.label}
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      <div className="auto-card-grid">
        <section className="panel" aria-labelledby="op-breakdown-heading">
          <h2 id="op-breakdown-heading" className="section-title">
            Speed &amp; Accuracy by Operation
          </h2>
          <p className="section-sub" style={{ marginBlockEnd: "1rem" }}>
            Identify which operation slows down your desk throughput.
          </p>
          <div style={{ display: "grid", gap: "0.85rem" }}>
            {overview.opStats.map((stat) => {
              const pctWidth =
                stat.total > 0
                  ? Math.max(8, Math.round((stat.meanMs / maxOpLatency) * 100))
                  : 0;
              return (
                <div key={stat.op} className="bar-row">
                  <div className="bar-head">
                    <span>
                      <strong className="mono">{OP_SYMBOL[stat.op]}</strong>{" "}
                      {OP_LABEL[stat.op]}{" "}
                      <span className="hint">({stat.total} Q)</span>
                    </span>
                    <span className="mono">
                      {stat.total > 0
                        ? `${(stat.meanMs / 1000).toFixed(2)}s · p90 ${(stat.p90Ms / 1000).toFixed(2)}s · ${stat.accuracyPct}%`
                        : "No data"}
                    </span>
                  </div>
                  <div className="bar-track" aria-hidden="true">
                    <div
                      className="bar-fill"
                      style={{ width: `${pctWidth}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="panel" aria-labelledby="mode-compare-heading">
          <h2 id="mode-compare-heading" className="section-title">
            Visual vs Voice Latency Benchmark
          </h2>
          <p className="section-sub" style={{ marginBlockEnd: "1rem" }}>
            Voice mode separates total response time from post-speech processing
            latency.
          </p>

          <div style={{ display: "grid", gap: "0.8rem" }}>
            <div
              className="panel-subtle"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <div
                style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}
              >
                <Eye size={18} aria-hidden="true" />
                <div>
                  <strong>Visual Mode</strong>
                  <div className="hint">{visualStat?.total ?? 0} problems</div>
                </div>
              </div>
              <div style={{ textAlign: "end" }} className="mono">
                <strong>
                  {visualStat && visualStat.total > 0
                    ? `${(visualStat.meanMs / 1000).toFixed(2)}s`
                    : "—"}
                </strong>
                <div className="hint">{visualStat?.accuracyPct ?? 0}% acc</div>
              </div>
            </div>

            <div
              className="panel-subtle"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <div
                style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}
              >
                <Headphones size={18} aria-hidden="true" />
                <div>
                  <strong>Voice Modes</strong>
                  <div className="hint">{voiceStat?.total ?? 0} problems</div>
                </div>
              </div>
              <div style={{ textAlign: "end" }} className="mono">
                <strong>
                  {voiceStat && voiceStat.total > 0
                    ? `${(voiceStat.meanMs / 1000).toFixed(2)}s total`
                    : "—"}
                </strong>
                <div className="hint">
                  {voiceStat?.meanProcessingMs !== null &&
                  voiceStat?.meanProcessingMs !== undefined
                    ? `${(voiceStat.meanProcessingMs / 1000).toFixed(2)}s post-speech · `
                    : ""}
                  {voiceStat?.accuracyPct ?? 0}% acc
                </div>
              </div>
            </div>

            {overview.errorBreakdown.length > 0 && (
              <div className="panel-subtle">
                <strong
                  style={{
                    fontSize: "0.85rem",
                    display: "block",
                    marginBlockEnd: "0.45rem",
                  }}
                >
                  Top Mistake &amp; Slowdown Causes
                </strong>
                <div className="badge-row">
                  {overview.errorBreakdown.slice(0, 5).map((e) => (
                    <span key={e.category} className="status-pill is-neutral">
                      {ERROR_CATEGORY_LABEL[e.category]}:{" "}
                      <strong className="mono">{e.count}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {probStats.length > 0 && (
        <section className="panel" aria-labelledby="prob-breakdown-heading">
          <h2 id="prob-breakdown-heading" className="section-title">
            Probability &amp; EV Topic Breakdown
          </h2>
          <p className="section-sub" style={{ marginBlockEnd: "1rem" }}>
            Track setup accuracy and speed across probability, Bayes, expected value, stopping, and odds conversions.
          </p>
          <div style={{ display: "grid", gap: "0.85rem" }}>
            {probStats.map((stat) => {
              const pctWidth = Math.max(
                8,
                Math.round((stat.meanMs / maxProbLatency) * 100),
              );
              return (
                <div key={stat.topic} className="bar-row">
                  <div className="bar-head">
                    <span>
                      <strong>{stat.label}</strong>{" "}
                      <span className="hint">({stat.total} Q)</span>
                    </span>
                    <span className="mono">
                      {(stat.meanMs / 1000).toFixed(2)}s · {stat.accuracyPct}% acc
                    </span>
                  </div>
                  <div className="bar-track" aria-hidden="true">
                    <div
                      className="bar-fill"
                      style={{ width: `${pctWidth}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {overview.weakPatterns.length > 0 && (
        <section className="panel" aria-labelledby="pattern-hotspots-heading">
          <div className="section-header">
            <div>
              <h2 id="pattern-hotspots-heading" className="section-title">
                Weakest Pattern Hotspots
              </h2>
              <p className="section-sub">
                Launch a targeted 15-question drill focused directly on your
                slowest or most error-prone problem structures.
              </p>
            </div>
          </div>
          <div className="auto-card-grid">
            {overview.weakPatterns.map((pat) => {
              const issuePct = Math.round(
                (pat.issueCount / Math.max(1, pat.total)) * 100,
              );
              return (
                <div
                  key={`${pat.op}-${pat.patternTag}`}
                  className="panel-subtle"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "0.75rem",
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <strong style={{ fontSize: "0.9375rem" }}>
                      {formatPatternLabel(pat.patternTag)}
                    </strong>
                    <div className="hint mono">
                      {OP_LABEL[pat.op]} · {pat.total} Q · {issuePct}% flagged ·{" "}
                      {(pat.meanMs / 1000).toFixed(2)}s avg
                    </div>
                  </div>
                  {onDrillPattern && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onDrillPattern(pat.patternTag, pat.op)}
                    >
                      <Play size={13} aria-hidden="true" /> Drill Pattern
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="panel" aria-labelledby="trend-heading">
        <div className="section-header">
          <h2
            id="trend-heading"
            className="section-title"
            style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
          >
            <TrendingUp size={18} aria-hidden="true" /> Session Throughput Trend
            (Q / min)
          </h2>
        </div>
        {chronoSessions.length === 0 ? (
          <p className="hint">
            Complete at least one drill session to plot your throughput curve.
          </p>
        ) : (
          <figure style={{ margin: 0 }}>
            <svg
              role="img"
              aria-label={`Throughput trend across last ${chronoSessions.length} sessions, peak ${overview.bestPpm} questions per minute`}
              viewBox={`0 0 ${chartW} ${chartH}`}
              style={{
                inlineSize: "100%",
                maxInlineSize: "760px",
                blockSize: "auto",
                display: "block",
              }}
            >
              <line
                x1={padX}
                y1={chartH - padY}
                x2={chartW - padX}
                y2={chartH - padY}
                stroke="var(--border)"
                strokeWidth="1"
              />
              <line
                x1={padX}
                y1={padY}
                x2={chartW - padX}
                y2={padY}
                stroke="var(--border)"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              {points.length > 1 && (
                <polyline
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2.5"
                  points={polyline}
                />
              )}
              {points.map((pt) => (
                <g key={pt.session.id}>
                  <circle cx={pt.x} cy={pt.y} r="4.5" fill="var(--accent)" />
                  <text
                    x={pt.x}
                    y={pt.y - 10}
                    textAnchor="middle"
                    fontSize="12"
                    fill="var(--text-secondary)"
                    fontFamily="var(--font-mono)"
                  >
                    {pt.session.ppm}
                  </text>
                </g>
              ))}
            </svg>
            <figcaption className="hint" style={{ marginBlockStart: "0.35rem" }}>
              Chronological problems-per-minute (Q/min) over your latest{" "}
              {chronoSessions.length} logged sessions.
            </figcaption>
          </figure>
        )}
      </section>

      <section className="panel" aria-labelledby="sessions-table-heading">
        <h2
          id="sessions-table-heading"
          className="section-title"
          style={{ marginBlockEnd: "0.75rem" }}
        >
          Recent Drill Sessions
        </h2>
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="sessions-caption"
          className="table-wrapper responsive-mistakes-table scroller"
        >
          <table
            className="data-table"
            style={
              {
                "--label-1": '"Date"',
                "--label-2": '"Mode & Preset"',
                "--label-3": '"Score"',
                "--label-4": '"Throughput"',
                "--label-5": '"Mean / P90"',
                "--label-6": '"Action"',
              } as React.CSSProperties
            }
          >
            <caption id="sessions-caption">
              Logged Sessions ({overview.recentSessions.length})
            </caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Mode &amp; Preset</th>
                <th scope="col">Score</th>
                <th scope="col">Throughput</th>
                <th scope="col">Mean / P90</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {overview.recentSessions.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    style={{
                      textAlign: "center",
                      padding: "1.25rem",
                      color: "var(--text-muted)",
                    }}
                  >
                    No sessions recorded yet.
                  </td>
                </tr>
              ) : (
                overview.recentSessions.map((s) => (
                  <tr key={s.id}>
                    <td>
                      {new Date(s.createdAt).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td>
                      <strong>{formatPresetLabel(s.preset)}</strong>
                      <div className="hint">{s.mode.replace("_", " ")}</div>
                    </td>
                    <td className="mono">
                      {s.correctCount}/{s.totalAttempts} ({s.wrongCount} err ·{" "}
                      {s.slowCorrectCount} slow)
                      {s.netScore !== undefined && s.netScore !== null && (
                        <span
                          className={`status-pill ${s.passed ? "is-ok" : "is-warn"}`}
                          style={{ marginInlineStart: "0.4rem" }}
                        >
                          Net {s.netScore > 0 ? `+${s.netScore}` : s.netScore}
                        </span>
                      )}
                    </td>
                    <td className="mono">{s.ppm} Q/min</td>
                    <td className="mono">
                      {(s.meanMs / 1000).toFixed(2)}s /{" "}
                      {(s.p90Ms / 1000).toFixed(2)}s
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onInspectSession(s.id)}
                      >
                        Inspect Mistakes
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {gameStats && (
        <section className="panel stack-lg" aria-labelledby="games-analytics-heading">
          <div>
            <h2 id="games-analytics-heading" className="section-title">
              Trading Games Performance
            </h2>
            <p className="section-sub">
              Aggregated session telemetry across ETF Arbitrage, Two-Way Market,
              and Trading Game ({gameStats.totalSessions} total sessions).
            </p>
          </div>

          <div className="auto-card-grid">
            {GAME_IDS.map((id) => {
              const stat = gameStats.byGame[id];
              const meta = GAME_META[id];
              return (
                <div key={id} className="panel-subtle stack-lg" style={{ gap: "0.55rem" }}>
                  <div className="game-top-bar">
                    <strong>{meta.label}</strong>
                    <span className="status-pill is-neutral mono">
                      {stat.sessions} {stat.sessions === 1 ? "session" : "sessions"}
                    </span>
                  </div>
                  <div className="game-analytics-kv mono">
                    <span>Best:</span>
                    <strong className={`pnl-text ${pnlToneClass(stat.bestPnl)}`}>
                      {fmtGameValue(stat.bestPnl, stat.unit, { sign: true })}
                    </strong>
                    <span>Latest:</span>
                    <strong className={`pnl-text ${pnlToneClass(stat.latestPnl)}`}>
                      {fmtGameValue(stat.latestPnl, stat.unit, { sign: true })}
                    </strong>
                    <span>Average:</span>
                    <strong className={`pnl-text ${pnlToneClass(stat.avgPnl)}`}>
                      {fmtGameValue(stat.avgPnl, stat.unit, { sign: true })}
                    </strong>
                    {(id === "etf_arbitrage" || id === "trading_game") && (
                      <>
                        <span>1st-Place Wins:</span>
                        <strong>{stat.winCount}</strong>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="game-sessions-caption"
            className="table-wrapper responsive-mistakes-table scroller"
          >
            <table
              className="data-table"
              style={
                {
                  "--label-1": '"Date"',
                  "--label-2": '"Game & Mode"',
                  "--label-3": '"Difficulty"',
                  "--label-4": '"Net P&L"',
                  "--label-5": '"Place / Accuracy"',
                } as React.CSSProperties
              }
            >
              <caption id="game-sessions-caption">
                Recent Game Sessions ({gameStats.recentSessions.length})
              </caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Game &amp; Mode</th>
                  <th scope="col">Difficulty</th>
                  <th scope="col">Net P&amp;L</th>
                  <th scope="col">Place / Accuracy</th>
                </tr>
              </thead>
              <tbody>
                {gameStats.recentSessions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      style={{
                        textAlign: "center",
                        padding: "1.25rem",
                        color: "var(--text-muted)",
                      }}
                    >
                      No trading game sessions recorded yet.
                    </td>
                  </tr>
                ) : (
                  gameStats.recentSessions.map((gs) => (
                    <tr key={gs.id}>
                      <td>
                        {new Date(gs.createdAt).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td>
                        <strong>{GAME_META[gs.gameId].label}</strong>
                        <div className="hint">{gs.mode.replace(/[_:]/g, " ")}</div>
                      </td>
                      <td>{gs.difficulty}</td>
                      <td className={`mono pnl-text ${pnlToneClass(gs.netPnl)}`}>
                        <strong>
                          {fmtGameValue(gs.netPnl, gs.unit, { sign: true })}
                        </strong>
                      </td>
                      <td className="mono">
                        {gs.place !== null ? ordinal(gs.place) : "—"}
                        {gs.accuracyPct !== null ? ` · ${gs.accuracyPct}%` : ""}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
