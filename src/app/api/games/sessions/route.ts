import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
  isValidGameId,
  type GameId,
  type GameValueUnit,
  type SaveGameSessionInput,
} from "@/lib/games/types";
import { verifyApiRequest } from "@/lib/server/auth";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

function isValidUnit(value: unknown): value is GameValueUnit {
  return value === "usd" || value === "pts" || value === "bb";
}

export async function GET(request: NextRequest) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }

  const rawGameId = request.nextUrl.searchParams.get("gameId");
  let gameId: GameId | undefined;
  if (rawGameId !== null && rawGameId !== "") {
    if (!isValidGameId(rawGameId)) {
      return NextResponse.json(
        { error: "Invalid gameId query parameter." },
        { status: 400 },
      );
    }
    gameId = rawGameId;
  }

  const rawLimit = Number(request.nextUrl.searchParams.get("limit") ?? 30);
  const limit = Number.isFinite(rawLimit)
    ? Math.max(1, Math.min(200, Math.round(rawLimit)))
    : 30;

  const store = getStore();
  const [summary, sessions] = await Promise.all([
    store.getGameStatsSummary(),
    store.getGameSessions(limit, gameId),
  ]);
  return NextResponse.json({ summary, sessions });
}

export async function POST(request: NextRequest) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }

  const body = (await request.json().catch(() => null)) as
    | Partial<SaveGameSessionInput>
    | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  if (!isValidGameId(body.gameId)) {
    return NextResponse.json(
      { error: "Invalid gameId." },
      { status: 400 },
    );
  }
  if (!isValidUnit(body.unit)) {
    return NextResponse.json(
      { error: "Invalid unit (expected 'usd', 'pts', or 'bb')." },
      { status: 400 },
    );
  }
  if (typeof body.netPnl !== "number" || !Number.isFinite(body.netPnl)) {
    return NextResponse.json(
      { error: "netPnl must be a finite number." },
      { status: 400 },
    );
  }
  if (
    typeof body.rounds !== "number" ||
    !Number.isInteger(body.rounds) ||
    body.rounds < 0 ||
    body.rounds > 100
  ) {
    return NextResponse.json(
      { error: "rounds must be an integer between 0 and 100." },
      { status: 400 },
    );
  }

  const mode = typeof body.mode === "string" ? body.mode.trim().slice(0, 48) : "";
  const difficulty =
    typeof body.difficulty === "string" ? body.difficulty.trim().slice(0, 48) : "";
  if (!mode || !difficulty) {
    return NextResponse.json(
      { error: "mode and difficulty must be non-empty strings." },
      { status: 400 },
    );
  }

  let place: number | null = null;
  if (body.place !== undefined && body.place !== null) {
    if (
      typeof body.place !== "number" ||
      !Number.isInteger(body.place) ||
      body.place < 1 ||
      body.place > 4
    ) {
      return NextResponse.json(
        { error: "place must be an integer between 1 and 4." },
        { status: 400 },
      );
    }
    place = body.place;
  }

  let accuracyPct: number | null = null;
  if (body.accuracyPct !== undefined && body.accuracyPct !== null) {
    if (
      typeof body.accuracyPct !== "number" ||
      !Number.isFinite(body.accuracyPct) ||
      body.accuracyPct < 0 ||
      body.accuracyPct > 100
    ) {
      return NextResponse.json(
        { error: "accuracyPct must be between 0 and 100." },
        { status: 400 },
      );
    }
    accuracyPct = body.accuracyPct;
  }

  let avgSpeedSec: number | null = null;
  if (body.avgSpeedSec !== undefined && body.avgSpeedSec !== null) {
    if (
      typeof body.avgSpeedSec !== "number" ||
      !Number.isFinite(body.avgSpeedSec) ||
      body.avgSpeedSec < 0
    ) {
      return NextResponse.json(
        { error: "avgSpeedSec must be a non-negative number." },
        { status: 400 },
      );
    }
    avgSpeedSec = body.avgSpeedSec;
  }

  let createdAt: string | undefined;
  if (body.createdAt !== undefined) {
    if (
      typeof body.createdAt !== "string" ||
      !Number.isFinite(Date.parse(body.createdAt))
    ) {
      return NextResponse.json(
        { error: "createdAt must be a valid ISO date string." },
        { status: 400 },
      );
    }
    createdAt = new Date(Date.parse(body.createdAt)).toISOString();
  }

  const metrics: Record<string, number> = {};
  if (body.metrics && typeof body.metrics === "object" && !Array.isArray(body.metrics)) {
    for (const [k, v] of Object.entries(body.metrics)) {
      if (typeof v === "number" && Number.isFinite(v)) {
        metrics[k] = v;
      }
    }
  }

  const payload: SaveGameSessionInput = {
    gameId: body.gameId,
    mode,
    difficulty,
    rounds: body.rounds,
    netPnl: body.netPnl,
    unit: body.unit,
    place,
    accuracyPct,
    avgSpeedSec,
    metrics,
    createdAt,
  };

  const store = getStore();
  const session = await store.saveGameSession(payload);
  const summary = await store.getGameStatsSummary();
  return NextResponse.json({ session, summary }, { status: 201 });
}
