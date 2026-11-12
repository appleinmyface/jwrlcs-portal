/**
 * Awards.tsx page integration test — proves the REAL mounted `/awards` route
 * renders the season-named title and delegates to the real `AwardRaceSection`
 * (which runs the real award selectors). This verifies the full route wiring:
 *   Awards.tsx → usePublicSnapshot → AwardRaceSection → honor panels.
 *
 * `usePublicSnapshot` is mocked to return a controlled fixture (the same
 * two-group shape used by allStarPanel.test.tsx) so the page's real
 * `AwardRaceSection` + selector wiring runs against controlled data. The
 * award selectors and `AwardRaceSection` are NOT mocked.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Awards from "@/pages/Awards";
import {
  buildIndexes,
  type PublicSnapshot,
  type PubMatch,
  type PubGame,
  type PubStat,
  type PubPlayer,
  type PubTeam,
  type PubSeasonTeam,
  type PubMembership,
} from "@/lib/supabase/publicSnapshotTypes";

/* ── fixture builders (mirror allStarPanel.test.tsx) ─────────────────── */
function mkPlayer(id: string): PubPlayer {
  return {
    id,
    display_name: id,
    slug: id.toLowerCase(),
    discord_username: null,
    official_jwrl_rating: 1500,
    country_code: null,
  };
}
function mkTeam(id: string): PubTeam {
  return {
    id,
    name: id,
    slug: id.toLowerCase(),
    abbreviation: id.slice(0, 3),
    logo_url: null,
    primary_color: "#365B9C",
    secondary_color: null,
  };
}
function mkSeasonTeam(teamId: string, groupCode: string): PubSeasonTeam {
  return {
    id: `st-${teamId}`,
    season_id: "s1",
    team_id: teamId,
    group_code: groupCode,
    group_seed: 1,
    playoff_seed: null,
  };
}
function mkMatch(id: string, homeSt: string, awaySt: string): PubMatch {
  return {
    id,
    season_id: "s1",
    match_code: id,
    phase: "regular",
    group_code: "A",
    round_number: 1,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: homeSt,
    away_season_team_id: awaySt,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 5,
    scheduled_at: null,
    status: "completed",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: homeSt,
    completed_at: null,
    publication_state: "published",
    notes: null,
  };
}
function mkGame(
  id: string,
  matchId: string,
  blueSt: string,
  orangeSt: string,
): PubGame {
  return {
    id,
    match_id: matchId,
    game_number: Number(id.replace(/\D/g, "")) || 1,
    blue_season_team_id: blueSt,
    orange_season_team_id: orangeSt,
    blue_score: 3,
    orange_score: 2,
    winner_season_team_id: blueSt,
    status: "completed",
    played_at: "2026-01-01",
    duration_seconds: 300,
    overtime_seconds: null,
    publication_state: "published",
    result_source: "manual",
  };
}
function mkStat(
  gameId: string,
  playerId: string,
  teamSt: string,
  goals: number,
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamSt,
    score: 100,
    goals,
    assists: 1,
    saves: 1,
    shots: 6,
    is_mvp: goals > 0,
  };
}
function mkMembership(playerId: string, st: string): PubMembership {
  return {
    id: `mem-${playerId}-${st}`,
    season_id: "s1",
    season_team_id: st,
    player_id: playerId,
    membership_role: "starter",
    membership_status: "active",
    is_captain: false,
    joined_at: "2026-01-01",
    ended_at: null,
  };
}

