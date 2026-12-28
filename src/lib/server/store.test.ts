import { describe, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DEFAULT_GEMINI_LITE_MODEL, DEFAULT_GEMINI_PRIMARY_MODEL } from "../aiModels";
import { RESTORE_ORDER } from "../backupFormat";
import type { GameSessionRecord, SaveGameSessionInput } from "../games/types";
import type {
  AttemptInput,
  AttemptRecord,
  CoachMessageRecord,
  OverviewStats,
  SaveSessionInput,
  SessionRecord,
  SpacedCard,
} from "../math";
import { backupJson } from "./backup";
import { FakeFirestore } from "./fakeFirestore";
import { GcpFirestoreStore, LocalJsonStore, type DeskMathStore } from "./store";

const START = Date.parse("2026-01-05T09:00:00.000Z");
const MINUTE = 60_000;
const SESSION_ID = "3f2b8c1e-5d47-4a90-9c61-0b7de2f4a835";
const OTHER_SESSION_ID = "a1d0c7b2-6e35-4f18-8b94-52c3e9f0d617";
const FIRESTORE_ROOT = "deskmath/v1";

for (const name of [
  "FIRESTORE_NAMESPACE",
  "GCP_TTS_ENABLED",
  "GEMINI_API_KEY",
  "GEMINI_LITE_MODEL",
  "GEMINI_PRIMARY_MODEL",
  "STORAGE_BACKEND",
]) {
  delete process.env[name];
}

interface Harness {
  store: DeskMathStore;
  /** Every card in storage, including those getSpacedDeck() leaves out. */
  storedCards(): Promise<SpacedCard[]>;
  /** Settings exactly as they are stored. */
  storedSettings(): Promise<Record<string, unknown>>;
  /** Puts settings in storage exactly as given, as an earlier version would have. */
  seedSettings(settings: Record<string, unknown>): Promise<void>;
}

async function tempDir(t: TestContext): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "deskmath-store-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

async function openLocal(t: TestContext): Promise<Harness> {
  const dir = await tempDir(t);
  const file = path.join(dir, "store.json");
  return {
    store: new LocalJsonStore(dir),
    storedCards: async () => JSON.parse(await fs.readFile(file, "utf8")).spacedCards,
    storedSettings: async () => JSON.parse(await fs.readFile(file, "utf8")).settings,
    seedSettings: (settings) => fs.writeFile(file, JSON.stringify({ settings })),
  };
}

function openGcp() {
  const db = new FakeFirestore();
  return {
    db,
    store: new GcpFirestoreStore(db.asClient()),
    storedCards: async () =>
      [...db.docs(`${FIRESTORE_ROOT}/spacedCards`).values()] as unknown as SpacedCard[],
    storedSettings: async () => ({ ...db.docs(`${FIRESTORE_ROOT}/meta`).get("settings") }),
    seedSettings: async (settings: Record<string, unknown>) => {
      db.docs(`${FIRESTORE_ROOT}/meta`).set("settings", settings);
    },
  };
}

const BACKENDS: Record<string, (t: TestContext) => Promise<Harness>> = {
  LocalJsonStore: openLocal,
  GcpFirestoreStore: async () => openGcp(),
};

function setEnv(t: TestContext, name: string, value: string) {
  t.after(() => {
    delete process.env[name];
  });
  process.env[name] = value;
}

/** The backup as someone who downloads it would read it. */
async function readBackup(store: DeskMathStore) {
  let text = "";
  for await (const chunk of backupJson(await store.exportAllData())) text += chunk;
  return JSON.parse(text) as {
    exportedAt: string;
    settings: unknown;
    overview: OverviewStats;
    sessions: SessionRecord[];
    attempts: AttemptRecord[];
    spacedCards: SpacedCard[];
    coachMessages: CoachMessageRecord[];
    gameSessions: GameSessionRecord[];
  };
}

const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);

/** Each number stands for a different two-digit multiplication. */
const problem = (n: number) => ({ a: 11 + (n % 89), b: 12 + Math.floor(n / 89) });
const cardKey = (n: number) => `mul:${problem(n).a}:${problem(n).b}`;

function drill(
  problems: number[],
  status: "correct" | "wrong",
  clientSessionId?: string,
): SaveSessionInput {
  return {
    clientSessionId,
    mode: "visual",
    preset: "custom",
    format: "fixed",
    submissionMode: "enter",
    targetMs: 3500,
    operations: ["mul"],
    allowNegative: false,
    elapsedMs: MINUTE,
    attempts: problems.map((n, i) => {
      const { a, b } = problem(n);
      return {
        seq: i + 1,
        op: "mul",
        a,
        b,
        userAnswer: status === "correct" ? a * b : a * b + 10,
        status,
        mode: "visual",
        reactionMs: 2500,
      };
    }),
  };
}

/** A session of 12 x 13 = 156, answered in 2 seconds, except for what each question changes. */
function sessionOf(
  questions: Array<Partial<AttemptInput>>,
  overrides: Partial<SaveSessionInput> = {},
): SaveSessionInput {
  return {
    ...drill([], "correct"),
    ...overrides,
    attempts: questions.map((question, i) => ({
      seq: i + 1,
      op: "mul",
      a: 12,
      b: 13,
      userAnswer: 156,
      status: "correct",
      mode: "visual",
      reactionMs: 2000,
      ...question,
    })),
  };
}

const OUTCOMES = {
  fast: {},
  slow: { reactionMs: 5000 },
  wrong: { userAnswer: 1, status: "wrong" },
  skipped: { userAnswer: null, status: "skipped" },
  timeout: { userAnswer: null, status: "timeout" },
} satisfies Record<string, Partial<AttemptInput>>;

const prompts = (attempts: AttemptRecord[]) => attempts.map((a) => a.promptText);

const pokerGame: SaveGameSessionInput = {
  gameId: "poker_ev",
  mode: "live",
  difficulty: "Medium",
  rounds: 5,
  netPnl: 10,
  unit: "bb",
};

