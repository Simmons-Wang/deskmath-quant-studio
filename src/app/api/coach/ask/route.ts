import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/auth";
import { askQuantCoach } from "@/lib/server/gemini";
import { coachQuestion, readBody } from "@/lib/server/requests";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }

  const body = await readBody(request, coachQuestion);
  if (body instanceof NextResponse) return body;
  const { question, focusAttemptId = null } = body;

  const store = getStore();
  const userMessage = await store.addCoachMessage({
    role: "user",
    content: question,
    focusAttemptId,
    provider: "builtin",
    modelUsed: null,
    recommendedDrill: null,
  });

  const reply = await askQuantCoach(store, {
    question,
    focusAttemptId,
  });

  const assistantMessage = await store.addCoachMessage({
    role: "assistant",
    content: reply.content,
    focusAttemptId,
    provider: reply.provider,
    modelUsed: reply.modelUsed,
    recommendedDrill: reply.recommendedDrill,
  });

  return NextResponse.json({ userMessage, assistantMessage });
}