function buildSnapshot(): PublicSnapshot {
  const groupA = Array.from({ length: 15 }, (_, k) => `A${k + 1}`);
  const groupB = Array.from({ length: 15 }, (_, k) => `B${k + 1}`);
  const allPlayers = [...groupA, ...groupB];
  const teams = [
    "TA1",
    "TA2",
    "TA3",
    "TA4",
    "TA5",
    "TB1",
    "TB2",
    "TB3",
    "TB4",
    "TB5",
  ].map(mkTeam);
  const seasonTeams = [
    mkSeasonTeam("TA1", "A"),
    mkSeasonTeam("TA2", "A"),
    mkSeasonTeam("TA3", "A"),
    mkSeasonTeam("TA4", "A"),
    mkSeasonTeam("TA5", "A"),
    mkSeasonTeam("TB1", "B"),
    mkSeasonTeam("TB2", "B"),
    mkSeasonTeam("TB3", "B"),
    mkSeasonTeam("TB4", "B"),
    mkSeasonTeam("TB5", "B"),
  ];
  const stA = ["st-TA1", "st-TA2", "st-TA3", "st-TA4", "st-TA5"];
  const stB = ["st-TB1", "st-TB2", "st-TB3", "st-TB4", "st-TB5"];
  const members: PubMembership[] = [];
  groupA.forEach((p, k) =>
    members.push(mkMembership(p, stA[Math.floor(k / 3)])),
  );
  groupB.forEach((p, k) =>
    members.push(mkMembership(p, stB[Math.floor(k / 3)])),
  );
  const matches: PubMatch[] = [];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  for (let s = 0; s < 10; s++) {
    for (let t = 0; t < 5; t++) {
      const opp = (t + 1) % 5;
      const mId = `MA${t}-${s + 1}`;
      matches.push(mkMatch(mId, stA[t], stA[opp]));
      const gId = `gA${t}-${s + 1}`;
      games.push(mkGame(gId, mId, stA[t], stA[opp]));
      for (let i = 0; i < 3; i++)
        stats.push(mkStat(gId, groupA[t * 3 + i], stA[t], t + 1 + i));
    }
  }
  for (let s = 0; s < 10; s++) {
    for (let t = 0; t < 5; t++) {
      const opp = (t + 1) % 5;
      const mId = `MB${t}-${s + 1}`;
      matches.push(mkMatch(mId, stB[t], stB[opp]));
      const gId = `gB${t}-${s + 1}`;
      games.push(mkGame(gId, mId, stB[t], stB[opp]));
      for (let i = 0; i < 3; i++)
        stats.push(mkStat(gId, groupB[t * 3 + i], stB[t], t + 1 + i));
    }
  }
  return {
    seasons: [
      { id: "s1", name: "Season 8", season_number: 8, status: "active" },
    ],
    selectedSeasonId: "s1",
    teams,
    seasonTeams,
    players: allPlayers.map(mkPlayer),
    accounts: [],
    memberships: members,
    matches,
    games,
    stats,
    transactions: [],
  };
}

vi.mock("@/lib/usePublicSnapshot", () => ({
  usePublicSnapshot: () => {
    const snapshot = buildSnapshot();
    return {
      snapshot,
      indexes: buildIndexes(snapshot),
      isLoading: false,
      isError: false,
      error: null,
      usingCsv: false,
      invalidate: () => {},
    };
  },
}));

describe("Awards page integration", () => {
  it("renders the season-named title and mounts AwardRaceSection with both honor panels", () => {
    render(
      <MemoryRouter>
        <Awards />
      </MemoryRouter>,
    );

    // Season-named page title.
    expect(
      screen.getByRole("heading", { name: /Season 8 Awards/i }),
    ).toBeInTheDocument();

    // AwardRaceSection is mounted: All-Star Honors section + class panel.
    expect(screen.getByText("All-Star Honors")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "JWRLCS All-Star Class" }),
    ).toBeInTheDocument();
    expect(screen.getByText("First Team All-JWRLCS")).toBeInTheDocument();
    expect(screen.getByText("Second Team All-JWRLCS")).toBeInTheDocument();

    // Provisional notice + unrestricted All-Star Game draft explanation.
    expect(screen.getByText(/provisional model/i)).toBeInTheDocument();
    expect(screen.getByText(/captain-led draft/i)).toBeInTheDocument();
    expect(screen.getByText(/regardless of regular-season group/i)).toBeInTheDocument();

    // No NaN.
    expect(screen.queryByText(/NaN/)).toBeNull();
  });
});
