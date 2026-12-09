import { test } from "node:test";
import assert from "node:assert/strict";
import { createSession, recordRound, summarize, finalRankings, playerPlace } from "./session.js";
import { resolveDifficulty } from "./difficulty.js";

function makeRound({ nav, bid, ask, correctActionTaken, decideSeconds = 5, playerUnits = 10 }) {
  const action = correctActionTaken;
  const playerResult = {
    id: "you", action, units: action === "skip" ? 0 : playerUnits,
    gross: action === "skip" ? 0 : 20, net: action === "skip" ? 0 : 26, isFirst: action !== "skip",
  };
  const aiResults = [
    { id: "skyler", name: "Skyler", action: "buy", units: 10, net: 15 },
    { id: "parker", name: "Parker", action: "skip", units: 0, net: 0 },
    { id: "riley", name: "Riley", action: "sell", units: 5, net: -8 },
  ];
  return { round: { nav, bid, ask, event: null }, playerResult, decideSeconds, aiResults };
}

test("recordRound: accumulates player net P&L across rounds", () => {
  const session = createSession(resolveDifficulty("medium", {}));
  recordRound(session, makeRound({ nav: 237.5, bid: 233.2, ask: 233.4, correctActionTaken: "buy" }));
  recordRound(session, makeRound({ nav: 100, bid: 99, ask: 101, correctActionTaken: "skip" }));
  assert.equal(session.rounds.length, 2);
  assert.equal(session.pnl, 26); // 26 + 0
});

test("recordRound: correctly flags whether the player's action matched the objective answer", () => {
  const session = createSession(resolveDifficulty("medium", {}));
  // nav 237.5, ask 233.4 -> edge 4.1, not > 10 -> objectively correct is "skip", player bought -> incorrect
  recordRound(session, makeRound({ nav: 237.5, bid: 233.2, ask: 233.4, correctActionTaken: "buy" }));
  assert.equal(session.rounds[0].correct, false);

  // nav 250, ask 233.4 -> edge 16.6 > 10 -> objectively correct is "buy", player bought -> correct
  recordRound(session, makeRound({ nav: 250, bid: 233.2, ask: 233.4, correctActionTaken: "buy" }));
  assert.equal(session.rounds[1].correct, true);
});

test("summarize: computes correct count, avg speed (traded rounds only), and skip count", () => {
  const session = createSession(resolveDifficulty("medium", {}));
  recordRound(session, makeRound({ nav: 250, bid: 233.2, ask: 233.4, correctActionTaken: "buy", decideSeconds: 10 }));
  recordRound(session, makeRound({ nav: 250, bid: 233.2, ask: 233.4, correctActionTaken: "buy", decideSeconds: 20 }));
  recordRound(session, makeRound({ nav: 100, bid: 99, ask: 101, correctActionTaken: "skip", decideSeconds: 3 }));

  const summary = summarize(session);
  assert.equal(summary.totalRounds, 3);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.correctCount, 3); // both buys correct, skip correct
  assert.equal(summary.avgSpeed, 15); // (10+20)/2, skip excluded from speed avg
});

test("finalRankings: sorts all 4 participants by cumulative P&L descending", () => {
  const session = createSession(resolveDifficulty("medium", {}));
  recordRound(session, makeRound({ nav: 250, bid: 233.2, ask: 233.4, correctActionTaken: "buy" }));
  recordRound(session, makeRound({ nav: 250, bid: 233.2, ask: 233.4, correctActionTaken: "buy" }));

  const rankings = finalRankings(session);
  assert.equal(rankings.length, 4);
  // Player nets 26 x2 = 52, Skyler 15x2=30, Parker 0, Riley -8x2=-16
  assert.deepEqual(rankings.map((r) => r.id), ["you", "skyler", "parker", "riley"]);
  assert.equal(rankings[0].pnl, 52);
});

test("playerPlace: reports the player's 1-indexed rank", () => {
  const session = createSession(resolveDifficulty("medium", {}));
  recordRound(session, makeRound({ nav: 250, bid: 233.2, ask: 233.4, correctActionTaken: "buy" }));
  assert.equal(playerPlace(session), 1); // player nets 26, best of the 4
});
