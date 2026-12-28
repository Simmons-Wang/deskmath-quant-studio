import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/auth";
import { readBody, settingsPatch } from "@/lib/server/requests";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const settings = await getStore().getSettings();
  return NextResponse.json(settings);
}

export async function PUT(request: Request) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }

  const patch = await readBody(request, settingsPatch);
  if (patch instanceof NextResponse) return patch;

  const updated = await getStore().updateSettings(patch);
  return NextResponse.json(updated);
}
