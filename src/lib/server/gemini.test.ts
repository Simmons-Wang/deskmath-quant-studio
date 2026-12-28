import { afterEach, beforeEach, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GoogleAuth } from "google-auth-library";
import {
  DEFAULT_GEMINI_LITE_MODEL,
  DEFAULT_GEMINI_PRIMARY_MODEL,
} from "@/lib/aiModels";
import {
  askQuantCoach,
  getOrSynthesizeCloudTts,
  testGeminiConnection,
} from "./gemini";
import { FakeFirestore } from "./fakeFirestore";
import { GcpFirestoreStore, LocalJsonStore } from "./store";

const LITE_QUESTION = "How do I calculate 56x23 faster?";
const PRIMARY_QUESTION = "Diagnose my overall bottleneck";

interface SentRequest {
  model: string | undefined;
  generationConfig: Record<string, unknown>;
}

// Replaces only the network, so the assertions see the request the real SDK builds.
function stubGemini(
  t: TestContext,
  candidate: Record<string, unknown>,
): SentRequest[] {
  const sent: SentRequest[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const body = JSON.parse(String(init?.body)) as {
        generationConfig?: Record<string, unknown>;
      };
      sent.push({
        model: url.match(/\/models\/([^/:]+):generateContent/)?.[1],
        generationConfig: body.generationConfig ?? {},
      });
      return Response.json({ candidates: [candidate] });
    },
  );
  return sent;
}

function textCandidate(text: string, finishReason = "STOP") {
  return { content: { role: "model", parts: [{ text }] }, finishReason };
}

// What Gemini returns when thinking uses up the whole output-token limit.
const EMPTY_CANDIDATE = { content: { role: "model" }, finishReason: "MAX_TOKENS" };

function captureLog(t: TestContext): string[] {
  const lines: string[] = [];
  t.mock.method(console, "error", (line: string) => {
    lines.push(line);
  });
  return lines;
}

let dataDir: string;
let store: LocalJsonStore;
let savedFallback: string | undefined;

beforeEach(async () => {
  savedFallback = process.env.ALLOW_LOCAL_AI_FALLBACK;
  delete process.env.ALLOW_LOCAL_AI_FALLBACK;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "deskmath-gemini-"));
  store = new LocalJsonStore(dataDir);
  await store.updateSettings({
    aiProvider: "gemini",
    geminiApiKey: "test-key",
    geminiPrimaryModel: DEFAULT_GEMINI_PRIMARY_MODEL,
    geminiLiteModel: DEFAULT_GEMINI_LITE_MODEL,
  });
});

afterEach(() => {
  if (savedFallback === undefined) delete process.env.ALLOW_LOCAL_AI_FALLBACK;
  else process.env.ALLOW_LOCAL_AI_FALLBACK = savedFallback;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

for (const [question, model] of [
  [LITE_QUESTION, DEFAULT_GEMINI_LITE_MODEL],
  [PRIMARY_QUESTION, DEFAULT_GEMINI_PRIMARY_MODEL],
]) {
  test(`coach leaves ${model} room to think and sends no sampling settings`, async (t) => {
    const sent = stubGemini(t, textCandidate("Split 23 into 20 + 3."));

    const reply = await askQuantCoach(store, { question });

    assert.deepEqual(sent, [
      { model, generationConfig: { maxOutputTokens: 16384 } },
    ]);
    assert.equal(reply.provider, "gemini");
    assert.equal(reply.modelUsed, model);
    assert.equal(reply.content, "Split 23 into 20 + 3.");
  });
}

test("a coach question loads the history once", async () => {
  const db = new FakeFirestore();
  const gcp = new GcpFirestoreStore(db.asClient());
  const { attempts } = await gcp.saveSessionWithAttempts({
    mode: "visual",
    preset: "custom",
    format: "fixed",
    submissionMode: "enter",
    targetMs: 3500,
    operations: ["mul"],
    allowNegative: false,
    elapsedMs: 5000,
    attempts: [
      { op: "mul", a: 12, b: 13, userAnswer: 1, status: "wrong", mode: "visual", reactionMs: 900 },
    ],
  });
  const stored = db.docs("deskmath/v1/attempts");
  for (let n = 0; n < 2500; n += 1) stored.set(`old-${n}`, { ...attempts[0], id: `old-${n}` });

  db.documentsRead = 0;
  const reply = await askQuantCoach(gcp, { question: PRIMARY_QUESTION });
  assert.equal(reply.recommendedDrill?.preset, "weakness_drill");
  // 2,000 for the statistics, 600 for the recent mistakes, and a few counts and settings.
  assert.ok(db.documentsRead < 2700, `read ${db.documentsRead} documents`);
});

test("coach shows the text of a reply cut off by the token limit", async (t) => {
  stubGemini(t, textCandidate("- 56 x 20 = 1120\n- 56 x", "MAX_TOKENS"));

  const reply = await askQuantCoach(store, { question: LITE_QUESTION });

  assert.equal(reply.provider, "gemini");
  assert.equal(reply.content, "- 56 x 20 = 1120\n- 56 x");
});

test("coach falls back to the built-in engine when the reply has no text", async (t) => {
  stubGemini(t, EMPTY_CANDIDATE);
  const lines = captureLog(t);

  const reply = await askQuantCoach(store, { question: LITE_QUESTION });

  assert.equal(reply.provider, "builtin");
  assert.match(reply.content, /Gemini returned an empty response/);
  assert.match(reply.content, /56 × 23 = 1288/);
  assert.equal(lines.length, 1);
  assert.equal(JSON.parse(lines[0]).error.message, "Gemini returned an empty response");
});

test("coach still falls back when the question is very long", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: { code: 400, message: "Too long" } }, { status: 400 }),
  );
  const lines = captureLog(t);
  const reply = await askQuantCoach(store, { question: "why? ".repeat(20_000) });
  assert.equal(reply.provider, "builtin");
  assert.equal(lines.length, 1);
});

