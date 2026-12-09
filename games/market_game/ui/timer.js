// Visual countdown bar. No-op (stays full) when timeLimit is 0 ("no limit").

export function createTimerBar(fillEl) {
  let handle = null;

  function clear() {
    if (handle) { clearInterval(handle); handle = null; }
  }

  function start(timeLimit, onTimeout) {
    clear();
    if (!timeLimit) { fillEl.style.width = "100%"; return; }
    let remaining = timeLimit;
    fillEl.style.width = "100%";
    handle = setInterval(() => {
      remaining -= 0.1;
      fillEl.style.width = Math.max(0, (remaining / timeLimit) * 100) + "%";
      if (remaining <= 0) {
        clear();
        onTimeout();
      }
    }, 100);
  }

  return { start, clear };
}
