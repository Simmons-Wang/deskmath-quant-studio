import { api } from "@/lib/client/api";
import type { GameStatsSummary, SaveGameSessionInput } from "@/lib/games/types";

const MIGRATION_SENTINEL_KEY = "deskmath.games.migrated.v1";
const LEGACY_ETF_KEY = "etfArbitrage.stats.v1";
const LEGACY_TRADING_KEY = "tradingGame.stats.v1";
const MAX_PER_GAME = 50;

interface LegacyEtfEntry {
  difficulty?: unknown;
  pnl?: unknown;
  ts?: unknown;
}

interface LegacyTradingEntry {
  difficulty?: unknown;
  profit?: unknown;
  ts?: unknown;
}

function readLegacyEntries(key: string): unknown[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { sessions?: unknown };
    return Array.isArray(parsed.sessions) ? parsed.sessions : [];
  } catch {
    return [];
  }
}

export async function migrateLegacyGameStats(): Promise<GameStatsSummary | null> {
  if (typeof window === "undefined") return null;

  try {
    if (localStorage.getItem(MIGRATION_SENTINEL_KEY) === "1") {
      return null;
    }
  } catch {
    return null;
  }

  const payloads: SaveGameSessionInput[] = [];

  const etfEntries = readLegacyEntries(LEGACY_ETF_KEY).slice(-MAX_PER_GAME);
  for (const item of etfEntries) {
    if (!item || typeof item !== "object") continue;
    const entry = item as LegacyEtfEntry;
    if (typeof entry.pnl !== "number" || !Number.isFinite(entry.pnl)) continue;
    const difficulty =
      typeof entry.difficulty === "string" && entry.difficulty.trim()
        ? entry.difficulty.trim().slice(0, 48)
        : "Custom";
    const createdAt =
      typeof entry.ts === "number" && Number.isFinite(entry.ts)
        ? new Date(entry.ts).toISOString()
        : undefined;
    payloads.push({
      gameId: "etf_arbitrage",
      mode: "legacy_import",
      difficulty,
      rounds: 0,
      netPnl: entry.pnl,
      unit: "usd",
      place: null,
      accuracyPct: null,
      avgSpeedSec: null,
      metrics: {},
      createdAt,
    });
  }

  const tradingEntries = readLegacyEntries(LEGACY_TRADING_KEY).slice(-MAX_PER_GAME);
  for (const item of tradingEntries) {
    if (!item || typeof item !== "object") continue;
    const entry = item as LegacyTradingEntry;
    if (typeof entry.profit !== "number" || !Number.isFinite(entry.profit)) {
      continue;
    }
    const difficulty =
      typeof entry.difficulty === "string" && entry.difficulty.trim()
        ? entry.difficulty.trim().slice(0, 48)
        : "Custom";
    const createdAt =
      typeof entry.ts === "number" && Number.isFinite(entry.ts)
        ? new Date(entry.ts).toISOString()
        : undefined;
    payloads.push({
      gameId: "trading_game",
      mode: "legacy_import",
      difficulty,
      rounds: 0,
      netPnl: entry.profit,
      unit: "pts",
      place: null,
      accuracyPct: null,
      avgSpeedSec: null,
      metrics: {},
      createdAt,
    });
  }

  let latestSummary: GameStatsSummary | null = null;
  for (const payload of payloads) {
    const res = await api.saveGameSession(payload);
    latestSummary = res.summary;
  }

  try {
    localStorage.setItem(MIGRATION_SENTINEL_KEY, "1");
  } catch {
    // ignore storage errors
  }

  return latestSummary;
}
