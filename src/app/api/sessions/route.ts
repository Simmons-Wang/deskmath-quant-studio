import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { Operation, SaveSessionInput } from "@/lib/math";
import { verifyApiRequest } from "@/lib/server/auth";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function isValidOp(value: unknown): value is Operation {
  return value === "add" || value === "sub" || value === "mul" || value === "div";
}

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

  const body = (await request.json().catch(() => null)) as
    | Partial<SaveSessionInput>
    | null;
  if (!body || !Array.isArray(body.attempts) || body.attempts.length === 0) {
    return NextResponse.json(
      { error: "Session must contain at least one attempt." },
      { status: 400 },
    );
  }

  const { clientSessionId } = body;
  if (
    clientSessionId !== undefined &&
    !(typeof clientSessionId === "string" && UUID.test(clientSessionId))
  ) {
    return NextResponse.json(
      { error: "clientSessionId must be a UUID." },
      { status: 400 },
    );
  }

  const validAttempts = body.attempts
    .filter(
      (a) =>
        a &&
        isValidOp(a.op) &&
        Number.isFinite(a.a) &&
        Number.isFinite(a.b) &&
        Number.isFinite(a.reactionMs),
    )
    .map((a) => ({
      ...a,
      firstKeystrokeMs:
        a.firstKeystrokeMs !== undefined &&
        a.firstKeystrokeMs !== null &&
        Number.isFinite(a.firstKeystrokeMs) &&
        a.firstKeystrokeMs >= 0
          ? Math.round(a.firstKeystrokeMs)
          : null,
      backspaceCount:
        a.backspaceCount !== undefined &&
        Number.isFinite(a.backspaceCount) &&
        a.backspaceCount >= 0
          ? Math.round(a.backspaceCount)
          : undefined,
      elapsedAtSec:
        a.elapsedAtSec !== undefined &&
        a.elapsedAtSec !== null &&
        Number.isFinite(a.elapsedAtSec) &&
        a.elapsedAtSec >= 0
          ? Number(a.elapsedAtSec)
          : null,
    }));
  if (validAttempts.length === 0) {
    return NextResponse.json(
      { error: "No valid attempts provided." },
      { status: 400 },
    );
  }

  const payload: SaveSessionInput = {
    clientSessionId,
    mode: body.mode ?? "visual",
    preset: String(body.preset ?? "custom"),
    format: String(body.format ?? "fixed"),
    submissionMode: String(body.submissionMode ?? "enter"),
    durationLimitSec: body.durationLimitSec ?? null,
    questionLimit: body.questionLimit ?? null,
    targetMs: Number.isFinite(body.targetMs) ? Number(body.targetMs) : 3500,
    operations:
      Array.isArray(body.operations) && body.operations.length > 0
        ? body.operations.filter(isValidOp)
        : ["add", "sub", "mul", "div"],
    allowNegative: Boolean(body.allowNegative),
    elapsedMs: Number.isFinite(body.elapsedMs) ? Number(body.elapsedMs) : 1000,
    attempts: validAttempts,
    netScore:
      body.netScore !== undefined && body.netScore !== null && Number.isFinite(body.netScore)
        ? Number(body.netScore)
        : null,
    scoringRule: body.scoringRule ?? null,
    passTarget:
      body.passTarget !== undefined && body.passTarget !== null && Number.isFinite(body.passTarget)
        ? Number(body.passTarget)
        : null,
    passed: typeof body.passed === "boolean" ? body.passed : null,
    responseFormat: body.responseFormat === "mcq" ? "mcq" : "numeric",
    minuteSplits: Array.isArray(body.minuteSplits) ? body.minuteSplits : undefined,
  };

  const result = await getStore().saveSessionWithAttempts(payload);
  return NextResponse.json(result, { status: 201 });
}
