// Wires each randomizer (games/*.js) to its visual renderer (ui/*Renderer.js)
// and registers it with the engine's randomizer registry. Adding a new game
// means: write games/newGame.js implementing the Randomizer interface, write
// ui/newGameRenderer.js implementing { faceHTML(unit), backHTML() }, then add
// one entry here.

import { registerRandomizer } from "../engine/randomizer.js";
import { cardsRandomizer } from "../games/cards.js";
import { coinRandomizer } from "../games/coin.js";
import { diceRandomizer } from "../games/dice.js";
import { cardRenderer } from "./cardRenderer.js";
import { coinRenderer } from "./coinRenderer.js";
import { diceRenderer } from "./diceRenderer.js";

export const CATALOG = [
  { randomizer: cardsRandomizer, renderer: cardRenderer },
  { randomizer: coinRandomizer, renderer: coinRenderer },
  { randomizer: diceRandomizer, renderer: diceRenderer },
];

for (const entry of CATALOG) {
  registerRandomizer(entry.randomizer);
}

export function rendererFor(gameId) {
  const entry = CATALOG.find((e) => e.randomizer.id === gameId);
  if (!entry) throw new Error(`No renderer registered for game: ${gameId}`);
  return entry.renderer;
}
