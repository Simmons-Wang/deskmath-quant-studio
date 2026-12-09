// Difficulty presets. mispricingPct is the magnitude of NAV-vs-quote offset
// (bigger = easier to spot); aiSharpness scales AI accuracy/reaction speed.

export const DIFFICULTIES = {
  easy: {
    label: "Easy",
    numStocks: 3,
    mispricingPct: 0.03,   // ~3% of NAV — wide, easy-to-spot gaps
    spreadPct: 0.0015,
    timePerRound: 40,
    rounds: 6,
    aiSharpness: 0.4, // lower = slower/noisier AI
  },
  medium: {
    label: "Medium",
    numStocks: 4,
    mispricingPct: 0.018,
    spreadPct: 0.001,
    timePerRound: 30,
    rounds: 6,
    aiSharpness: 0.65,
  },
  hard: {
    label: "Hard",
    numStocks: 5,
    mispricingPct: 0.009,  // subtler gaps
    spreadPct: 0.0008,
    timePerRound: 19,
    rounds: 8,
    aiSharpness: 0.9, // sharper, faster AI
  },
};

export function customDifficulty({ rounds, timePerRound, marketEvents }) {
  return {
    label: "Custom",
    numStocks: 4,
    mispricingPct: 0.018,
    spreadPct: 0.001,
    timePerRound,
    rounds,
    aiSharpness: 0.65,
    marketEvents,
  };
}

export function resolveDifficulty(key, customOpts) {
  if (key === "custom") return customDifficulty(customOpts);
  const preset = DIFFICULTIES[key];
  return { ...preset, marketEvents: !!customOpts?.marketEvents };
}
