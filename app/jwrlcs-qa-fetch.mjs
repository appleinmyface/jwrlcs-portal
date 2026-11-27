import https from "node:https";
import fs from "node:fs/promises";

// Production REST endpoint resolved by the app's built-in config defaults.
const URL_BASE = "https://dmaektzfbndubmbrbfjq.supabase.co/rest/v1";
const APIKEY = "sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs";
const SEASON_ID = "282c14ee-9b11-4287-b324-11670122157c";

// PostgREST default page size is 1000; we page explicitly with Range headers
// to guarantee no truncation of games or statistics.
function get(path, qs = "", rangeHeader = null) {
  return new Promise((resolve, reject) => {
    const u = `${URL_BASE}/${path}${qs ? "?" + qs : ""}`;
    const headers = { apikey: APIKEY };
    if (rangeHeader) headers.Range = rangeHeader;
    https.get(u, { headers }, (res) => {
      let body = "";
      res.on("data", (d) => (body += d));
      res.on("end", () => {
        const cr = res.headers["content-range"]; // e.g. "0-99/1234"
        resolve({ status: res.statusCode, body, contentRange: cr });
      });
    }).on("error", reject);
  });
}

async function fetchAll(path, select, extraQs = "") {
  const extra = extraQs ? `&${extraQs}` : "";
  const PAGE = 1000;
  let all = [];
  let from = 0;
  let total = null;
  // First request to learn total via content-range.
  const r = await get(path, `select=${select}${extra}`, `${from}-${from + PAGE - 1}`);
  if (r.status !== 200 && r.status !== 206) {
    throw new Error(`${path} ${r.status}: ${r.body.slice(0, 400)}`);
  }
  let rows = JSON.parse(r.body);
  all = all.concat(rows);
  if (r.contentRange) {
    const m = r.contentRange.match(/\/(\d+)/);
    if (m) total = parseInt(m[1], 10);
  }
  // Continue paging until we have all rows.
  while (total === null ? rows.length === PAGE : all.length < total) {
    from += PAGE;
    const r2 = await get(path, `select=${select}${extra}`, `${from}-${from + PAGE - 1}`);
    if (r2.status !== 200 && r2.status !== 206) {
      throw new Error(`${path} page ${from} ${r2.status}: ${r2.body.slice(0, 400)}`);
    }
    rows = JSON.parse(r2.body);
    if (rows.length === 0) break;
    all = all.concat(rows);
    if (r2.contentRange) {
      const m = r2.contentRange.match(/\/(\d+)/);
      if (m) total = parseInt(m[1], 10);
    }
    if (rows.length < PAGE) break;
  }
  return all;
}

async function fetchTable(path, select, extraQs = "") {
  return fetchAll(path, select, extraQs);
}

// Mirror the production loader (publicSnapshot.ts) exactly:
//  - seasons: publication_state=published
//  - teams: is_active=true, publication_state=published
//  - players: is_active=true, publication_state=published
//  - season_teams: season_id=SEASON, publication_state=published
//  - roster_memberships: season_id=SEASON, publication_state=published
//  - matches: season_id=SEASON, publication_state=published
//  - games: match_id in (match ids), publication_state=published
//  - player_game_statistics: game_id in (game ids) [no publication_state column]
//  - player_game_accounts: player_id in (player ids), is_active=true, is_public=true
//  - transactions: season_id=SEASON, publication_state=published, published_at not null
const seasons = await fetchTable("seasons", "id,name,season_number,status", "publication_state=eq.published");
const teams = await fetchTable("teams", "id,name,slug,abbreviation,logo_url,primary_color,secondary_color", "is_active=eq.true&publication_state=eq.published");
const players = await fetchTable("players", "id,display_name,slug,discord_username,official_jwrl_rating,country_code", "is_active=eq.true&publication_state=eq.published");
const seasonTeams = await fetchTable("season_teams", "id,season_id,team_id,group_code,group_seed,playoff_seed", `season_id=eq.${SEASON_ID}&publication_state=eq.published`);
const memberships = await fetchTable("roster_memberships", "id,season_id,season_team_id,player_id,membership_role,membership_status,is_captain,joined_at,ended_at", `season_id=eq.${SEASON_ID}&publication_state=eq.published`);
const matches = await fetchTable("matches", "id,season_id,match_code,phase,group_code,round_number,round_name,bracket_side,bracket_position,home_season_team_id,away_season_team_id,home_source_match_id,away_source_match_id,home_source_outcome,away_source_outcome,is_bracket_reset,best_of,scheduled_at,status,home_series_wins,away_series_wins,winner_season_team_id,completed_at,publication_state,notes", `season_id=eq.${SEASON_ID}&publication_state=eq.published`);

