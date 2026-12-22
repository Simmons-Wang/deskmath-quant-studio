export type GameId = "etf_arbitrage" | "market_game" | "trading_game" | "poker_ev";

export type GameValueUnit = "usd" | "pts" | "bb";

export const GAME_IDS: readonly GameId[] = [
  "etf_arbitrage",
  "market_game",
  "trading_game",
  "poker_ev",
] as const;

export const GAME_META: Record<
  GameId,
  { label: string; unit: GameValueUnit; shortDesc: string }
> = {
  etf_arbitrage: {
    label: "ETF Arbitrage",
    unit: "usd",
    shortDesc:
      "Calculate weighted basket NAV, spot bid/ask mispricings, and race AI traders.",
  },
  market_game: {
    label: "Two-Way Market",
    unit: "pts",
    shortDesc:
      "Take or make two-way markets on partially hidden cards, coins, and dice.",
  },
  trading_game: {
    label: "Trading Game",
    unit: "pts",
    shortDesc:
      "Quote markets and trade hidden card hands against 3 bots in rotational or open outcry.",
  },
  poker_ev: {
    label: "Poker Lab",
    unit: "bb",
    shortDesc:
      "Master Texas Hold'em outs, pot odds, EV, preflop ranges, postflop MDF/blockers, and live heads-up strategy.",
  },
};

export interface GameSessionRecord {
  id: string;
  createdAt: string;
  gameId: GameId;
  mode: string;
  difficulty: string;
  rounds: number;
  netPnl: number;
  unit: GameValueUnit;
  place: number | null;
  accuracyPct: number | null;
  avgSpeedSec: number | null;
  metrics: Record<string, number>;
}

export interface SaveGameSessionInput {
  gameId: GameId;
  mode: string;
  difficulty: string;
  rounds: number;
  netPnl: number;
  unit: GameValueUnit;
  place?: number | null;
  accuracyPct?: number | null;
  avgSpeedSec?: number | null;
  metrics?: Record<string, number>;
  createdAt?: string;
}

export interface PerGameStats {
  gameId: GameId;
  sessions: number;
  bestPnl: number | null;
  latestPnl: number | null;
  avgPnl: number | null;
  winCount: number;
  unit: GameValueUnit;
}

export interface GameStatsSummary {
  totalSessions: number;
  byGame: Record<GameId, PerGameStats>;
  recentSessions: GameSessionRecord[];
}

export function isValidGameId(value: unknown): value is GameId {
  return (
    value === "etf_arbitrage" ||
    value === "market_game" ||
    value === "trading_game" ||
    value === "poker_ev"
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function createEmptyGameStatsSummary(): GameStatsSummary {
  return {
    totalSessions: 0,
    byGame: {
      etf_arbitrage: {
        gameId: "etf_arbitrage",
        sessions: 0,
        bestPnl: null,
        latestPnl: null,
        avgPnl: null,
        winCount: 0,
        unit: "usd",
      },
      market_game: {
        gameId: "market_game",
        sessions: 0,
        bestPnl: null,
        latestPnl: null,
        avgPnl: null,
        winCount: 0,
        unit: "pts",
      },
      trading_game: {
        gameId: "trading_game",
        sessions: 0,
        bestPnl: null,
        latestPnl: null,
        avgPnl: null,
        winCount: 0,
        unit: "pts",
      },
      poker_ev: {
        gameId: "poker_ev",
        sessions: 0,
        bestPnl: null,
        latestPnl: null,
        avgPnl: null,
        winCount: 0,
        unit: "bb",
      },
    },
    recentSessions: [],
  };
}

export function normalizeGameSession(
  input: SaveGameSessionInput,
  id: string,
): GameSessionRecord {
  const parsedTime = input.createdAt ? Date.parse(input.createdAt) : NaN;
  const createdAt = Number.isFinite(parsedTime)
    ? new Date(parsedTime).toISOString()
    : new Date().toISOString();

  const metrics: Record<string, number> = {};
  if (input.metrics && typeof input.metrics === "object") {
    for (const [k, v] of Object.entries(input.metrics)) {
      if (typeof v === "number" && Number.isFinite(v)) {
        metrics[k] = round2(v);
      }
    }
  }

  return {
    id,
    createdAt,
    gameId: input.gameId,
    mode: String(input.mode).trim().slice(0, 48) || "standard",
    difficulty: String(input.difficulty).trim().slice(0, 48) || "Custom",
    rounds: Math.max(0, Math.min(100, Math.round(input.rounds))),
    netPnl: round2(input.netPnl),
    unit: input.unit,
    place:
      typeof input.place === "number" &&
      Number.isInteger(input.place) &&
      input.place >= 1 &&
      input.place <= 4
        ? input.place
        : null,
    accuracyPct:
      typeof input.accuracyPct === "number" && Number.isFinite(input.accuracyPct)
        ? round2(Math.max(0, Math.min(100, input.accuracyPct)))
        : null,
    avgSpeedSec:
      typeof input.avgSpeedSec === "number" &&
      Number.isFinite(input.avgSpeedSec) &&
      input.avgSpeedSec >= 0
        ? round2(input.avgSpeedSec)
        : null,
    metrics,
  };
}

export function computeGameStatsSummary(
  sessions: GameSessionRecord[],
  recentLimit = 20,
): GameStatsSummary {
  const sorted = [...sessions].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const summary = createEmptyGameStatsSummary();
  summary.totalSessions = sorted.length;
  summary.recentSessions = sorted.slice(0, Math.max(0, recentLimit));

  for (const gameId of GAME_IDS) {
    const list = sorted.filter((s) => s.gameId === gameId);
    if (list.length === 0) continue;
    let best = -Infinity;
    let sum = 0;
    let winCount = 0;
    for (const item of list) {
      if (item.netPnl > best) best = item.netPnl;
      sum += item.netPnl;
      if (item.place === 1) winCount += 1;
    }
    summary.byGame[gameId] = {
      gameId,
      sessions: list.length,
      bestPnl: round2(best),
      latestPnl: round2(list[0].netPnl),
      avgPnl: round2(sum / list.length),
      winCount,
      unit: GAME_META[gameId].unit,
    };
  }

  return summary;
}