for (const [backend, open] of Object.entries(BACKENDS)) {
  describe(`${backend}: spaced-repetition deck`, () => {
    test("keeps every card and shows the 250 with the earliest due date", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store, storedCards } = await open(t);
      for (const session of range(0, 8)) {
        t.mock.timers.setTime(START + session * MINUTE);
        await store.saveSessionWithAttempts(drill(range(session * 50, 50), "wrong"));
      }

      assert.equal((await storedCards()).length, 400);
      const deck = await store.getSpacedDeck();
      assert.deepEqual(deck.map((c) => c.key).sort(), range(0, 250).map(cardKey).sort());
      const dueDates = deck.map((c) => c.dueAt);
      assert.deepEqual(dueDates, [...dueDates].sort());
    });

    test("builds every answer on the stored card, however large the deck", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store, storedCards } = await open(t);
      const problems = range(0, 400);

      await store.saveSessionWithAttempts(drill(problems, "wrong"));
      t.mock.timers.setTime(START + MINUTE);
      await store.saveSessionWithAttempts(drill(problems, "wrong"));
      const missedTwice = await storedCards();
      assert.equal(missedTwice.length, 400);
      assert.deepEqual([...new Set(missedTwice.map((c) => c.lapses))], [2]);
      assert.deepEqual([...new Set(missedTwice.map((c) => c.easeFactor))], [2.1]);

      await store.saveSessionWithAttempts(drill(problems, "correct"));
      const solved = await storedCards();
      assert.deepEqual([...new Set(solved.map((c) => c.lapses))], [2]);
      assert.deepEqual(
        [...new Set(solved.map((c) => c.dueAt))],
        [new Date(START + MINUTE + 24 * 60 * MINUTE).toISOString()],
      );
    });

    test("reports true totals in the overview and the export", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store } = await open(t);
      await store.saveSessionWithAttempts(drill(range(0, 300), "wrong"));
      await store.saveSessionWithAttempts(drill(range(0, 40), "correct"));

      const overview = await store.getOverviewStats();
      assert.equal(overview.spacedTotalCount, 300);
      assert.equal(overview.dueReviewCount, 260);
      assert.equal(overview.spacedLearningCount, 300);
      assert.equal(overview.spacedMasteredCount, 0);
      const backup = await readBackup(store);
      assert.deepEqual(backup.overview, overview);
      assert.equal(backup.spacedCards.length, 300, "not only the 250 the app shows");
    });

    test("counts learning and mastered cards beyond the 250 it shows", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store } = await open(t);
      await store.saveSessionWithAttempts(drill(range(0, 300), "wrong"));
      // Three quick correct answers take a card from box 1 to box 4.
      for (let i = 0; i < 3; i += 1) {
        await store.saveSessionWithAttempts(drill(range(0, 20), "correct"));
      }
      const overview = await store.getOverviewStats();
      assert.equal(overview.spacedLearningCount, 280);
      assert.equal(overview.spacedMasteredCount, 20);
    });

    test("counts a problem missed twice in one session as two lapses on one card", async (t) => {
      const { store, storedCards } = await open(t);
      await store.saveSessionWithAttempts(drill([7, 8, 7], "wrong"));
      const lapses = (await storedCards()).map((c) => [c.key, c.lapses]).sort();
      assert.deepEqual(lapses, [[cardKey(7), 2], [cardKey(8), 1]].sort());
    });

    test("counts both lapses when two sessions that miss the same problem are saved together", async (t) => {
      const { store, storedCards } = await open(t);
      await Promise.all([
        store.saveSessionWithAttempts(drill([7], "wrong")),
        store.saveSessionWithAttempts(drill([7], "wrong")),
      ]);
      assert.deepEqual((await storedCards()).map((c) => c.lapses), [2]);
    });
  });

  describe(`${backend}: saving a session`, () => {
    // 950 attempts are more than fit in one batch of 400.
    for (const size of [10, 950]) {
      test(`stores a re-sent ${size}-question session once and leaves it as it is`, async (t) => {
        t.mock.timers.enable({ apis: ["Date"], now: START });
        const { store, storedCards } = await open(t);
        const input = drill(range(0, size), "wrong", SESSION_ID);
        const first = await store.saveSessionWithAttempts(input);
        assert.equal(first.session.id, SESSION_ID);
        const reviewed = await store.updateAttempt(first.attempts[3].id, {
          reviewed: true,
          note: "carry the 1",
        });
        const cards = await storedCards();

        t.mock.timers.setTime(START + MINUTE);
        const second = await store.saveSessionWithAttempts(input);

        assert.deepEqual(second.session, first.session);
        assert.deepEqual(second.attempts, first.attempts.with(3, reviewed!));
        assert.deepEqual(await store.getSessionDetail(SESSION_ID), second);
        assert.equal((await store.getSessions()).length, 1);
        assert.deepEqual(await storedCards(), cards);
      });

      test(`stores a ${size}-question session once when it is sent twice at the same moment`, async (t) => {
        const { store, storedCards } = await open(t);
        const input = drill(range(0, size), "wrong", SESSION_ID);
        const [one, two] = await Promise.all([
          store.saveSessionWithAttempts(input),
          store.saveSessionWithAttempts(input),
        ]);

        assert.deepEqual(two.session, one.session);
        assert.equal((await store.getSessions()).length, 1);
        assert.equal((await store.getSessionDetail(SESSION_ID))?.attempts.length, size);
        assert.equal((await store.getOverviewStats()).totalAttempts, size);
        const lapses = (await storedCards()).map((c) => c.lapses);
        assert.deepEqual(lapses, range(0, size).map(() => 1));
      });
    }

    test("lists a long session's latest questions first", async (t) => {
      const { store } = await open(t);
      await store.saveSessionWithAttempts(drill(range(0, 1200), "wrong"));
      const latest = await store.getAttempts({ issueFilter: "all", limit: 500 });
      assert.deepEqual(latest.map((a) => a.seq), range(701, 500).reverse());
    });

    test("gives sessions without a clientSessionId their own IDs", async (t) => {
      const { store } = await open(t);
      const one = await store.saveSessionWithAttempts(drill([1, 2], "wrong"));
      const two = await store.saveSessionWithAttempts(drill([1, 2], "wrong"));
      assert.notEqual(one.session.id, two.session.id);
      assert.equal((await store.getSessions()).length, 2);
      assert.equal((await store.getOverviewStats()).totalAttempts, 4);
    });
  });

  describe(`${backend}: reset`, () => {
    test("removes all training data and keeps settings", async (t) => {
      const { store, storedCards } = await open(t);
      await store.updateSettings({ targetMs: 5000, geminiPrimaryModel: "model-picked" });
      await store.saveSessionWithAttempts(drill(range(0, 950), "wrong"));
      await store.addCoachMessage({
        role: "user",
        content: "Why did I miss 11 x 12?",
        provider: "builtin",
        focusAttemptId: null,
        recommendedDrill: null,
      });
      await store.saveGameSession(pokerGame);

      await store.resetTrainingData();

      const overview = await store.getOverviewStats();
      assert.equal(overview.totalSessions, 0);
      assert.equal(overview.totalAttempts, 0);
      assert.deepEqual(await storedCards(), []);
      assert.deepEqual(await store.getCoachMessages(), []);
      assert.deepEqual(await store.getGameSessions(), []);
      const settings = await store.getSettings();
      assert.equal(settings.targetMs, 5000);
      assert.equal(settings.geminiPrimaryModel, "model-picked");
    });
  });

  describe(`${backend}: restoring a backup`, () => {
    test("adds missing records and leaves existing ones alone", async (t) => {
      const { store } = await open(t);
      const { attempts } = await store.saveSessionWithAttempts(drill([1, 2], "wrong", SESSION_ID));
      await store.updateAttempt(attempts[0].id, { reviewed: true, note: "carry the 1" });
      const missing = { ...attempts[1], id: "from-backup", sessionId: OTHER_SESSION_ID };

      assert.equal(await store.restoreRecords("attempts", [attempts[0], missing, missing]), 1);
      assert.equal((await store.getAttemptById(attempts[0].id))?.note, "carry the 1");
      assert.deepEqual(await store.getAttemptById("from-backup"), missing);
      assert.equal(await store.restoreRecords("attempts", []), 0);
    });

    test("keeps whichever copy of a review card was answered last", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store, storedCards } = await open(t);
      await store.saveSessionWithAttempts(drill([1, 2], "wrong"));
      const [one, two] = (await storedCards()).sort((a, b) => a.key.localeCompare(b.key));
      const older = { ...one, lapses: 9, lastReviewedAt: new Date(START - MINUTE).toISOString() };
      const newer = { ...two, lapses: 9, lastReviewedAt: new Date(START + MINUTE).toISOString() };
      const missing = { ...one, key: "mul:98:97", a: 98, b: 97 };

      assert.equal(await store.restoreRecords("spacedCards", [older, newer, missing]), 2);
      const lapses = (await storedCards()).map((c) => [c.key, c.lapses]).sort();
      assert.deepEqual(lapses, [[one.key, 1], [two.key, 9], [missing.key, 1]].sort());
      // The next answer builds on the restored card.
      await store.saveSessionWithAttempts(drill([1, 2], "wrong"));
      const after = (await storedCards()).find((c) => c.key === two.key);
      assert.equal(after?.lapses, 10);
    });

    test("fills in preferences nobody has set here, and no others", async (t) => {
      const { store, storedSettings } = await open(t);
      await store.updateSettings({ targetMs: 4000 });
      await store.restorePreferences({ targetMs: 9000, speechRate: 1.6, soundEnabled: true });
      const settings = await store.getSettings();
      assert.equal(settings.targetMs, 4000);
      assert.equal(settings.speechRate, 1.6);
      // Equal to the default, so there is nothing to remember.
      assert.equal("soundEnabled" in (await storedSettings()), false);
    });
  });

  describe(`${backend}: clearing the coach chat`, () => {
    test("removes every message and nothing else", async (t) => {
      const { store } = await open(t);
      await store.saveSessionWithAttempts(drill([1], "wrong"));
      for (const content of ["one", "two"]) {
        await store.addCoachMessage({
          role: "user",
          content,
          provider: "builtin",
          focusAttemptId: null,
          recommendedDrill: null,
        });
      }
      await store.clearCoachMessages();
      assert.deepEqual(await store.getCoachMessages(), []);
      assert.equal((await store.getSessions()).length, 1);
    });
  });

  describe(`${backend}: sessions and attempts`, () => {
    test("lists the newest sessions first, 30 unless asked for another number", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store } = await open(t);
      const saved: string[] = [];
      for (const n of range(0, 32)) {
        t.mock.timers.setTime(START + n * MINUTE);
        saved.unshift((await store.saveSessionWithAttempts(drill([n], "wrong"))).session.id);
      }
      const ids = async (limit?: number) => (await store.getSessions(limit)).map((s) => s.id);
      assert.deepEqual(await ids(), saved.slice(0, 30));
      assert.deepEqual(await ids(3), saved.slice(0, 3));
      assert.deepEqual(await ids(200), saved);
    });

    test("finds sessions and attempts by ID, and gives null for unknown ones", async (t) => {
      const { store } = await open(t);
      const one = await store.saveSessionWithAttempts(drill(range(0, 12), "wrong", SESSION_ID));
      await store.saveSessionWithAttempts(drill(range(0, 12), "wrong", OTHER_SESSION_ID));

      const detail = await store.getSessionDetail(SESSION_ID);
      assert.deepEqual(detail?.attempts.map((a) => a.seq), range(1, 12));
      assert.deepEqual([...new Set(detail?.attempts.map((a) => a.sessionId))], [SESSION_ID]);
      assert.deepEqual(await store.getAttemptById(one.attempts[4].id), one.attempts[4]);

      assert.equal(await store.getSessionDetail("unknown"), null);
      assert.equal(await store.getAttemptById("unknown"), null);
      assert.equal(await store.updateAttempt("unknown", { reviewed: true }), null);
      assert.equal(await store.getAttemptById("unknown"), null);
    });

    test("changes only the review fields that are sent", async (t) => {
      const { store } = await open(t);
      const { attempts } = await store.saveSessionWithAttempts(drill([1, 2], "wrong"));
      const [first, second] = attempts;
      const steps = [
        [{ note: "carry the 1" }, { reviewed: false, note: "carry the 1" }],
        [{ reviewed: true }, { reviewed: true, note: "carry the 1" }],
        [{}, { reviewed: true, note: "carry the 1" }],
        [{ note: null }, { reviewed: true, note: null }],
        [{ reviewed: false }, { reviewed: false, note: null }],
      ];
      for (const [patch, expected] of steps) {
        assert.deepEqual(await store.updateAttempt(first.id, patch), { ...first, ...expected });
        assert.deepEqual(await store.getAttemptById(first.id), { ...first, ...expected });
      }
      assert.deepEqual(await store.getAttemptById(second.id), second);
    });

    test("keeps both changes when a note and a review mark are saved together", async (t) => {
      const { store } = await open(t);
      const { attempts } = await store.saveSessionWithAttempts(drill([1], "wrong"));
      await Promise.all([
        store.updateAttempt(attempts[0].id, { note: "carry the 1" }),
        store.updateAttempt(attempts[0].id, { reviewed: true }),
      ]);
      const stored = await store.getAttemptById(attempts[0].id);
      assert.deepEqual([stored?.note, stored?.reviewed], ["carry the 1", true]);
    });
  });

  describe(`${backend}: attempt filters`, () => {
    test("combine freely, newest question first", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store } = await open(t);
      const PROBLEMS = {
        add: { op: "add", a: 40, b: 8, userAnswer: 48 },
        div: { op: "div", a: 84, b: 7, userAnswer: 12 },
      } satisfies Record<string, Partial<AttemptInput>>;
      const MODES = { visual: "visual", keys: "voice_keys", handsfree: "voice_handsfree" } as const;
      const newestFirst: string[] = [];
      for (const [name, id] of [["old", SESSION_ID], ["new", OTHER_SESSION_ID]]) {
        const questions = Object.entries(MODES).flatMap(([modeName, mode]) =>
          Object.entries(PROBLEMS).flatMap(([op, problemFields]) =>
            Object.entries(OUTCOMES).map(([outcome, outcomeFields]) => ({
              ...problemFields,
              ...outcomeFields,
              mode,
              promptText: `${name} ${modeName} ${op} ${outcome}`,
            })),
          ),
        );
        await store.saveSessionWithAttempts(sessionOf(questions, { clientSessionId: id }));
        newestFirst.unshift(...questions.map((q) => q.promptText).reverse());
        t.mock.timers.tick(MINUTE);
      }

      // Which of the names above each filter value must let through.
      const issueFilters = {
        all: /./,
        issues: /slow|wrong|skipped|timeout/,
        wrong: /wrong/,
        skipped_timeout: /skipped|timeout/,
        slow: /slow/,
      };
      const ops = { all: /./, add: / add /, div: / div /, mul: /^$/ };
      const modes = { all: /./, visual: /visual/, voice: /keys|handsfree/ };
      const sessions = { "": /./, [SESSION_ID]: /^old/, [OTHER_SESSION_ID]: /^new/, unknown: /^$/ };
      const keysOf = <T extends object>(value: T) => Object.keys(value) as Array<keyof T>;

      assert.deepEqual(prompts(await store.getAttempts({})), newestFirst);
      for (const issueFilter of keysOf(issueFilters)) {
        for (const op of keysOf(ops)) {
          for (const mode of keysOf(modes)) {
            for (const sessionId of keysOf(sessions)) {
              const filters = { issueFilter, op, mode, sessionId };
              const patterns = [
                issueFilters[issueFilter],
                ops[op],
                modes[mode],
                sessions[sessionId],
              ];
              assert.deepEqual(
                prompts(await store.getAttempts(filters)),
                newestFirst.filter((name) => patterns.every((p) => p.test(name))),
                JSON.stringify(filters),
              );
            }
          }
        }
      }
    });

    test("apply before the limit, which is 150 by default and from 1 to 500", async (t) => {
      const { store } = await open(t);
      const input = drill(range(0, 600), "correct");
      for (const question of input.attempts.slice(0, 5)) question.reactionMs = 5000;
      await store.saveSessionWithAttempts(input);
      const seqs = async (filters: Parameters<DeskMathStore["getAttempts"]>[0]) =>
        (await store.getAttempts(filters)).map((a) => a.seq);
      assert.deepEqual(await seqs({ issueFilter: "slow", limit: 3 }), [5, 4, 3]);
      assert.deepEqual(await seqs({}), range(451, 150).reverse());
      assert.deepEqual(await seqs({ limit: 0 }), [600]);
      assert.deepEqual(await seqs({ limit: 9999 }), range(101, 500).reverse());
    });

    test("find an old session however many questions came after it", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store } = await open(t);
      const old = await store.saveSessionWithAttempts(
        sessionOf(Object.values(OUTCOMES), { clientSessionId: SESSION_ID }),
      );
      t.mock.timers.tick(MINUTE);
      await store.saveSessionWithAttempts(drill(range(0, 700), "wrong"));

      const all = await store.getAttempts({ issueFilter: "all", sessionId: SESSION_ID });
      assert.deepEqual(all, old.attempts.toReversed());
      const issues = await store.getAttempts({ issueFilter: "issues", sessionId: SESSION_ID });
      assert.deepEqual(issues.map((a) => a.status), ["timeout", "skipped", "wrong", "correct"]);
    });

    test("find every question of a long session", async (t) => {
      const { store } = await open(t);
      await store.saveSessionWithAttempts(drill(range(0, 450), "wrong", SESSION_ID));
      const all = await store.getAttempts({ issueFilter: "all", sessionId: SESSION_ID, limit: 500 });
      assert.equal(all.length, 450);
    });
  });

  describe(`${backend}: overview and weakness profile`, () => {
    test("start with a baseline when nothing is stored", async (t) => {
      const { store } = await open(t);
      const overview = await store.getOverviewStats();
      assert.deepEqual(
        [overview.totalSessions, overview.totalAttempts, overview.bestPpm, overview.recentSessions],
        [0, 0, 0, []],
      );
      const profile = await store.getWeaknessProfile();
      assert.equal(profile.headline, "Baseline Calibration Ready");
      assert.deepEqual(profile.weights, { add: 1, sub: 1, mul: 1.4, div: 1.3 });
    });

    test("add up every outcome, operation and mode", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store } = await open(t);
      await store.updateSettings({ targetMs: 4000, speechRate: 1.5 });
      const visual = await store.saveSessionWithAttempts(sessionOf(Object.values(OUTCOMES)));
      t.mock.timers.tick(MINUTE);
      const voice = await store.saveSessionWithAttempts(
        sessionOf(
          range(0, 5).map(() => ({
            op: "add",
            a: 40,
            b: 8,
            userAnswer: 48,
            mode: "voice_keys",
            reactionMs: 1000,
            processingMs: 600,
          })),
        ),
      );
      await store.updateAttempt(visual.attempts[1].id, { reviewed: true });

      const overview = await store.getOverviewStats();
      assert.deepEqual(overview.recentSessions, [voice.session, visual.session]);
      assert.equal(overview.totalSessions, 2);
      assert.equal(overview.totalAttempts, 10);
      assert.equal(overview.overallAccuracyPct, 70);
      assert.equal(overview.overallMeanMs, 1800);
      assert.equal(overview.bestPpm, 5);
      assert.equal(overview.unreviewedIssuesCount, 3);
      assert.deepEqual(
        overview.opStats.map((s) => [s.op, s.total, s.correct, s.wrong, s.skippedOrTimeout, s.slowCorrect]),
        [
          ["add", 5, 5, 0, 0, 0],
          ["sub", 0, 0, 0, 0, 0],
          ["mul", 5, 2, 1, 2, 1],
          ["div", 0, 0, 0, 0, 0],
        ],
      );
      assert.deepEqual(overview.modeStats, [
        { bucket: "visual", total: 5, correct: 2, accuracyPct: 40, meanMs: 2600, meanProcessingMs: null },
        { bucket: "voice", total: 5, correct: 5, accuracyPct: 100, meanMs: 1000, meanProcessingMs: 600 },
      ]);
      assert.deepEqual(
        overview.weakPatterns.map((p) => [p.patternTag, p.total, p.issueCount]),
        [["2d×2d", 5, 4], ["2d+1d_clean", 5, 0]],
      );

      const profile = await store.getWeaknessProfile();
      assert.equal(profile.priorityOps[0], "mul");
      assert.ok(profile.weights.mul > profile.weights.add);
      assert.equal(profile.recommendedConfig.targetMs, 4000);
      assert.equal(profile.recommendedConfig.speechRate, 1.5);
    });

    test("list equally frequent errors in the same order, latest question first", async (t) => {
      const { store } = await open(t);
      const { wrong, slow, skipped, timeout } = OUTCOMES;
      await store.saveSessionWithAttempts(sessionOf([wrong, slow, skipped, timeout]));
      const { errorBreakdown } = await store.getOverviewStats();
      assert.deepEqual(
        errorBreakdown.map((e) => e.category),
        ["timeout", "skipped", "slow_solve", "early_typo"],
      );
    });
  });

  describe(`${backend}: coach messages`, () => {
    test("come back oldest first, the latest 60 unless asked for another number", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store } = await open(t);
      const added = [];
      for (const n of range(0, 65)) {
        added.push(
          await store.addCoachMessage({
            role: n % 2 === 0 ? "user" : "assistant",
            content: `message ${n}`,
            provider: "builtin",
            focusAttemptId: null,
            recommendedDrill: null,
          }),
        );
        t.mock.timers.tick(1000);
      }
      assert.deepEqual(await store.getCoachMessages(), added.slice(-60));
      assert.deepEqual(await store.getCoachMessages(2), added.slice(-2));
      assert.deepEqual(await store.getCoachMessages(100), added);

      await store.clearCoachMessages();
      assert.deepEqual(await store.getCoachMessages(), []);
    });
  });

  describe(`${backend}: game sessions`, () => {
    test("come back latest played first, by game and up to the limit", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store } = await open(t);
      const playedAt = (minute: number) => new Date(START + minute * MINUTE).toISOString();
      const etfGame = { ...pokerGame, gameId: "etf_arbitrage", unit: "usd" } as const;
      // Saved in another order than they were played.
      const second = await store.saveGameSession({ ...pokerGame, createdAt: playedAt(2) });
      const third = await store.saveGameSession({ ...etfGame, createdAt: playedAt(3) });
      const first = await store.saveGameSession({ ...pokerGame, createdAt: playedAt(1) });

      assert.deepEqual(await store.getGameSessions(), [third, second, first]);
      assert.deepEqual(await store.getGameSessions(2), [third, second]);
      assert.deepEqual(await store.getGameSessions(30, "poker_ev"), [second, first]);
      assert.deepEqual(await store.getGameSessions(1, "poker_ev"), [second]);
      assert.deepEqual(await store.getGameSessions(30, "market_game"), []);
    });

    test("add up per game", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store } = await open(t);
      for (const [netPnl, place] of [[10, 1], [-4, 3], [3, 1]]) {
        await store.saveGameSession({ ...pokerGame, netPnl, place });
        t.mock.timers.tick(MINUTE);
      }
      const summary = await store.getGameStatsSummary();
      assert.equal(summary.totalSessions, 3);
      assert.deepEqual(summary.recentSessions, await store.getGameSessions());
      assert.deepEqual(summary.byGame.poker_ev, {
        gameId: "poker_ev",
        sessions: 3,
        bestPnl: 10,
        latestPnl: 3,
        avgPnl: 3,
        winCount: 2,
        unit: "bb",
      });
      assert.equal(summary.byGame.market_game.sessions, 0);
    });

    test("are found by game however many other games came after", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: START });
      const { store } = await open(t);
      const old = await store.saveGameSession({ ...pokerGame, gameId: "market_game", unit: "pts" });
      for (const n of range(1, 210)) {
        t.mock.timers.setTime(START + n * MINUTE);
        await store.saveGameSession(pokerGame);
      }
      assert.deepEqual(await store.getGameSessions(30, "market_game"), [old]);
      assert.equal((await store.getGameSessions(205)).length, 205);
    });
  });

  describe(`${backend}: settings`, () => {
    const models = async (store: DeskMathStore) => {
      const { primaryModel, liteModel } = await store.getEffectiveGeminiConfig();
      return [primaryModel, liteModel];
    };
    const DEFAULT_MODELS = [DEFAULT_GEMINI_PRIMARY_MODEL, DEFAULT_GEMINI_LITE_MODEL];
    /** What the previous version wrote on any save: every field, defaults included. */
    const OLD_FORMAT = {
      targetMs: 5000,
      speechRate: 1.25,
      voiceName: "",
      soundEnabled: true,
      cloudTtsEnabled: false,
      showTimingBar: false,
      aiProvider: "gemini",
      geminiPrimaryModel: "gemini-2.5-flash",
      geminiLiteModel: "gemini-2.5-flash-lite",
      geminiApiKey: "placeholder-key",
    };

    test("use the models in aiModels.ts until something else is chosen", async (t) => {
      const { store } = await open(t);
      assert.deepEqual(await models(store), DEFAULT_MODELS);
      const settings = await store.getSettings();
      assert.deepEqual([settings.geminiPrimaryModel, settings.geminiLiteModel], DEFAULT_MODELS);
    });

    test("follow later environment changes for everything not chosen", async (t) => {
      const { store } = await open(t);
      await store.updateSettings({ showTimingBar: true });
      await store.saveSessionWithAttempts(drill([1], "wrong"));

      setEnv(t, "GEMINI_PRIMARY_MODEL", "model-from-env");
      setEnv(t, "GEMINI_LITE_MODEL", "lite-from-env");
      setEnv(t, "GCP_TTS_ENABLED", "true");

      assert.deepEqual(await models(store), ["model-from-env", "lite-from-env"]);
      const settings = await store.getSettings();
      assert.equal(settings.cloudTtsEnabled, true);
      assert.equal(settings.showTimingBar, true);
    });

    test("treat a sent model that equals the default as following the default", async (t) => {
      const { store } = await open(t);
      await store.updateSettings({ geminiPrimaryModel: "model-picked", geminiLiteModel: "lite-picked" });
      assert.deepEqual(await models(store), ["model-picked", "lite-picked"]);

      const updated = await store.updateSettings({
        geminiPrimaryModel: DEFAULT_GEMINI_PRIMARY_MODEL,
        geminiLiteModel: DEFAULT_GEMINI_LITE_MODEL,
      });
      assert.deepEqual([updated.geminiPrimaryModel, updated.geminiLiteModel], DEFAULT_MODELS);

      setEnv(t, "GEMINI_PRIMARY_MODEL", "model-from-env");
      setEnv(t, "GEMINI_LITE_MODEL", "lite-from-env");
      assert.deepEqual(await models(store), ["model-from-env", "lite-from-env"]);
    });

    test("keep a chosen model when the environment changes", async (t) => {
      const { store } = await open(t);
      await store.updateSettings({ geminiPrimaryModel: "model-picked" });
      await store.updateSettings({ soundEnabled: false });
      setEnv(t, "GEMINI_PRIMARY_MODEL", "model-from-env");
      assert.deepEqual(await models(store), ["model-picked", DEFAULT_GEMINI_LITE_MODEL]);
    });

    test("move the old default models saved by the previous version to the current ones", async (t) => {
      const { store, seedSettings } = await open(t);
      await seedSettings(OLD_FORMAT);
      assert.deepEqual(await models(store), DEFAULT_MODELS);

      await store.updateSettings({ showTimingBar: true });
      assert.deepEqual(await models(store), DEFAULT_MODELS);
      const settings = await store.getSettings();
      assert.equal(settings.targetMs, 5000);
      assert.equal(settings.aiProvider, "gemini");
      assert.equal(settings.hasApiKey, true);
      assert.equal(settings.showTimingBar, true);
    });

    test("keep any other model saved by the previous version", async (t) => {
      const { store, seedSettings } = await open(t);
      await seedSettings({ ...OLD_FORMAT, geminiPrimaryModel: "model-picked" });
      await store.updateSettings({ showTimingBar: true });
      assert.deepEqual(await models(store), ["model-picked", DEFAULT_GEMINI_LITE_MODEL]);
    });

    test("keep an old default model that is picked from now on", async (t) => {
      const { store, seedSettings } = await open(t);
      await seedSettings(OLD_FORMAT);
      await store.updateSettings({
        geminiPrimaryModel: "gemini-2.5-flash",
        geminiLiteModel: "gemini-2.5-flash-lite",
      });
      await store.updateSettings({ soundEnabled: false });
      assert.deepEqual(await models(store), ["gemini-2.5-flash", "gemini-2.5-flash-lite"]);
    });

    test("survive a save by the previous version, as after a rollback", async (t) => {
      // The previous version keeps fields it does not know and fills in all of its own defaults.
      const savedByOldVersion = async (choice: Record<string, unknown>) => {
        const { store, storedSettings, seedSettings } = await open(t);
        await store.updateSettings(choice);
        await seedSettings({ ...OLD_FORMAT, ...(await storedSettings()) });
        return store;
      };
      assert.deepEqual(await models(await savedByOldVersion({ targetMs: 5000 })), DEFAULT_MODELS);
      assert.deepEqual(await models(await savedByOldVersion({ geminiPrimaryModel: "model-picked" })), [
        "model-picked",
        DEFAULT_GEMINI_LITE_MODEL,
      ]);
    });

    test("both take effect when two saves are in flight together", async (t) => {
      const { store } = await open(t);
      await Promise.all([
        store.updateSettings({ targetMs: 5000 }),
        store.updateSettings({ soundEnabled: false }),
      ]);
      const settings = await store.getSettings();
      assert.equal(settings.targetMs, 5000);
      assert.equal(settings.soundEnabled, false);
    });
  });
}

