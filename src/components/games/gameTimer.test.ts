import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createGameTimer } from "./gameTimer";

// Real timer logic on mocked timers and a hand-moved clock. `shown` holds every remaining-time value reported.
function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  let clockMs = 5_000;
  const shown: number[] = [];
  const timer = createGameTimer(
    (remaining) => shown.push(remaining),
    () => clockMs,
  );
  return {
    timer,
    shown,
    advance(ms: number) {
      for (let passed = 0; passed < ms; passed += 100) {
        clockMs += 100;
        t.mock.timers.tick(100);
      }
    },
    // The browser delays timers in a background tab: much time passes, but only one tick arrives.
    advanceWithOneTick(ms: number) {
      clockMs += ms;
      t.mock.timers.tick(100);
    },
  };
}

test("countdown shows the full limit at once, then the time left every 100 ms", (t) => {
  const { timer, shown, advance } = setup(t);
  timer.startCountdown(2, () => {});
  assert.deepEqual(shown, [2]);
  advance(300);
  assert.deepEqual(shown, [2, 1.9, 1.8, 1.7]);
});

test("countdown follows the clock when ticks arrive late, and never goes below zero", (t) => {
  const { timer, shown, advanceWithOneTick } = setup(t);
  let timeouts = 0;
  timer.startCountdown(10, () => timeouts++);
  advanceWithOneTick(4_000);
  assert.deepEqual(shown, [10, 6]);
  assert.equal(timeouts, 0);
  advanceWithOneTick(60_000);
  assert.deepEqual(shown, [10, 6, 0]);
  assert.equal(timeouts, 1);
});

test("the timeout callback runs once, after zero is shown, and ticking stops", (t) => {
  const { timer, shown, advance } = setup(t);
  const shownAtTimeout: number[][] = [];
  timer.startCountdown(1, () => shownAtTimeout.push([...shown]));
  advance(900);
  assert.equal(shownAtTimeout.length, 0);
  advance(100);
  assert.equal(shownAtTimeout.length, 1);
  assert.equal(shownAtTimeout[0].at(-1), 0);
  const ticksAtTimeout = shown.length;
  advance(5_000);
  assert.equal(shownAtTimeout.length, 1);
  assert.equal(shown.length, ticksAtTimeout);
});

test("the timeout callback can start the next countdown", (t) => {
  const { timer, advance } = setup(t);
  const fired: string[] = [];
  timer.startCountdown(1, () => {
    fired.push("round 1");
    timer.startCountdown(1, () => fired.push("round 2"));
  });
  advance(1_000);
  assert.deepEqual(fired, ["round 1"]);
  advance(1_000);
  assert.deepEqual(fired, ["round 1", "round 2"]);
});

test("a callback that throws is not called again", (t) => {
  const { timer, advance } = setup(t);
  let calls = 0;
  timer.startCountdown(1, () => {
    calls++;
    throw new Error("round failed");
  });
  assert.throws(() => advance(1_000), /round failed/);
  advance(1_000);
  assert.equal(calls, 1);
});

for (const limit of [0, -5]) {
  test(`a limit of ${limit} means no countdown, and still stops the previous one`, (t) => {
    const { timer, shown, advance } = setup(t);
    const fired: string[] = [];
    timer.startCountdown(1, () => fired.push("previous"));
    timer.startCountdown(limit, () => fired.push("unlimited"));
    advance(5_000);
    assert.deepEqual(fired, []);
    assert.deepEqual(shown, [1, limit]);
  });
}

test("starting a countdown replaces the previous one but keeps pending timeouts", (t) => {
  const { timer, shown, advance } = setup(t);
  const fired: string[] = [];
  timer.startCountdown(1, () => fired.push("first"));
  advance(500);
  // Trading schedules the bots' decisions, and Market the input focus, just before starting the countdown.
  timer.scheduleTimeout(() => fired.push("bot decision"), 300);
  timer.startCountdown(1, () => fired.push("second"));
  shown.length = 0;
  advance(900);
  assert.deepEqual(fired, ["bot decision"]);
  assert.equal(shown.length, 9);
  advance(100);
  assert.deepEqual(fired, ["bot decision", "second"]);
});

test("a timeout callback can clear the timers and schedule the next step", (t) => {
  const { timer, advance } = setup(t);
  const fired: string[] = [];
  timer.scheduleTimeout(() => {
    fired.push("countdown screen");
    timer.clearTimers();
    timer.scheduleTimeout(() => fired.push("round"), 200);
  }, 200);
  advance(200);
  assert.deepEqual(fired, ["countdown screen"]);
  advance(200);
  assert.deepEqual(fired, ["countdown screen", "round"]);
});

test("clearTimers cancels the countdown and every pending timeout, and the timer still works afterwards", (t) => {
  const { timer, shown, advance } = setup(t);
  const fired: string[] = [];
  timer.startCountdown(1, () => fired.push("countdown"));
  timer.scheduleTimeout(() => fired.push("timeout 1"), 200);
  timer.scheduleTimeout(() => fired.push("timeout 2"), 400);
  advance(100);
  timer.clearTimers();
  advance(5_000);
  assert.deepEqual(fired, []);
  assert.deepEqual(shown, [1, 0.9]);

  const firedNext: string[] = [];
  timer.startCountdown(1, () => firedNext.push("countdown"));
  timer.scheduleTimeout(() => firedNext.push("timeout"), 200);
  advance(1_000);
  assert.deepEqual(firedNext, ["timeout", "countdown"]);
});

test("nothing fires after unmount, not even what is started afterwards", (t) => {
  const { timer, shown, advance } = setup(t);
  const fired: string[] = [];
  const unmount = timer.mount();
  timer.startCountdown(1, () => fired.push("countdown"));
  timer.scheduleTimeout(() => fired.push("timeout"), 200);
  unmount();
  shown.length = 0;
  advance(5_000);
  assert.deepEqual(fired, []);
  assert.deepEqual(shown, []);

  const firedLate: string[] = [];
  timer.startCountdown(1, () => firedLate.push("countdown"));
  timer.scheduleTimeout(() => firedLate.push("timeout"), 200);
  advance(5_000);
  assert.deepEqual(firedLate, []);
  assert.deepEqual(shown, []);
});

test("the timer works after StrictMode mounts, unmounts and mounts again", (t) => {
  const { timer, advance } = setup(t);
  const fired: string[] = [];
  timer.mount()();
  const unmount = timer.mount();
  timer.startCountdown(1, () => fired.push("countdown"));
  timer.scheduleTimeout(() => fired.push("timeout"), 200);
  advance(1_000);
  assert.deepEqual(fired, ["timeout", "countdown"]);

  timer.startCountdown(1, () => fired.push("after unmount"));
  unmount();
  advance(5_000);
  assert.deepEqual(fired, ["timeout", "countdown"]);
});
