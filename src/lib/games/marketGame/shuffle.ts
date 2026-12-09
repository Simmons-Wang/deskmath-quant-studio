import type { Rng } from "./randomizer";

/** Fisher-Yates shuffle. Does not mutate the input; returns a new array. */
export function shuffle<T>(arr: readonly T[], rng: Rng): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Picks a random hidden-count in [1, numUnits - 1] and returns the Set of
 * indices (into a length-numUnits array) that should be hidden. Guarantees at
 * least one hidden and at least one revealed unit.
 */
export function pickHiddenIndices(numUnits: number, rng: Rng): Set<number> {
  if (numUnits < 2) {
    throw new Error("need at least 2 units to have both hidden and revealed");
  }
  const hiddenCount = 1 + Math.floor(rng() * (numUnits - 1));
  const order = shuffle([...Array(numUnits).keys()], rng);
  return new Set(order.slice(0, hiddenCount));
}