describe("both backends after a long history", () => {
  const SESSIONS = 205;
  const QUESTIONS = 10;
  const GAMES = 205;
  const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  test("give the same, complete answers", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: START });
    const stores = { local: (await openLocal(t)).store, gcp: openGcp().store };
    const outcomes = Object.values(OUTCOMES);
    for (const store of Object.values(stores)) {
      for (const n of range(0, SESSIONS)) {
        t.mock.timers.setTime(START + n * MINUTE);
        const { attempts } = drill(range(n, QUESTIONS), "correct");
        const questions = attempts.map((question, i) => ({
          ...question,
          ...outcomes[(n * 7 + i * i) % outcomes.length],
        }));
        await store.saveSessionWithAttempts(
          sessionOf(questions, {
            clientSessionId: idOf(n),
            // The best pace is in the very first session.
            elapsedMs: n === 0 ? 5000 : MINUTE,
          }),
        );
      }
      for (const n of range(0, GAMES)) {
        t.mock.timers.setTime(START + n * MINUTE);
        await store.saveGameSession({ ...pokerGame, netPnl: n });
        await store.addCoachMessage({
          role: n % 2 ? "assistant" : "user",
          content: `message ${n}`,
          provider: "builtin",
          focusAttemptId: null,
          recommendedDrill: null,
        });
      }
    }
    /** The parts that differ by design. */
    const comparable = <T>(value: T) =>
      JSON.parse(
        JSON.stringify(value, (key, field) =>
          key === "storageBackend" || key === "exportedAt" ? undefined : field,
        ),
      ) as T;

    await t.test("in the overview", async () => {
      const [local, gcp] = [await stores.local.getOverviewStats(), await stores.gcp.getOverviewStats()];
      for (const overview of [local, gcp]) {
        assert.equal(overview.totalSessions, SESSIONS);
        assert.equal(overview.bestPpm, 72); // 6 correct answers in 5 seconds
        assert.deepEqual(
          overview.recentSessions.map((s) => s.id),
          range(SESSIONS - 12, 12).reverse().map(idOf),
        );
      }
      assert.deepEqual(gcp, local);
    });

    await t.test("in the weakness profile", async () => {
      assert.deepEqual(await stores.gcp.getWeaknessProfile(), await stores.local.getWeaknessProfile());
    });

    await t.test("in the backup, which leaves nothing out", async () => {
      const [local, gcp] = [await readBackup(stores.local), await readBackup(stores.gcp)];
      for (const data of [local, gcp]) {
        assert.deepEqual(data.sessions.map((s) => s.id), range(0, SESSIONS).reverse().map(idOf));
        // All 2,050 questions, latest first.
        assert.deepEqual(
          data.attempts.map((a) => a.id),
          range(0, SESSIONS * QUESTIONS)
            .reverse()
            .map((n) => `${idOf(Math.floor(n / QUESTIONS))}-0000${n % QUESTIONS}`),
        );
        assert.deepEqual(data.gameSessions.map((g) => g.netPnl), range(0, GAMES).reverse());
        assert.deepEqual(
          data.coachMessages.map((m) => m.content),
          range(0, GAMES).map((n) => `message ${n}`),
        );
        assert.equal(data.spacedCards.length, data.overview.spacedTotalCount);
        for (const record of [...data.gameSessions, ...data.coachMessages]) record.id = "random";
        // Cards due at the same moment come in a different order from each store.
        data.spacedCards.sort((a, b) => a.key.localeCompare(b.key));
      }
      assert.deepEqual(comparable(gcp), comparable(local));
    });
  });
});

