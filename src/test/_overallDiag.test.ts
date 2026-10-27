/**
 * DIAGNOSTIC TEST (not part of the suite) — loads the LIVE production snapshot
 * and prints the full Overall breakdown for Monk, Wolf, Gamerbye, and the
 * eligible-player distribution. Run with: bunx vitest run src/test/_overallDiag.test.ts
 *
 * This exists only to diagnose the Monk/Wolf 92/92 tie from real records. It is
 * removed after diagnosis. It uses the publishable (anon) key only.
 */
import { describe, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { buildIndexes } from "@/lib/supabase/publicSnapshotTypes";
import {
  buildOverallLeagueContext,
  computeOverallRating,
} from "@/lib/league/overallRating";
import { computePlayerSeasonStats } from "@/lib/league/playerStats";
import { buildContributionContext } from "@/lib/league/overallContribution";

const url = "https://dmaektzfbndubmbrbfjq.supabase.co";
const key = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";

async function loadSnapshot() {
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const { data: sData, error: sErr } = await sb
    .from("seasons")
    .select("id, name, season_number, status")
    .eq("publication_state", "published")
    .order("season_number", { ascending: false, nullsFirst: false });
  if (sErr) throw sErr;
  const seasons = sData ?? [];
  const selectedSeasonId = seasons[0]?.id;
  const [teamsRes, playersRes] = await Promise.all([
    sb
      .from("teams")
      .select(
        "id, name, slug, abbreviation, logo_url, primary_color, secondary_color",
      )
      .eq("is_active", true)
      .eq("publication_state", "published"),
    sb
      .from("players")
      .select(
        "id, display_name, slug, discord_username, official_jwrl_rating, country_code",
      )
      .eq("is_active", true)
      .eq("publication_state", "published"),
  ]);
  if (teamsRes.error) throw teamsRes.error;
  if (playersRes.error) throw playersRes.error;
  const [stRes, memRes] = await Promise.all([
    sb
      .from("season_teams")
      .select("id, season_id, team_id, group_code, group_seed, playoff_seed")
      .eq("season_id", selectedSeasonId)
      .eq("publication_state", "published"),
    sb
      .from("roster_memberships")
      .select(
        "id, season_id, season_team_id, player_id, membership_role, membership_status, is_captain, joined_at, ended_at",
      )
      .eq("season_id", selectedSeasonId)
      .eq("publication_state", "published"),
  ]);
  if (stRes.error) throw stRes.error;
  if (memRes.error) throw memRes.error;
  const { data: mData, error: mErr } = await sb
    .from("matches")
    .select(
      "id, season_id, match_code, phase, group_code, round_number, round_name, bracket_side, bracket_position, home_season_team_id, away_season_team_id, home_source_match_id, away_source_match_id, home_source_outcome, away_source_outcome, is_bracket_reset, best_of, scheduled_at, status, home_series_wins, away_series_wins, winner_season_team_id, completed_at, publication_state, notes",
    )
    .eq("season_id", selectedSeasonId)
    .eq("publication_state", "published");
  if (mErr) throw mErr;
  const matches = mData ?? [];
  const matchIds = matches.map((m) => m.id);
  let games: any[] = [];
  if (matchIds.length) {
    const { data: gData, error: gErr } = await sb
      .from("games")
      .select(
        "id, match_id, game_number, blue_season_team_id, orange_season_team_id, blue_score, orange_score, winner_season_team_id, status, played_at, duration_seconds, overtime_seconds, publication_state, result_source",
      )
      .in("match_id", matchIds)
      .eq("publication_state", "published");
    if (gErr) throw gErr;
    games = gData ?? [];
  }
  const gameIds = games.map((g) => g.id);
  let stats: any[] = [];
  if (gameIds.length) {
    const { data, error } = await sb
      .from("player_game_statistics")
      .select(
        "id, game_id, player_id, season_team_id, score, goals, assists, saves, shots, is_mvp, demolitions_inflicted, demolitions_taken, demolitions_inflicted_source, demolitions_taken_source",
      )
      .in("game_id", gameIds);
    if (error) throw error;
    stats = data ?? [];
  }
  return {
    seasons,
    selectedSeasonId,
    teams: teamsRes.data ?? [],
    seasonTeams: stRes.data ?? [],
    players: playersRes.data ?? [],
    accounts: [],
    memberships: memRes.data ?? [],
    matches,
    games,
    stats,
    transactions: [],
  } as any;
}

describe("OVERALL DIAGNOSIS", () => {
  it("dumps Monk/Wolf/Gamerbye + distribution", async () => {
    const snapshot = await loadSnapshot();
    const indexes = buildIndexes(snapshot);
    const ctx = buildOverallLeagueContext(snapshot, indexes);
    console.log("\nELIGIBLE PLAYERS:", ctx.eligibleCount);

    const name = (id: string) =>
      snapshot.players.find((p: any) => p.id === id)?.display_name ?? id;
    const dump = (id: string) => {
      const r = computeOverallRating(id, ctx, snapshot, indexes);
      if (!r) return;
      const inp = ctx.inputsByPlayer.get(id);
      const c = buildContributionContext(id, snapshot, indexes);
      console.log(`\n=== ${name(id)} (${id}) ===`);
      console.log(
        "  status:",
        r.status,
        "gamesPlayed:",
        r.gamesPlayed,
        "seriesPlayed:",
        inp?.seriesPlayed,
      );
      console.log(
        "  RAW: goals",
        inp?.goals,
        "assists",
        inp?.assists,
        "saves",
        inp?.saves,
        "shots",
        inp?.shots,
        "mmr",
        inp?.mmr,
      );
      console.log(
        "  RAW: gWins",
        inp?.gameWins,
        "gLosses",
        inp?.gameLosses,
        "sWins",
        inp?.seriesWins,
        "sLosses",
        inp?.seriesLosses,
      );
      console.log(
        "  RAW: demosInf",
        inp?.demosInflicted,
        "demoInfKnownGames",
        inp?.demosInfKnownGames,
        "demosTaken",
        inp?.demosTaken,
        "demoTakenKnownGames",
        inp?.demosTakenKnownGames,
      );
      console.log("  CONTRIBUTION:", JSON.stringify(c));
      console.log("  CATEGORIES:");
      for (const cat of r.categories)
        console.log(
          `    ${cat.label}: score=${cat.score} weight=${cat.weight}% avail=${cat.available} note=${cat.note}`,
        );
      console.log(
        "  composite(unrounded):",
        r.composite,
        "=> overall:",
        r.overall,
      );
      console.log(
        "  METRICS:",
        JSON.stringify(
          r.metricComparisons.map((m) => ({
            l: m.label,
            v: m.value,
            avg: m.leagueAverage,
            pct: m.percentile,
            n: m.qualifiedCount,
            a: m.available,
          })),
          null,
          0,
        ),
      );
    };

    const monk = snapshot.players.find(
      (p: any) => p.display_name?.toLowerCase() === "monk",
    )?.id;
    const wolf = snapshot.players.find(
      (p: any) => p.display_name?.toLowerCase() === "wolf",
    )?.id;
    const gamerbye = snapshot.players.find(
      (p: any) => p.display_name?.toLowerCase() === "gamerbye",
    )?.id;
    if (monk) dump(monk);
    if (wolf) dump(wolf);
    if (gamerbye) dump(gamerbye);

    // Distribution of all eligible players sorted by composite.
    const ranked = snapshot.players
      .map((p: any) => computeOverallRating(p.id, ctx, snapshot, indexes))
      .filter((r: any) => r && r.status !== "unrated")
      .sort((a: any, b: any) => b.composite - a.composite);
    console.log("\n=== FULL ELIGIBLE DISTRIBUTION (sorted by composite) ===");
    for (const r of ranked) {
      console.log(
        `  ${r.overall} OVR  composite=${r.composite.toFixed(3)}  ${name(r.playerId)}  [ind=${r.categories[0].score} con=${r.categories[1].score} team=${r.categories[2].score} mmr=${r.categories[3].score}]  g=${r.gamesPlayed}`,
      );
    }
    console.log(
      "\n=== Monk's shared games: teammate goals (verify admin claim) ===",
    );
    if (monk) {
      const playerStats = indexes.statisticsByPlayerId.get(monk) ?? [];
      const isCompleted = (g: any) =>
        !!g && (g.status ?? "").toLowerCase() === "completed";
      let pGoals = 0,
        pAssists = 0,
        tGoals = 0,
        shared = 0;
      for (const s of playerStats) {
        const g = indexes.gamesById.get(s.game_id);
        if (!isCompleted(g)) continue;
        const teamId = s.season_team_id;
        if (!teamId) continue;
        const rows = (indexes.statisticsByGameId.get(s.game_id) ?? []).filter(
          (r: any) => r.player_id !== monk && r.season_team_id === teamId,
        );
        if (rows.length === 0) continue;
        shared++;
        pGoals += s.goals;
        pAssists += s.assists;
        tGoals += rows.reduce((a: number, r: any) => a + r.goals, 0);
      }
      console.log(
        `  shared games=${shared} playerGoals=${pGoals} playerAssists=${pAssists} teammateGoals=${tGoals} teamGoals=${pGoals + tGoals}`,
      );
    }
  }, 60000);
});
