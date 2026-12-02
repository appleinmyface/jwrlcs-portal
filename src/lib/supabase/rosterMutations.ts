/**
 * Roster-management mutations — season-team assignments and roster memberships.
 *
 * All writes use the authenticated Supabase client and rely on existing Row
 * Level Security policies. No service-role key, secret, or Edge Function is
 * used. Audit entries are created by existing database triggers.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type { PublicationState } from "./teams";
import {
  normalizeBreakoutStatus,
  validateEditMembershipForm,
  validateMembershipForm,
  type BreakoutStatus,
  type EditMembershipValues,
  type MembershipFormValues,
  type MembershipStatus,
  type SeasonTeamFormValues,
} from "./rosterShared";

/* ── season-team assignments ── */

export async function assignSeasonTeam(
  seasonId: string,
  values: SeasonTeamFormValues,
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured) return { error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };

  const { error } = await supabase.from("season_teams").insert({
    season_id: seasonId,
    team_id: values.team_id,
    group_code: values.group_code.trim() || null,
    group_seed: values.group_seed,
    playoff_seed: values.playoff_seed,
    publication_state: "draft",
    published_at: null,
  });
  if (error) {
    if (/duplicate|unique/i.test(error.message))
      return { error: "This team is already assigned to this season." };
    return { error: error.message };
  }
  return { error: null };
}

export async function removeSeasonTeam(
  id: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase.from("season_teams").delete().eq("id", id);
  if (error) {
    if (/foreign key|violates/i.test(error.message))
      return {
        error:
          "This season-team assignment is referenced by roster memberships or matches and cannot be removed.",
      };
    return { error: error.message };
  }
  return { error: null };
}

export async function setSeasonTeamPublication(
  id: string,
  state: PublicationState,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { publication_state: state };
  patch.published_at = state === "published" ? now : null;
  const { error } = await supabase
    .from("season_teams")
    .update(patch)
    .eq("id", id);
  return { error: error ? error.message : null };
}

/* ── roster memberships ── */

function buildMembershipRow(values: MembershipFormValues) {
  const now = new Date().toISOString();
  const isPublishing = values.publication_state === "published";
  // breakout_status is NOT NULL in the database with a default of
  // 'not_evaluated'. Never send null or an empty string — normalize any
  // empty/invalid value to the database default so inserts/updates never
  // violate the not-null constraint.
  const breakout_status: BreakoutStatus = normalizeBreakoutStatus(
    values.breakout_status,
  );
  return {
    player_id: values.player_id,
    membership_role: values.membership_role,
    membership_status: values.membership_status,
    is_captain: values.is_captain,
    joined_at: values.joined_at
      ? new Date(values.joined_at).toISOString()
      : null,
    // ended_at is never set when adding a player. It is only set during a
    // confirmed "Remove from Roster" action (see removePlayerFromRoster).
    ended_at: null,
    official_rating_at_signing:
      values.official_rating_at_signing === null
        ? null
        : values.official_rating_at_signing,
    contract_mmr: values.contract_mmr,
    signing_baseline_mmr: values.signing_baseline_mmr,
    contract_length_seasons: values.contract_length_seasons,
    breakout_threshold_mmr: values.breakout_threshold_mmr,
    breakout_status,
    notes: values.notes.trim() || null,
    publication_state: values.publication_state,
    published_at: isPublishing ? now : null,
  };
}

/**
 * Map a Supabase/Postgres error into a clear administrator-facing message.
 * Exposes details/hint/code when present so failures are never silent.
 */
export function mapRosterError(error: unknown): string {
  if (!error) return "Something went wrong.";
  const e = error as {
    code?: string;
    message?: string;
    details?: string;
    hint?: string;
  };
  const code = e.code ?? "";
  const msg = e.message ?? "";
  const parts = [msg];
  if (e.details) parts.push(`Details: ${e.details}`);
  if (e.hint) parts.push(`Hint: ${e.hint}`);
  if (code) parts.push(`Code: ${code}`);

  if (code === "23505")
    return "This player already has an active roster membership for this season.";
  if (code === "23514" && /roster limit/i.test(msg)) return msg;
  if (code === "23503")
    return "The selected season, team assignment, or player is no longer valid. Refresh and select them again.";
  if (code === "42501")
    return "Your administrator session is not authorized to create roster memberships. Sign in again.";
  return parts.join(" · ");
}