test("a backup from the local store restores into Firestore unchanged", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: START });
  const local = (await openLocal(t)).store;
  const gcp = openGcp().store;
  await local.saveSessionWithAttempts(sessionOf(Object.values(OUTCOMES)));
  t.mock.timers.tick(MINUTE);
  await local.saveSessionWithAttempts(drill(range(0, 300), "wrong"));
  await local.saveGameSession(pokerGame);

  const { lists } = await local.exportAllData();
  for (const name of RESTORE_ORDER) {
    for await (const page of lists[name]) await gcp.restoreRecords(name, page.slice(0, 400));
  }
  const [from, to] = [await readBackup(local), await readBackup(gcp)];
  for (const backup of [from, to]) backup.spacedCards.sort((a, b) => a.key.localeCompare(b.key));
  assert.deepEqual(to, { ...from, exportedAt: to.exportedAt, settings: to.settings });
});

describe("known differences between the backends", () => {
  test("without a sessionId, only Firestore stops looking after the latest 600 questions", async (t) => {
    // Matching the local store would mean reading the whole history, or composite indexes.
    t.mock.timers.enable({ apis: ["Date"], now: START });
    const found: Record<string, number[]> = {};
    for (const [backend, open] of Object.entries(BACKENDS)) {
      const { store } = await open(t);
      await store.saveSessionWithAttempts(
        sessionOf([{ op: "div", a: 84, b: 7, userAnswer: 1, status: "wrong" }]),
      );
      const count = async () => [
        (await store.getAttempts({ op: "div" })).length,
        (await store.getAttempts({ issueFilter: "wrong" })).length,
      ];
      t.mock.timers.tick(MINUTE);
      await store.saveSessionWithAttempts(drill(range(0, 599), "correct"));
      assert.deepEqual(await count(), [1, 1], `${backend} with 600 questions stored`);
      t.mock.timers.tick(MINUTE);
      await store.saveSessionWithAttempts(drill([1], "correct"));
      found[backend] = await count();
    }
    assert.deepEqual(found, { LocalJsonStore: [1, 1], GcpFirestoreStore: [0, 0] });
  });

  test("only Firestore adds up just the latest 300 games", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: START });
    const found: Record<string, unknown[]> = {};
    for (const [backend, open] of Object.entries(BACKENDS)) {
      const { store } = await open(t);
      for (const n of range(0, 301)) {
        t.mock.timers.setTime(START + n * MINUTE);
        await store.saveGameSession({ ...pokerGame, netPnl: n === 0 ? 99 : 1 });
      }
      const { totalSessions, byGame } = await store.getGameStatsSummary();
      found[backend] = [totalSessions, byGame.poker_ev.bestPnl];
    }
    assert.deepEqual(found, { LocalJsonStore: [301, 99], GcpFirestoreStore: [300, 1] });
  });
});

