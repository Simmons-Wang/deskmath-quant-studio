"use client";

import React from "react";

interface GameTimerBarProps {
  limit: number;
  remaining: number;
  label?: string;
}

export function GameTimerBar({
  limit,
  remaining,
  label = "Round timer",
}: GameTimerBarProps) {
  if (limit <= 0) {
    return (
      <div className="game-timer-row">
        <progress
          className="game-progress is-unlimited"
          value={1}
          max={1}
          aria-label={`${label}: no limit`}
        />
        <span className="game-timer-text mono">No limit</span>
      </div>
    );
  }

  const clamped = Math.max(0, Math.min(limit, remaining));
  const ratio = clamped / limit;
  const stateClass =
    ratio < 0.2 ? "is-urgent" : ratio < 0.4 ? "is-warn" : "";

  return (
    <div className="game-timer-row">
      <progress
        className={`game-progress${stateClass ? ` ${stateClass}` : ""}`}
        value={clamped}
        max={limit}
        aria-label={label}
      />
      <span
        className={`game-timer-text mono${stateClass ? ` ${stateClass}` : ""}`}
      >
        {clamped.toFixed(1)}s
      </span>
    </div>
  );
}
