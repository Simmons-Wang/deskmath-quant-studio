export interface GameTimer {
  /**
   * Counts down from `limitSec`, replacing any running countdown, and calls `onTimeout` once at zero.
   * A limit of 0 or less means no countdown. Pending timeouts are kept.
   */
  startCountdown: (limitSec: number, onTimeout: () => void) => void;
  scheduleTimeout: (fn: () => void, ms: number) => void;
  /** Stops the countdown and cancels every pending timeout. */
  clearTimers: () => void;
  /** Returns the matching unmount, after which nothing fires until the next mount. */
  mount: () => () => void;
}

/** Timer logic shared by the games, without React. `onTick` receives the seconds left. */
export function createGameTimer(
  onTick: (remainingSec: number) => void,
  now: () => number = () => performance.now(),
): GameTimer {
  let interval: ReturnType<typeof setInterval> | undefined;
  let timeouts: ReturnType<typeof setTimeout>[] = [];
  let unmounted = false;

  const clearTimers = () => {
    clearInterval(interval);
    timeouts.forEach((id) => clearTimeout(id));
    timeouts = [];
  };

  return {
    clearTimers,
    startCountdown(limitSec, onTimeout) {
      if (unmounted) return;
      clearInterval(interval);
      onTick(limitSec);
      if (limitSec <= 0) return;

      const startMs = now();
      interval = setInterval(() => {
        const left = Math.max(0, limitSec - (now() - startMs) / 1000);
        onTick(left);
        if (left <= 0) {
          clearInterval(interval);
          onTimeout();
        }
      }, 100);
    },
    scheduleTimeout(fn, ms) {
      if (!unmounted) timeouts.push(setTimeout(fn, ms));
    },
    mount() {
      // StrictMode mounts, unmounts and mounts again, so an unmounted timer must be able to come back.
      unmounted = false;
      return () => {
        unmounted = true;
        clearTimers();
      };
    },
  };
}
