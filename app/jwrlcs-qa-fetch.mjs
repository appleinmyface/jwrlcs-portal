import https from "node:https";
import fs from "node:fs/promises";

const URL_BASE = "https://dmaektzfbndubmbrbfjq.supabase.co/rest/v1";
const APIKEY = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";
const SEASON_ID = "282c14ee-9b11-4287-b324-11670122157c";

function get(path, qs = "") {
  return new Promise((resolve, reject) => {
    const u = `${URL_BASE}/${path}${qs ? "?" + qs : ""}`;
    https.get(u, { headers: { apikey: APIKEY } }, (res) => {
      let body = "";
      res.on("data", (d) => (body += d));
      res.on("end", () => resolve({ status: res.statusCode, body }));
    }).on("error", reject);
  });
}

async function fetchTable(path, select, qs2 = "") {
  const extra = qs2 ? `&${qs2}` : "";
  const r = await get(path, `select=${select}${extra}`);
  if (r.status !== 200) throw new Error(`${path} ${r.status}: ${r.body.slice(0, 300)}`);
  return JSON.parse(r.body);
}

const seasons = await fetchTable("seasons", "id,name,season_number,status");
const teams = await fetchTable("teams", "id,name,slug,abbreviation,logo_url,primary_color,secondary_color");
const seasonTeams = await fetchTable("season_teams", "id,season_id,team_id,group_code,group_seed,playoff_seed", `season_id=eq.${SEASON_ID}`);
const players = await fetchTable("players", "id,display_name,slug,discord_username,official_jwrl_rating,country_code");
const memberships = await fetchTable("roster_memberships", "id,season_id,season_team_id,player_id,membership_role,membership_status,is_captain,joined_at,ended_at", `season_id=eq.${SEASON_ID}`);
const matches = await fetchTable("matches", "id,season_id,match_code,phase,group_code,round_number,round_name,bracket_side,bracket_position,home_season_team_id,away_season_team_id,home_source_match_id,away_source_match_id,home_source_outcome,away_source_outcome,is_bracket_reset,best_of,scheduled_at,status,home_series_wins,away_series_wins,winner_season_team_id,completed_at,publication_state,notes", `season_id=eq.${SEASON_ID}`);
const matchIds = matches.map((m) => m.id);
const games = await fetchTable("games", "id,match_id,game_number,blue_season_team_id,orange_season_team_id,blue_score,orange_score,winner_season_team_id,status,played_at,duration_seconds,overtime_seconds,publication_state,result_source", `match_id=in.(${matchIds.join(",")})`);
const gameIds = games.map((g) => g.id);
let stats = [];
const BATCH = 200;
for (let i = 0; i < gameIds.length; i += BATCH) {
  const slice = gameIds.slice(i, i + BATCH);
  stats = stats.concat(await fetchTable("player_game_statistics", "id,game_id,player_id,season_team_id,score,goals,assists,saves,shots,is_mvp,demolitions_inflicted,demolitions_inflicted_source,demolitions_taken,demolitions_taken_source", `game_id=in.(${slice.join(",")})`));
}
const transactions = await fetchTable("transactions", "id,season_id,effective_at,transaction_type,player_id,from_season_team_id,to_season_team_id,publication_state,published_at,summary,details,transaction_batch_id", `season_id=eq.${SEASON_ID}`);

const accounts = players.map((p) => ({ id: p.id + "-acc", player_id: p.id, platform: "psn", current_username: p.display_name, tracker_url: null, is_primary: true, verified_at: null }));

const snapshot = {
  seasons,
  selectedSeasonId: SEASON_ID,
  teams,
  seasonTeams,
  players,
  accounts,
  memberships,
  matches,
  games,
  stats,
  transactions,
};

await fs.writeFile("/tmp/jwrlcs-qa-snapshot.json", JSON.stringify(snapshot));
console.log(JSON.stringify({
  seasons: seasons.length,
  teams: teams.length,
  seasonTeams: seasonTeams.length,
  players: players.length,
  memberships: memberships.length,
  matches: matches.length,
  games: games.length,
  stats: stats.length,
  transactions: transactions.length,
}, null, 2));