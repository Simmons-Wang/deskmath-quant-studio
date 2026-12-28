import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/auth";
import { readBody, sessionInput } from "@/lib/server/requests";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const limitRaw = Number(request.nextUrl.searchParams.get("limit") ?? 30);
  const sessions = await getStore().getSessions(
    Number.isFinite(limitRaw) ? Math.max(1, Math.min(500, Math.round(limitRaw))) : 30,
  );
  return NextResponse.json({ sessions });
}

export async function POST(request: NextRequest) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }

  const session = await readBody(request, sessionInput);
  if (session instanceof NextResponse) return session;

  const result = await getStore().saveSessionWithAttempts(session);
  return NextResponse.json(result, { status: 201 });
}
