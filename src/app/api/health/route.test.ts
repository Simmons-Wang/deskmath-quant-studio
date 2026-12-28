import { after, before, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setImmediate as nextTurn } from "node:timers/promises";
import { getStore } from "@/lib/server/store";
import { GET } from "./route";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "deskmath-health-"));
const ENV = ["LOCAL_DATA_DIR", "STORAGE_BACKEND", "AUTH_REQUIRED", "FIRESTORE_EMULATOR_HOST"];
const saved = ENV.map((name) => [name, process.env[name]] as const);

before(() => {
  for (const name of ENV) delete process.env[name];
  // The route's store is created on first use, so this is in time.
  process.env.LOCAL_DATA_DIR = dataDir;
});

after(() => {
  for (const [name, value] of saved) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  // Windows can hold a new file for a moment, for example while it is scanned.
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 });
});

function captureLog(t: TestContext): string[] {
  const lines: string[] = [];
  t.mock.method(console, "error", (line: string) => {
    lines.push(line);
  });
  return lines;
}

async function assertAnswer(response: Response, status: number, storageBackend = "local") {
  assert.equal(response.status, status);
  const { timestamp, ...rest } = await response.json();
  assert.ok(Math.abs(Date.now() - Date.parse(timestamp)) < 60_000);
  assert.deepEqual(rest, {
    ok: status === 200,
    service: "deskmath-quant-studio",
    storageBackend,
    authRequired: false,
  });
}

/** Counts the timers that were started from now on and have not been cleared. */
function trackTimers(t: TestContext): () => number {
  const started = t.mock.method(globalThis, "setTimeout");
  const cleared = t.mock.method(globalThis, "clearTimeout");
  return () => {
    assert.notEqual(started.mock.callCount(), 0);
    return started.mock.calls.filter(
      ({ result }) => !cleared.mock.calls.some((call) => call.arguments[0] === result),
    ).length;
  };
}

// This has to come first: once a store has been created, the route keeps using it.
test("answers 503 when the store can't even be created", async (t) => {
  const lines = captureLog(t);
  t.after(() => {
    delete process.env.STORAGE_BACKEND;
    delete process.env.FIRESTORE_EMULATOR_HOST;
  });
  process.env.STORAGE_BACKEND = "gcp";
  process.env.FIRESTORE_EMULATOR_HOST = "not a host";

  await assertAnswer(await GET(), 503, "gcp");

  assert.equal(lines.length, 1);
  assert.match(JSON.parse(lines[0]).error.message, /FIRESTORE_EMULATOR_HOST/);
});

test("answers 200 when storage can be read, and leaves no timer running", async (t) => {
  const lines = captureLog(t);
  const timersLeft = trackTimers(t);
  await assertAnswer(await GET(), 200);
  assert.equal(timersLeft(), 0);
  assert.deepEqual(lines, []);
});

test("answers 503 when storage can't be read, and says why only in the log", async (t) => {
  const lines = captureLog(t);
  const timersLeft = trackTimers(t);
  fs.writeFileSync(path.join(dataDir, "store.json"), "not JSON");

  // assertAnswer compares every field, so a reason in the answer would fail it.
  await assertAnswer(await GET(), 503);

  assert.equal(timersLeft(), 0);
  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]);
  assert.equal(entry.severity, "ERROR");
  assert.match(entry.error.message, /Could not read .*store\.json/);
});

test("answers 503 after about 5 seconds when storage hangs, even if the check fails later", async (t) => {
  const lines = captureLog(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let failLate: (reason: Error) => void = () => assert.fail("checkHealth was not called");
  t.mock.method(
    getStore(),
    "checkHealth",
    () => new Promise<void>((_resolve, reject) => (failLate = reject)),
  );

  let response: Response | undefined;
  const pending = GET().then((value) => (response = value));
  t.mock.timers.tick(4000);
  await nextTurn();
  assert.equal(response, undefined);
  t.mock.timers.tick(2000);
  await assertAnswer(await pending, 503);
  assert.match(JSON.parse(lines[0]).error.message, /5 seconds/);

  // node:test fails this test if the late rejection goes unhandled.
  failLate(new Error("14 UNAVAILABLE"));
  await nextTurn();
});
