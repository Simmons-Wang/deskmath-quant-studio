import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cardFromCode } from "./cards";
import {
  analyzeDraws,
  evaluateBest5,
  evaluateBest5Score,
  HandCategory,
} from "./evaluator";

const hand = (...codes: string[]) => codes.map(cardFromCode);

describe("pokerGame/evaluator", () => {
  it("ranks all 9 hand categories plus Royal Flush strictly", () => {
    const highCard = evaluateBest5(hand("As", "Kd", "9c", "6h", "2s"));
    const onePair = evaluateBest5(hand("Ah", "Ad", "9c", "6h", "2s"));
    const twoPair = evaluateBest5(hand("Ah", "Ad", "9c", "9h", "2s"));
    const trips = evaluateBest5(hand("Ah", "Ad", "As", "9c", "2s"));
    const straight = evaluateBest5(hand("Ts", "9d", "8c", "7h", "6s"));
    const flush = evaluateBest5(hand("As", "Js", "9s", "5s", "2s"));
    const fullHouse = evaluateBest5(hand("Ah", "Ad", "As", "9c", "9h"));
    const quads = evaluateBest5(hand("Ah", "Ad", "As", "Ac", "2s"));
    const straightFlush = evaluateBest5(hand("9s", "8s", "7s", "6s", "5s"));
    const royalFlush = evaluateBest5(hand("As", "Ks", "Qs", "Js", "Ts"));

    assert.equal(highCard.category, HandCategory.HighCard);
    assert.equal(onePair.category, HandCategory.OnePair);
    assert.equal(twoPair.category, HandCategory.TwoPair);
    assert.equal(trips.category, HandCategory.ThreeOfAKind);
    assert.equal(straight.category, HandCategory.Straight);
    assert.equal(flush.category, HandCategory.Flush);
    assert.equal(fullHouse.category, HandCategory.FullHouse);
    assert.equal(quads.category, HandCategory.FourOfAKind);
    assert.equal(straightFlush.category, HandCategory.StraightFlush);
    assert.equal(royalFlush.label, "Royal Flush");

    const ordered = [
      highCard,
      onePair,
      twoPair,
      trips,
      straight,
      flush,
      fullHouse,
      quads,
      straightFlush,
      royalFlush,
    ];
    for (let i = 1; i < ordered.length; i += 1) {
      assert.ok(
        ordered[i].score > ordered[i - 1].score,
        `${ordered[i].label} should beat ${ordered[i - 1].label}`,
      );
      assert.equal(
        ordered[i].score,
        evaluateBest5Score(
          [
            hand("As", "Kd", "9c", "6h", "2s"),
            hand("Ah", "Ad", "9c", "6h", "2s"),
            hand("Ah", "Ad", "9c", "9h", "2s"),
            hand("Ah", "Ad", "As", "9c", "2s"),
            hand("Ts", "9d", "8c", "7h", "6s"),
            hand("As", "Js", "9s", "5s", "2s"),
            hand("Ah", "Ad", "As", "9c", "9h"),
            hand("Ah", "Ad", "As", "Ac", "2s"),
            hand("9s", "8s", "7s", "6s", "5s"),
            hand("As", "Ks", "Qs", "Js", "Ts"),
          ][i],
        ),
      );
    }
  });

  it("handles wheel straight (A-2-3-4-5) vs 6-high straight and forbids wrap-around", () => {
    const wheel = evaluateBest5(hand("As", "2d", "3c", "4h", "5s"));
    const sixHigh = evaluateBest5(hand("2d", "3c", "4h", "5s", "6d"));
    const nonWrap = evaluateBest5(hand("Qs", "Kd", "Ac", "2h", "3s"));

    assert.equal(wheel.category, HandCategory.Straight);
    assert.deepEqual(wheel.kickers, [5]);
    assert.ok(sixHigh.score > wheel.score);
    assert.equal(nonWrap.category, HandCategory.HighCard);
  });

  it("does NOT falsely detect straight flush from flush + off-suit straight cards", () => {
    const mixed = evaluateBest5(hand("As", "Ks", "Qs", "Js", "9s", "Th", "2c"));
    assert.equal(mixed.category, HandCategory.Flush);
    assert.equal(mixed.score, evaluateBest5Score(hand("As", "Ks", "Qs", "Js", "9s", "Th", "2c")));
  });

  it("picks optimal 7-card kickers for 3-pair, dual-trips full house, and quads+trips", () => {
    // AA KK QQ 5 -> Two Pair Aces & Kings with Queen kicker
    const threePair = evaluateBest5(hand("As", "Ad", "Ks", "Kd", "Qs", "Qd", "5c"));
    assert.equal(threePair.category, HandCategory.TwoPair);
    assert.deepEqual(threePair.kickers, [14, 13, 12]);
    assert.equal(
      threePair.score,
      evaluateBest5Score(hand("As", "Ad", "Ks", "Kd", "Qs", "Qd", "5c")),
    );

    // AAA KKK 2 -> Full House Aces full of Kings
    const dualTrips = evaluateBest5(hand("As", "Ad", "Ah", "Ks", "Kd", "Kh", "2c"));
    assert.equal(dualTrips.category, HandCategory.FullHouse);
    assert.deepEqual(dualTrips.kickers, [14, 13]);
    assert.equal(
      dualTrips.score,
      evaluateBest5Score(hand("As", "Ad", "Ah", "Ks", "Kd", "Kh", "2c")),
    );

    // AAAA KKK -> Quads Aces with King kicker
    const quadsTrips = evaluateBest5(hand("As", "Ad", "Ah", "Ac", "Ks", "Kd", "Kh"));
    assert.equal(quadsTrips.category, HandCategory.FourOfAKind);
    assert.deepEqual(quadsTrips.kickers, [14, 13]);
    assert.equal(
      quadsTrips.score,
      evaluateBest5Score(hand("As", "Ad", "Ah", "Ac", "Ks", "Kd", "Kh")),
    );
  });

  it("detects flush draw, OESD, combo draw, and gutshot accurately", () => {
    const fd = analyzeDraws(
      [cardFromCode("As"), cardFromCode("Js")],
      hand("Ks", "8s", "4d"),
    );
    assert.equal(fd.flushDraw, true);
    assert.equal(fd.straightDrawType, "none");
    assert.equal(fd.estimatedDrawOuts, 9);

    const oesd = analyzeDraws(
      [cardFromCode("Td"), cardFromCode("9c")],
      hand("8s", "7h", "2d"),
    );
    assert.equal(oesd.flushDraw, false);
    assert.equal(oesd.straightDrawType, "oesd");
    assert.equal(oesd.estimatedDrawOuts, 8);

    const combo = analyzeDraws(
      [cardFromCode("Js"), cardFromCode("Ts")],
      hand("9s", "8s", "3d"),
    );
    assert.equal(combo.flushDraw, true);
    assert.equal(combo.straightDrawType, "oesd");
    assert.equal(combo.estimatedDrawOuts, 15);
    assert.equal(combo.handTier, "draw");

    const gut = analyzeDraws(
      [cardFromCode("Td"), cardFromCode("8c")],
      hand("Js", "7h", "2d"),
    );
    assert.equal(gut.straightDrawType, "gutshot");
    assert.equal(gut.estimatedDrawOuts, 4);
  });
});
