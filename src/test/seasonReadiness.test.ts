import { describe, it, expect } from "vitest";
import {
  buildIndexes,
  type PubMembership,
} from "@/lib/supabase/publicSnapshotTypes";
import { officialTeamSuccess } from "@/lib/league/officialTeamSuccess";
import {
  collectTeamGameDenominators,
  collectParticipation,
} from "@/lib/league/awardEligibility";
import { seasonAwardEvidence } from "@/lib/league/awardEvidence";
import { seasonReadiness } from "@/lib/league/seasonReadiness";
import {
  compareBracketSeeds,
  inspectBracketInputs,
} from "@/lib/supabase/bracketPreflight";
import { postseasonFixture } from "./postseasonFixture";
const t = "2026-10-01T00:00:00Z";
describe("postseason readiness", () => {
  it("withholds a seed decided by missing past goals even when every series is over", () => {
    const { snap, standings } = postseasonFixture();
    // Two otherwise tied teams straddle the qualification cutoff. One team's
    // historical goal differential cannot be established from the scoreboards.
    Object.assign(standings.group_a[4], {
      ...standings.group_a[3],
      season_team_id: "A4",
      group_rank: 5,
    });
    const m = snap.matches.find((m) => m.home_season_team_id === "A4")!;
    snap.games = snap.games.filter((g) => g.match_id !== m.id);
    const r = seasonReadiness(snap, buildIndexes(snap), standings);
    expect(
      r.lockedStandings?.group_a.some(
        (s) => s.season_team_id === "A3" || s.season_team_id === "A4",
      ),
    ).toBe(false);
    expect(r.outlook.get("A3")).toBe("contention");
  });
  it("counts official games even with missing player scoreboards, without fabricating appearances", () => {
    const { snap, standings } = postseasonFixture();
    const m = snap.matches[0];
    const missing = new Set(
      snap.games.filter((g) => g.match_id === m.id).map((g) => g.id),
    );
    snap.games = snap.games.filter((g) => !missing.has(g.id));
    snap.stats = snap.stats.filter((r) => !missing.has(r.game_id));
    const ix = buildIndexes(snap);
    expect(seasonReadiness(snap, ix, standings).coverage).toEqual([
      { match: m, expected: 4, recorded: 0, incomplete: 0 },
    ]);
    expect(collectTeamGameDenominators(snap, ix).get("A0")?.teamGameCount).toBe(
      20,
    );
    expect(collectParticipation(snap, ix).get("A0-0")?.appearances.length).toBe(
      16,
    );
    expect(officialTeamSuccess(snap, ix, "A0")).toEqual({
      seriesWinPct: 1,
      gameWinPct: 1,
    });
  });
  it("uses played games but never assigns a series win before the series is complete", () => {
    const { snap } = postseasonFixture();
    const m = snap.matches[0];
    m.status = "in_progress";
    m.home_series_wins = 3;
    m.away_series_wins = 0;
    snap.games = snap.games
      .filter((g) => g.match_id !== m.id)
      .concat({ ...snap.games[0], winner_season_team_id: "A1" });
    expect(officialTeamSuccess(snap, buildIndexes(snap), "A0")).toEqual({
      seriesWinPct: 1,
      gameWinPct: 16 / 17,
    });
  });
  it("keeps the coin-flip series result while excluding unplayed games from player awards", () => {
    const { snap } = postseasonFixture();
    const seasonId = "282c14ee-9b11-4287-b324-11670122157c";
    snap.selectedSeasonId = seasonId;
    snap.seasons[0].id = seasonId;
    for (const match of snap.matches) match.season_id = seasonId;
    const coin = snap.matches[0];
    const removed = new Set(
      snap.games.filter((g) => g.match_id === coin.id).map((g) => g.id),
    );
    snap.games = snap.games.filter((g) => !removed.has(g.id));
    snap.stats = snap.stats.filter((s) => !removed.has(s.game_id));
    Object.assign(coin, {
      id: "6fab0e12-5a91-4b98-bf62-4e23f42ec739",
      home_series_wins: 2,
      away_series_wins: 4,
      winner_season_team_id: coin.away_season_team_id,
    });
    const ix = buildIndexes(snap);
    const review = seasonReadiness(snap, ix, null);
    expect(review.coinFlips).toEqual([coin]);
    expect(review.coverage).toEqual([]);
    expect(review.completed).toContain(coin);
    expect(collectTeamGameDenominators(snap, ix).get("A0")?.teamGameCount).toBe(
      16,
    );
    expect(collectParticipation(snap, ix).get("A0-0")?.gameCount).toBe(16);
    expect(officialTeamSuccess(snap, ix, "A0")).toEqual({
      seriesWinPct: 4 / 5,
      gameWinPct: 1,
    });

    // A later published game requires ordinary scoreboard review again.
    snap.games.push({
      ...snap.games[0],
      id: "corrected-game",
      match_id: coin.id,
    });
    const corrected = seasonReadiness(snap, buildIndexes(snap), null);
    expect(corrected.coinFlips).toEqual([]);
    expect(corrected.coverage).toEqual([
      { match: coin, expected: 6, recorded: 1, incomplete: 1 },
    ]);
  });
  it("does not fabricate locked seeds when a group fixture or standings row is missing", () => {
    const { snap, standings } = postseasonFixture();
    snap.matches.shift();
    // Even a matching partial standings response is insufficient.
    for (const r of standings.group_a.slice(0, 2)) r.series_played--;
    const result = seasonReadiness(snap, buildIndexes(snap), standings);
    expect(result.lockedStandings?.group_a).toEqual([]);
    expect(result.lockedStandings?.group_b).toHaveLength(6);
    expect(
      seasonReadiness(snap, buildIndexes(snap), {
        ...standings,
        season_id: "different",
      }).lockedStandings,
    ).toBeNull();
  });
  it("rejects a draft bracket, an incomplete publication, missing group seeds, and stale confirmation seeds", () => {
    const { snap, standings } = postseasonFixture();
    const season = {
      id: "s1",
      status: "playoffs",
      group_count: 2,
      publication_state: "published",
      published_at: t,
      regular_season_best_of: 7,
    };
    const rows = snap.matches.map((m) => ({ ...m, published_at: t }));
    const clean = inspectBracketInputs(season, snap.seasonTeams, rows);
    expect(clean.issues).toEqual([]);
    expect(compareBracketSeeds(clean, standings, standings)).not.toBeNull();
    const bad = inspectBracketInputs(
      season,
      [
        { ...snap.seasonTeams[0], group_seed: null },
        ...snap.seasonTeams.slice(1),
      ],
      [
        { ...rows[0], completed_at: null },
        ...rows.slice(1),
        { ...rows[0], phase: "playoff", publication_state: "draft" },
      ],
    );
    expect(bad.hasBracket).toBe(true);
    expect(bad.blockers.map((m) => m.id)).toEqual([rows[0].id]);
    expect(bad.issues).toHaveLength(3);
    expect(
      compareBracketSeeds(clean, standings, {
        ...standings,
        group_a: standings.group_a.slice(1),
      }),
    ).toBeNull();
  });
  it("uses attested effective dates only for the exact membership version and rejects overlapping roles", () => {
    const { snap } = postseasonFixture();
    const g = snap.games[0];
    g.played_at = t;
    const record: PubMembership = {
      id: "mem",
      player_id: "A0-0",
      season_id: "s1",
      season_team_id: "A0",
      joined_at: "2026-09-01T00:00:00Z",
      ended_at: null,
      updated_at: "2026-10-05T00:00:00.123456+00:00",
      membership_role: "substitute",
      membership_status: "active",
      is_captain: false,
    };
    snap.memberships = [record];
    const cert = {
      id: record.id,
      season_id: "s1",
      membership_role: "substitute",
      updated_at: record.updated_at!,
    };
    const probe = () =>
      seasonAwardEvidence(snap, buildIndexes(snap), Date.now(), [cert]);
    expect(probe().roleEvidence.byPlayer.get("A0-0")?.has(g.id)).toBe(true);
    record.updated_at = "2026-10-05T00:00:00.123457+00:00";
    expect(probe().unknownRoles.get("A0-0")?.has(g.id)).toBe(true);
    record.updated_at = cert.updated_at;
    snap.memberships.push({
      ...record,
      id: "other",
      membership_role: "starter",
    });
    expect(probe().unknownRoles.get("A0-0")?.has(g.id)).toBe(true);
  });
});
