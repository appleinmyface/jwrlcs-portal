/**
 * Mounted render test: the Awards Race view renders both All-Star panels
 * (Group A + Group B) with their player entries, correct labels, and profile
 * links. Verifies the actual mounted component path, not just the selector.
 */
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AwardRaceSection } from "@/components/public/AwardRaceSection";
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

function buildTwoGroupSnapshot(): PublicSnapshot {
  const groupA = ["A1", "A2", "A3", "A4", "A5", "A6"];
  const groupB = ["B1", "B2", "B3", "B4", "B5", "B6"];
  const allPlayers = [...groupA, ...groupB];
  const teams = ["TA1", "TA2", "TB1", "TB2"].map(mkTeam);
  const seasonTeams = [
    mkSeasonTeam("TA1", "A"),
    mkSeasonTeam("TA2", "A"),
    mkSeasonTeam("TB1", "B"),
    mkSeasonTeam("TB2", "B"),
  ];
  const stA1 = "st-TA1";
  const stA2 = "st-TA2";
  const stB1 = "st-TB1";
  const stB2 = "st-TB2";
  const members: PubMembership[] = [];
  groupA.slice(0, 3).forEach((p) => members.push(mkMembership(p, stA1)));
  groupA.slice(3, 6).forEach((p) => members.push(mkMembership(p, stA2)));
  groupB.slice(0, 3).forEach((p) => members.push(mkMembership(p, stB1)));
  groupB.slice(3, 6).forEach((p) => members.push(mkMembership(p, stB2)));

  const matches: PubMatch[] = [];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  // 10 series per group, 6 shots/game = 60 shots (clears 20-shot gate, 10 games clears minGames).
  for (let s = 0; s < 10; s++) {
    const mId = `MA${s + 1}`;
    matches.push(mkMatch(mId, stA1, stA2));
    const gId = `gA${s + 1}`;
    games.push(mkGame(gId, mId, stA1, stA2));
    groupA
      .slice(0, 3)
      .forEach((p, i) => stats.push(mkStat(gId, p, stA1, 1 + i)));
    groupA
      .slice(3, 6)
      .forEach((p, i) => stats.push(mkStat(gId, p, stA2, 0 + i)));
  }
  for (let s = 0; s < 10; s++) {
    const mId = `MB${s + 1}`;
    matches.push(mkMatch(mId, stB1, stB2));
    const gId = `gB${s + 1}`;
    games.push(mkGame(gId, mId, stB1, stB2));
    groupB
      .slice(0, 3)
      .forEach((p, i) => stats.push(mkStat(gId, p, stB1, 1 + i)));
    groupB
      .slice(3, 6)
      .forEach((p, i) => stats.push(mkStat(gId, p, stB2, 0 + i)));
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

describe("AwardRaceSection — All-Star panels mounted", () => {
  it("renders both Group A and Group B All-Star panels with five entries each", () => {
    const snap = buildTwoGroupSnapshot();
    const indexes = buildIndexes(snap);
    render(
      <MemoryRouter>
        <AwardRaceSection snapshot={snap} indexes={indexes} />
      </MemoryRouter>,
    );

    // Section heading.
    expect(screen.getByText("All-Star Selections")).toBeInTheDocument();

    // Both panel titles.
    const aPanel = screen.getByRole("heading", { name: "Group A All-Stars" });
    const bPanel = screen.getByRole("heading", { name: "Group B All-Stars" });
    expect(aPanel).toBeInTheDocument();
    expect(bPanel).toBeInTheDocument();

    // Each panel renders five player profile links (player names link to
    // /players/:slug). Group A players are A1–A6; the top five are selected.
    const aSection = aPanel.closest("section")!;
    const bSection = bPanel.closest("section")!;
    const aLinks = within(aSection).getAllByRole("link", { name: /^A\d$/ });
    const bLinks = within(bSection).getAllByRole("link", { name: /^B\d$/ });
    expect(aLinks).toHaveLength(5);
    expect(bLinks).toHaveLength(5);

    // "Race score" label appears (not a raw stat label).
    const raceScoreLabels = screen.getAllByText(/Race score/i);
    expect(raceScoreLabels.length).toBeGreaterThan(0);

    // No "NaN" anywhere.
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it("renders unfilled slots when fewer than five qualify", () => {
    // 3 series → no one reaches 10 games → developing, no candidates.
    const snap = buildTwoGroupSnapshot();
    // Keep only 3 series per group (3 games < 10-game minimum) → developing.
    snap.matches = snap.matches.filter((m) => /MA[123]$|MB[123]$/.test(m.id));
    snap.games = snap.games.filter((g) => /gA[123]$|gB[123]$/.test(g.id));
    const validGameIds = new Set(snap.games.map((g) => g.id));
    snap.stats = snap.stats.filter((s) => validGameIds.has(s.game_id));
    const indexes = buildIndexes(snap);
    render(
      <MemoryRouter>
        <AwardRaceSection snapshot={snap} indexes={indexes} />
      </MemoryRouter>,
    );
    // Both panels still render (section present), with awaiting slots.
    expect(screen.getByText("All-Star Selections")).toBeInTheDocument();
    expect(
      screen.getAllByText(/Awaiting eligible player/i).length,
    ).toBeGreaterThan(0);
  });
});
