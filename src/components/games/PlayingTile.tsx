"use client";

import React from "react";

const PIP_LAYOUTS: Record<number, Array<[number, number]>> = {
  2: [
    [50, 22],
    [50, 78],
  ],
  3: [
    [50, 18],
    [50, 50],
    [50, 82],
  ],
  4: [
    [30, 22],
    [70, 22],
    [30, 78],
    [70, 78],
  ],
  5: [
    [30, 22],
    [70, 22],
    [50, 50],
    [30, 78],
    [70, 78],
  ],
  6: [
    [30, 20],
    [70, 20],
    [30, 50],
    [70, 50],
    [30, 80],
    [70, 80],
  ],
  7: [
    [30, 20],
    [70, 20],
    [50, 38],
    [30, 50],
    [70, 50],
    [30, 80],
    [70, 80],
  ],
  8: [
    [30, 18],
    [70, 18],
    [30, 40],
    [70, 40],
    [30, 62],
    [70, 62],
    [30, 84],
    [70, 84],
  ],
  9: [
    [30, 16],
    [70, 16],
    [30, 38],
    [70, 38],
    [50, 50],
    [30, 62],
    [70, 62],
    [30, 84],
    [70, 84],
  ],
  10: [
    [30, 14],
    [70, 14],
    [30, 34],
    [70, 34],
    [30, 54],
    [70, 54],
    [30, 74],
    [70, 74],
    [50, 24],
    [50, 64],
  ],
};

const DICE_GLYPHS = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

const RANK_NAME: Record<string, string> = {
  J: "Jack",
  Q: "Queen",
  K: "King",
  A: "Ace",
};

export type TileUnit =
  | {
      kind: "card";
      rank: string;
      suit: string;
      symbol: string;
      color: "red" | "black";
      value: number;
      hidden: boolean;
    }
  | {
      kind: "coin";
      face: "H" | "T";
      value: number;
      hidden: boolean;
    }
  | {
      kind: "dice";
      pips: number;
      value: number;
      hidden: boolean;
    };

interface PlayingTileProps {
  unit: TileUnit;
  variant?: "detailed" | "compact" | "small";
  flipping?: boolean;
}

function tileAriaLabel(unit: TileUnit): string {
  if (unit.hidden) {
    if (unit.kind === "coin") return "Hidden coin flip";
    if (unit.kind === "dice") return "Hidden die";
    return "Hidden card";
  }
  if (unit.kind === "coin") {
    return `${unit.face === "H" ? "Heads" : "Tails"}, value ${unit.value}`;
  }
  if (unit.kind === "dice") {
    return `Die showing ${unit.pips}`;
  }
  const rankLabel = RANK_NAME[unit.rank] ?? unit.rank;
  return `${rankLabel} of ${unit.suit}, value ${unit.value}`;
}

export function PlayingTile({
  unit,
  variant = "compact",
  flipping = false,
}: PlayingTileProps) {
  const classes = [
    "playing-tile",
    `variant-${variant}`,
    unit.hidden ? "is-down" : "is-up",
    flipping ? "is-flipping" : "",
  ]
    .filter(Boolean)
    .join(" ");

  if (unit.hidden) {
    return (
      <div className={classes} role="img" aria-label={tileAriaLabel(unit)}>
        <div className="tile-face tile-back">
          <svg
            viewBox="0 0 100 140"
            className="tile-back-pattern"
            aria-hidden="true"
          >
            <polyline
              points="30,20 70,20 30,120 70,120"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray="4,4"
            />
            <line
              x1="50"
              y1="45"
              x2="50"
              y2="95"
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray="4,4"
            />
            <circle cx="30" cy="20" r="3.5" fill="currentColor" />
            <circle cx="70" cy="20" r="3.5" fill="currentColor" />
            <circle cx="30" cy="120" r="3.5" fill="currentColor" />
            <circle cx="70" cy="120" r="3.5" fill="currentColor" />
            <circle cx="50" cy="45" r="3.5" fill="currentColor" />
            <circle cx="50" cy="95" r="3.5" fill="currentColor" />
          </svg>
        </div>
      </div>
    );
  }

  if (unit.kind === "coin") {
    return (
      <div className={classes} role="img" aria-label={tileAriaLabel(unit)}>
        <div className="tile-face tone-black">
          <span className="tile-corner tl">
            <span className="tile-rank">{unit.face}</span>
          </span>
          <span className="tile-center is-coin">{unit.face}</span>
          <span className="tile-corner br">
            <span className="tile-rank">{unit.value}</span>
          </span>
        </div>
      </div>
    );
  }

  if (unit.kind === "dice") {
    const glyph = DICE_GLYPHS[unit.pips] || String(unit.pips);
    return (
      <div className={classes} role="img" aria-label={tileAriaLabel(unit)}>
        <div className="tile-face tone-black">
          <span className="tile-corner tl">
            <span className="tile-rank">{unit.pips}</span>
          </span>
          <span className="tile-center is-die">{glyph}</span>
          <span className="tile-corner br">
            <span className="tile-rank">{unit.pips}</span>
          </span>
        </div>
      </div>
    );
  }

  const toneClass = unit.color === "red" ? "tone-red" : "tone-black";

  if (variant === "small") {
    return (
      <div className={classes} role="img" aria-label={tileAriaLabel(unit)}>
        <div className={`tile-face ${toneClass}`}>
          <span className="tile-corner tl">
            <span className="tile-rank">{unit.rank}</span>
            <span className="tile-pip">{unit.symbol}</span>
          </span>
          <span className="tile-corner br">
            <span className="tile-rank">{unit.rank}</span>
            <span className="tile-pip">{unit.symbol}</span>
          </span>
        </div>
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div className={classes} role="img" aria-label={tileAriaLabel(unit)}>
        <div className={`tile-face ${toneClass}`}>
          <span className="tile-corner tl">
            <span className="tile-rank">{unit.rank}</span>
            <span className="tile-pip">{unit.symbol}</span>
          </span>
          <span className="tile-center">{unit.symbol}</span>
          <span className="tile-corner br">
            <span className="tile-rank">{unit.rank}</span>
            <span className="tile-pip">{unit.symbol}</span>
          </span>
        </div>
      </div>
    );
  }

  // detailed variant
  const isCourt = unit.rank === "J" || unit.rank === "Q" || unit.rank === "K";
  const isAce = unit.rank === "A";
  const count = isCourt || isAce ? 1 : Number.parseInt(unit.rank, 10);
  const layout = PIP_LAYOUTS[count] ?? [];

  return (
    <div className={classes} role="img" aria-label={tileAriaLabel(unit)}>
      <div className={`tile-face ${toneClass}${isCourt ? " is-court" : ""}`}>
        <span className="tile-corner tl">
          <span className="tile-rank">{unit.rank}</span>
          <span className="tile-pip">{unit.symbol}</span>
        </span>
        {isCourt ? (
          <div className="tile-court-figure">{unit.symbol}</div>
        ) : isAce ? (
          <div className="tile-ace-pip">{unit.symbol}</div>
        ) : (
          <div className="tile-pip-field">
            {layout.map(([x, y], idx) => (
              <span
                key={idx}
                className="tile-field-pip"
                style={{ left: `${x}%`, top: `${y}%` }}
              >
                {unit.symbol}
              </span>
            ))}
          </div>
        )}
        <span className="tile-corner br">
          <span className="tile-rank">{unit.rank}</span>
          <span className="tile-pip">{unit.symbol}</span>
        </span>
      </div>
    </div>
  );
}
