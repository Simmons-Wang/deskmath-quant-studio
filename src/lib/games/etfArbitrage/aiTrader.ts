import type { Rng } from "./basket";
import type { TradeAction } from "./scoring";

export interface AiPersonality {
  id: string;
  name: string;
  accuracy: number;
  reactionRange: [number, number];
  unitsRange: [number, number];
}

export interface AiDecision {
  action: TradeAction;
  reactionTime: number;
  units: number;
}

export const AI_PERSONALITIES: AiPersonality[] = [
  {
    id: "skyler",
    name: "Skyler",
    accuracy: 0.9,
    reactionRange: [2, 6],
    unitsRange: [8, 16],
  },
  {
    id: "parker",
    name: "Parker",
    accuracy: 0.72,
    reactionRange: [4, 11],
    unitsRange: [4, 12],
  },
  {
    id: "riley",
    name: "Riley",
    accuracy: 0.55,
    reactionRange: [6, 16],
    unitsRange: [3, 10],
  },
];

/**
 * Decides one AI's action for a round. With probability `accuracy` it takes
 * the objectively correct action (including a correct skip); otherwise it
 * picks a plausible wrong move (trades when it should've skipped, skips
 * when it should've traded, or trades the wrong direction).
 */
export function decideAiAction(
  ai: AiPersonality,
  {
    correct,
  }: { nav?: number; bid?: number; ask?: number; correct: TradeAction },
  rng: Rng,
): AiDecision {
  const takesCorrectAction = rng() < ai.accuracy;
  let action: TradeAction = correct;

  if (!takesCorrectAction) {
    const alternatives = (["buy", "sell", "skip"] as const).filter(
      (a) => a !== correct,
    );
    action = alternatives[Math.floor(rng() * alternatives.length)];
  }

  const reactionTime = round1(
    ai.reactionRange[0] + rng() * (ai.reactionRange[1] - ai.reactionRange[0]),
  );
  const units =
    action === "skip"
      ? 0
      : Math.round(
          ai.unitsRange[0] + rng() * (ai.unitsRange[1] - ai.unitsRange[0]),
        );

  return { action, reactionTime, units };
}

/** Scales an AI's reaction-time range down as difficulty sharpness increases. */
export function sharpenedAi(
  ai: AiPersonality,
  aiSharpness: number,
): AiPersonality {
  const speedFactor = 1 - aiSharpness * 0.5;
  const accuracyBoost = ai.accuracy + aiSharpness * 0.15;
  return {
    ...ai,
    accuracy: Math.min(0.97, accuracyBoost),
    reactionRange: [
      ai.reactionRange[0] * speedFactor,
      ai.reactionRange[1] * speedFactor,
    ],
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