describe("GcpFirestoreStore only", () => {
  test("is healthy when Firestore answers, and costs one document read to check", async () => {
    const { db, store } = openGcp();
    await store.checkHealth();
    assert.equal(db.documentsRead, 1);

    db.beforeRead = () => {
      throw new Error("14 UNAVAILABLE");
    };
    await assert.rejects(store.checkHealth(), /14 UNAVAILABLE/);
  });

  test("finds cards stored under the existing document IDs", async () => {
    const { db, store, storedCards } = openGcp();
    await store.saveSessionWithAttempts(drill([0], "wrong"));
    const [card] = await storedCards();
    const cards = db.docs(`${FIRESTORE_ROOT}/spacedCards`);
    cards.clear();
    cards.set("bXVsOjExOjEy", { ...card, lapses: 6 }); // base64url of "mul:11:12"

    await store.saveSessionWithAttempts(drill([0], "wrong"));
    assert.deepEqual([...cards].map(([id, c]) => [id, c.lapses]), [["bXVsOjExOjEy", 7]]);
  });

  test("counts cards for the overview without loading them", async () => {
    const { db, store } = openGcp();
    const cards = db.docs(`${FIRESTORE_ROOT}/spacedCards`);
    for (const n of range(0, 600)) cards.set(`card-${n}`, { dueAt: new Date(START).toISOString() });

    const overview = await store.getOverviewStats();
    assert.equal(overview.spacedTotalCount, 600);
    assert.equal(overview.dueReviewCount, 600);
    assert.ok(db.documentsRead < 10, `read ${db.documentsRead} documents`);
  });

  test("keeps a review made while a second copy of the same long save is still running", async () => {
    const { db, store } = openGcp();
    const input = drill(range(0, 950), "wrong", SESSION_ID);
    // The copy has already checked that the session is new when the original overtakes it.
    let overtaken = false;
    db.beforeCommit = async () => {
      if (overtaken) return;
      overtaken = true;
      const first = await store.saveSessionWithAttempts(input);
      await store.updateAttempt(first.attempts[3].id, { reviewed: true, note: "carry the 1" });
    };
    const second = await store.saveSessionWithAttempts(input);
    assert.equal(second.attempts[3].note, "carry the 1");
    assert.deepEqual(await store.getSessionDetail(SESSION_ID), second);
  });

  // Until the retry, the questions already stored do count in the attempt lists and totals.
  test("shows no session or cards until a large session is complete, and a retry completes it", async (t) => {
    // 950 attempts: batches of 400, 400 and 150, then the session with its cards.
    for (const failingCommit of [1, 2, 3, 4]) {
      await t.test(`when commit ${failingCommit} of 4 fails`, async () => {
        const { db, store, storedCards } = openGcp();
        const input = drill(range(0, 950), "wrong", SESSION_ID);
        const commits: number[] = [];
        db.beforeCommit = (writeCount) => {
          commits.push(writeCount);
          if (commits.length === failingCommit) throw new Error("14 UNAVAILABLE");
        };

        await assert.rejects(store.saveSessionWithAttempts(input), /14 UNAVAILABLE/);
        assert.deepEqual(await store.getSessions(), []);
        assert.equal(await store.getSessionDetail(SESSION_ID), null);
        assert.deepEqual(await storedCards(), []);

        commits.length = 0;
        db.beforeCommit = (writeCount) => void commits.push(writeCount);
        const saved = await store.saveSessionWithAttempts(input);
        assert.deepEqual(commits, [400, 400, 150, 951]);
        assert.equal(saved.attempts.length, 950);
        assert.deepEqual(await store.getSessionDetail(SESSION_ID), saved);
        assert.equal(db.docs(`${FIRESTORE_ROOT}/attempts`).size, 950);
        assert.deepEqual([...new Set((await storedCards()).map((c) => c.lapses))], [1]);
      });
    }
  });

  test("stores nothing at all when saving a normal session fails", async () => {
    const { db, store } = openGcp();
    db.beforeCommit = () => {
      throw new Error("14 UNAVAILABLE");
    };
    await assert.rejects(store.saveSessionWithAttempts(drill(range(0, 80), "wrong")), /UNAVAILABLE/);
    assert.deepEqual(await store.getSessions(), []);
    assert.equal(db.docs(`${FIRESTORE_ROOT}/attempts`).size, 0);
  });

  test("reads a backup in pages, without repeating or skipping questions saved at the same moment", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: START });
    const { db, store } = openGcp();
    // 1,200 questions with one timestamp: pages must continue by document ID.
    await store.saveSessionWithAttempts(drill(range(0, 1200), "wrong"));
    const source = await store.exportAllData();
    const pageSizes: number[] = [];
    const seen: number[] = [];
    const before = db.documentsRead;
    for await (const page of source.lists.attempts) {
      pageSizes.push(page.length);
      seen.push(...page.map((a) => a.seq));
    }
    assert.deepEqual(pageSizes, [500, 500, 200]);
    assert.deepEqual(seen, range(1, 1200).reverse());
    assert.equal(db.documentsRead - before, 1200);
  });

  test("empties collections of any size, in batches", async () => {
    const { db, store } = openGcp();
    const collections = ["attempts", "sessions", "coachMessages", "gameSessions", "spacedCards"];
    const fill = (name: string) => {
      const docs = db.docs(`${FIRESTORE_ROOT}/${name}`);
      for (const n of range(0, 1000)) docs.set(`doc-${n}`, { createdAt: "2026-01-05" });
    };
    const sizes = () => collections.map((name) => db.docs(`${FIRESTORE_ROOT}/${name}`).size);
    collections.forEach(fill);
    db.beforeCommit = (writeCount) => assert.ok(writeCount <= 400, `${writeCount} writes at once`);

    await store.clearCoachMessages();
    assert.deepEqual(sizes(), [1000, 1000, 0, 1000, 1000]);
    await store.resetTrainingData();
    assert.deepEqual(sizes(), [0, 0, 0, 0, 0]);
  });
});

