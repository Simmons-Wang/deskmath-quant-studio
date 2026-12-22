import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSeededRng } from "./cards";
import {
  countRangeCombos,
  generatePreflopSpot,
  getRangeMatrix,
  parseRangeTokens,
} from "./preflopRanges";

describe("pokerGame/preflopRanges", () => {
  it("parses compact poker range syntax accurately", () => {
    const parsed = parseRangeTokens("AA-JJ, AKs-ATs, A5s-A3s, KQo");
    assert.equal(parsed.has("AA"), true);
    assert.equal(parsed.has("QQ"), true);
    assert.equal(parsed.has("JJ"), true);
    assert.equal(parsed.has("TT"), false);
    assert.equal(parsed.has("AKs"), true);
    assert.equal(parsed.has("ATs"), true);
    assert.equal(parsed.has("A9s"), false);
    assert.equal(parsed.has("A4s"), true);
    assert.equal(parsed.has("KQo"), true);
  });

  it("builds valid 13x13 matrices and preserves positional RFI monotonicity", () => {
    for (const id of ["rfi_utg", "rfi_hj", "rfi_co", "rfi_btn", "rfi_sb"]) {
      const matrix = getRangeMatrix(id);
      assert.equal(matrix.length, 13);
      for (const row of matrix) {
        assert.equal(row.length, 13);
      }
      assert.equal(matrix[0][0].notation, "AA");
      assert.equal(matrix[0][1].notation, "AKs");
      assert.equal(matrix[1][0].notation, "AKo");
      assert.equal(matrix[12][12].notation, "22");
    }

    const utg = countRangeCombos("rfi_utg", "raise");
    const hj = countRangeCombos("rfi_hj", "raise");
    const co = countRangeCombos("rfi_co", "raise");
    const btn = countRangeCombos("rfi_btn", "raise");

    assert.ok(utg < hj, `Expected UTG (${utg}) < HJ (${hj})`);
    assert.ok(hj < co, `Expected HJ (${hj}) < CO (${co})`);
    assert.ok(co < btn, `Expected CO (${co}) < BTN (${btn})`);
  });

  it("generates deterministic, valid preflop spots across all difficulties", () => {
    for (const diff of ["easy", "medium", "hard"] as const) {
      const rng = createSeededRng(1000 + diff.length);
      for (let i = 0; i < 20; i += 1) {
        const spot = generatePreflopSpot(diff, rng);
        assert.notEqual(spot.heroCards[0].id, spot.heroCards[1].id);
        assert.ok(spot.options.length >= 2);
        assert.ok(spot.acceptableActions.includes(spot.bestAction));
        assert.ok(spot.strategyBullets.length >= 1);
      }
    }
  });
});
