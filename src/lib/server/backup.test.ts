import { after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GET } from "@/app/api/export/route";
import { backupJson } from "./backup";
import { getStore, type BackupSource } from "./store";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "deskmath-backup-"));
after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
// The route's store is created on first use, so this is in time.
process.env.LOCAL_DATA_DIR = dataDir;
delete process.env.STORAGE_BACKEND;
delete process.env.AUTH_REQUIRED;

const exportBackup = () => GET(new Request("http://localhost/api/export"));

async function* pagesOf<T>(...pages: T[][]) {
  yield* pages;
}

/** An empty backup, except for the lists given. */
async function sourceWith(lists: Partial<BackupSource["lists"]>): Promise<BackupSource> {
  const source = await getStore().exportAllData();
  return { ...source, lists: { ...source.lists, ...lists } };
}

async function textOf(source: BackupSource): Promise<string> {
  let text = "";
  for await (const chunk of backupJson(source)) text += chunk;
  return text;
}

function addGame(netPnl: number) {
  return getStore().saveGameSession({
    gameId: "poker_ev",
    mode: "live",
    difficulty: "Medium",
    rounds: 5,
    netPnl,
    unit: "bb",
  });
}

test("a new, empty app exports a valid backup with every list", async () => {
  const backup = JSON.parse(await textOf(await sourceWith({})));
  assert.equal(backup.version, 1);
  assert.deepEqual(
    [backup.sessions, backup.attempts, backup.spacedCards, backup.coachMessages, backup.gameSessions],
    [[], [], [], [], []],
  );
  assert.equal(backup.settings.targetMs, 3500);
});

test("pages are joined into one list, including empty ones", async () => {
  const [a, b, c] = [await addGame(1), await addGame(2), await addGame(3)];
  const source = await sourceWith({ gameSessions: pagesOf([], [a, b], [], [c], []) });
  assert.deepEqual(JSON.parse(await textOf(source)).gameSessions, [a, b, c]);
});

test("GET /api/export downloads the backup without the Gemini key", async () => {
  await getStore().updateSettings({ geminiApiKey: "placeholder-key-12345" });
  await getStore().addCoachMessage({
    role: "user",
    content: 'Why is "56 × 23" slow?\nHelp',
    provider: "builtin",
    focusAttemptId: null,
    recommendedDrill: null,
  });

  const response = await exportBackup();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type") ?? "", /application\/json/);
  assert.match(response.headers.get("Content-Disposition") ?? "", /filename="deskmath-export\.json"/);
  const text = await response.text();
  assert.doesNotMatch(text, /placeholder-key-12345/);
  assert.equal(JSON.parse(text).coachMessages[0].content, 'Why is "56 × 23" slow?\nHelp');
});

function captureLog(t: TestContext): string[] {
  const lines: string[] = [];
  t.mock.method(console, "error", (line: string) => void lines.push(line));
  return lines;
}

test("a backup that breaks off part-way fails instead of looking complete", async (t) => {
  const lines = captureLog(t);
  const game = await addGame(4);
  const source = await sourceWith({
    gameSessions: (async function* () {
      yield [game];
      throw new Error("14 UNAVAILABLE");
    })(),
  });
  t.mock.method(getStore(), "exportAllData", async () => source);

  const response = await exportBackup();
  await assert.rejects(response.text(), /14 UNAVAILABLE/);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /14 UNAVAILABLE/);
});

test("closing the download stops reading the database", async (t) => {
  let pagesRead = 0;
  let closed = false;
  const game = await addGame(5);
  const source = await sourceWith({
    sessions: pagesOf(),
    attempts: pagesOf(),
    spacedCards: pagesOf(),
    coachMessages: pagesOf(),
    gameSessions: (async function* () {
      try {
        for (;;) {
          pagesRead += 1;
          yield [game];
        }
      } finally {
        closed = true;
      }
    })(),
  });
  t.mock.method(getStore(), "exportAllData", async () => source);

  const reader = (await exportBackup()).body!.getReader();
  while (pagesRead < 3) await reader.read();
  await reader.cancel();
  assert.equal(closed, true);
  assert.ok(pagesRead < 10, `read ${pagesRead} pages`);
});