describe("LocalJsonStore only", () => {
  test("starts empty when there is no data folder yet", async (t) => {
    const store = new LocalJsonStore(path.join(await tempDir(t), "not", "there"));
    await store.checkHealth();
    assert.deepEqual(await store.getSessions(), []);
    await store.saveSessionWithAttempts(drill([1], "wrong"));
    await store.checkHealth();
    assert.equal((await store.getSessions()).length, 1);
  });

  const DAMAGE: Record<string, (text: string) => string> = {
    "cut in half": (text) => text.slice(0, text.length / 2),
    empty: () => "",
    "a JSON array": () => "[]",
    "JSON null": () => "null",
    "a JSON string": () => '"hello"',
  };
  for (const [name, damage] of Object.entries(DAMAGE)) {
    test(`refuses to replace a store.json that is ${name}, and recovers once it is restored`, async (t) => {
      const dir = await tempDir(t);
      const file = path.join(dir, "store.json");
      const store = new LocalJsonStore(dir);
      await store.saveSessionWithAttempts(drill(range(0, 40), "wrong"));
      const good = await fs.readFile(file, "utf8");
      const damaged = damage(good);
      await fs.writeFile(file, damaged);

      const namesFile = (err: Error) =>
        err.message.includes(file) && /left untouched/.test(err.message);
      await assert.rejects(store.checkHealth(), namesFile);
      await assert.rejects(store.getOverviewStats(), namesFile);
      await assert.rejects(store.updateSettings({ showTimingBar: true }), namesFile);
      await assert.rejects(store.saveSessionWithAttempts(drill([50], "wrong")), namesFile);
      assert.equal(await fs.readFile(file, "utf8"), damaged);
      assert.deepEqual(await fs.readdir(dir), ["store.json"]);

      await fs.writeFile(file, good);
      const settings = await store.updateSettings({ showTimingBar: true });
      assert.equal(settings.showTimingBar, true);
      assert.equal((await store.getOverviewStats()).totalAttempts, 40);
    });
  }

  test("does not quote the content of a damaged file in the error", async (t) => {
    const dir = await tempDir(t);
    const file = path.join(dir, "store.json");
    await fs.writeFile(file, '{"coachMessages":[{"content": am I too old for this}]}');
    await assert.rejects(new LocalJsonStore(dir).getSessions(), (err: Error) => {
      assert.match(err.message, /not valid JSON/);
      assert.doesNotMatch(`${err.message} ${String(err.cause)}`, /am I/);
      return true;
    });
  });

  test("never replaces the file while one of its own reads is under way", async (t) => {
    const store = new LocalJsonStore(await tempDir(t));
    await store.updateSettings({ targetMs: 4000 });
    const { readFile, rename } = fs;
    let finishRead = () => {};
    let held: Promise<void> | null = new Promise((resolve) => {
      finishRead = resolve;
    });
    t.mock.method(fs, "readFile", async (file: string, encoding: "utf8") => {
      const wait = held;
      held = null; // only the first read is slow
      await wait;
      return readFile(file, encoding);
    });
    let replaced = false;
    t.mock.method(fs, "rename", async (from: string, to: string) => {
      replaced = true;
      await rename(from, to);
    });

    const read = store.getSettings();
    const write = store.updateSettings({ targetMs: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(replaced, false, "the file was replaced during a read");

    finishRead();
    assert.equal((await read).targetMs, 4000);
    assert.equal((await write).targetMs, 5000);
  });

  test("waits for Windows to let go of a file that is being read", async (t) => {
    const dir = await tempDir(t);
    const store = new LocalJsonStore(dir);
    const rename = fs.rename;
    let refusals = 3;
    t.mock.method(fs, "rename", async (from: string, to: string) => {
      if (refusals > 0) {
        refusals -= 1;
        throw Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" });
      }
      await rename(from, to);
    });
    await store.updateSettings({ targetMs: 5000 });
    assert.equal((await store.getSettings()).targetMs, 5000);

    refusals = Infinity;
    await assert.rejects(store.updateSettings({ targetMs: 6000 }), /EPERM/);
    assert.equal((await store.getSettings()).targetMs, 5000);
    assert.deepEqual(await fs.readdir(dir), ["store.json"]);
  });

  test("reports a store.json that cannot be read at all", async (t) => {
    const dir = await tempDir(t);
    const file = path.join(dir, "store.json");
    await fs.mkdir(file); // reading a folder fails on every platform, unlike chmod
    await assert.rejects(
      new LocalJsonStore(dir).getSessions(),
      (err: Error) => err.message.includes(file) && /left untouched/.test(err.message),
    );
  });
});
