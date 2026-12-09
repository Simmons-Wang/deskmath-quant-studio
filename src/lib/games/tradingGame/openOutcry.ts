export interface OpenOutcrySubmission {
  id: string;
  timeSeconds: number;
  valid: boolean;
}

/**
 * `submissions` is [{ id, timeSeconds, valid }]. Returns the winning id, or
 * null if nobody submitted a valid quote before the round timer expired.
 */
export function resolveOpenOutcryWinner(
  submissions: readonly OpenOutcrySubmission[],
  timeLimit: number,
): string | null {
  const eligible = submissions.filter(
    (s) => s.valid && s.timeSeconds <= timeLimit,
  );
  if (eligible.length === 0) return null;
  return eligible.reduce((fastest, s) =>
    s.timeSeconds < fastest.timeSeconds ? s : fastest,
  ).id;
}
