import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GET } from "@/app/api/export/route";
import { POST } from "@/app/api/restore/route";
import { readBackup } from "@/lib/backupFormat";
import { getStore } from "@/lib/server/store";
import { restoreBackup } from "./restore";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "deskmath-restore-"));
process.env.LOCAL_DATA_DIR = dataDir;
delete process.env.STORAGE_BACKEND;
delete process.env.AUTH_REQUIRED;

// The real route answers; only the network between it and the client is left out.
const realFetch = globalThis.fetch;
let requests: Array<{ list?: string; records?: unknown[] }> = [];
let failAt = Infinity;
beforeEach(() => {
  requests = [];
  failAt = Infinity;
  globalThis.fetch = async (input, init) => {
    assert.equal(input, "/api/restore");
    requests.push(JSON.parse(String(init?.body)));
    if (requests.length === failAt) throw new TypeError("Failed to fetch");
    return POST(new Request(`http://localhost${String(input)}`, init));
  };
});
after(() => {
  globalThis.fetch = realFetch;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const exportText = async () => (await GET(new Request("http://localhost/api/export"))).text();
const listsIn = (text: string) => readBackup(text).lists;

async function practise(questions: number) {
  await getStore().saveSessionWithAttempts({
    mode: "visual",
    preset: "custom",
    format: "fixed",
    submissionMode: "enter",
    targetMs: 3500,
    operations: ["mul"],
    allowNegative: false,
    elapsedMs: 60_000,
    attempts: Array.from({ length: questions }, (_, i) => ({
      seq: i + 1,
      op: "mul" as const,
      a: 11 + (i % 89),
      b: 12 + Math.floor(i / 89),
      userAnswer: 1,
      status: "wrong" as const,
      mode: "visual" as const,
      reactionMs: 2000,
    })),
  });
}

test("a wiped app gets everything back, and restoring again adds nothing", async () => {
  await practise(450);
  await getStore().saveGameSession({
    gameId: "poker_ev",
    mode: "live",
    difficulty: "Medium",
    rounds: 5,
    netPnl: 12,
    unit: "bb",
  });
  await getStore().addCoachMessage({
    role: "user",
    content: 'Why is "56 × 23" slow?',
    provider: "builtin",
    focusAttemptId: null,
    recommendedDrill: null,
  });
  const text = await exportText();
  await getStore().resetTrainingData();

  const progress: number[] = [];
  const result = await restoreBackup(readBackup(text), (share) => progress.push(share));
  assert.deepEqual(listsIn(await exportText()), listsIn(text));
  assert.deepEqual(result, { added: 450 + 450 + 1 + 1 + 1, alreadyHere: 0 });
  assert.deepEqual(progress, [...progress].sort((a, b) => a - b));
  assert.equal(progress.at(-1), 1);
  // Sessions go last, so none shows up before its questions.
  assert.equal(requests.findLast((r) => r.list)?.list, "sessions");
  assert.ok(requests.every((r) => (r.records?.length ?? 0) <= 200));

  assert.deepEqual(await restoreBackup(readBackup(text), () => {}), { added: 0, alreadyHere: 903 });
  assert.deepEqual(listsIn(await exportText()), listsIn(text));
});

test("a restore that stops half-way can be finished by running it again", async () => {
  const text = await exportText();
  await getStore().resetTrainingData();
  failAt = 3;
  await assert.rejects(restoreBackup(readBackup(text), () => {}), /Failed to fetch/);
  assert.equal((await getStore().getSessions()).length, 0);
  failAt = Infinity;
  await restoreBackup(readBackup(text), () => {});
  assert.deepEqual(listsIn(await exportText()), listsIn(text));
});

test("large records are split into smaller requests", async () => {
  const [record] = listsIn(await exportText()).attempts;
  const attempts = Array.from({ length: 30 }, (_, i) => ({
    ...record,
    id: `large-${i}`,
    note: "x".repeat(90_000),
  }));
  const empty = readBackup('{"sessions":[],"attempts":[]}');
  await restoreBackup({ ...empty, lists: { ...empty.lists, attempts } }, () => {});
  assert.ok(requests.length >= 3, `${requests.length} requests`);
  assert.equal(requests.flatMap((r) => r.records ?? []).length, 30);
});

test("the route refuses anything it cannot check", async () => {
  const [record] = listsIn(await exportText()).attempts;
  const before = await exportText();
  const bodies: Record<string, unknown> = {
    "no body": undefined,
    "unknown list": { list: "settings", records: [record] },
    "inherited name": { list: "constructor", records: [record] },
    "no records": { list: "attempts", records: [] },
    "not a list": { list: "attempts", records: record },
    "too many": { list: "attempts", records: Array(401).fill(record) },
    "one bad record": { list: "attempts", records: [record, { ...record, op: "pow" }] },
  };
  for (const [name, body] of Object.entries(bodies)) {
    const response = await POST(
      new Request("http://localhost/api/restore", { method: "POST", body: JSON.stringify(body) }),
    );
    assert.equal(response.status, 400, name);
    assert.equal(typeof (await response.json()).error, "string", name);
  }
  assert.deepEqual(listsIn(await exportText()), listsIn(before));
});
