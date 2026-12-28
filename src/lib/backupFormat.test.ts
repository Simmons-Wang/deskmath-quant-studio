import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanRecord, readBackup } from "./backupFormat";

const attempt = {
  id: "3f2b8c1e-5d47-4a90-9c61-0b7de2f4a835-00001",
  sessionId: "3f2b8c1e-5d47-4a90-9c61-0b7de2f4a835",
  createdAt: "2026-01-05T09:00:00.000Z",
  seq: 1,
  op: "mul",
  a: 56,
  b: 23,
  correctAnswer: 1288,
  userAnswer: null,
  rawInput: null,
  status: "skipped",
  mode: "visual",
  reactionMs: 2100,
  processingMs: null,
  isSlow: false,
  errorCategory: "skipped",
  patternTag: "mul_2x2",
  trickSummary: "56 × 23 = 1288",
  reviewed: false,
  note: null,
};
const message = {
  id: "m-1",
  createdAt: "2026-01-05T09:00:00.000Z",
  role: "assistant",
  content: "Split 23 into 20 + 3.",
  focusAttemptId: null,
  provider: "builtin",
  recommendedDrill: { label: "Drill", preset: "custom", operations: ["mul"], targetMs: 3000 },
};
const file = (data: object) => JSON.stringify({ version: 1, sessions: [], attempts: [], ...data });

test("a good record is kept as it is", () => {
  assert.deepEqual(cleanRecord("attempts", attempt), attempt);
  assert.deepEqual(cleanRecord("coachMessages", message), message);
});

test("fields the app does not know are dropped, at any depth", () => {
  const extra = { ...message, admin: true, recommendedDrill: { ...message.recommendedDrill, x: 1 } };
  assert.deepEqual(cleanRecord("coachMessages", extra), message);
});

test("records the app could not use are refused", () => {
  const bad: Record<string, unknown> = {
    id: "../settings",
    createdAt: "yesterday",
    op: "pow",
    a: "56",
    correctAnswer: null,
    status: "maybe",
    mode: "garbage",
    errorCategory: "constructor",
    note: { nested: true },
    reviewed: "yes",
    patternTag: undefined,
  };
  for (const [field, value] of Object.entries(bad)) {
    assert.equal(cleanRecord("attempts", { ...attempt, [field]: value }), null, field);
  }
  for (const value of [null, "text", 7, [attempt]]) assert.equal(cleanRecord("attempts", value), null);
  assert.equal(cleanRecord("attempts", { ...attempt, id: "__reserved__" }), null);
});

test("a backup is read, and records it cannot use are counted", () => {
  const backup = readBackup(
    file({
      exportedAt: "2026-01-06T00:00:00.000Z",
      attempts: [attempt, { ...attempt, id: "a-2", op: "pow" }],
      coachMessages: [message],
      settings: { targetMs: 5000, soundEnabled: "loud", geminiPrimaryModel: "x", maskedApiKey: "y" },
    }),
  );
  assert.deepEqual(backup.lists.attempts, [attempt]);
  assert.deepEqual(backup.lists.coachMessages, [message]);
  assert.deepEqual(backup.lists.spacedCards, []);
  assert.equal(backup.unreadable, 1);
  assert.equal(backup.exportedAt, "2026-01-06T00:00:00.000Z");
  assert.deepEqual(backup.preferences, { targetMs: 5000 });
});

test("an export from before backups had a version is still read", () => {
  const old = { exportedAt: "2026-01-06T00:00:00.000Z", sessions: [], attempts: [attempt], gameSessions: [] };
  assert.deepEqual(readBackup(JSON.stringify(old)).lists.attempts, [attempt]);
});

test("files that are not a usable backup say why", () => {
  assert.throws(() => readBackup(file({ attempts: [attempt] }).slice(0, -20)), /cut short/);
  for (const text of ["[]", "null", "{}", '{"sessions":[]}', '{"sessions":{},"attempts":[]}']) {
    assert.throws(() => readBackup(text), /not a DeskMath backup/, text);
  }
  for (const version of [2, "1", null]) {
    assert.throws(() => readBackup(file({ version })), /newer version/, String(version));
  }
});
