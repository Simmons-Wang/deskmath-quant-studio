import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { isValidGameId, type GameId } from "@/lib/games/types";
import { verifyApiRequest } from "@/lib/server/auth";
import { gameInput, readBody } from "@/lib/server/requests";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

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

  const game = await readBody(request, gameInput);
  if (game instanceof NextResponse) return game;

  const store = getStore();
  const session = await store.saveGameSession(game);
  const summary = await store.getGameStatsSummary();
  return NextResponse.json({ session, summary }, { status: 201 });
}
