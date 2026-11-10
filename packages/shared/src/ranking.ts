/**
 * Hot score (CLAUDE.md §6): hot = Δ × log10(1 + Δ / (S(t−d) + 100) × 100).
 * Favors fast growth on small repos.
 */
export function hotScore(delta: number, starsBefore: number): number {
  if (delta <= 0) return 0;
  return delta * Math.log10(1 + (delta / (Math.max(0, starsBefore) + 100)) * 100);
}

/** Daily gain above this multiple of the trailing 7-day average is logged for review. */
export const FLAG_REVIEW_MULTIPLIER = 20;
