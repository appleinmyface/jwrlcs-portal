/**
 * Mounted ArchetypePanel tests — verify the team Play Style card renders the
 * One Man Army / Three-Headed Attack evidence, the qualifying starter's
 * profile link, and the unavailable/developing states correctly.
 *
 * Synthetic fixtures (hand-built PublicSnapshot + ArchetypeAssignment) — not
 * real match data.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ArchetypePanel } from "@/components/public/ArchetypePanel";
import type { ArchetypeAssignment } from "@/lib/league/archetypes";
import {
  buildIndexes,
  type PublicSnapshot,
} from "@/lib/supabase/publicSnapshotTypes";

function syntheticIndexes(): ReturnType<typeof buildIndexes> {
  const seasonId = "s1";
  const stId = "st1";
  const snapshot: PublicSnapshot = {
    seasons: [{ id: seasonId, name: "S1", season_number: 1, status: "active" }],
    selectedSeasonId: seasonId,
    teams: [
      {
        id: "t1",
        name: "Team One",
        slug: "team-one",
        abbreviation: "T1",
        logo_url: null,
        primary_color: "#365B9C",
        secondary_color: null,
      },
    ],
    seasonTeams: [
      {
        id: stId,
        season_id: seasonId,
        team_id: "t1",
        group_code: "A",
        group_seed: null,
        playoff_seed: null,
      },
    ],
    players: [
      {
        id: "p1",
        display_name: "Alpha Player",
        slug: "alpha-player",
        discord_username: null,
        official_jwrl_rating: null,
        country_code: null,
      },
      {
        id: "p2",
        display_name: "Beta Player",
        slug: "beta-player",
        discord_username: null,
        official_jwrl_rating: null,
        country_code: null,
      },
      {
        id: "p3",
        display_name: "Gamma Player",
        slug: "gamma-player",
        discord_username: null,
        official_jwrl_rating: null,
        country_code: null,
      },
    ],
    accounts: [],
    memberships: [
      {
        id: "m-p1",
        season_id: seasonId,
        season_team_id: stId,
        player_id: "p1",
        membership_role: "starter",
        membership_status: "active",
        is_captain: false,
        joined_at: null,
        ended_at: null,
      },
      {
        id: "m-p2",
        season_id: seasonId,
        season_team_id: stId,
        player_id: "p2",
        membership_role: "starter",
        membership_status: "active",
        is_captain: false,
        joined_at: null,
        ended_at: null,
      },
      {
        id: "m-p3",
        season_id: seasonId,
        season_team_id: stId,
        player_id: "p3",
        membership_role: "starter",
        membership_status: "active",
        is_captain: false,
        joined_at: null,
        ended_at: null,
      },
    ],
    matches: [],
    games: [],
    stats: [],
    transactions: [],
  };
  return buildIndexes(snapshot);
}

function omaAssignment(): ArchetypeAssignment {
  return {
    archetype: {
      name: "One Man Army",
      description:
        "Repeated concentration of team production in one established starter.",
      weights: [
        { metric: "G", weight: 50, direction: "high" },
        { metric: "A", weight: 30, direction: "high" },
        { metric: "H", weight: 20, direction: "high" },
      ],
    },
    match: 92,
    secondary: null,
    secondaryMatch: null,
    status: "assigned",
    components: [
      { metric: "G", percentile: 60, weight: 50, direction: "high" },
      { metric: "A", percentile: 40, weight: 30, direction: "high" },
      { metric: "H", percentile: 20, weight: 20, direction: "high" },
    ],
    unavailableMetrics: [],
    contributionTrait: {
      trait: {
        name: "One Man Army",
        description:
          "Repeated concentration of team production in one established starter.",
        weights: [
          { metric: "G", weight: 50, direction: "high" },
          { metric: "A", weight: 30, direction: "high" },
          { metric: "H", weight: 20, direction: "high" },
        ],
      },
      match: 92,
      oneManArmy: {
        playerId: "p1",
        playerSlug: "alpha-player",
        playerName: "Alpha Player",
        goalAssistShare: 0.6,
        scoreShare: 0.55,
        leadMargin: 0.3,
        nextPlayerName: "Beta Player",
        nextGoalAssistShare: 0.2,
        seriesCount: 3,
        gamesPlayed: 6,
      },
      threeHeadedAttack: null,
    },
  };
}

function thaAssignment(): ArchetypeAssignment {
  return {
    archetype: {
      name: "Three-Headed Attack",
      description:
        "Offensive production distributed evenly across three participating starters.",
      weights: [
        { metric: "G", weight: 40, direction: "high" },
        { metric: "A", weight: 35, direction: "high" },
        { metric: "H", weight: 25, direction: "high" },
      ],
    },
    match: 78,
    secondary: null,
    secondaryMatch: null,
    status: "assigned",
    components: [
      { metric: "G", percentile: 40, weight: 40, direction: "high" },
      { metric: "A", percentile: 35, weight: 35, direction: "high" },
      { metric: "H", percentile: 25, weight: 25, direction: "high" },
    ],
    unavailableMetrics: [],
    contributionTrait: {
      trait: {
        name: "Three-Headed Attack",
        description:
          "Offensive production distributed evenly across three participating starters.",
        weights: [
          { metric: "G", weight: 40, direction: "high" },
          { metric: "A", weight: 35, direction: "high" },
          { metric: "H", weight: 25, direction: "high" },
        ],
      },
      match: 78,
      oneManArmy: null,
      threeHeadedAttack: {
        starterCount: 3,
        topShare: 0.36,
        starterShares: [
          { playerId: "p1", playerName: "Alpha Player", share: 0.36 },
          { playerId: "p2", playerName: "Beta Player", share: 0.33 },
          { playerId: "p3", playerName: "Gamma Player", share: 0.31 },
        ],
        gamesPlayed: 6,
      },
    },
  };
}

function developingAssignment(): ArchetypeAssignment {
  return {
    archetype: null,
    match: 0,
    secondary: null,
    secondaryMatch: null,
    status: "developing",
    components: [],
    unavailableMetrics: [],
    contributionTrait: null,
  };
}

function mixedAssignment(): ArchetypeAssignment {
  return {
    archetype: null,
    match: 0,
    secondary: null,
    secondaryMatch: null,
    status: "assigned",
    components: [],
    unavailableMetrics: [],
    contributionTrait: null,
    fallbackReason:
      "Balanced statistical profile across scoring, playmaking, defense, and physical play without a single defining specialization.",
  };
}

describe("ArchetypePanel mounted rendering", () => {
  it("One Man Army renders the qualifying starter name, link, shares, and sample", () => {
    const indexes = syntheticIndexes();
    render(
      <MemoryRouter>
        <ArchetypePanel
          assignment={omaAssignment()}
          kind="team"
          gamesPlayed={6}
          values={{}}
          indexes={indexes}
        />
      </MemoryRouter>,
    );
    // The qualifying starter is named and linked to their profile.
    const link = screen.getByRole("link", { name: "Alpha Player" });
    expect(link.getAttribute("href")).toBe("/players/alpha-player");
    // Contribution shares are rendered (60.0% appears as the G+A share tile).
    expect(screen.getAllByText("60.0%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("55.0%").length).toBeGreaterThan(0);
    // Lead margin (30pct) and sample line present.
    expect(
      screen.getByText(/Sampled across 6 games in 3 series/),
    ).toBeInTheDocument();
    // Archetype fit is labeled (not "Power Score" / "Profile match").
    expect(screen.getByText(/Archetype fit: 92/)).toBeInTheDocument();
    // The "concentration" disclosure caveat is present.
    expect(
      screen.getByText(
        /not that teammates are incapable or that the team cannot win without this player/,
      ),
    ).toBeInTheDocument();
  });

  it("Three-Headed Attack renders the distribution across starters", () => {
    render(
      <MemoryRouter>
        <ArchetypePanel
          assignment={thaAssignment()}
          kind="team"
          gamesPlayed={6}
          values={{}}
        />
      </MemoryRouter>,
    );
    expect(screen.getAllByText("Three-Headed Attack").length).toBeGreaterThan(
      0,
    );
    // The top contributor share (36%) and the three starter rows render.
    expect(screen.getAllByText("36.0%").length).toBeGreaterThan(0);
    // Starter rows render with a leading index ("1. Alpha Player" etc).
    expect(screen.getByText(/Alpha Player/)).toBeInTheDocument();
    expect(screen.getByText(/Beta Player/)).toBeInTheDocument();
    expect(screen.getByText(/Gamma Player/)).toBeInTheDocument();
    expect(screen.getByText(/Sampled across 6 games/)).toBeInTheDocument();
  });

  it("developing state shows the developing note and no evidence block", () => {
    render(
      <MemoryRouter>
        <ArchetypePanel
          assignment={developingAssignment()}
          kind="team"
          gamesPlayed={3}
          values={{}}
          minGames={6}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Style developing/)).toBeInTheDocument();
    // No Archetype fit line in the developing state.
    expect(screen.queryByText(/Archetype fit/)).not.toBeInTheDocument();
  });

  it("Mixed Style (assigned, no archetype) shows the fallback without concentration data", () => {
    render(
      <MemoryRouter>
        <ArchetypePanel
          assignment={mixedAssignment()}
          kind="team"
          gamesPlayed={10}
          values={{}}
        />
      </MemoryRouter>,
    );
    expect(screen.getAllByText("Mixed Style").length).toBeGreaterThan(0);
    // No OMA/3HA concentration block.
    expect(
      screen.queryByText("Concentrated production"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Distributed production"),
    ).not.toBeInTheDocument();
  });
});
