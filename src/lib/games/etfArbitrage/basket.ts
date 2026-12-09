export type Rng = () => number;

export interface BasketTemplateStock {
  ticker: string;
  basePrice: number;
}

export interface BasketTemplate {
  name: string;
  stocks: BasketTemplateStock[];
}

export interface BasketStock {
  ticker: string;
  weight: number;
  price: number;
}

export interface Basket {
  name: string;
  stocks: BasketStock[];
}

export interface EtfMarketEvent {
  headline: string;
  bullish: boolean;
  ticker: string;
}

export const BASKET_TEMPLATES: BasketTemplate[] = [
  {
    name: "Financials",
    stocks: [
      { ticker: "JPM", basePrice: 210 },
      { ticker: "BAC", basePrice: 40 },
      { ticker: "GS", basePrice: 480 },
    ],
  },
  {
    name: "Big Tech",
    stocks: [
      { ticker: "AAPL", basePrice: 200 },
      { ticker: "MSFT", basePrice: 400 },
      { ticker: "GOOGL", basePrice: 150 },
      { ticker: "AMZN", basePrice: 200 },
    ],
  },
  {
    name: "Energy & Industrials",
    stocks: [
      { ticker: "XOM", basePrice: 115 },
      { ticker: "CVX", basePrice: 160 },
      { ticker: "CAT", basePrice: 350 },
      { ticker: "BA", basePrice: 180 },
      { ticker: "HON", basePrice: 210 },
    ],
  },
  {
    name: "Broad Market",
    stocks: [
      { ticker: "AAPL", basePrice: 200 },
      { ticker: "JPM", basePrice: 210 },
      { ticker: "XOM", basePrice: 115 },
      { ticker: "UNH", basePrice: 520 },
      { ticker: "HD", basePrice: 380 },
      { ticker: "PG", basePrice: 165 },
    ],
  },
];

const HEADLINES = {
  bullish: [
    "Strong jobs report beats expectations by 50K",
    "Holiday retail sales shatter records",
    "Fed signals rate cuts sooner than expected",
    "Chip demand surges on AI infrastructure buildout",
    "Consumer confidence index jumps to 2-year high",
  ],
  bearish: [
    "Treasury yields hit 3-month high on inflation data",
    "Consumer confidence index drops to 6-month low",
    "Consumer credit delinquencies hit 10-year high",
    "Manufacturing PMI signals contraction",
    "Oil prices spike on supply concerns",
  ],
};

/** Weights that sum to exactly 1.0, randomized a bit per session. */
export function randomWeights(n: number, rng: Rng): number[] {
  const raw = Array.from({ length: n }, () => 0.6 + rng() * 0.8);
  const sum = raw.reduce((a, b) => a + b, 0);
  const weights = raw.map((w) => w / sum);
  const drift = 1 - weights.reduce((a, b) => a + b, 0);
  weights[weights.length - 1] += drift;
  return weights;
}

/**
 * Picks a basket template and assigns randomized weights for a new session.
 * When `targetStockCount` is given, picks among templates with that exact
 * stock count (falling back to the closest count if none match exactly);
 * `templateIndex` overrides selection entirely (used by tests).
 */
export function createBasket(
  rng: Rng,
  templateIndex: number | null = null,
  targetStockCount: number | null = null,
): Basket {
  let template: BasketTemplate;
  if (templateIndex != null) {
    template = BASKET_TEMPLATES[templateIndex];
  } else if (targetStockCount != null) {
    const exact = BASKET_TEMPLATES.filter(
      (t) => t.stocks.length === targetStockCount,
    );
    const pool = exact.length
      ? exact
      : [
          BASKET_TEMPLATES.reduce((closest, t) =>
            Math.abs(t.stocks.length - targetStockCount) <
            Math.abs(closest.stocks.length - targetStockCount)
              ? t
              : closest,
          ),
        ];
    template = pool[Math.floor(rng() * pool.length)];
  } else {
    template = BASKET_TEMPLATES[Math.floor(rng() * BASKET_TEMPLATES.length)];
  }
  const weights = randomWeights(template.stocks.length, rng);
  return {
    name: template.name,
    stocks: template.stocks.map((s, i) => ({
      ticker: s.ticker,
      weight: weights[i],
      price: s.basePrice,
    })),
  };
}

/**
 * Evolves each stock's price by a small random walk. `eventEnabled` may
 * trigger a headline that nudges one stock further in one direction.
 * Returns { stocks, event } — event is null when none fired this round.
 */
export function evolvePrices(
  stocks: BasketStock[],
  { eventEnabled, rng }: { eventEnabled: boolean; rng: Rng },
): { stocks: BasketStock[]; event: EtfMarketEvent | null } {
  let event: EtfMarketEvent | null = null;
  const eventTicker =
    eventEnabled && rng() < 0.35
      ? stocks[Math.floor(rng() * stocks.length)].ticker
      : null;
  const eventBullish = rng() < 0.5;

  const nextStocks = stocks.map((s) => {
    let pctMove = (rng() - 0.5) * 2 * 0.03;
    pctMove = 0.005 * Math.sign(pctMove || 1) + pctMove * 0.85;

    if (s.ticker === eventTicker) {
      pctMove += eventBullish
        ? 0.015 + rng() * 0.02
        : -(0.015 + rng() * 0.02);
    }

    const price = round2(s.price * (1 + pctMove));
    return { ...s, price };
  });

  if (eventTicker) {
    const pool = eventBullish ? HEADLINES.bullish : HEADLINES.bearish;
    event = {
      headline: pool[Math.floor(rng() * pool.length)],
      bullish: eventBullish,
      ticker: eventTicker,
    };
  }

  return { stocks: nextStocks, event };
}

export function computeNav(stocks: BasketStock[]): number {
  return round2(stocks.reduce((sum, s) => sum + s.weight * s.price, 0));
}

/**
 * Derives the ETF's bid/ask from NAV: a random mispricing offset (magnitude
 * set by `mispricingPct`) shifts the center away from NAV, then a small
 * fixed spread splits bid below / ask above that center.
 */
export function deriveQuote(
  nav: number,
  {
    mispricingPct,
    spreadPct,
    rng,
  }: { mispricingPct: number; spreadPct: number; rng: Rng },
): { bid: number; ask: number } {
  const offsetSign = rng() < 0.5 ? -1 : 1;
  const offset = nav * mispricingPct * (0.4 + rng() * 0.6) * offsetSign;
  const center = nav + offset;
  const halfSpread = center * spreadPct * 0.5;
  return {
    bid: round2(center - halfSpread),
    ask: round2(center + halfSpread),
  };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
