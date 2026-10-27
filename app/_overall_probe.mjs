// Diagnostic probe: load the production public snapshot and run the existing
// Overall rating logic to diagnose Monk, Wolf, Gamerbye, and the full eligible
// distribution. Publishable (anon) key only — no service-role key.
import { createClient } from "@supabase/supabase-js";

const url = "https://dmaektzfbndubmbrbfjq.supabase.co";
const key = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";
const sb = createClient(url, key, { auth: { persistSession: false } });

async function loadSnapshot() {
  const { data: sData, error: sErr } = await sb
    .from("seasons")
    .select("id, name, season_number, status")
    .eq("publication_state", "published")
    .order("season_number", { ascending: false, nullsFirst: false });
  if (sErr) throw new Error("seasons: " + sErr.message);
  const seasons = sData ?? [];
  const selectedSeasonId = seasons[0]?.id;
  if (!selectedSeasonId) throw new Error("no published season");

  const [teamsRes, playersRes] = await Promise.all([
    sb
      .from("teams")
      .select("id, name, slug, abbreviation, logo_url, primary_color, secondary_color")
      .eq("is_active", true)
      .eq("publication_state", "published"),
    sb
      .from("players")
      .select("id, display_name, slug, discord_username, official_jwrl_rating, country_code")
      .eq("is_active", true)
      .eq("publication_state", "published"),
  ]);
  if (teamsRes.error) throw new Error("teams: " + teamsRes.error.message);
  if (playersRes.error) throw new Error("players: " + playersRes.error.message);

  const [stRes, memRes] = await Promise.all([
    sb
      .from("season_teams")
      .select("id, season_id, team_id, group_code, group_seed, playoff_seed")
      .eq("season_id", selectedSeasonId)
      .eq("publication_state", "published"),
    sb
      .from("roster_memberships")
      .select("id, season_id, season_team_id, player_id, membership_role, membership_status, is_captain, joined_at, ended_at")
      .eq("season_id", selectedSeasonId)
      .eq("publication_state", "published"),
  ]);
  if (stRes.error) throw new Error("season_teams: " + stRes.error.message);
  if (memRes.error) throw new Error("memberships: " + memRes.error.message);

  const { data: mData, error: mErr } = await sb
    .from("matches")
    .select("id, season_id, match_code, phase, group_code, round_number, round_name, bracket_side, bracket_position, home_season_team_id, away_season_team_id, home_source_match_id, away_source_match_id, home_source_outcome, away_source_outcome, is_bracket_reset, best_of, scheduled_at, status, home_series_wins, away_series_wins, winner_season_team_id, completed_at, publication_state, notes")
    .eq("season_id", selectedSeasonId)
    .eq("publication_state", "published");
  if (mErr) throw new Error("matches: " + mErr.message);
  const matches = mData ?? [];

  const matchIds = matches.map((m) => m.id);
  let games = [];
  if (matchIds.length) {
    const { data: gData, error: gErr } = await sb
      .from("games")
      .select("id, match_id, game_number, blue_season_team_id, orange_season_team_id, blue_score, orange_score, winner_season_team_id, status, played_at, duration_seconds, overtime_seconds, publication_state, result_source")
      .in("match_id", matchIds)
      .eq("publication_state", "published");
    if (gErr) throw new Error("games: " + gErr.message);
    games = gData ?? [];
  }

  const gameIds = games.map((g) => g.id);
  let stats = [];
  if (gameIds.length) {
    const { data: statData, error: statErr } = await sb
      .from("player_game_statistics")
      .select("id, game_id, player_id, season_team_id, score, goals, assists, saves, shots, is_mvp, demolitions_inflicted, demolitions_taken, demolitions_inflicted_source, demolitions_taken_source")
      .in("game_id", gameIds);
    if (statErr) throw new Error("stats: " + statErr.message);
    stats = statData ?? [];
  }

  return {
    snapshot: {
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
    },
  };
}

const { snapshot } = await loadSnapshot();
console.log("seasons:", snapshot.seasons.map((s) => `${s.name} (${s.id})`).join(", "));
console.log("players:", snapshot.players.length, "teams:", snapshot.teams.length, "games:", snapshot.games.length, "stats:", snapshot.stats.length);

// Find Monk, Wolf, Gamerbye by display name (case-insensitive contains).
const targets = ["monk", "wolf", "gamerbye"];
for (const t of targets) {
  const found = snapshot.players.filter((p) => p.display_name?.toLowerCase().includes(t));
  console.log(`\n=== match "${t}" ===`);
  for (const p of found) console.log(JSON.stringify(p));
}