import { describe, it, expect } from "vitest";
import { computeTeamImpactShare } from "@/lib/league/teamImpactShare";
import {
  buildIndexes,
  type PublicSnapshot,
  type SnapshotIndexes,
  type PubGame,
  type PubStat,
  type PubMatch,
  type PubSeasonTeam,
  type PubPlayer,
  type PubTeam,
  type PubSeason,
  type PubAccount,
  type PubMembership,
  type PubTransaction,
} from "@/lib/supabase/publicSnapshotTypes";

/**
 * Focused tests for the optional scoped game-ID filter on
 * computeTeamImpactShare. Synthetic fixtures — no production records changed.
 * Expected values are independently hand-calculated.
 */

const SEASON_ID = "s1";
const ST1 = "st1";
const ST2 = "st2";

function mkSnapshot(opts: {
  games: PubGame[];
  stats: PubStat[];
  players?: PubPlayer[];
  teams?: PubTeam[];
  seasonTeams?: PubSeasonTeam[];
}): { snap: PublicSnapshot; indexes: SnapshotIndexes } {
  const seasons: PubSeason[] = [
    { id: SEASON_ID, name: "Season 8", season_number: 8, status: "active" },
  ];
  const matches: PubMatch[] = opts.games.map((g, i) => ({
    id: g.match_id,
    season_id: SEASON_ID,
    match_code: g.match_id,
    phase: "regular",
    group_code: "A",
    round_number: 1,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: null,
    away_season_team_id: null,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 7,
    scheduled_at: null,
    status: "completed",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: null,
    completed_at: null,
    publication_state: "published",
    notes: null,
  }));
  const seenMatch = new Set<string>();
  const uniqMatches = matches.filter((m) =>
    seenMatch.has(m.id) ? false : seenMatch.add(m.id),
  );
  const snap: PublicSnapshot = {
    seasons,
    selectedSeasonId: SEASON_ID,
    teams: opts.teams ?? [],
    seasonTeams: opts.seasonTeams ?? [],
    players: opts.players ?? [],
    accounts: [] as PubAccount[],
    memberships: [] as PubMembership[],
    matches: uniqMatches,
    games: opts.games,
    stats: opts.stats,
    transactions: [] as PubTransaction[],
  };
  return { snap, indexes: buildIndexes(snap) };
}

let _gid = 0;
function mkGame(
  blueTeam: string,
  orangeTeam: string,
  blueScore: number,
  orangeScore: number,
  matchId?: string,
): PubGame {
  _gid++;
  const id = `g${_gid}`;
  return {
    id,
    match_id: matchId ?? id,
    game_number: 1,
    blue_season_team_id: blueTeam,
    orange_season_team_id: orangeTeam,
    blue_score: blueScore,
    orange_score: orangeScore,
    winner_season_team_id: blueScore >= orangeScore ? blueTeam : orangeTeam,
    status: "completed",
    played_at: null,
    duration_seconds: null,
    overtime_seconds: null,
    publication_state: "published",
    result_source: "replay",
  };
}

function mkStat(
  gameId: string,
  playerId: string,
  teamId: string,
  p: {
    goals?: number;
    assists?: number;
    saves?: number;
    shots?: number;
    score?: number;
  },
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamId,
    score: p.score ?? 0,
    goals: p.goals ?? 0,
    assists: p.assists ?? 0,
    saves: p.saves ?? 0,
    shots: p.shots ?? 0,
    is_mvp: false,
  };
}

function players(ids: string[]): PubPlayer[] {
  return ids.map((id) => ({
    id,
    display_name: id,
    slug: id,
    discord_username: null,
    official_jwrl_rating: null,
    country_code: null,
  }));
}

function teams(ids: string[]): PubTeam[] {
  return ids.map((id) => ({
    id: `team-${id}`,
    name: id,
    slug: id,
    abbreviation: id,
    logo_url: null,
    primary_color: null,
    secondary_color: null,
  }));
}

function seasonTeams(ids: string[]): PubSeasonTeam[] {
  return ids.map((id, i) => ({
    id,
    season_id: SEASON_ID,
    team_id: `team-${id}`,
    group_code: "A",
    group_seed: i + 1,
    playoff_seed: null,
  }));
}