export async function createMembership(
  seasonId: string,
  seasonTeamId: string,
  values: MembershipFormValues,
): Promise<{ error: string | null }> {
  try {
    const row = await addRosterMember(seasonId, seasonTeamId, values);
    if (!row) return { error: "The membership could not be created." };
    return { error: null };
  } catch (err) {
    return { error: mapRosterError(err) };
  }
}

/**
 * Insert a roster membership and return the inserted row. Throws on any
 * Supabase error (including duplicate/limit/foreign-key/RLS) so callers can
 * surface the exact failure. Does NOT use a nested relationship query —
 * relationship data is loaded during the separate roster refresh.
 */
export async function addRosterMember(
  seasonId: string,
  seasonTeamId: string,
  values: MembershipFormValues,
): Promise<Record<string, unknown>> {
  if (!isSupabaseConfigured) throw new Error("Database is not configured.");
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Database is not configured.");

  const vErr = validateMembershipForm(values);
  if (vErr) throw new Error(vErr);

  if (values.is_captain) {
    const capErr = await clearTeamCaptain(seasonTeamId);
    if (capErr) throw new Error(capErr);
  }

  const { data, error } = await supabase
    .from("roster_memberships")
    .insert({
      ...buildMembershipRow(values),
      season_id: seasonId,
      season_team_id: seasonTeamId,
    })
    .select(
      `id, season_id, season_team_id, player_id, membership_role,
      membership_status, is_captain, joined_at, ended_at,
      official_rating_at_signing, contract_mmr, signing_baseline_mmr,
      contract_length_seasons, contract_expires_after_season_id,
      breakout_threshold_mmr, breakout_status, notes, publication_state,
      published_at, created_at, updated_at`,
    )
    .single();

  if (error) throw error;
  if (!data) throw new Error("The membership insert returned no record.");
  return data as Record<string, unknown>;
}

export async function updateMembership(
  id: string,
  seasonTeamId: string,
  values: MembershipFormValues,
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured) return { error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };

  const vErr = validateMembershipForm(values);
  if (vErr) return { error: vErr };

  // Preserve the existing breakout_status unless a valid replacement was
  // explicitly provided. breakout_status is NOT NULL, so we never want to
  // accidentally reset it to the default when editing an unrelated field.
  const submitted = normalizeBreakoutStatus(values.breakout_status);
  let resolved = submitted;
  if (submitted === "not_evaluated") {
    const { data: existing } = await supabase
      .from("roster_memberships")
      .select("breakout_status")
      .eq("id", id)
      .maybeSingle();
    const existingStatus = normalizeBreakoutStatus(
      (existing as { breakout_status?: string | null } | null)?.breakout_status,
    );
    if (existingStatus !== "not_evaluated") resolved = existingStatus;
  }

  if (values.is_captain) {
    const capErr = await clearTeamCaptain(seasonTeamId, id);
    if (capErr) return { error: capErr };
  }

  const { error } = await supabase
    .from("roster_memberships")
    .update(buildMembershipRow({ ...values, breakout_status: resolved }))
    .eq("id", id);
  if (error) return { error: error.message };
  return { error: null };
}

/**
 * Edit an existing roster membership's editable fields only. Identity fields
 * (player_id, season_id, season_team_id, id, created_at) are never included in
 * the payload. publication_state / published_at are not changed here —
 * publishing and unpublishing remain separate confirmed actions.
 *
 * Captain handling: if the membership is currently captain and the new role is
 * not starter (or the new status is not active), is_captain is set to false in
 * the same update so a captain always remains an active starter.
 *
 * breakout_status is NOT NULL — when the field was not changed we preserve the
 * existing database value rather than resetting it to the default.
 *
 * Returns the updated row (with the full select) and throws on any Supabase
 * error so the caller can surface the exact failure. Maps common constraint
 * codes to clear messages.
 */
