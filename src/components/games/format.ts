export function fmtUsd(
  n: number | null | undefined,
  { sign = false }: { sign?: boolean } = {},
): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "--";
  const r = Math.round(n * 100) / 100;
  const abs = Math.abs(r).toFixed(2);
  const prefix = r < 0 ? "-$" : sign ? "+$" : "$";
  return prefix + abs;
}

export function fmtPts(
  n: number | null | undefined,
  { sign = false }: { sign?: boolean } = {},
): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "--";
  const r = Math.round(n * 100) / 100;
  const prefix = r < 0 ? "-" : sign ? "+" : "";
  const decimals = Math.abs(r % 1) < 0.001 ? 0 : 2;
  return prefix + Math.abs(r).toFixed(decimals);
}

export function fmtBb(
  n: number | null | undefined,
  { sign = false }: { sign?: boolean } = {},
): string {
  const formatted = fmtPts(n, { sign });
  return formatted === "--" ? "--" : `${formatted} bb`;
}

export function fmtGameValue(
  n: number | null | undefined,
  unit: "usd" | "pts" | "bb",
  opts: { sign?: boolean } = {},
): string {
  if (unit === "usd") return fmtUsd(n, opts);
  if (unit === "bb") return fmtBb(n, opts);
  const formatted = fmtPts(n, opts);
  return formatted === "--" ? "--" : `${formatted} pts`;
}

export function pnlToneClass(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "";
  return n > 0 ? "is-pos" : n < 0 ? "is-neg" : "";
}

export function ordinal(n: number): string {
  const map: Record<number, string> = {
    1: "1st",
    2: "2nd",
    3: "3rd",
    4: "4th",
  };
  return map[n] ?? `${n}th`;
}
