/**
 * Admin dashboard data layer.
 *
 * Reads live database counts for the authenticated administrator. These are
 * database records only — they are intentionally distinct from the public CSV
 * fallback counts. No counts are fabricated when tables are empty.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";

export interface DashboardCounts {
  activeSeason: string | null;
  totalTeams: number;
  activeTeams: number;
  totalPlayers: number;
  activeRosterMemberships: number;
  scheduledMatches: number;
  completedMatches: number;
  recentAudit: AuditRow[];
  error: string | null;
}

export interface AuditRow {
  id: string;
  admin_user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  created_at: string;
}

const EMPTY: DashboardCounts = {
  activeSeason: null,
  totalTeams: 0,
  activeTeams: 0,
  totalPlayers: 0,
  activeRosterMemberships: 0,
  scheduledMatches: 0,
  completedMatches: 0,
  recentAudit: [],
  error: null,
};

export async function loadDashboardCounts(): Promise<DashboardCounts> {
  if (!isSupabaseConfigured)
    return { ...EMPTY, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { ...EMPTY, error: "Database is not configured." };

  const result: DashboardCounts = { ...EMPTY };

  // Active season — the most recent non-archived season by season number
  try {
    const { data: season, error: seasonErr } = await supabase
      .from("seasons")
      .select("name, status, publication_state")
      .neq("status", "archived")
      .order("season_number", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    if (seasonErr) {
      result.error = seasonErr.message;
    } else if (season) {
      result.activeSeason = String((season as { name?: string }).name ?? "");
    }
  } catch {
    // seasons table may not exist yet — leave activeSeason null
  }

  // Teams
  try {
    const { count: totalTeams, error: tErr } = await supabase
      .from("teams")
      .select("*", { count: "exact", head: true });
    if (tErr) {
      if (!result.error) result.error = tErr.message;
    } else {
      result.totalTeams = totalTeams ?? 0;
    }
    const { count: activeTeams, error: aErr } = await supabase
      .from("teams")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true);
    if (!aErr) result.activeTeams = activeTeams ?? 0;
  } catch {
    /* teams table may not exist yet */
  }

  // Players
  try {
    const { count: totalPlayers, error: pErr } = await supabase
      .from("players")
      .select("*", { count: "exact", head: true });
    if (pErr) {
      if (!result.error) result.error = pErr.message;
    } else {
      result.totalPlayers = totalPlayers ?? 0;
    }
  } catch {
    /* players table may not exist yet */
  }

  // Active roster memberships
  try {
    const { count: activeRoster, error: rErr } = await supabase
      .from("roster_memberships")
      .select("*", { count: "exact", head: true })
      .eq("membership_status", "active");
    if (!rErr) result.activeRosterMemberships = activeRoster ?? 0;
  } catch {
    /* roster_memberships table may not exist yet */
  }

  // Matches
  try {
    const { count: scheduled, error: sErr } = await supabase
      .from("matches")
      .select("*", { count: "exact", head: true })
      .eq("status", "scheduled");
    if (!sErr) result.scheduledMatches = scheduled ?? 0;
    const { count: completed, error: cErr } = await supabase
      .from("matches")
      .select("*", { count: "exact", head: true })
      .eq("status", "completed");
    if (!cErr) result.completedMatches = completed ?? 0;
  } catch {
    /* matches table may not exist yet */
  }

  // Recent audit activity
  try {
    const { data: audit, error: auditErr } = await supabase
      .from("admin_audit_log")
      .select("id, admin_user_id, action, entity_type, entity_id, created_at")
      .order("created_at", { ascending: false })
      .limit(8);
    if (!auditErr && audit) {
      result.recentAudit = audit as AuditRow[];
    }
  } catch {
    /* audit table may not exist yet */
  }

  return result;
}
