import { test } from "node:test";
import assert from "node:assert/strict";
import {
  grossPnl,
  netPnl,
  correctAction,
  isActionCorrect,
  speedBonusWinner,
  TRANSACTION_COST,
  type SpeedParticipant,
} from "./scoring";

test("grossPnl: buy profits when nav > ask, loses when nav < ask", () => {
  assert.equal(grossPnl({ side: "buy", nav: 237.5, ask: 233.4, bid: 233.2, units: 10 }), 41);
  assert.equal(grossPnl({ side: "buy", nav: 100, ask: 105, bid: 104, units: 10 }), -50);
});

test("grossPnl: sell profits when nav < bid, loses when nav > bid", () => {
  assert.equal(grossPnl({ side: "sell", nav: 100, bid: 108, ask: 109, units: 10 }), 80);
  assert.equal(grossPnl({ side: "sell", nav: 110, bid: 108, ask: 109, units: 10 }), -20);
});

test("netPnl: matches the spec's worked example exactly", () => {
  const { gross, netBeforeBonus, net } = netPnl({
    side: "buy",
    nav: 237.5,
    bid: 233.2,
    ask: 233.4,
    units: 10,
    isFirst: true,
  });
  assert.equal(gross, 41.0);
  assert.equal(netBeforeBonus, 31.0);
  assert.equal(net, 37.2);
});

test("netPnl: no bonus when not first", () => {
  const { net, netBeforeBonus } = netPnl({
    side: "buy",
    nav: 237.5,
    bid: 233.2,
    ask: 233.4,
    units: 10,
    isFirst: false,
  });
  assert.equal(net, netBeforeBonus);
  assert.equal(net, 31.0);
});

test("netPnl: transaction cost always applied on a real trade, win or lose", () => {
  const losing = netPnl({ side: "buy", nav: 100, bid: 99, ask: 105, units: 1, isFirst: false });
  assert.equal(losing.gross, -5);
  assert.equal(losing.netBeforeBonus, -15);
});

test("correctAction: buy correct only when edge exceeds $10 flat fee", () => {
  assert.equal(correctAction({ nav: 120, bid: 100, ask: 109 }), "buy");
  assert.equal(correctAction({ nav: 110.5, bid: 100, ask: 100.4 }), "buy");
  assert.equal(correctAction({ nav: 109.9, bid: 100, ask: 100 }), "skip");
});

test("correctAction: boundary at exactly $10 edge is skip (must exceed, not equal)", () => {
  assert.equal(correctAction({ nav: 110, bid: 90, ask: 100 }), "skip");
});

test("correctAction: sell correct only when edge exceeds $10 flat fee", () => {
  assert.equal(correctAction({ nav: 100, bid: 111, ask: 120 }), "sell");
  assert.equal(correctAction({ nav: 100, bid: 109.5, ask: 120 }), "skip");
});

test("correctAction: skip correct when nav is within the bid/ask band or edge too small", () => {
  assert.equal(correctAction({ nav: 105, bid: 100, ask: 110 }), "skip");
});

test("isActionCorrect: agrees with correctAction", () => {
  const round = { nav: 250, bid: 233.2, ask: 233.4 };
  assert.equal(isActionCorrect("buy", round), true);
  assert.equal(isActionCorrect("sell", round), false);
  assert.equal(isActionCorrect("skip", round), false);
});

test("speedBonusWinner: fastest non-skip participant wins", () => {
  const participants: SpeedParticipant[] = [
    { id: "you", action: "buy", reactionTime: 5 },
    { id: "skyler", action: "buy", reactionTime: 3 },
    { id: "parker", action: "skip", reactionTime: 1 },
    { id: "riley", action: "sell", reactionTime: 8 },
  ];
  assert.equal(speedBonusWinner(participants), "skyler");
});

test("speedBonusWinner: null when everyone skips", () => {
  const participants: SpeedParticipant[] = [
    { id: "you", action: "skip", reactionTime: 5 },
    { id: "skyler", action: "skip", reactionTime: 3 },
  ];
  assert.equal(speedBonusWinner(participants), null);
});

test("TRANSACTION_COST is $10 as specified", () => {
  assert.equal(TRANSACTION_COST, 10);
});
