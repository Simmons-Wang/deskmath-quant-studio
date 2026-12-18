import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyAttemptError,
  createDefaultDrillConfig,
  formatPatternLabel,
  formatPresetLabel,
} from "./math";
import {
  buildProbDrillConfig,
  generateProbDrillProblem,
  generateProbProblemByPattern,
  isProbDrillId,
  isProbPatternTag,
  mapPatternTagToProbTopic,
  PROB_DRILLS,
} from "./probDrills";
import {
  buildAdversarialMcqOptions,
  evaluateIndustryBenchmark,
  evaluateQuantAnswer,
  generateQuantOrStandardProblem,
} from "./quantDrills";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

test("probability & EV generators satisfy range, rational, MCQ, and grading invariants", () => {
  const rng = mulberry32(20261217);
  const difficulties = ["core", "desk", "interview"] as const;
  const seenPatternTags = new Set<string>();
  let sawNegativeEv = false;
  let sawPositiveEv = false;

  for (const drill of PROB_DRILLS) {
    assert.equal(isProbDrillId(drill.id), true);
    assert.ok(formatPresetLabel(`targeted_${drill.id}`).length > 0);

    for (const diff of difficulties) {
      for (let i = 0; i < 50; i += 1) {
        const p = generateProbDrillProblem(drill.id, diff, rng);
        assert.ok(Number.isFinite(p.answer), `Non-finite answer on ${drill.id}`);
        assert.ok(p.promptContext && p.promptContext.length > 0);
        assert.ok(p.displayText.length > 0);
        assert.ok(p.trickOverride && p.trickOverride.steps.length > 0);
        assert.equal(isProbPatternTag(p.patternTag), true);
        assert.ok(mapPatternTagToProbTopic(p.patternTag) !== null);
        seenPatternTags.add(p.patternTag);

        const label = formatPatternLabel(p.patternTag);
        assert.ok(!label.includes("_"), `Unmapped pattern label for ${p.patternTag}`);

        if (p.answerKind === "probability") {
          assert.ok(
            p.answer > 0 && p.answer <= 1,
            `Probability ${p.answer} out of (0,1] for ${p.promptContext} ${p.displayText}`,
          );
          assert.ok(p.answerDisplay, "Expected answerDisplay for probability");
          if (p.answerDisplay.includes("/")) {
            const [ns, ds] = p.answerDisplay.split("/");
            const n = Number.parseInt(ns, 10);
            const d = Number.parseInt(ds, 10);
            assert.equal(gcd(n, d), 1, `Unreduced fraction ${p.answerDisplay}`);
            assert.ok(n > 0 && d > 1 && n < d);
            // Equivalent unreduced fraction must pass
            assert.equal(evaluateQuantAnswer(p, `${n * 2}/${d * 2}`).isCorrect, true);
          }
          // Canonical, 3-decimal, and percentage inputs must pass
          assert.equal(
            evaluateQuantAnswer(p, p.answerDisplay).isCorrect,
            true,
            `Canonical answer failed: ${p.answerDisplay}`,
          );
          assert.equal(
            evaluateQuantAnswer(p, p.answer.toFixed(3)).isCorrect,
            true,
            `3-decimal answer failed for ${p.answerDisplay}`,
          );
          assert.equal(
            evaluateQuantAnswer(p, `${(p.answer * 100).toFixed(2)}%`).isCorrect,
            true,
            `Percent answer failed for ${p.answerDisplay}`,
          );

          // Bare integer like "25" without % must fail
          if (p.answer !== 25) {
            assert.equal(evaluateQuantAnswer(p, "25").isCorrect, false);
          }
          // Complement must fail unless p === 0.5
          if (Math.abs(p.answer - 0.5) > 0.01) {
            assert.equal(
              evaluateQuantAnswer(p, (1 - p.answer).toFixed(6)).isCorrect,
              false,
            );
          }
        } else {
          if (p.answer < 0) sawNegativeEv = true;
          if (p.answer > 0) sawPositiveEv = true;
          const expected = p.answerDisplay ?? String(p.answer);
          assert.equal(
            evaluateQuantAnswer(p, expected).isCorrect,
            true,
            `Expected ${expected} to validate for ${p.displayText}`,
          );
          if (expected.includes("/")) {
            assert.equal(
              evaluateQuantAnswer(p, p.answer.toFixed(3)).isCorrect,
              true,
            );
          }
        }

        // Adversarial MCQ invariants
        const mcq = buildAdversarialMcqOptions(p);
        assert.equal(mcq.length, 4);
        assert.equal(new Set(mcq.map((m) => m.label)).size, 4);
        assert.equal(mcq.filter((m) => m.isCorrect).length, 1);

        if (p.answerKind === "probability") {
          for (const opt of mcq) {
            const ev = evaluateQuantAnswer(p, opt.value);
            assert.equal(ev.valid, true, `Invalid probability MCQ option ${opt.label}`);
            assert.ok(
              ev.numericValue !== null && ev.numericValue > 0 && ev.numericValue <= 1,
              `Out-of-range probability MCQ option ${opt.label} for ${p.displayText}`,
            );
          }
        }
      }
    }
  }

  assert.equal(sawNegativeEv, true, "Expected EV drills to produce negative EVs");
  assert.equal(sawPositiveEv, true, "Expected EV drills to produce positive EVs");

  // Pattern focus round-trip across every seen probability/EV patternTag
  const baseCfg = createDefaultDrillConfig();
  for (const tag of seenPatternTags) {
    const generated = generateProbProblemByPattern(tag, "desk", rng);
    assert.ok(generated, `Failed pattern generator for ${tag}`);
    const viaUnified = generateQuantOrStandardProblem({
      ...baseCfg,
      preset: "targeted",
      targetedDrillId: "pattern_focus",
      targetPatternTag: tag,
    });
    assert.ok(viaUnified.promptContext && viaUnified.displayText);
  }
});

