import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveOpenOutcryWinner } from "./openOutcry.js";

test("resolveOpenOutcryWinner: earliest valid submission wins", () => {
  const submissions = [
    { id: "p1", timeSeconds: 5, valid: true },
    { id: "p2", timeSeconds: 3, valid: true },
    { id: "p3", timeSeconds: 1, valid: false }, // fastest but invalid, doesn't count
    { id: "p4", timeSeconds: 8, valid: true },
  ];
  assert.equal(resolveOpenOutcryWinner(submissions, 30), "p2");
});

test("resolveOpenOutcryWinner: null when nobody submits a valid quote", () => {
  const submissions = [
    { id: "p1", timeSeconds: 5, valid: false },
    { id: "p2", timeSeconds: 3, valid: false },
  ];
  assert.equal(resolveOpenOutcryWinner(submissions, 30), null);
});

test("resolveOpenOutcryWinner: submissions after the time limit don't count", () => {
  const submissions = [
    { id: "p1", timeSeconds: 35, valid: true }, // too late
    { id: "p2", timeSeconds: 20, valid: true },
  ];
  assert.equal(resolveOpenOutcryWinner(submissions, 30), "p2");
});
