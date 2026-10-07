/**
 * Pure selection helpers for the Admin Matches bulk-deletion workflow.
 *
 * Extracted from AdminResults so the selection rules (max 25, single-season,
 * toggle behavior) can be unit-tested without rendering React.
 */

export const MAX_SELECTION = 25;

export type SelectionSet = Set<string>;

/** Toggle a single match ID in the selection, enforcing the hard cap of 25. */
export function toggleMatchSelection(
  prev: SelectionSet,
  id: string,
): SelectionSet {
  const next = new Set(prev);
  if (next.has(id)) {
    next.delete(id);
    return next;
  }
  if (next.size >= MAX_SELECTION) return prev; // hard cap — no change
  next.add(id);
  return next;
}

/** Select all visible match IDs up to the cap; clear if all already selected. */
export function toggleSelectAll(
  prev: SelectionSet,
  visibleIds: string[],
): SelectionSet {
  const allSelected =
    visibleIds.length > 0 && visibleIds.every((id) => prev.has(id));
  if (allSelected) {
    const next = new Set(prev);
    for (const id of visibleIds) next.delete(id);
    return next;
  }
  const next = new Set(prev);
  for (const id of visibleIds) {
    if (next.size >= MAX_SELECTION) break;
    next.add(id);
  }
  return next;
}

/** Whether a set of selected IDs is restricted to a single season. */
export function isSingleSeasonSelection(
  selectedIds: string[],
  seasonMatchIds: string[],
): boolean {
  if (selectedIds.length === 0) return true;
  const seasonSet = new Set(seasonMatchIds);
  return selectedIds.every((id) => seasonSet.has(id));
}