// Google's error, with the key and the question quoted back.
function refuseGemini(t: TestContext, key: string) {
  const message = `Key ${key} is not allowed to answer "${LITE_QUESTION}"`;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: { code: 403, message, status: "PERMISSION_DENIED" } }, { status: 403 }),
  );
}

test("a Gemini error is logged without the key or the question", async (t) => {
  refuseGemini(t, "test-key");
  const lines = captureLog(t);

  const reply = await askQuantCoach(store, { question: LITE_QUESTION });

  assert.equal(reply.provider, "builtin");
  assert.match(reply.content, /^\*Gemini fallback note \(.*test-key is not allowed/);
  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]);
  assert.equal(entry.severity, "ERROR");
  assert.deepEqual(entry.context, { model: DEFAULT_GEMINI_LITE_MODEL });
  assert.equal(entry.error.name, "ApiError");
  assert.match(entry.error.message, /Key \[redacted\] is not allowed.*PERMISSION_DENIED/);
  assert.ok(!lines[0].includes("test-key") && !lines[0].includes(LITE_QUESTION));
});

test("a failed connection test is logged without the key that was typed in", async (t) => {
  refuseGemini(t, "typed-key");
  const lines = captureLog(t);

  const result = await testGeminiConnection({ apiKey: " typed-key ", model: "some-model" });

  assert.equal(result.ok, false);
  assert.match(result.message, /Key typed-key is not allowed/);
  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]);
  assert.deepEqual(entry.context, { model: "some-model" });
  assert.match(entry.error.message, /Key \[redacted\] is not allowed/);
});

test("coach reports an empty reply when ALLOW_LOCAL_AI_FALLBACK is false", async (t) => {
  process.env.ALLOW_LOCAL_AI_FALLBACK = "false";
  stubGemini(t, EMPTY_CANDIDATE);

  await assert.rejects(
    askQuantCoach(store, { question: LITE_QUESTION }),
    /Gemini returned an empty response/,
  );
});

test("connection test uses the default lite model with room to think", async (t) => {
  const sent = stubGemini(t, textCandidate("READY"));

  const result = await testGeminiConnection({ apiKey: "test-key", model: "" });

  assert.equal(result.ok, true);
  assert.match(result.message, /READY/);
  assert.deepEqual(sent, [
    {
      model: DEFAULT_GEMINI_LITE_MODEL,
      generationConfig: { maxOutputTokens: 1024 },
    },
  ]);
});

const SPOKEN = "154 plus 353";

// Replaces Google sign-in and the network; everything between them is the real code.
function stubTts(t: TestContext, token: string | null, answer: () => Response) {
  t.mock.method(GoogleAuth.prototype, "getClient", async () => ({
    getAccessToken: async () => ({ token }),
  }));
  t.mock.method(globalThis, "fetch", async () => answer());
}

for (const [what, token, answer, logged] of [
  [
    "Google refuses the request",
    "ya29.tts-token",
    () =>
      Response.json(
        { error: { status: "PERMISSION_DENIED", message: `ya29.tts-token cannot say "${SPOKEN}"` } },
        { status: 403 },
      ),
    /^HTTP 403: .*PERMISSION_DENIED/,
  ],
  ["there is no access token", null, () => Response.json({}), /no access token/],
  ["the reply has no audio", "ya29.tts-token", () => Response.json({}), /no audio/],
  [
    "the network is down",
    "ya29.tts-token",
    () => {
      throw new TypeError("fetch failed", { cause: new Error("connect ETIMEDOUT") });
    },
    /^fetch failed$/,
  ],
] as [string, string | null, () => Response, RegExp][]) {
  test(`speech is unavailable and the reason is logged when ${what}`, async (t) => {
    stubTts(t, token, answer);
    const lines = captureLog(t);

    assert.equal(await getOrSynthesizeCloudTts(store, SPOKEN, 1.25), null);

    assert.equal(lines.length, 1);
    const entry = JSON.parse(lines[0]);
    assert.equal(entry.severity, "ERROR");
    assert.match(entry.error.message, logged);
    assert.ok(!lines[0].includes("ya29.tts-token") && !lines[0].includes(SPOKEN));
  });
}

test("speech still plays when it can't be cached, and the failed write is logged", async (t) => {
  stubTts(t, "ya29.tts-token", () => Response.json({ audioContent: "bXAz" }));
  t.mock.method(store, "writeMedia", async () => {
    throw new Error("bucket is read-only");
  });
  const lines = captureLog(t);

  const speech = await getOrSynthesizeCloudTts(store, SPOKEN, 1.25);

  assert.equal(speech?.buffer.toString(), "mp3");
  assert.equal(speech?.contentType, "audio/mpeg");
  assert.equal(lines.length, 1);
  assert.equal(JSON.parse(lines[0]).error.message, "bucket is read-only");
});

test("speech that works logs nothing, and is served from the cache next time", async (t) => {
  stubTts(t, "ya29.tts-token", () => Response.json({ audioContent: "bXAz" }));
  const lines = captureLog(t);
  const first = await getOrSynthesizeCloudTts(store, SPOKEN, 1.25);
  t.mock.method(globalThis, "fetch", async () => {
    throw new Error("not cached");
  });
  const second = await getOrSynthesizeCloudTts(store, SPOKEN, 1.25);
  assert.equal(first?.buffer.toString(), "mp3");
  assert.deepEqual(second, first);
  assert.deepEqual(lines, []);
});
