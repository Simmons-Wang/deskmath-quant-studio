// localStorage-backed lifetime stats. Only module touching localStorage.

const KEY = "tradingGame.stats.v1";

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
    // localStorage unavailable — stats just won't persist.
  }
}

export function recordSession({ difficulty, profit }) {
  const data = load();
  data.sessions.push({ difficulty, profit, ts: Date.now() });
  save(data);
}

export function getSummary() {
  const { sessions } = load();
  if (sessions.length === 0) return { sessions: 0, best: null, latest: null };
  const best = Math.max(...sessions.map((s) => s.profit));
  const latest = sessions[sessions.length - 1].profit;
  return { sessions: sessions.length, best, latest };
}
