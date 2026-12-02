import type {
  PubMembership,
  PubTransaction,
} from "../supabase/publicSnapshotTypes";

/** Postgres timestamps carry microseconds. Date.parse by itself loses the last three digits. */
export function instantMicros(value?: string | null): number {
  if (!value) return NaN;
  const ms = Date.parse(value);
  const fraction = /\.(\d+)/.exec(value)?.[1] ?? "";
  return ms * 1000 + Number(fraction.padEnd(6, "0").slice(3, 6));
}

export function isRosterSwap(t: PubTransaction): boolean {
  return (
    t.transaction_type === "substitution" &&
    !!t.details &&
    typeof t.details === "object" &&
    "action" in t.details &&
    t.details.action === "roster_role_swap"
  );
}

/** Restore the previous row's evidence only when the published receipt still matches
 * both sides of its interval boundary and the exact revision created by the swap. */
export function closedRosterRevisions(
  rows: PubMembership[],
  transactions: PubTransaction[],
): Map<string, string> {
  const memberships = new Map(rows.map((m) => [m.id, m]));
  const revisions = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const t of transactions) {
    if (
      !isRosterSwap(t) ||
      t.publication_state !== "published" ||
      !t.published_at ||
      !t.transaction_batch_id
    )
      continue;
    const d = t.details as Record<string, unknown>;
    const old =
      typeof d.previous_membership_id === "string" &&
      memberships.get(d.previous_membership_id);
    const next =
      t.roster_membership_id && memberships.get(t.roster_membership_id);
    const at = instantMicros(t.effective_at);
    if (
      !old ||
      !next ||
      old.id === next.id ||
      !Number.isFinite(at) ||
      old.season_id !== t.season_id ||
      next.season_id !== t.season_id ||
      old.season_team_id !== t.to_season_team_id ||
      next.season_team_id !== t.to_season_team_id ||
      old.player_id !== t.player_id ||
      next.player_id !== t.player_id ||
      old.membership_status !== "inactive" ||
      old.membership_role !== d.previous_role ||
      next.membership_role !== d.destination_role ||
      !(
        (d.previous_role === "starter" &&
          d.destination_role === "substitute") ||
        (d.previous_role === "substitute" && d.destination_role === "starter")
      ) ||
      instantMicros(old.ended_at) !== at ||
      instantMicros(next.joined_at) !== at ||
      typeof d.closed_revision !== "string" ||
      instantMicros(old.updated_at) !== instantMicros(d.closed_revision) ||
      typeof d.previous_revision !== "string" ||
      !(instantMicros(d.previous_revision) <= at)
    )
      continue;
    if (revisions.has(old.id) && revisions.get(old.id) !== d.previous_revision)
      ambiguous.add(old.id);
    revisions.set(old.id, d.previous_revision);
  }
  for (const id of ambiguous) revisions.delete(id);
  return revisions;
}
