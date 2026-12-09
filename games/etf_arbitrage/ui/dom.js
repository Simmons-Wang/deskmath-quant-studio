export const $ = (id) => document.getElementById(id);

export function fmtMoney(n, { sign = false } = {}) {
  if (n === null || n === undefined || isNaN(n)) return "--";
  const r = Math.round(n * 100) / 100;
  const abs = Math.abs(r).toFixed(2);
  const prefix = r < 0 ? "-$" : sign ? "+$" : "$";
  return prefix + abs;
}

export function pnlClass(n) {
  return n > 0 ? "good" : n < 0 ? "bad" : "";
}

export function el(tag, className, html) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html !== undefined) node.innerHTML = html;
  return node;
}
