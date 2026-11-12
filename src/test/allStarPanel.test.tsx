/**
 * Mounted render test: the Awards Race view renders the JWRLCS All-Star Class
 * panel with its First Team, Second Team, and All-Star tiers, correct labels,
 * and profile links. Verifies the actual mounted component path, not just the
 * selector.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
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
  groupA.forEach((p, k) => {
    const t = Math.floor(k / 3);
    members.push(mkMembership(p, stA[t]));
  });
  groupB.forEach((p, k) => {
    const t = Math.floor(k / 3);
    members.push(mkMembership(p, stB[t]));
  });

  const matches: PubMatch[] = [];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  // 10 series per team pairing, 6 shots/game = 60 shots (clears 20-shot gate).
  for (let s = 0; s < 10; s++) {
    for (let t = 0; t < 5; t++) {
      const opp = (t + 1) % 5;
      const mId = `MA${t}-${s + 1}`;
      matches.push(mkMatch(mId, stA[t], stA[opp]));
      const gId = `gA${t}-${s + 1}`;
      games.push(mkGame(gId, mId, stA[t], stA[opp]));
      for (let i = 0; i < 3; i++) {
        const p = groupA[t * 3 + i];
        stats.push(mkStat(gId, p, stA[t], t + 1 + i));
      }
    }
  }
  for (let s = 0; s < 10; s++) {
    for (let t = 0; t < 5; t++) {
      const opp = (t + 1) % 5;
      const mId = `MB${t}-${s + 1}`;
      matches.push(mkMatch(mId, stB[t], stB[opp]));
      const gId = `gB${t}-${s + 1}`;
      games.push(mkGame(gId, mId, stB[t], stB[opp]));
      for (let i = 0; i < 3; i++) {
        const p = groupB[t * 3 + i];
        stats.push(mkStat(gId, p, stB[t], t + 1 + i));
      }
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

describe("AwardRaceSection — All-Star Class panel mounted", () => {
  it("renders the All-Star Class with First Team, Second Team, and All-Star tiers", () => {
    const snap = buildTwoGroupSnapshot();
    const indexes = buildIndexes(snap);
    render(
      <MemoryRouter>
        <AwardRaceSection snapshot={snap} indexes={indexes} />
      </MemoryRouter>,
    );

    // Section heading.
    expect(screen.getByText("All-Star Honors")).toBeInTheDocument();

    // Panel title (JWRLCS All-Star Class).
    expect(
      screen.getByRole("heading", { name: "JWRLCS All-Star Class" }),
    ).toBeInTheDocument();

    // Tier sub-headings.
    expect(screen.getByText("First Team All-JWRLCS")).toBeInTheDocument();
    expect(screen.getByText("Second Team All-JWRLCS")).toBeInTheDocument();
    expect(screen.getByText("All-Star Class")).toBeInTheDocument();

    // Player profile links are present (player names link to /players/:slug).
    const playerLinks = screen.getAllByRole("link", { name: /^[AB]\d+$/ });
    expect(playerLinks.length).toBeGreaterThan(0);

    // "Race score" label appears (not a raw stat label).
    const raceScoreLabels = screen.getAllByText(/Race score/i);
    expect(raceScoreLabels.length).toBeGreaterThan(0);

    // Provisional notice is present.
    expect(screen.getByText(/provisional model/i)).toBeInTheDocument();

    // Unrestricted All-Star Game draft explanation is present.
    expect(screen.getByText(/captain-led draft/i)).toBeInTheDocument();
    expect(screen.getByText(/regardless of regular-season group/i)).toBeInTheDocument();

    // No "NaN" anywhere.
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it("renders unfilled slots when fewer than twenty qualify", () => {
    // Keep only 2 series per team pairing (2 games < 10-game minimum) →
    // no eligible players → developing, awaiting slots.
    const snap = buildTwoGroupSnapshot();
    snap.matches = snap.matches.filter((m) => /-([12])$/.test(m.id));
    snap.games = snap.games.filter((g) => /-([12])$/.test(g.id));
    const validGameIds = new Set(snap.games.map((g) => g.id));
    snap.stats = snap.stats.filter((s) => validGameIds.has(s.game_id));
    const indexes = buildIndexes(snap);
    render(
      <MemoryRouter>
        <AwardRaceSection snapshot={snap} indexes={indexes} />
      </MemoryRouter>,
    );
    expect(screen.getByText("All-Star Honors")).toBeInTheDocument();
    expect(
      screen.getAllByText(/Awaiting eligible player/i).length,
    ).toBeGreaterThan(0);
  });
});
