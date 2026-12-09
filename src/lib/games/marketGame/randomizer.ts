export type Rng = () => number;

export interface MarketUnit {
  value: number;
  hidden: boolean;
}

export interface Randomizer<TUnit extends MarketUnit = MarketUnit> {
  id: string;
  label: string;
  unitLabel: string;
  minUnits: number;
  maxUnits: number;
  evPerUnit: number;
  deal: (numUnits: number, rng: Rng) => TUnit[];
}

const registry = new Map<string, Randomizer<MarketUnit>>();

export function registerRandomizer<TUnit extends MarketUnit>(
  randomizer: Randomizer<TUnit>,
): void {
  registry.set(randomizer.id, randomizer as unknown as Randomizer<MarketUnit>);
}

export function getRandomizer(id: string): Randomizer<MarketUnit> {
  const r = registry.get(id);
  if (!r) throw new Error(`Unknown randomizer: ${id}`);
  return r;
}

export function listRandomizers(): Randomizer<MarketUnit>[] {
  return [...registry.values()];
}
