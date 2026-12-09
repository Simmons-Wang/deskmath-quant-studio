export const $ = (id) => document.getElementById(id);

export function fmtPts(n, { sign = false } = {}) {
  if (n === null || n === undefined || isNaN(n)) return "--";
  const r = Math.round(n * 100) / 100;
  const prefix = r < 0 ? "-" : sign ? "+" : "";
  return prefix + Math.abs(r).toFixed(Math.abs(r % 1) < 0.001 ? 0 : 2);
}

export function fmtMoney(n, { sign = false } = {}) {
  if (n === null || n === undefined || isNaN(n)) return "--";
  const r = Math.round(n * 100) / 100;
  const prefix = r < 0 ? "-$" : sign ? "+$" : "$";
  return prefix + Math.abs(r).toFixed(Math.abs(r % 1) < 0.001 ? 0 : 2);
}

export function pnlClass(n) {
  return n > 0 ? "good" : n < 0 ? "bad" : "";
}
