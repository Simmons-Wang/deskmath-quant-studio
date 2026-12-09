// Open Outcry mode: all 4 players attempt to submit a valid quote
// simultaneously; whoever's valid quote lands first becomes the market for
// that round. Pure logic — takes each participant's submit time (seconds)
// and validity, and picks the earliest valid one.

/**
 * `submissions` is [{ id, timeSeconds, valid }]. Returns the winning id, or
 * null if nobody submitted a valid quote before the round timer expired.
 */
export function resolveOpenOutcryWinner(submissions, timeLimit) {
  const eligible = submissions.filter((s) => s.valid && s.timeSeconds <= timeLimit);
  if (eligible.length === 0) return null;
  return eligible.reduce((fastest, s) => (s.timeSeconds < fastest.timeSeconds ? s : fastest)).id;
}
