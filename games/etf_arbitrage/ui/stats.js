// localStorage-backed lifetime stats. The only module in the project that
// touches localStorage directly, so persistence behavior lives in one place.

const KEY = "etfArbitrage.stats.v1";

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { sessions: [] };
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.sessions) ? parsed : { sessions: [] };
  } catch {
    return { sessions: [] };
  }
}

function save(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // localStorage unavailable (private browsing, quota) — stats just won't persist.
  }
}

export function recordSession({ difficulty, pnl }) {
  const data = load();
  data.sessions.push({ difficulty, pnl, ts: Date.now() });
  save(data);
}

export function getSummary() {
  const { sessions } = load();
  if (sessions.length === 0) return { sessions: 0, best: null, latest: null, history: [] };
  const best = Math.max(...sessions.map((s) => s.pnl));
  const latest = sessions[sessions.length - 1].pnl;
  return { sessions: sessions.length, best, latest, history: sessions };
}
