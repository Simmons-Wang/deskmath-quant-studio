// Simulated AI opponents. Each has a fixed personality (accuracy, reaction
// speed range, sizing) and decides independently each round using the same
// scoring rules as the player, so the speed-bonus race and leaderboard feel
// meaningful. Pure logic, no DOM/timers — reaction time is a number of
// seconds the UI layer uses to schedule when the AI's decision "lands".

export const AI_PERSONALITIES = [
  { id: "skyler", name: "Skyler", accuracy: 0.9, reactionRange: [2, 6], unitsRange: [8, 16] },
  { id: "parker", name: "Parker", accuracy: 0.72, reactionRange: [4, 11], unitsRange: [4, 12] },
  { id: "riley", name: "Riley", accuracy: 0.55, reactionRange: [6, 16], unitsRange: [3, 10] },
];

/**
 * Decides one AI's action for a round. With probability `accuracy` it takes
 * the objectively correct action (including a correct skip); otherwise it
 * picks a plausible wrong move (trades when it should've skipped, skips
 * when it should've traded, or trades the wrong direction).
 */
export function decideAiAction(ai, { nav, bid, ask, correct }, rng) {
  const takesCorrectAction = rng() < ai.accuracy;
  let action = correct;

  if (!takesCorrectAction) {
    const alternatives = ["buy", "sell", "skip"].filter((a) => a !== correct);
    action = alternatives[Math.floor(rng() * alternatives.length)];
  }

  const reactionTime = round1(
    ai.reactionRange[0] + rng() * (ai.reactionRange[1] - ai.reactionRange[0])
  );
  const units = action === "skip"
    ? 0
    : Math.round(ai.unitsRange[0] + rng() * (ai.unitsRange[1] - ai.unitsRange[0]));

  return { action, reactionTime, units };
}

/** Scales an AI's reaction-time range down as difficulty sharpness increases. */
export function sharpenedAi(ai, aiSharpness) {
  const speedFactor = 1 - aiSharpness * 0.5; // sharper -> faster (smaller times)
  const accuracyBoost = ai.accuracy + aiSharpness * 0.15;
  return {
    ...ai,
    accuracy: Math.min(0.97, accuracyBoost),
    reactionRange: [ai.reactionRange[0] * speedFactor, ai.reactionRange[1] * speedFactor],
  };
}

function round1(n) {
  return Math.round(n * 10) / 10;
}
