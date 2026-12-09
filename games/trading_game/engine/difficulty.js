export const DIFFICULTIES = {
  easy: {
    label: "Easy",
    numCards: 3, hiddenCount: 1, rounds: 4, timeToAnswer: 90,
    minSpread: 2, maxSpread: 8, showBalance: true, marketEvents: false,
  },
  medium: {
    label: "Medium",
    numCards: 4, hiddenCount: 1, rounds: 6, timeToAnswer: 45,
    minSpread: 1, maxSpread: 6, showBalance: true, marketEvents: true,
  },
  hard: {
    label: "Hard",
    numCards: 5, hiddenCount: 2, rounds: 8, timeToAnswer: 25,
    minSpread: 1, maxSpread: 4, showBalance: false, marketEvents: true,
  },
};

export function customDifficulty(opts) {
  return {
    label: "Custom",
    numCards: opts.numCards,
    hiddenCount: opts.numCards >= 4 ? 2 : 1,
    rounds: opts.rounds,
    timeToAnswer: opts.timeToAnswer,
    minSpread: opts.minSpread,
    maxSpread: opts.maxSpread,
    showBalance: opts.showBalance,
    marketEvents: opts.marketEvents,
    marketMakingMode: opts.marketMakingMode,
  };
}

export function resolveDifficulty(key, customOpts) {
  if (key === "custom") return customDifficulty(customOpts);
  return { ...DIFFICULTIES[key], marketMakingMode: customOpts?.marketMakingMode || "rotational" };
}
