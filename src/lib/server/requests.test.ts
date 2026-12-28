import { after, afterEach, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { PATCH as patchAttempt } from "@/app/api/attempts/[id]/route";
import { POST as askCoach } from "@/app/api/coach/ask/route";
import { POST as saveGame } from "@/app/api/games/sessions/route";
import { GET as getSession } from "@/app/api/sessions/[id]/route";
import { POST as saveSession } from "@/app/api/sessions/route";
import { PUT as saveSettings } from "@/app/api/settings/route";
import { POST as testAi } from "@/app/api/settings/test-ai/route";
import { POST as speak } from "@/app/api/tts/route";
import { cleanRecord, RESTORE_ORDER } from "@/lib/backupFormat";
import {
  analyzeProblemTrick,
  buildTargetedDrillConfig,
  createDefaultDrillConfig,
  DRILL_PRESETS,
  TARGETED_DRILLS,
  type AttemptInput,
  type DrillConfig,
  type SaveSessionInput,
} from "@/lib/math";
import { buildProbDrillConfig, PROB_DRILL_IDS } from "@/lib/probDrills";
import {
  buildOtExamConfig,
  buildQuantTrackConfig,
  computeMinuteSplits,
  generateQuantOrStandardProblem,
  OT_EXAM_PRESETS,
  QUANT_TRACKS,
} from "@/lib/quantDrills";
import { getStore } from "./store";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "deskmath-requests-"));
after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
// The routes' store is created on first use, so this is in time. Without a key, the coach stays offline.
process.env.LOCAL_DATA_DIR = dataDir;
for (const name of ["STORAGE_BACKEND", "AUTH_REQUIRED", "GEMINI_API_KEY"]) delete process.env[name];
afterEach(() => getStore().resetTrainingData());

type Handler = (
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) => Promise<Response>;

