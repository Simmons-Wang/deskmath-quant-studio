export type EtfPresetDifficultyKey = "easy" | "medium" | "hard";
export type EtfDifficultyKey = EtfPresetDifficultyKey | "custom";

export interface EtfDifficulty {
  label: string;
  numStocks: number;
  mispricingPct: number;
  spreadPct: number;
  timePerRound: number;
  rounds: number;
  aiSharpness: number;
  marketEvents?: boolean;
}

export interface CustomEtfDifficultyOptions {
  rounds?: number;
  timePerRound?: number;
  marketEvents?: boolean;
}

export const DIFFICULTIES: Record<EtfPresetDifficultyKey, EtfDifficulty> = {
  easy: {
    label: "Easy",
    numStocks: 3,
    mispricingPct: 0.03,
    spreadPct: 0.0015,
    timePerRound: 40,
    rounds: 6,
    aiSharpness: 0.4,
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
    mispricingPct: 0.009,
    spreadPct: 0.0008,
    timePerRound: 19,
    rounds: 8,
    aiSharpness: 0.9,
  },
};

export function customDifficulty({
  rounds = 6,
  timePerRound = 20,
  marketEvents = false,
}: CustomEtfDifficultyOptions = {}): EtfDifficulty {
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

export function resolveDifficulty(
  key: EtfDifficultyKey,
  customOpts: CustomEtfDifficultyOptions = {},
): EtfDifficulty {
  if (key === "custom") return customDifficulty(customOpts);
  const preset = DIFFICULTIES[key];
  return { ...preset, marketEvents: Boolean(customOpts?.marketEvents) };
}
