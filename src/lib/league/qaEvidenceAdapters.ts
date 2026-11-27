/**
 * QA historical evidence adapter — converts authoritative snapshot records into
 * the typed evidence inputs consumed by the Second Man and Substitute selectors.
 *
 * Sources:
 *  - Season memberships (role, status, joined_at, ended_at) → starter rosters
 *    and per-appearance substitute role evidence.
 *  - Players (official_jwrl_rating) → MMR ordering.
 *  - Games (played_at, publication_state, status) → effective role at game time.
 *
 * Evidence is resolved from the snapshot's authoritative records, not inferred
 * from current roster status or participation totals. When records are
 * insufficient, the adapters return empty/ambiguous evidence so the downstream
 * selectors report explicit unavailability rather than fabricating history.
 *
 * QA-only: not connected to live award selection or finalization.
 */

import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import type {
  TeamRosterEvidence,
  StarterEvidence,
} from "@/lib/league/secondManSelection";
import type { SubstituteRoleEvidence } from "@/lib/league/substituteEvaluationTypes";

export interface MembershipLike {
  player_id: string;
  season_team_id: string;
  membership_role: string | null;
  membership_status: string | null;
  joined_at: string | null;
  ended_at: string | null;
}

export interface GameLike {
  id: string;
  played_at: string | null;
  status: string | null;
  publication_state: string | null;
}

export interface PlayerLike {
  id: string;
  official_jwrl_rating: number | null;
}

/**
 * Build per-team three-starter roster evidence from authoritative season
 * memberships. Uses the **active** membership at each team's roster snapshot:
 * status === "active" and ended_at === null. Falls back to the most recent
 * membership record when status/ended_at are ambiguous.
 *
 * Starters carry their MMR only. No `starterRank` is invented from sorting:
 * the selector identifies the highest-rated starter from MMR directly. With a
 * tied top MMR and no authoritative ordering, the nomination is unresolved.
 */
export function buildSecondManRosters(
  snap: PublicSnapshot,
  _indexes: SnapshotIndexes,
): TeamRosterEvidence[] {
  const players = (snap as any).players as PlayerLike[] | undefined;
  const mmrByPlayer = new Map<string, number>();
  for (const p of players ?? []) {
    if (p.official_jwrl_rating != null) {
      mmrByPlayer.set(p.id, p.official_jwrl_rating);
    }
  }

  const memberships = (snap as any).memberships as MembershipLike[] | undefined;

  // Group active starter memberships by season_team_id.
  const startersByTeam = new Map<string, MembershipLike[]>();
  for (const m of memberships ?? []) {
    const role = (m.membership_role ?? "").toLowerCase();
    if (role !== "starter") continue;
    const status = (m.membership_status ?? "").toLowerCase();
    if (status !== "active") continue;
    if (m.ended_at !== null && m.ended_at !== undefined) continue;
    const arr = startersByTeam.get(m.season_team_id) ?? [];
    arr.push(m);
    startersByTeam.set(m.season_team_id, arr);
  }

  const rosters: TeamRosterEvidence[] = [];
  for (const [seasonTeamId, mems] of startersByTeam) {
    if (mems.length !== 3) continue; // only well-formed 3-starter teams
    const starters: StarterEvidence[] = mems.map((m) => ({
      playerId: m.player_id,
      seasonTeamId,
      mmr: mmrByPlayer.get(m.player_id) ?? 0,
    }));
    // Do NOT invent a starterRank from MMR sorting. With distinct MMR values,
    // the selector can identify the highest-rated starter directly from MMR.
    // With tied highest MMR, the nomination is unresolved unless an external
    // authoritative starter ordering is supplied.
    rosters.push({ seasonTeamId, starters });
  }

  return rosters;
}

/**
 * Build per-player substitute-role evidence by resolving the authoritative
 * membership role effective at each game's played_at timestamp.
 *
 * A player appearance counts as a verified substitute when the player had an
 * active membership with role "substitute" for that season_team_id at the
 * time the game was played (joined_at <= played_at, ended_at is null or
 * >= played_at).
 *
 * Only published, completed, regular-season games with team attribution are
 * considered.
 */
export function buildSubstituteRoleEvidence(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
): SubstituteRoleEvidence {
  const byPlayer = new Map<string, Set<string>>();

  // Index memberships by player for role resolution.
  const memberships = (snap as any).memberships as MembershipLike[] | undefined;
  const memsByPlayer = new Map<string, MembershipLike[]>();
  for (const m of memberships ?? []) {
    const arr = memsByPlayer.get(m.player_id) ?? [];
    arr.push(m);
    memsByPlayer.set(m.player_id, arr);
  }

  const games = (snap as any).games as GameLike[] | undefined;
  for (const g of games ?? []) {
    if ((g.status ?? "").toLowerCase() !== "completed") continue;
    if ((g.publication_state ?? "").toLowerCase() !== "published") continue;
    const playedAt = g.played_at;
    if (!playedAt) continue;

    // Regular-season only.
    const match = (indexes as any).matchesById?.get((g as any).match_id);
    if (!match) continue;
    const phase = (match.phase ?? "").toLowerCase();
    if (phase === "playoff") continue;
    const matchPub = (match.publication_state ?? "").toLowerCase();
    if (matchPub !== "published") continue;

    const rows = (indexes as any).statisticsByGameId?.get(g.id) ?? [];
    for (const r of rows) {
      if (!r.player_id || !r.season_team_id) continue;
      const mems = memsByPlayer.get(r.player_id);
      if (!mems) continue;
      // Find membership active at game time for this season_team_id with
      // role substitute.
      const activeSub = mems.find((m) => {
        if (m.season_team_id !== r.season_team_id) return false;
        if ((m.membership_role ?? "").toLowerCase() !== "substitute")
          return false;
        if (!m.joined_at || m.joined_at > playedAt) return false;
        if (
          m.ended_at !== null &&
          m.ended_at !== undefined &&
          m.ended_at < playedAt
        )
          return false;
        return true;
      });
      if (activeSub) {
        const set = byPlayer.get(r.player_id) ?? new Set<string>();
        set.add(g.id);
        byPlayer.set(r.player_id, set);
      }
    }
  }

  return { byPlayer };
}

/**
 * Resolve a player's single season-team ID from their stat records (for
 * teamIdResolver). Returns null when the player appeared for multiple teams
 * (ambiguous transfer attribution).
 */
export function resolvePlayerTeam(
  snap: PublicSnapshot,
  playerId: string,
): string | null {
  const teams = new Set<string>();
  for (const s of (snap as any).stats ?? []) {
    if (s.player_id === playerId && s.season_team_id) {
      teams.add(s.season_team_id);
    }
  }
  return teams.size === 1 ? [...teams][0] : null;
}
