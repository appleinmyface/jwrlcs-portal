/**
 * Demolition-coverage gate shared by the Best Playmaker and Defensive Player
 * of the Season award races.
 *
 * The 5% demolition component is a small supporting indicator only. Count
 * data alone cannot establish that a particular demolition created an assist
 * or prevented a goal, so demolitions are never labelled "offensive demos"
 * or "defensive demos".
 *
 * The gate is applied across the WHOLE qualified population: every qualified
 * candidate must have verified demolition data covering at least this
 * fraction of their appearances (and meet the award's minimum measured-game
 * count). Otherwise the race uses one shared no-demolition fallback so all
 * candidates stay on the same scoring model — demolition availability never
 * excludes an otherwise qualified candidate, and zero demos are never
 * substituted for an individual player.
 */
export const AWARD_DEMOLITION_COVERAGE_THRESHOLD = 0.8;
