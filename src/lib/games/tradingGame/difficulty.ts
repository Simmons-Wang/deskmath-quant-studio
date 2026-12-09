export type TradingPresetDifficultyKey = "easy" | "medium" | "hard";
export type TradingDifficultyKey = TradingPresetDifficultyKey | "custom";
export type MarketMakingMode = "rotational" | "open_outcry";

export interface TradingDifficultyPreset {
  label: string;
  numCards: number;
  hiddenCount: number;
  rounds: number;
  timeToAnswer: number;
  minSpread: number;
  maxSpread: number;
  showBalance: boolean;
  marketEvents: boolean;
}

export interface TradingDifficulty extends TradingDifficultyPreset {
  marketMakingMode: MarketMakingMode;
}

export interface CustomTradingDifficultyOptions {
  numCards: number;
  rounds: number;
  timeToAnswer: number;
  minSpread: number;
  maxSpread: number;
  showBalance: boolean;
  marketEvents: boolean;
  marketMakingMode: MarketMakingMode;
}

export const DIFFICULTIES: Record<
  TradingPresetDifficultyKey,
  TradingDifficultyPreset
> = {
  easy: {
    label: "Easy",
    numCards: 3,
    hiddenCount: 1,
    rounds: 4,
    timeToAnswer: 90,
    minSpread: 2,
    maxSpread: 8,
    showBalance: true,
    marketEvents: false,
  },
  medium: {
    label: "Medium",
    numCards: 4,
    hiddenCount: 1,
    rounds: 6,
    timeToAnswer: 45,
    minSpread: 1,
    maxSpread: 6,
    showBalance: true,
    marketEvents: true,
  },
  hard: {
    label: "Hard",
    numCards: 5,
    hiddenCount: 2,
    rounds: 8,
    timeToAnswer: 25,
    minSpread: 1,
    maxSpread: 4,
    showBalance: false,
    marketEvents: true,
  },
};

export function customDifficulty(
  opts: CustomTradingDifficultyOptions,
): TradingDifficulty {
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

export function resolveDifficulty(
  key: "custom",
  customOpts: CustomTradingDifficultyOptions,
): TradingDifficulty;
export function resolveDifficulty(
  key: TradingPresetDifficultyKey,
  customOpts?: { marketMakingMode?: MarketMakingMode },
): TradingDifficulty;
export function resolveDifficulty(
  key: TradingDifficultyKey,
  customOpts?: Partial<CustomTradingDifficultyOptions>,
): TradingDifficulty;
export function resolveDifficulty(
  key: TradingDifficultyKey,
  customOpts?: Partial<CustomTradingDifficultyOptions>,
): TradingDifficulty {
  if (key === "custom") {
    return customDifficulty({
      numCards: customOpts?.numCards ?? 3,
      rounds: customOpts?.rounds ?? 4,
      timeToAnswer: customOpts?.timeToAnswer ?? 90,
      minSpread: customOpts?.minSpread ?? 2,
      maxSpread: customOpts?.maxSpread ?? 8,
      showBalance: customOpts?.showBalance ?? true,
      marketEvents: customOpts?.marketEvents ?? false,
      marketMakingMode: customOpts?.marketMakingMode ?? "rotational",
    });
  }
  return {
    ...DIFFICULTIES[key],
    marketMakingMode: customOpts?.marketMakingMode ?? "rotational",
  };
}
