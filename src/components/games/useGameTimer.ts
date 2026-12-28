import { useEffect, useState } from "react";
import { createGameTimer } from "./gameTimer";

/** The countdown and delayed steps of one game. The functions are stable, and unmounting cancels everything. */
export function useGameTimer() {
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [timer] = useState(() => createGameTimer(setTimeRemaining));
  useEffect(() => timer.mount(), [timer]);

  const { startCountdown, scheduleTimeout, clearTimers } = timer;
  return {
    timeRemaining,
    setTimeRemaining,
    startCountdown,
    scheduleTimeout,
    clearTimers,
  };
}
