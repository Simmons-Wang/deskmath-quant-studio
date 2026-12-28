import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/auth";
import { getOrSynthesizeCloudTts } from "@/lib/server/gemini";
import { readBody, speechRequest } from "@/lib/server/requests";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }

  const body = await readBody(request, speechRequest);
  if (body instanceof NextResponse) return body;

  const synthesized = await getOrSynthesizeCloudTts(getStore(), body.text, body.rate);
  if (!synthesized) {
    return NextResponse.json({ available: false }, { status: 200 });
  }
  return NextResponse.json({
    available: true,
    mediaUrl: `/api/media?path=${encodeURIComponent(synthesized.mediaPath)}`,
    audioBase64: synthesized.buffer.toString("base64"),
    contentType: synthesized.contentType,
  });
}