const matchIds = matches.map((m) => m.id);
let games = [];
if (matchIds.length > 0) {
  // PostgREST in.() has URL length limits; batch by 200.
  for (let i = 0; i < matchIds.length; i += 200) {
    const slice = matchIds.slice(i, i + 200);
    const part = await fetchTable("games", "id,match_id,game_number,blue_season_team_id,orange_season_team_id,blue_score,orange_score,winner_season_team_id,status,played_at,duration_seconds,overtime_seconds,publication_state,result_source", `match_id=in.(${slice.join(",")})&publication_state=eq.published`);
    games = games.concat(part);
  }
}

const gameIds = games.map((g) => g.id);
let stats = [];
if (gameIds.length > 0) {
  for (let i = 0; i < gameIds.length; i += 200) {
    const slice = gameIds.slice(i, i + 200);
    const part = await fetchTable("player_game_statistics", "id,game_id,player_id,season_team_id,score,goals,assists,saves,shots,is_mvp,demolitions_inflicted,demolitions_taken,demolitions_inflicted_source,demolitions_taken_source", `game_id=in.(${slice.join(",")})`);
    stats = stats.concat(part);
  }
}

const playerIds = players.map((p) => p.id);
let accounts = [];
if (playerIds.length > 0) {
  for (let i = 0; i < playerIds.length; i += 200) {
    const slice = playerIds.slice(i, i + 200);
    const part = await fetchTable("player_game_accounts", "id,player_id,platform,current_username,tracker_url,is_primary,verified_at", `player_id=in.(${slice.join(",")})&is_active=eq.true&is_public=eq.true`);
    accounts = accounts.concat(part);
  }
}

const transactions = await fetchTable("transactions", "id,season_id,transaction_batch_id,transaction_type,player_id,from_season_team_id,to_season_team_id,roster_membership_id,occurred_at,effective_at,summary,details,publication_state,published_at,created_at", `season_id=eq.${SEASON_ID}&publication_state=eq.published&published_at=not.is.null`);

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

// Fingerprint + counts artifact (no credentials).
const crypto = await import("node:crypto");
const hash = crypto.createHash("sha256").update(JSON.stringify(snapshot)).digest("hex").slice(0, 16);
const meta = {
  retrievedAt: new Date().toISOString(),
  source: "production REST (dmaektzfbndubmbrbfjq.supabase.co)",
  seasonId: SEASON_ID,
  fingerprint: hash,
  counts: {
    seasons: seasons.length,
    teams: teams.length,
    seasonTeams: seasonTeams.length,
    players: players.length,
    accounts: accounts.length,
    memberships: memberships.length,
    matches: matches.length,
    games: games.length,
    stats: stats.length,
    transactions: transactions.length,
  },
  filters: {
    seasons: "publication_state=published",
    teams: "is_active=true,publication_state=published",
    players: "is_active=true,publication_state=published",
    seasonTeams: "season_id=SEASON,publication_state=published",
    memberships: "season_id=SEASON,publication_state=published",
    matches: "season_id=SEASON,publication_state=published",
    games: "match_id in (matches),publication_state=published",
    stats: "game_id in (games) [no publication_state column]",
    accounts: "player_id in (players),is_active=true,is_public=true",
    transactions: "season_id=SEASON,publication_state=published,published_at not null",
  },
  pagination: "Range header paging, page=1000, verified via content-range totals",
};
await fs.writeFile("/tmp/jwrlcs-qa-meta.json", JSON.stringify(meta, null, 2));
console.log(JSON.stringify(meta, null, 2));
