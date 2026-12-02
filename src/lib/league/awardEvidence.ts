import type {
  PublicSnapshot,
  PubMembership,
  SnapshotIndexes,
} from "../supabase/publicSnapshotTypes";
import type { TeamRosterEvidence } from "./secondManSelection";
import { collectParticipation } from "./awardEligibility";
import {
  closedRosterRevisions,
  instantMicros as instant,
} from "./rosterSwapHistory";

import capturedVersions from "@/data/awards/verified-membership-versions.json";
type VerifiedRoleVersion = {
  id: string;
  season_id: string;
  membership_role: string;
  updated_at: string;
};
const effective = (m: PubMembership, at: number) =>
  instant(m.joined_at) <= at &&
  (m.ended_at === null || instant(m.ended_at) > at);

/** Membership roles can be edited in place. updated_at is maintained by the
 * database trigger. Only use a row as historical evidence if its recorded
 * version was already in force at the instant in question. */
export function seasonAwardEvidence(
  snap: PublicSnapshot,
  indexes: SnapshotIndexes,
  now = Date.now(),
  verifiedVersions: readonly VerifiedRoleVersion[] = capturedVersions,
) {
  const season = snap.seasons.find((s) => s.id === snap.selectedSeasonId);
  const lock = instant(season?.roster_lock_at);
  const closed = closedRosterRevisions(snap.memberships, snap.transactions);
  const roleRevision = (m: PubMembership) => closed.get(m.id) ?? m.updated_at;
  const rosters: TeamRosterEvidence[] = [];
  const rosterGaps: string[] = [];
  for (const t of snap.seasonTeams) {
    const members = (indexes.membershipsBySeasonTeamId.get(t.id) ?? []).filter(
      (m) => m.season_id === season?.id && effective(m, lock),
    );
    const starters = members.filter(
      (m) =>
        m.membership_role === "starter" &&
        (m.membership_status === "active" || closed.has(m.id)),
    );
    const evidence = starters.flatMap((m) => {
      const p = indexes.playersById.get(m.player_id);
      // Proven official rating at roster lock. Never substitute a later directory value.
      if (
        p?.official_jwrl_rating == null ||
        !Number.isFinite(p.official_jwrl_rating) ||
        !(instant(p.updated_at) <= lock)
      )
        return [];
      return [
        {
          playerId: m.player_id,
          seasonTeamId: t.id,
          mmr: p.official_jwrl_rating,
        },
      ];
    });
    if (
      lock <= now * 1000 &&
      members.every((m) => instant(roleRevision(m)) <= lock) &&
      starters.length === 3 &&
      evidence.length === 3 &&
      new Set(evidence.map((s) => s.playerId)).size === 3
    )
      rosters.push({ seasonTeamId: t.id, starters: evidence });
    else rosterGaps.push(t.id);
  }
  const versions = new Map(verifiedVersions.map((r) => [r.id, r]));
  const byPlayer = new Map<string, Set<string>>();
  const unknownRoles = new Map<string, Set<string>>();
  const teamIds = new Map<string, string>();
  for (const [id, player] of collectParticipation(snap, indexes)) {
    if (player.seasonTeamIds.length === 1)
      teamIds.set(id, player.seasonTeamIds[0]);
    for (const a of player.appearances) {
      const at = instant(indexes.gamesById.get(a.gameId)?.played_at);
      const memberships = (indexes.membershipsByPlayerId.get(id) ?? []).filter(
        (m) =>
          m.season_id === season?.id &&
          m.season_team_id === a.seasonTeamId &&
          effective(m, at),
      );
      const m = memberships.length === 1 ? memberships[0] : undefined;
      // A backdated publication can be authoritative if its entire recorded
      // history confirms the same identity and role. Match the exact version,
      // including microseconds. Corrections invalidate the evidence automatically.
      const proof = m && versions.get(m.id);
      const certified =
        proof &&
        proof.season_id === m.season_id &&
        instant(proof.updated_at) === instant(roleRevision(m)) &&
        proof.membership_role === m.membership_role;
      const role =
        m && (instant(roleRevision(m)) <= at || certified)
          ? m.membership_role
          : null;
      if (role === "starter") continue;
      const dest = role === "substitute" ? byPlayer : unknownRoles;
      const games = dest.get(id) ?? new Set<string>();
      games.add(a.gameId);
      dest.set(id, games);
    }
  }
  return {
    rosters,
    rosterGaps,
    roleEvidence: { byPlayer },
    unknownRoles,
    teamIds,
  };
}