test("buildProbDrillConfig & error taxonomy handle probability/EV nuances", () => {
  const base = createDefaultDrillConfig();
  const sprintCfg = buildProbDrillConfig("prob_quick_mix", base, {
    difficulty: "interview",
    responseFormat: "mcq",
    timedSprint: true,
  });
  assert.equal(sprintCfg.format, "timed");
  assert.equal(sprintCfg.responseFormat, "mcq");
  assert.equal(sprintCfg.probDifficulty, "interview");
  assert.equal(sprintCfg.targetMs, 6800);

  const gauntletCfg = buildProbDrillConfig("prob_interview_gauntlet", base, {
    responseFormat: "mcq",
    strictHideAnswer: true,
  });
  assert.equal(gauntletCfg.format, "timed");
  assert.equal(gauntletCfg.examRule?.passTarget, 14);
  assert.equal(gauntletCfg.examRule?.wrongPts, -0.5);

  const bench = evaluateIndustryBenchmark({
    preset: "targeted_prob_interview_gauntlet",
    correctCount: 16,
    totalAttempts: 18,
    netScore: 15,
    passTarget: 14,
    ppm: 5.3,
    elapsedMs: 180_000,
  });
  assert.equal(bench.passed, true);
  assert.equal(bench.benchmarkName, "Prob & EV Interview Gauntlet");

  // Error taxonomy for probabilities
  assert.equal(
    classifyAttemptError({
      status: "wrong",
      correctAnswer: 1 / 3,
      userAnswer: 2 / 3,
      reactionMs: 2500,
      targetMs: 6000,
      answerKind: "probability",
    }),
    "complement_error",
  );
  assert.equal(
    classifyAttemptError({
      status: "wrong",
      correctAnswer: 0.25,
      userAnswer: 25,
      reactionMs: 2500,
      targetMs: 6000,
      answerKind: "probability",
    }),
    "magnitude_error",
  );
  assert.equal(
    classifyAttemptError({
      status: "wrong",
      correctAnswer: 5 / 12,
      userAnswer: 1 / 4,
      reactionMs: 2500,
      targetMs: 6000,
      answerKind: "probability",
    }),
    "prob_formula_error",
  );
});