describe("computeTeamImpactShare — optional scoped game-ID filter", () => {
  // pA plays all 4 games for st1 with two distinct statistical profiles.
  // g1/g2: "substitute" profile — pA GA=1, score=1, saves=1, shots=2.
  // g3/g4: "starter" profile — pA GA=5, score=5, saves=5, shots=6.
  // Each game has 3 distinct st1 participants (pA, pB, pC) and 3 st2 opponents.
  function buildMixedProfileSnap() {
    const g1 = mkGame(ST1, ST2, 3, 2);
    const g2 = mkGame(ST1, ST2, 4, 2);
    const g3 = mkGame(ST1, ST2, 6, 2);
    const g4 = mkGame(ST1, ST2, 7, 2);

    const subStats = (gameId: string): PubStat[] => [
      mkStat(gameId, "pA", ST1, {
        goals: 0,
        assists: 1,
        saves: 1,
        shots: 2,
        score: 1,
      }),
      mkStat(gameId, "pB", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 1,
      }),
      mkStat(gameId, "pC", ST1, {
        goals: 1,
        assists: 0,
        saves: 1,
        shots: 2,
        score: 1,
      }),
      mkStat(gameId, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 1,
      }),
      mkStat(gameId, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 1,
      }),
      mkStat(gameId, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 1,
      }),
    ];

    const startStats = (gameId: string): PubStat[] => [
      mkStat(gameId, "pA", ST1, {
        goals: 1,
        assists: 4,
        saves: 5,
        shots: 6,
        score: 5,
      }),
      mkStat(gameId, "pB", ST1, {
        goals: 2,
        assists: 1,
        saves: 3,
        shots: 4,
        score: 3,
      }),
      mkStat(gameId, "pC", ST1, {
        goals: 1,
        assists: 1,
        saves: 2,
        shots: 3,
        score: 2,
      }),
      mkStat(gameId, "qA", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 1,
      }),
      mkStat(gameId, "qB", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 1,
      }),
      mkStat(gameId, "qC", ST2, {
        goals: 0,
        assists: 0,
        saves: 1,
        shots: 1,
        score: 1,
      }),
    ];

    const stats: PubStat[] = [
      ...subStats(g1.id),
      ...subStats(g2.id),
      ...startStats(g3.id),
      ...startStats(g4.id),
    ];

    return mkSnapshot({
      games: [g1, g2, g3, g4],
      stats,
      players: players(["pA", "pB", "pC", "qA", "qB", "qC"]),
      teams: teams([ST1, ST2]),
      seasonTeams: seasonTeams([ST1, ST2]),
    });
  }

  it("filtering to substitute games returns substitute-only shares with complete teammate denominators", () => {
    const { snap, indexes } = buildMixedProfileSnap();
    const g1 = snap.games[0];
    const g2 = snap.games[1];
    const allowed = new Set<string>([g1.id, g2.id]);

    const r = computeTeamImpactShare(snap, indexes, "pA", allowed);
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;

    // Only g1 and g2 are included (2 appearances).
    expect(r.includedAppearances).toBe(2);
    expect(r.excludedAppearances).toBe(0);

    // Substitute-only aggregates (per game: pA GA=1, score=1, saves=1, shots=2):
    //   offensive: pA (0+1)*2 = 2; team (1+1+1)*2 = 6.
    //   score:     pA 1*2 = 2; team 3*2 = 6.
    //   save:      pA 1*2 = 2; team 3*2 = 6.
    //   shot:      pA 2*2 = 4; team 6*2 = 12.
    expect(r.offensive.numerator).toBe(2);
    expect(r.offensive.denominator).toBe(6);
    expect(r.offensive.share).toBeCloseTo(2 / 6, 8);

    expect(r.score.numerator).toBe(2);
    expect(r.score.denominator).toBe(6);
    expect(r.score.share).toBeCloseTo(2 / 6, 8);

    expect(r.save.numerator).toBe(2);
    expect(r.save.denominator).toBe(6);
    expect(r.save.share).toBeCloseTo(2 / 6, 8);

    expect(r.shot.numerator).toBe(4);
    expect(r.shot.denominator).toBe(12);
    expect(r.shot.share).toBeCloseTo(4 / 12, 8);

    // teamImpactShare = (1/3 + 1/3 + 1/3 + 1/3) / 4 = 1/3.
    expect(r.teamImpactShare).toBeCloseTo(1 / 3, 8);
  });

  it("omitting the filter preserves the existing all-games result", () => {
    const { snap, indexes } = buildMixedProfileSnap();
    const r = computeTeamImpactShare(snap, indexes, "pA");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.includedAppearances).toBe(4);

    // Aggregate across all 4 games:
    //   g1/g2 (sub):  pA GA=1, score=1, saves=1, shots=2; team GA=3, score=3, saves=3, shots=6.
    //   g3/g4 (start): pA GA=5, score=5, saves=5, shots=6; team GA=10, score=10, saves=10, shots=13.
    //   offensive: pA 2+10=12; team 6+20=26.
    //   score:     pA 2+10=12; team 6+20=26.
    //   save:      pA 2+10=12; team 6+20=26.
    //   shot:      pA 4+12=16; team 12+26=38.
    expect(r.offensive.numerator).toBe(12);
    expect(r.offensive.denominator).toBe(26);
    expect(r.score.numerator).toBe(12);
    expect(r.score.denominator).toBe(26);
    expect(r.save.numerator).toBe(12);
    expect(r.save.denominator).toBe(26);
    expect(r.shot.numerator).toBe(16);
    expect(r.shot.denominator).toBe(38);
  });

  it("an empty filter returns unavailable (never all games)", () => {
    const { snap, indexes } = buildMixedProfileSnap();
    const r = computeTeamImpactShare(snap, indexes, "pA", new Set<string>());
    expect(r.kind).toBe("unavailable");
  });
});