export async function editMembership(
  membershipId: string,
  values: EditMembershipValues,
  currentIsCaptain: boolean,
  basis?: { values: EditMembershipValues; updatedAt?: string | null },
): Promise<Record<string, unknown>> {
  if (!isSupabaseConfigured) throw new Error("Database is not configured.");
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Database is not configured.");

  const vErr = validateEditMembershipForm(values, currentIsCaptain);
  if (vErr) throw new Error(vErr);

  // Preserve the existing breakout_status unless a valid replacement was
  // explicitly provided. breakout_status is NOT NULL, so we never want to
  // accidentally reset it to the default when editing an unrelated field.
  const submitted = normalizeBreakoutStatus(values.breakout_status);
  let resolved = submitted;
  if (submitted === "not_evaluated") {
    const { data: existing } = await supabase
      .from("roster_memberships")
      .select("breakout_status")
      .eq("id", membershipId)
      .maybeSingle();
    const existingStatus = normalizeBreakoutStatus(
      (existing as { breakout_status?: string | null } | null)?.breakout_status,
    );
    if (existingStatus !== "not_evaluated") resolved = existingStatus;
  }

  const isActiveStatus =
    values.membership_status === "active" ||
    values.membership_status === "proposed";

  const payload: Record<string, unknown> = {
    membership_role: values.membership_role,
    membership_status: values.membership_status,
    joined_at: values.joined_at
      ? new Date(values.joined_at + "T00:00:00").toISOString()
      : null,
    ended_at: isActiveStatus
      ? null
      : values.ended_at
        ? new Date(values.ended_at + "T00:00:00").toISOString()
        : null,
    official_rating_at_signing: values.official_rating_at_signing,
    contract_mmr: values.contract_mmr,
    signing_baseline_mmr: values.signing_baseline_mmr,
    contract_length_seasons: values.contract_length_seasons,
    contract_expires_after_season_id: values.contract_expires_after_season_id,
    breakout_threshold_mmr: values.breakout_threshold_mmr,
    breakout_status: resolved,
    notes: values.notes.trim() || null,
  };

  // Captain must remain an active starter. Demoting the role or moving away
  // from active clears captain status in the same update.
  if (currentIsCaptain) {
    const keepCaptain =
      values.membership_role === "starter" &&
      values.membership_status === "active";
    payload.is_captain = keepCaptain;
  }

  // Leave full-precision interval boundaries intact when an unrelated field is edited.
  if (basis?.values.joined_at === values.joined_at) delete payload.joined_at;
  if (basis?.values.ended_at === values.ended_at) delete payload.ended_at;
  let update = supabase
    .from("roster_memberships")
    .update(payload)
    .eq("id", membershipId);
  if (basis?.updatedAt) update = update.eq("updated_at", basis.updatedAt);
  const { data, error } = await update
    .select(
      `id, season_id, season_team_id, player_id, membership_role,
      membership_status, is_captain, joined_at, ended_at,
      official_rating_at_signing, contract_mmr, signing_baseline_mmr,
      contract_length_seasons, contract_expires_after_season_id,
      breakout_threshold_mmr, breakout_status, notes, publication_state,
      published_at, created_at, updated_at`,
    )
    .single();

  if (error) throw error;
  if (!data) throw new Error("The membership update returned no record.");
  return data as Record<string, unknown>;
}

/** Clear any existing active captain on a team (optionally excluding one membership). */
export async function clearTeamCaptain(
  seasonTeamId: string,
  excludeId?: string,
): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return "Database is not configured.";
  let q = supabase
    .from("roster_memberships")
    .update({ is_captain: false })
    .eq("season_team_id", seasonTeamId)
    .eq("membership_status", "active")
    .is("ended_at", null)
    .eq("is_captain", true);
  if (excludeId) q = q.neq("id", excludeId);
  const { error } = await q;
  return error ? error.message : null;
}

