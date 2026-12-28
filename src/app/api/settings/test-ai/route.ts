import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/auth";
import { testGeminiConnection } from "@/lib/server/gemini";
import { aiTest, readBody } from "@/lib/server/requests";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }

  const body = await readBody(request, aiTest);
  if (body instanceof NextResponse) return body;

  const saved = await getStore().getEffectiveGeminiConfig();
  const apiKey = body.apiKey?.trim() || saved.apiKey;
  const model = body.model?.trim() || saved.liteModel;

  const result = await testGeminiConnection({ apiKey, model });
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
