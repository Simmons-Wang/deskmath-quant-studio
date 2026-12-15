import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { summarizeSpacedDeck } from "@/lib/quantDrills";
import { verifyApiRequest } from "@/lib/server/auth";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const cards = await getStore().getSpacedDeck();
  return NextResponse.json({
    cards,
    summary: summarizeSpacedDeck(cards),
  });
}
