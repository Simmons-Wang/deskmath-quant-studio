import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/auth";
import { readId } from "@/lib/server/requests";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const id = await readId(params);
  if (id instanceof NextResponse) return id;
  const detail = await getStore().getSessionDetail(id);
  if (!detail) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  return NextResponse.json(detail);
}
