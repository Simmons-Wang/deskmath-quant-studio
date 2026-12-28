import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/auth";
import { attemptPatch, readBody, readId } from "@/lib/server/requests";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }

  const id = await readId(params);
  if (id instanceof NextResponse) return id;
  const patch = await readBody(request, attemptPatch);
  if (patch instanceof NextResponse) return patch;

  const updated = await getStore().updateAttempt(id, patch);
  if (!updated) {
    return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
  }
  return NextResponse.json({ attempt: updated });
}