export async function assignCaptain(
  membershipId: string,
  seasonTeamId: string,
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured) return { error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };

  const assignment = await supabase.rpc("assign_current_roster_captain", {
    p_season_team_id: seasonTeamId,
    p_membership_id: membershipId,
  });
  if (assignment.error?.code !== "PGRST202")
    return { error: assignment.error?.message ?? null };

  // Older projects have the original captain controls and no role-swap RPC.
  const capErr = await clearTeamCaptain(seasonTeamId, membershipId);
  if (capErr) return { error: capErr };

  const { error } = await supabase
    .from("roster_memberships")
    .update({ is_captain: true, membership_role: "starter" })
    .eq("id", membershipId);
  return { error: error ? error.message : null };
}

export async function removeCaptain(
  membershipId: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("roster_memberships")
    .update({ is_captain: false })
    .eq("id", membershipId)
    .is("ended_at", null)
    .select("id")
    .single();
  if (error?.code === "PGRST116")
    return { error: "This membership already ended. Refresh the roster." };
  return { error: error ? error.message : null };
}

export async function setMembershipStatus(
  id: string,
  status: MembershipStatus,
  endedAt?: string | null,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const patch: Record<string, unknown> = { membership_status: status };
  if (endedAt !== undefined)
    patch.ended_at = endedAt ? new Date(endedAt).toISOString() : null;
  if (status === "released" || status === "traded" || status === "expired") {
    patch.is_captain = false;
    if (!endedAt) patch.ended_at = new Date().toISOString();
  }
  const { error } = await supabase
    .from("roster_memberships")
    .update(patch)
    .eq("id", id)
    .is("ended_at", null)
    .select("id")
    .single();
  if (error?.code === "PGRST116")
    return { error: "This membership already ended. Refresh the roster." };
  return { error: error ? error.message : null };
}

export async function setMembershipPublication(
  id: string,
  state: PublicationState,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { publication_state: state };
  patch.published_at = state === "published" ? now : null;
  const { data, error } = await supabase
    .from("roster_memberships")
    .update(patch)
    .eq("id", id)
    .select("id, publication_state, published_at")
    .single();
  if (error) {
    if (error.code === "42501")
      return {
        error:
          "Your administrator session is not authorized to perform this action.",
      };
    return { error: mapRosterError(error) };
  }
  if (!data) return { error: "The membership could not be updated." };
  return { error: null };
}

/**
 * Bulk publish or unpublish every ACTIVE membership for a season-team
 * assignment (membership_status proposed/active with no ended_at). Does not
 * touch former members. Returns the number of rows actually updated; reports
 * failure if the update errors. Never silently fails.
 */
export async function setActiveRosterPublication(
  seasonTeamId: string,
  state: PublicationState,
): Promise<{ updatedCount: number; error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase)
    return { updatedCount: 0, error: "Database is not configured." };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { publication_state: state };
  patch.published_at = state === "published" ? now : null;
  const { data, error } = await supabase
    .from("roster_memberships")
    .update(patch)
    .eq("season_team_id", seasonTeamId)
    .in("membership_status", ["proposed", "active"])
    .is("ended_at", null)
    .select("id");
  if (error) {
    if (error.code === "42501")
      return {
        updatedCount: 0,
        error:
          "Your administrator session is not authorized to perform this action.",
      };
    return { updatedCount: 0, error: mapRosterError(error) };
  }
  return { updatedCount: (data ?? []).length, error: null };
}

/** Delete only unused proposed draft memberships. */
export async function deleteMembership(
  id: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase
    .from("roster_memberships")
    .delete()
    .eq("id", id);
  if (error) {
    if (/foreign key|violates/i.test(error.message))
      return {
        error:
          "This membership is referenced by other records and cannot be deleted. Release or deactivate it instead.",
      };
    return { error: error.message };
  }
  return { error: null };
}
