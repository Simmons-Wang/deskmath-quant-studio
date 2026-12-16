import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  analyzeProblemTrick,
  buildMistakeReplayConfig,
  buildPatternFocusConfig,
  buildTargetedDrillConfig,
  classifyAttemptError,
  createDefaultDrillConfig,
  generateProblem,
  parseSpokenTranscript,
  TARGETED_DRILLS,
} from "../src/lib/math";
import {
  buildAdversarialMcqOptions,
  buildOtExamConfig,
  buildQuantTrackConfig,
  computeFatigueSummary,
  computeMinuteSplits,
  evaluateIndustryBenchmark,
  evaluateQuantAnswer,
  generateQuantOrStandardProblem,
  OT_EXAM_PRESETS,
  QUANT_TRACKS,
  updateSpacedCard,
} from "../src/lib/quantDrills";
import { askQuantCoach } from "../src/lib/server/gemini";
import { LocalJsonStore } from "../src/lib/server/store";
import {
  MemoryKvBackend,
  OfflineRepository,
  type SyncTransport,
} from "../src/lib/client/offlineStore";

async function run() {
  console.log("==> 1. Testing integer problem generator invariants...");
  const config = createDefaultDrillConfig();
  assert.equal(config.preset, "desk_pro");
  assert.equal(config.format, "timed");
  assert.equal(config.durationSec, 120);
  for (let i = 0; i < 250; i += 1) {
    const p = generateProblem(config);
    assert.ok(Number.isInteger(p.a));
    assert.ok(Number.isInteger(p.b));
    assert.ok(Number.isInteger(p.answer));
    if (p.op === "div") {
      assert.equal(p.a % p.b, 0);
      assert.equal(p.a / p.b, p.answer);
    }
    if (p.op === "sub" && !config.ranges.sub.allowNegative) {
      assert.ok(p.answer >= 0);
    }
  }

  console.log("==> 2. Testing mental math trick synthesizer...");
  const addTrick = analyzeProblemTrick("add", 154, 353, 507);
  assert.equal(addTrick.strategyName, "Left-to-Right Running Sum");
  assert.ok(addTrick.steps.some((s) => s.includes("507")));

  const mulTrick = analyzeProblemTrick("mul", 56, 23, 1288);
  assert.equal(mulTrick.strategyName, "Distributive Left-to-Right Split");
  assert.ok(
    mulTrick.summary.includes("1120") && mulTrick.summary.includes("168"),
  );

  const divTrick = analyzeProblemTrick("div", 1288, 23, 56);
  assert.equal(divTrick.strategyName, "Anchor Chunk + Remainder Peel");
  assert.ok(divTrick.steps.some((s) => s.includes("1150")));

  const sq5Trick = analyzeProblemTrick("mul", 65, 65, 4225);
  assert.equal(sq5Trick.strategyName, "Ends-in-5 Square Rule");
  assert.ok(sq5Trick.steps.some((s) => s.includes("42")));

  const sqTrick = analyzeProblemTrick("mul", 37, 37, 1369);
  assert.equal(sqTrick.strategyName, "Square Anchor (n² = (n−d)(n+d) + d²)");
  assert.ok(sqTrick.summary.includes("1369"));

  const x25Trick = analyzeProblemTrick("mul", 44, 25, 1100);
  assert.equal(x25Trick.strategyName, "Quarter & Shift (×25)");

  console.log("==> 2b. Testing targeted drill generators & mistake replay...");
  for (const meta of TARGETED_DRILLS) {
    const targetedCfg = buildTargetedDrillConfig(meta.id, config);
    for (let i = 0; i < 60; i += 1) {
      const p = generateProblem(targetedCfg);
      assert.ok(Number.isInteger(p.a) && Number.isInteger(p.b) && Number.isInteger(p.answer));
      if (meta.id === "mul_2x1_speed") {
        assert.equal(p.op, "mul");
        assert.ok(Math.min(p.a, p.b) <= 9 && Math.max(p.a, p.b) >= 13);
      } else if (meta.id === "mul_2x2") {
        assert.equal(p.op, "mul");
        assert.ok(p.a >= 13 && p.a <= 89 && p.b >= 13 && p.b <= 89);
        assert.ok(p.a !== p.b && p.a % 10 !== 0 && p.b % 10 !== 0);
      } else if (meta.id === "squares_diff") {
        assert.equal(p.op, "mul");
        assert.ok(p.a === p.b || ((p.a + p.b) % 2 === 0 && ((p.a + p.b) / 2) % 5 === 0));
      } else if (meta.id === "exact_div_sprint") {
        assert.equal(p.op, "div");
        assert.equal(p.a % p.b, 0);
        assert.ok(p.b >= 12 && p.b <= 39);
      } else if (meta.id === "sign_flip") {
        assert.equal(p.op, "sub");
      }
    }
  }

  const patternCfg = buildPatternFocusConfig("3d_borrow", "sub", config);
  for (let i = 0; i < 25; i += 1) {
    const p = generateProblem(patternCfg);
    assert.equal(p.op, "sub");
    assert.ok(p.answer > 0);
  }

  const replayCfg = buildMistakeReplayConfig(
    [
      { op: "mul", a: 56, b: 23 },
      { op: "sub", a: 184, b: 437 },
    ],
    config,
  );
  assert.equal(replayCfg.targetedDrillId, "mistake_replay");
  assert.equal(replayCfg.ranges.sub.allowNegative, true);
  const firstSeed = generateProblem(replayCfg, undefined, { seedIndex: 0 });
  assert.equal(firstSeed.op, "mul");
  assert.equal(firstSeed.a, 56);
  assert.equal(firstSeed.b, 23);

  console.log("==> 2c. Testing OT exams, quant interview tracks, MCQ distractors & SM-2...");
  for (const exam of OT_EXAM_PRESETS) {
    const examCfg = buildOtExamConfig(exam.id, config, { responseFormat: "mcq" });
    for (let i = 0; i < 30; i += 1) {
      const p = generateQuantOrStandardProblem(examCfg);
      assert.ok(p.displayText.length > 0);
      assert.ok(Number.isFinite(p.answer));
      if (p.answerKind !== "comparison") {
        assert.equal(p.mcqOptions?.length, 4);
        assert.equal(p.mcqOptions?.filter((o) => o.isCorrect).length, 1);
      }
    }
  }

  for (const track of QUANT_TRACKS) {
    const trackCfg = buildQuantTrackConfig(track.id, config);
    for (let i = 0; i < 35; i += 1) {
      const p = generateQuantOrStandardProblem(trackCfg);
      assert.ok(p.displayText.length > 0);
      assert.ok(Number.isFinite(p.answer));
      assert.ok(p.trickOverride);
      if (track.id === "quant_chained_audio") {
        assert.ok(p.chainSteps && p.chainSteps.length >= 4);
      }
      const exactRes = evaluateQuantAnswer(p, p.answerDisplay && p.answerKind !== "estimate" ? p.answerDisplay : String(p.answer));
      assert.equal(exactRes.isCorrect, true, `Expected answer ${p.answerDisplay ?? p.answer} to validate for ${p.displayText}`);
    }
  }

  const estProblem = {
    ...generateQuantOrStandardProblem(buildQuantTrackConfig("quant_estimation_ev", config)),
    answer: 10000,
    answerKind: "estimate" as const,
    tolerancePct: 0.03,
  };
  assert.equal(evaluateQuantAnswer(estProblem, "10250").isCorrect, true);
  assert.equal(evaluateQuantAnswer(estProblem, "10800").isCorrect, false);

  const fracProb = {
    ...generateQuantOrStandardProblem(buildQuantTrackConfig("quant_decimals_fracs", config)),
    answer: 5 / 12,
    answerKind: "fraction" as const,
    answerDisplay: "5/12",
  };
  assert.equal(evaluateQuantAnswer(fracProb, "5/12").isCorrect, true);
  assert.equal(evaluateQuantAnswer(fracProb, "10/24").isCorrect, true);

  const mcq = buildAdversarialMcqOptions({
    id: "t1",
    op: "mul",
    a: 56,
    b: 23,
    answer: 1288,
    displayText: "56 × 23",
    spokenText: "56 times 23",
    patternTag: "2d×2d",
  });
  assert.equal(mcq.length, 4);
  assert.equal(new Set(mcq.map((m) => m.label)).size, 4);
  assert.equal(mcq.filter((m) => m.isCorrect).length, 1);

  const card0 = updateSpacedCard(
    null,
    {
      key: "mul:56:23",
      promptText: "56 × 23",
      expectedDisplay: "1288",
      answer: 1288,
      answerKind: "integer",
      op: "mul",
      a: 56,
      b: 23,
      patternTag: "2d×2d",
      trickSummary: "1120 + 168",
      status: "wrong",
      isSlow: false,
    },
    "2026-12-14T10:00:00.000Z",
  );
  assert.equal(card0.box, 1);
  assert.equal(card0.lapses, 1);
  const card1 = updateSpacedCard(
    card0,
    {
      key: "mul:56:23",
      promptText: "56 × 23",
      expectedDisplay: "1288",
      answer: 1288,
      answerKind: "integer",
      op: "mul",
      a: 56,
      b: 23,
      patternTag: "2d×2d",
      trickSummary: "1120 + 168",
      status: "correct",
      isSlow: false,
    },
    "2026-12-14T10:01:00.000Z",
  );
  assert.equal(card1.box, 2);
  assert.equal(card1.intervalDays, 1);

  const splits = computeMinuteSplits(
    [
      { elapsedAtSec: 12, status: "correct", reactionMs: 1400 },
      { elapsedAtSec: 35, status: "correct", reactionMs: 1600 },
      { elapsedAtSec: 75, status: "correct", reactionMs: 2400 },
      { elapsedAtSec: 110, status: "wrong", reactionMs: 2600 },
    ],
    120_000,
  );
  assert.equal(splits.length, 2);
  const fatigue = computeFatigueSummary(splits);
  assert.ok(fatigue && fatigue.decayPct > 0);
  const bench = evaluateIndustryBenchmark({
    preset: "targeted_ot_optiver_80",
    correctCount: 62,
    totalAttempts: 66,
    netScore: 58,
    passTarget: 55,
    ppm: 7.75,
    elapsedMs: 480_000,
  });
  assert.equal(bench.passed, true);

  console.log("==> 3. Testing error taxonomy & spoken transcript parser...");
  assert.equal(
    classifyAttemptError({
      status: "wrong",
      correctAnswer: 507,
      userAnswer: 407,
      reactionMs: 1800,
      targetMs: 3000,
    }),
    "off_by_10_power",
  );
  assert.equal(
    classifyAttemptError({
      status: "correct",
      correctAnswer: 1288,
      userAnswer: 1288,
      reactionMs: 4200,
      targetMs: 3000,
    }),
    "slow_solve",
  );
  assert.deepEqual(parseSpokenTranscript("five hundred and seven"), {
    kind: "number",
    value: 507,
  });
  assert.deepEqual(parseSpokenTranscript("twelve eighty eight"), {
    kind: "number",
    value: 1288,
  });
  assert.deepEqual(parseSpokenTranscript("negative forty two"), {
    kind: "number",
    value: -42,
  });
  assert.deepEqual(parseSpokenTranscript("skip please"), {
    kind: "command",
    command: "skip",
  });

  console.log("==> 4. Testing dual-backend LocalJsonStore & Quant Coach...");
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "deskmath-test-"));
  try {
    const store = new LocalJsonStore(tmpDir);
    const saved = await store.saveSessionWithAttempts({
      mode: "voice_keys",
      preset: "targeted_mul_2x2",
      format: "fixed",
      submissionMode: "enter",
      questionLimit: 3,
      targetMs: 3000,
      operations: ["add", "mul", "div"],
      allowNegative: false,
      elapsedMs: 12000,
      attempts: [
        {
          seq: 1,
          op: "add",
          a: 154,
          b: 353,
          userAnswer: 507,
          status: "correct",
          mode: "voice_keys",
          reactionMs: 1850,
          processingMs: 920,
          firstKeystrokeMs: 1120,
          backspaceCount: 0,
        },
        {
          seq: 2,
          op: "mul",
          a: 56,
          b: 23,
          userAnswer: 1188,
          status: "wrong",
          mode: "voice_keys",
          reactionMs: 3900,
          processingMs: 2800,
          firstKeystrokeMs: 2400,
          backspaceCount: 1,
        },
        {
          seq: 3,
          op: "div",
          a: 1288,
          b: 23,
          userAnswer: 56,
          status: "correct",
          mode: "voice_keys",
          reactionMs: 4100,
          processingMs: 3100,
          firstKeystrokeMs: 2950,
          backspaceCount: 0,
        },
      ],
    });

    assert.equal(saved.session.correctCount, 2);
    assert.equal(saved.session.wrongCount, 1);
    assert.equal(saved.session.slowCorrectCount, 1);
    assert.equal(saved.attempts[1].errorCategory, "off_by_10_power");
    assert.equal(saved.attempts[0].firstKeystrokeMs, 1120);
    assert.equal(saved.attempts[1].backspaceCount, 1);

    const srDeck = await store.getSpacedDeck();
    assert.ok(srDeck.length >= 2);
    assert.ok(srDeck.some((c) => c.key === "mul:56:23" && c.box === 1));

    const issues = await store.getAttempts({ issueFilter: "issues" });
    assert.equal(issues.length, 2);

    const updated = await store.updateAttempt(saved.attempts[1].id, {
      reviewed: true,
      note: "Anchor 1120 first",
    });
    assert.equal(updated?.reviewed, true);
    assert.equal(updated?.note, "Anchor 1120 first");

    const coachReply = await askQuantCoach(store, {
      question: "Why did I miss 56*23?",
      focusAttemptId: saved.attempts[1].id,
    });
    assert.match(coachReply.content, /1288/);
    assert.ok(coachReply.recommendedDrill);

    const updatedSettings = await store.updateSettings({
      aiProvider: "gemini",
      geminiApiKey: "AIzaSyTestSecretKey9876",
    });
    assert.equal(updatedSettings.hasApiKey, true);
    assert.equal(updatedSettings.maskedApiKey, "AIza••••9876");

    await store.writeMedia("tts/sample.mp3", Buffer.from("fake-mp3"), "audio/mpeg");
    const media = await store.readMedia("tts/sample.mp3");
    assert.equal(media?.contentType, "audio/mpeg");
    assert.equal(media?.buffer.toString(), "fake-mp3");

    console.log("==> 5. Testing trading game session persistence...");
    const g1 = await store.saveGameSession({
      gameId: "etf_arbitrage",
      mode: "standard",
      difficulty: "Medium",
      rounds: 6,
      netPnl: 124.5,
      unit: "usd",
      place: 1,
      accuracyPct: 83.33,
      avgSpeedSec: 4.2,
      metrics: { correctCount: 5, skipped: 1 },
    });
    const g2 = await store.saveGameSession({
      gameId: "trading_game",
      mode: "open_outcry",
      difficulty: "Easy",
      rounds: 4,
      netPnl: -32,
      unit: "pts",
      place: 3,
      accuracyPct: 50,
      avgSpeedSec: null,
      metrics: { finalScore: 468 },
    });
    const g3 = await store.saveGameSession({
      gameId: "etf_arbitrage",
      mode: "standard",
      difficulty: "Hard",
      rounds: 8,
      netPnl: 210,
      unit: "usd",
      place: 2,
      accuracyPct: 75,
      avgSpeedSec: 3.1,
      metrics: { correctCount: 6, skipped: 0 },
    });
    assert.ok(g1.id && g2.id && g3.id);

    const allGameSessions = await store.getGameSessions(10);
    assert.equal(allGameSessions.length, 3);
    const etfOnly = await store.getGameSessions(10, "etf_arbitrage");
    assert.equal(etfOnly.length, 2);

    const gameSummary = await store.getGameStatsSummary();
    assert.equal(gameSummary.totalSessions, 3);
    assert.equal(gameSummary.byGame.etf_arbitrage.sessions, 2);
    assert.equal(gameSummary.byGame.etf_arbitrage.bestPnl, 210);
    assert.equal(gameSummary.byGame.etf_arbitrage.latestPnl, 210);
    assert.equal(gameSummary.byGame.etf_arbitrage.avgPnl, 167.25);
    assert.equal(gameSummary.byGame.etf_arbitrage.winCount, 1);
    assert.equal(gameSummary.byGame.trading_game.sessions, 1);
    assert.equal(gameSummary.byGame.market_game.sessions, 0);

    const exported = await store.exportAllData();
    assert.equal(exported.gameSessions.length, 3);

    await store.resetTrainingData();
    const afterReset = await store.getGameSessions(10);
    assert.equal(afterReset.length, 0);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }

  console.log("==> 6. Testing OfflineRepository & FIFO sync queue...");
  const repo = new OfflineRepository(new MemoryKvBackend());
  const offlineSessionRes = await repo.recordSessionOffline({
    mode: "visual",
    preset: "custom",
    format: "fixed",
    submissionMode: "enter",
    questionLimit: 2,
    targetMs: 3500,
    operations: ["mul", "add"],
    allowNegative: false,
    elapsedMs: 9000,
    attempts: [
      {
        seq: 1,
        op: "mul",
        a: 56,
        b: 23,
        userAnswer: 1280,
        status: "wrong",
        mode: "visual",
        reactionMs: 4100,
      },
      {
        seq: 2,
        op: "add",
        a: 154,
        b: 353,
        userAnswer: 507,
        status: "correct",
        mode: "visual",
        reactionMs: 2200,
      },
    ],
  });
  assert.equal(offlineSessionRes.session.totalAttempts, 2);
  assert.equal(offlineSessionRes.session.wrongCount, 1);
  assert.equal(await repo.getPendingCount(), 1);

  const offlineOv = await repo.readOverview();
  assert.equal(offlineOv.totalSessions, 1);
  assert.equal(offlineOv.totalAttempts, 2);
  assert.equal(offlineOv.unreviewedIssuesCount, 1);

  const offlineDeck = await repo.readSpacedDeck();
  assert.equal(offlineDeck.summary.total, 1);

  const localWrongId = offlineSessionRes.attempts[0].id;
  const updatedAttempt = await repo.recordAttemptUpdateOffline(localWrongId, {
    reviewed: true,
    note: "56*20 + 56*3 = 1120 + 168",
  });
  assert.equal(updatedAttempt.attempt.reviewed, true);
  assert.equal(await repo.getPendingCount(), 2);

  const offlineGame = await repo.recordGameSessionOffline({
    gameId: "etf_arbitrage",
    mode: "standard",
    difficulty: "Easy",
    rounds: 4,
    netPnl: 150,
    unit: "usd",
    place: 1,
  });
  assert.equal(offlineGame.summary.totalSessions, 1);
  assert.equal(await repo.getPendingCount(), 3);

  const offlineSettings = await repo.recordSettingsOffline({
    targetMs: 2800,
    soundEnabled: false,
  });
  assert.equal(offlineSettings.targetMs, 2800);
  assert.equal(offlineSettings.soundEnabled, false);
  await assert.rejects(
    () => repo.recordSettingsOffline({ geminiApiKey: "secret" }),
    /Connect to the internet/,
  );

  const coachExchange = await repo.recordCoachExchangeOffline(
    "How do I calculate 56*23 faster?",
  );
  assert.ok(coachExchange.assistantMessage.content.includes("1288"));
  assert.ok(coachExchange.assistantMessage.modelUsed?.includes("offline"));
  assert.equal((await repo.readCoachMessages()).length, 2);

  // Verify FIFO flush remaps localAttemptIds -> server IDs and pauses safely on auth error
  const patchedIds: string[] = [];
  let failAuth = true;
  const mockTransport: SyncTransport = {
    saveSession: async (payload) => {
      return {
        session: {
          ...offlineSessionRes.session,
          id: "server-session-1",
          mode: payload.mode,
        },
        attempts: offlineSessionRes.attempts.map((a, idx) => ({
          ...a,
          id: `server-att-${idx + 1}`,
          sessionId: "server-session-1",
        })),
      };
    },
    saveGameSession: async () => {
      if (failAuth) {
        const err = new Error("Unauthorized") as Error & { status: number };
        err.status = 401;
        throw err;
      }
      return {
        session: { ...offlineGame.session, id: "server-game-1" },
        summary: offlineGame.summary,
      };
    },
    updateAttempt: async (id, patch) => {
      patchedIds.push(id);
      return {
        attempt: {
          ...offlineSessionRes.attempts[0],
          id,
          reviewed: Boolean(patch.reviewed),
          note: patch.note ?? null,
        },
      };
    },
    updateSettings: async () => offlineSettings,
  };

  const firstFlush = await repo.flushQueue(mockTransport, () => false);
  assert.equal(firstFlush.synced, 2); // saveSession + updateAttempt
  assert.equal(firstFlush.pausedReason, "auth");
  assert.deepEqual(patchedIds, ["server-att-1"]);
  assert.equal(await repo.getPendingCount(), 2); // saveGameSession + updateSettings remain

  failAuth = false;
  const secondFlush = await repo.flushQueue(mockTransport, () => false);
  assert.equal(secondFlush.synced, 2);
  assert.equal(secondFlush.pausedReason, "none");
  assert.equal(await repo.getPendingCount(), 0);

  console.log("ALL DOMAIN & STORAGE UNIT TESTS PASSED!");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