/** Sends a body as it is when it is text, so a test can send what JSON.stringify would not. */
async function send(handler: Handler, body: unknown, id = "") {
  const response = await handler(
    new NextRequest("http://localhost/api", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
  return { status: response.status, body: await response.json() };
}

function storedFile(): Record<string, unknown[]> {
  const file = path.join(dataDir, "store.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
}

/** Whatever a route lets in must survive an export and a restore unchanged. */
function assertEverythingCanBeRestored(message: string) {
  const stored = storedFile();
  for (const list of RESTORE_ORDER) {
    for (const record of stored[list] ?? []) {
      assert.deepEqual(cleanRecord(list, record), record, `${message}: ${JSON.stringify(record)}`);
    }
  }
}

const attempt = {
  seq: 1,
  op: "mul",
  a: 56,
  b: 23,
  userAnswer: 1188,
  rawInput: "1188",
  status: "wrong",
  mode: "visual",
  reactionMs: 4100,
  processingMs: null,
  firstKeystrokeMs: 1500,
  backspaceCount: 1,
  promptText: "56 × 23",
  expectedDisplay: "1288",
  correctAnswerOverride: 1288,
  answerKind: "integer",
  patternTagOverride: "2d×2d",
  trickSummaryOverride: "56×20 + 56×3",
  elapsedAtSec: 4.1,
  srKey: "mul:56:23",
};
const session = {
  clientSessionId: "3f2b8c1e-5d47-4a90-9c61-0b7de2f4a835",
  mode: "visual",
  preset: "desk_pro",
  format: "timed",
  submissionMode: "enter",
  durationLimitSec: 120,
  questionLimit: null,
  targetMs: 3500,
  operations: ["mul"],
  allowNegative: false,
  elapsedMs: 4100,
  netScore: null,
  scoringRule: null,
  passTarget: null,
  passed: null,
  responseFormat: "numeric",
  minuteSplits: [{ minute: 1, attempted: 1, correct: 0, wrong: 1, accuracyPct: 0, meanMs: 4100 }],
};
const game = {
  gameId: "poker_ev",
  mode: "drill",
  difficulty: "Desk",
  rounds: 6,
  netPnl: 4.5,
  unit: "bb",
  place: null,
  accuracyPct: 83.3,
  avgSpeedSec: 6.2,
  metrics: { evLeakedBb: 0.4 },
  createdAt: "2026-01-05T09:00:00.000Z",
};

const drill = (attemptPatch: object = {}, sessionPatch: object = {}) => ({
  ...session,
  ...sessionPatch,
  attempts: [{ ...attempt, ...attemptPatch }],
});

test("every kind of drill the app offers is accepted, and is stored as it was played", async () => {
  const base = createDefaultDrillConfig();
  const configs: DrillConfig[] = [
    base,
    ...Object.values(DRILL_PRESETS).map((preset) => ({ ...base, ...preset.config })),
    ...TARGETED_DRILLS.map((d) => buildTargetedDrillConfig(d.id as never, base)),
    ...OT_EXAM_PRESETS.map((exam) => buildOtExamConfig(exam.id, base)),
    ...QUANT_TRACKS.map((track) => buildQuantTrackConfig(track.id, base)),
    ...PROB_DRILL_IDS.map((id) => buildProbDrillConfig(id, base)),
  ];
  // Things people really enter: nothing, a key held down, a decimal, a long remark near the microphone.
  const answers: Array<[number | null, string]> = [
    [null, "[skipped]"],
    [Number.parseFloat("9".repeat(60)), "9".repeat(60)],
    [0.3333333333, "1/3"],
    [12, `twelve ${"and so on ".repeat(200)}`],
  ];
  for (const config of configs) {
    const attempts = Array.from({ length: 12 }, (_, i): AttemptInput => {
      const problem = generateQuantOrStandardProblem(config, undefined, { seedIndex: i });
      const [userAnswer, rawInput] = answers[i % answers.length];
      return {
        seq: i + 1,
        op: problem.op,
        a: problem.a,
        b: problem.b,
        userAnswer,
        rawInput,
        status: userAnswer === null ? "skipped" : "wrong",
        mode: config.mode,
        reactionMs: 2100,
        processingMs: config.mode === "visual" ? null : 900,
        firstKeystrokeMs: null,
        backspaceCount: 0,
        promptText: problem.displayText,
        expectedDisplay: problem.answerDisplay ?? String(problem.answer),
        correctAnswerOverride: problem.answer,
        answerKind: problem.answerKind ?? "integer",
        patternTagOverride: problem.patternTag,
        trickSummaryOverride: (
          problem.trickOverride ?? analyzeProblemTrick(problem.op, problem.a, problem.b, problem.answer)
        ).summary,
        elapsedAtSec: i * 2.1,
        srKey: problem.srKey ?? `${problem.op}:${problem.a}:${problem.b}`,
      };
    });
    const payload: SaveSessionInput = {
      mode: config.mode,
      preset: config.targetedDrillId ? `targeted_${config.targetedDrillId}` : config.preset,
      format: config.format,
      submissionMode: config.submissionMode,
      durationLimitSec: config.durationSec,
      questionLimit: null,
      targetMs: config.targetMs,
      operations: config.operations,
      allowNegative: true,
      elapsedMs: 25_200,
      attempts,
      netScore: -1.5,
      scoringRule: config.examRule?.label ?? null,
      passTarget: config.examRule?.passTarget ?? null,
      passed: false,
      responseFormat: config.responseFormat ?? "numeric",
      minuteSplits: computeMinuteSplits(attempts, 25_200),
    };
    const { status, body } = await send(saveSession, payload);
    assert.equal(status, 201, `${payload.preset}: ${body.error}`);
    assert.equal(body.attempts.length, attempts.length);
    for (const [i, saved] of body.attempts.entries()) {
      const sent = attempts[i];
      assert.equal(saved.userAnswer, sent.userAnswer);
      assert.equal(saved.promptText, sent.promptText);
      assert.equal(saved.trickSummary, sent.trickSummaryOverride);
      assert.equal(saved.srKey, sent.srKey);
      assert.ok(sent.rawInput?.startsWith(saved.rawInput) && saved.rawInput.length <= 500);
    }
  }
  assertEverythingCanBeRestored("a real drill");
});

test("shortening what someone said never leaves half an emoji, which cannot be stored", async () => {
  const { body } = await send(saveSession, drill({ rawInput: `${"x".repeat(499)}😀 and more` }));
  assert.equal(body.attempts[0].rawInput, "x".repeat(499));
});

test("one wrong field refuses the whole drill, says which, and stores nothing", async () => {
  const wrong: Array<[string, unknown]> = [
    ["attempts[0].op", drill({ op: "pow" })],
    ["attempts[0].status", drill({ status: "maybe" })],
    ["attempts[0].mode", drill({ mode: "bogus" })],
    ["attempts[0].reactionMs", drill({ reactionMs: "fast" })],
    ["attempts[0].userAnswer", drill({ userAnswer: "1188" })],
    ["attempts[0].promptText", drill({ promptText: "x".repeat(501) })],
    ["attempts[1].a", { ...session, attempts: [attempt, { ...attempt, a: null }] }],
    ["mode", drill({}, { mode: "bogus" })],
    ["preset", drill({}, { preset: "x".repeat(2_000_000) })],
    ["operations[1]", drill({}, { operations: ["mul", "pow"] })],
    ["minuteSplits[0].meanMs", drill({}, { minuteSplits: [{ ...session.minuteSplits[0], meanMs: "1" }] })],
    ["durationLimitSec", drill({}, { durationLimitSec: { $gt: 0 } })],
    ["attempts", { ...session, attempts: [] }],
    ["attempts", { ...session, attempts: Array(10_001).fill(attempt) }],
  ];
  for (const [field, body] of wrong) {
    const answer = await send(saveSession, body);
    assert.equal(answer.status, 400, field);
    assert.ok(answer.body.error.startsWith(`${field} `), `${field}: ${answer.body.error}`);
    assert.ok(answer.body.error.length < 200);
  }
  assert.equal((await getStore().getSessions()).length, 0);
});

test("a drill sent with only its questions gets the usual settings", async () => {
  const { op, a, b, userAnswer, status, mode, reactionMs } = attempt;
  const { body } = await send(saveSession, {
    attempts: [{ op, a, b, userAnswer, status, mode, reactionMs }],
    operations: [],
  });
  assert.equal(body.session.mode, "visual");
  assert.equal(body.session.preset, "custom");
  assert.equal(body.session.targetMs, 3500);
  assert.deepEqual(body.session.operations, ["add", "sub", "mul", "div"]);
  assert.equal(body.attempts[0].seq, 1);
  assertEverythingCanBeRestored("a minimal drill");
});

test("no value in any field crashes a save or stores something a restore would refuse", async () => {
  const values = [
    "null", '""', '"abc"', '"__proto__"', "0", "-1", "1.5", "1e15", "1e308", "-1e308", "1e999", "true",
    "[]", "{}", "[null]", '{"a":1}', '{"__proto__":1}', '{"__x__":1,"":2}', '"+275760-09-13T00:00:00Z"',
    JSON.stringify("x".repeat(100_001)),
  ];
  const cases: Array<[string, Handler, string[], (field: string) => object]> = [
    ["session", saveSession, Object.keys(session), (field) => drill({}, { [field]: "@@" })],
    ["attempt", saveSession, Object.keys(attempt), (field) => drill({ [field]: "@@" })],
    ["game", saveGame, Object.keys(game), (field) => ({ ...game, [field]: "@@" })],
  ];
  for (const [name, handler, fields, build] of cases) {
    for (const field of fields) {
      for (const value of values) {
        const label = `${name}.${field} = ${value.slice(0, 40)}`;
        const body = JSON.stringify(build(field)).replace('"@@"', () => value);
        const { status } = await send(handler, body);
        assert.ok(status === 201 || status === 400, `${label}: ${status}`);
      }
      assertEverythingCanBeRestored(`${name}.${field}`);
      await getStore().resetTrainingData();
    }
  }
});

test("a body that is not a JSON object is refused by every route that takes one", async () => {
  const routes: Record<string, Handler> = {
    saveSession, saveGame, patchAttempt, askCoach, saveSettings, testAi, speak,
  };
  for (const [name, handler] of Object.entries(routes)) {
    for (const body of ["", "{", "null", "[]", "7", '"text"']) {
      const answer = await send(handler, body, "a-1");
      assert.equal(answer.status, 400, `${name} accepted ${body}`);
      assert.match(answer.body.error, /^The request body /);
    }
  }
});

test("a note is saved up to 5,000 characters, and a refused one leaves the old note", async () => {
  const id = (await send(saveSession, drill())).body.attempts[0].id;
  const longest = "n".repeat(5000);
  assert.equal((await send(patchAttempt, { note: longest, reviewed: true }, id)).body.attempt.note, longest);

  const tooLong = await send(patchAttempt, { note: `${longest}n` }, id);
  assert.equal(tooLong.status, 400);
  assert.equal(tooLong.body.error, "note must be at most 5,000 characters long.");
  assert.equal((await send(patchAttempt, { note: 7 }, id)).status, 400);
  assert.equal((await send(patchAttempt, { reviewed: "yes" }, id)).status, 400);
  assert.equal((await getStore().getAttemptById(id))?.note, longest);

  assert.equal((await send(patchAttempt, { note: null }, id)).body.attempt.note, null);
  assertEverythingCanBeRestored("a note");
});

test("an ID that cannot exist is refused before it reaches the database", async (t) => {
  for (const method of ["updateAttempt", "getSessionDetail"] as const) {
    t.mock.method(getStore(), method, () => assert.fail(`${method} was called`));
  }
  for (const id of ["a/b", "..", "__name__", "", "x".repeat(201)]) {
    assert.equal((await send(patchAttempt, { reviewed: true }, id)).status, 400, id);
    const response = await getSession(new NextRequest("http://localhost/api"), {
      params: Promise.resolve({ id }),
    });
    assert.equal(response.status, 400, id);
  }
});

test("a coach question is answered up to 4,000 characters, and a refused one is not kept", async () => {
  const wrong: Array<[object, RegExp]> = [
    [{ question: "q".repeat(4001) }, /^question must be at most 4,000 characters long\.$/],
    [{ question: "  " }, /^question /],
    [{ question: 123 }, /^question /],
    [{}, /^question /],
    [{ question: "Why?", focusAttemptId: "a/b" }, /^focusAttemptId /],
    [{ question: "Why?", focusAttemptId: {} }, /^focusAttemptId /],
  ];
  for (const [body, error] of wrong) {
    const answer = await send(askCoach, body);
    assert.equal(answer.status, 400);
    assert.match(answer.body.error, error);
  }
  assert.deepEqual(await getStore().getCoachMessages(), []);

  const longest = await send(askCoach, { question: ` ${"q".repeat(4000)} `, focusAttemptId: null });
  assert.equal(longest.status, 200);
  assert.equal(longest.body.userMessage.content, "q".repeat(4000));
  assertEverythingCanBeRestored("a coach message");
});

test("settings of the wrong kind are refused instead of silently ignored", async () => {
  const before = await getStore().getSettings();
  const wrong = {
    targetMs: null,
    speechRate: "fast",
    voiceName: "v".repeat(501),
    soundEnabled: "yes",
    cloudTtsEnabled: 1,
    showTimingBar: null,
    aiProvider: "openai",
    geminiPrimaryModel: 5,
    geminiLiteModel: "m".repeat(2_000_000),
    geminiApiKey: ["k"],
  };
  for (const [field, value] of Object.entries(wrong)) {
    const answer = await send(saveSettings, { speechRate: 1.5, [field]: value });
    assert.equal(answer.status, 400, field);
    assert.ok(answer.body.error.startsWith(`${field} `), answer.body.error);
  }
  assert.deepEqual(await getStore().getSettings(), before);

  const saved = await send(saveSettings, { targetMs: 99_999, voiceName: "", geminiApiKey: null });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.targetMs, 15_000);
});

test("a refused key is not repeated in the answer", async () => {
  const key = `AIza-secret-${"k".repeat(500)}`;
  const answer = await send(saveSettings, { geminiApiKey: key });
  assert.equal(answer.status, 400);
  assert.ok(!JSON.stringify(answer.body).includes("secret"));
  assert.equal((await send(testAi, { model: 5 })).status, 400);
  assert.equal((await send(testAi, { model: "m", apiKey: 5 })).status, 400);
});

test("a long spoken question is read to the end", async (t) => {
  const start =
    "True probability is 40 percent. A binary contract pays 200 dollars if true and trades at 60 cents. Expected value in dollars of buying one ";
  // Finding the speech in the cache keeps this test away from Google.
  t.mock.method(getStore(), "readMedia", async () => ({
    buffer: Buffer.from("mp3"),
    contentType: "audio/mpeg",
  }));
  assert.ok(start.length < 140);
  const one = await send(speak, { text: `${start}contract?`, rate: 1.25 });
  const two = await send(speak, { text: `${start}contracts today?`, rate: 1.25 });
  assert.equal(one.status, 200);
  assert.notEqual(one.body.mediaUrl, two.body.mediaUrl, "the ending made no difference");

  for (const body of [{ text: "t".repeat(501) }, { text: 5 }, { text: " " }, { text: "12", rate: "fast" }]) {
    assert.equal((await send(speak, body)).status, 400, JSON.stringify(body).slice(0, 40));
  }
});

test("a game result is saved without the figures it could not work out", async () => {
  const saved = await send(saveGame, { ...game, metrics: { evLeakedBb: 0.4, calcAccuracyPct: null } });
  assert.equal(saved.status, 201);
  assert.deepEqual(saved.body.session.metrics, { evLeakedBb: 0.4 });

  const wrong: Array<[string, unknown]> = [
    ["gameId", "chess"], ["unit", "eur"], ["rounds", 101], ["rounds", 1.5], ["netPnl", null], ["mode", " "],
    ["difficulty", 3], ["place", 5], ["accuracyPct", 100.1], ["avgSpeedSec", -1], ["createdAt", "yesterday"],
    ["metrics", "none"], ["metrics", { __x__: 1 }], ["metrics", { "": 1 }],
    ["metrics", Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`m${i}`, i]))],
  ];
  for (const [field, value] of wrong) {
    const answer = await send(saveGame, { ...game, [field]: value });
    assert.equal(answer.status, 400, `${field} = ${JSON.stringify(value).slice(0, 40)}`);
    assert.ok(answer.body.error.startsWith(`${field} `), answer.body.error);
  }
  assert.equal((await getStore().getGameSessions()).length, 1);
});
