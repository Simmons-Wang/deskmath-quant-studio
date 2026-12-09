// A "randomizer" is the pluggable source of a round's hidden/revealed outcomes
// (a card hand, a set of coin flips, a set of dice). Every game mode (Taking,
// Making) is written only against this interface, never against a specific
// game's internals — that's what lets a new randomizer (coin, dice, ...) work
// with the existing modes for free.
//
// A randomizer implementation must provide:
//
//   id            string   unique key, e.g. "cards"
//   label         string   display name, e.g. "Cards"
//   minUnits      number   smallest valid "number of units" setting
//   maxUnits      number   largest valid "number of units" setting
//   evPerUnit     number   expected value of a single unrevealed unit
//   deal(numUnits, rng) -> Unit[]
//       Deals a fresh hand of numUnits units. Each Unit is a plain object with
//       at least { value: number, hidden: boolean } plus whatever extra fields
//       the renderer needs (suit, rank, dieFace, ...). Must call rng() (see
//       below) for all randomness so results are reproducible under test.
//
// `rng` is a zero-arg function returning a float in [0, 1) — pass Math.random
// in production, a seeded generator in tests.

/** @typedef {{ value: number, hidden: boolean, [key: string]: any }} Unit */

/**
 * @typedef {Object} Randomizer
 * @property {string} id
 * @property {string} label
 * @property {number} minUnits
 * @property {number} maxUnits
 * @property {number} evPerUnit
 * @property {(numUnits: number, rng: () => number) => Unit[]} deal
 */

const registry = new Map();

/** @param {Randomizer} randomizer */
export function registerRandomizer(randomizer) {
  registry.set(randomizer.id, randomizer);
}

/** @returns {Randomizer} */
export function getRandomizer(id) {
  const r = registry.get(id);
  if (!r) throw new Error(`Unknown randomizer: ${id}`);
  return r;
}

/** @returns {Randomizer[]} */
export function listRandomizers() {
  return [...registry.values()];
}
