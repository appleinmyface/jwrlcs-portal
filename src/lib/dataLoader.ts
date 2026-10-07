import Papa from "papaparse";
import type {
  Player,
  Team,
  Match,
  Standing,
  PlayoffMatch,
  Announcement,
  Transaction,
  PowerRankingEdition,
  PowerRankingEntry,
  LeagueData,
} from "./types";
import { LEAGUE_CONFIG } from "./leagueConfig";

/**
 * Centralized CSV data layer for JWRLCS.
 * All page components retrieve league information from this module — never
 * hard-code league data inside components. To update the site, replace the
 * CSV files in /public/data and republish.
 */

const DATA_BASE = "/data";

/** Approved public columns for players. Any other column is ignored. */
const PLAYER_FIELDS = [
  "first_name",
  "discord_tag",
  "gamer_tag",
  "platform",
  "mmr",
  "availability",
  "tracker_url",
] as const;

const TEAM_FIELDS = [
  "season",
  "team_id",
  "team_name",
  "abbreviation",
  "logo_url",
  "primary_color",
  "captain_tag",
  "is_open_slot",
] as const;

const SCHEDULE_FIELDS = [
  "season",
  "week",
  "match_id",
  "team1_id",
  "team2_id",
  "date",
  "time",
  "status",
  "team1_score",
  "team2_score",
  "stream_url",
] as const;

const STANDINGS_FIELDS = [
  "season",
  "rank",
  "team_id",
  "series_wins",
  "series_losses",
  "games_won",
  "games_lost",
  "game_differential",
  "goals_for",
  "goals_against",
  "goal_differential",
  "last_three",
  "playoff_status",
  "group",
] as const;

const PLAYOFF_FIELDS = [
  "season",
  "round",
  "match_id",
  "seed1",
  "team1_id",
  "score1",
  "seed2",
  "team2_id",
  "score2",
  "winner_id",
  "status",
  "date",
] as const;

const ANNOUNCEMENT_FIELDS = [
  "title",
  "body",
  "status",
  "date",
  "link",
  "pinned",
] as const;

const TRANSACTION_FIELDS = [
  "transaction_id",
  "season",
  "date",
  "type",
  "player",
  "secondary_player",
  "previous_team_id",
  "new_team_id",
  "status",
  "description",
] as const;

const POWER_RANKING_FIELDS = [
  "edition_id",
  "season",
  "title",
  "round_label",
  "publication_date",
  "published",
  "team_id",
  "current_rank",
  "previous_rank",
  "record",
  "commentary",
] as const;

function toStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

function toInt(v: unknown): number | null {
  const s = toStr(v);
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) && /^\d+$/.test(s) ? Math.trunc(n) : null;
}

function toBool(v: unknown): boolean {
  const s = toStr(v).toLowerCase();
  return s === "true" || s === "1" || s === "yes" || s === "y";
}

function toList(v: unknown): string[] {
  return toStr(v)
    .split(/[,\s]+/)
    .map((x) => x.trim().toUpperCase())
    .filter(Boolean);
}

/** Fetch + parse a CSV file, keeping only approved fields. One bad row never breaks the site. */
async function parseCsv<T>(
  file: string,
  approvedFields: readonly string[],
  mapRow: (row: Record<string, string>) => T | null,
): Promise<T[]> {
  const url = `${DATA_BASE}/${file}`;
  let text: string;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    text = await res.text();
  } catch (err) {
    throw new Error(
      `Could not load data file "${file}". ${(err as Error).message}`,
    );
  }

  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  const rows: T[] = [];
  for (const raw of parsed.data) {
    try {
      // Keep only approved fields — silently drop private/unknown columns.
      const row: Record<string, string> = {};
      for (const f of approvedFields) row[f] = toStr(raw[f]);
      const mapped = mapRow(row);
      if (mapped) rows.push(mapped);
    } catch {
      // Skip malformed row; keep going.
    }
  }
  return rows;
}

export async function loadPlayers(): Promise<Player[]> {
  return parseCsv<Player>("players.csv", PLAYER_FIELDS, (r) => {
    const firstName = toStr(r.first_name);
    const discordTag = toStr(r.discord_tag);
    const gamerTag = toStr(r.gamer_tag);
    if (!firstName || !discordTag || !gamerTag) return null;
    return {
      first_name: firstName,
      discord_tag: discordTag,
      gamer_tag: gamerTag,
      platform: toStr(r.platform),
      mmr: toInt(r.mmr),
      availability: toStr(r.availability),
      tracker_url: toStr(r.tracker_url),
    };
  });
}

export async function loadTeams(): Promise<Team[]> {
  return parseCsv<Team>("teams.csv", TEAM_FIELDS, (r) => {
    const id = toStr(r.team_id);
    const name = toStr(r.team_name);
    if (!id || !name) return null;
    return {
      season: toStr(r.season) || LEAGUE_CONFIG.currentSeason,
      team_id: id,
      team_name: name,
      abbreviation: toStr(r.abbreviation) || name.slice(0, 3).toUpperCase(),
      logo_url: toStr(r.logo_url),
      primary_color: toStr(r.primary_color) || "#365B9C",
      captain_tag: toStr(r.captain_tag),
      is_open_slot: toBool(r.is_open_slot),
    };
  });
}

export async function loadSchedule(): Promise<Match[]> {
  return parseCsv<Match>("schedule.csv", SCHEDULE_FIELDS, (r) => {
    const id = toStr(r.match_id);
    if (!id) return null;
    return {
      season: toStr(r.season) || LEAGUE_CONFIG.currentSeason,
      week: toInt(r.week) ?? 0,
      match_id: id,
      team1_id: toStr(r.team1_id),
      team2_id: toStr(r.team2_id),
      date: toStr(r.date),
      time: toStr(r.time),
      status: toStr(r.status) || "Scheduled",
      team1_score: toInt(r.team1_score),
      team2_score: toInt(r.team2_score),
      stream_url: toStr(r.stream_url),
    };
  });
}

export async function loadStandings(): Promise<Standing[]> {
  return parseCsv<Standing>("standings.csv", STANDINGS_FIELDS, (r) => {
    const rank = toInt(r.rank);
    const teamId = toStr(r.team_id);
    if (rank === null || !teamId) return null;
    return {
      season: toStr(r.season) || LEAGUE_CONFIG.currentSeason,
      rank,
      team_id: teamId,
      series_wins: toInt(r.series_wins) ?? 0,
      series_losses: toInt(r.series_losses) ?? 0,
      games_won: toInt(r.games_won) ?? 0,
      games_lost: toInt(r.games_lost) ?? 0,
      game_differential: toInt(r.game_differential) ?? 0,
      goals_for: toInt(r.goals_for) ?? 0,
      goals_against: toInt(r.goals_against) ?? 0,
      goal_differential: toInt(r.goal_differential) ?? 0,
      last_three: toList(r.last_three),
      playoff_status: toStr(r.playoff_status) || "none",
      group: toStr(r.group),
    };
  });
}

export async function loadPlayoffs(): Promise<PlayoffMatch[]> {
  return parseCsv<PlayoffMatch>("playoffs.csv", PLAYOFF_FIELDS, (r) => {
    const id = toStr(r.match_id);
    if (!id) return null;
    return {
      season: toStr(r.season) || LEAGUE_CONFIG.currentSeason,
      round: toStr(r.round),
      match_id: id,
      seed1: toInt(r.seed1),
      team1_id: toStr(r.team1_id),
      score1: toInt(r.score1),
      seed2: toInt(r.seed2),
      team2_id: toStr(r.team2_id),
      score2: toInt(r.score2),
      winner_id: toStr(r.winner_id),
      status: toStr(r.status) || "Scheduled",
      date: toStr(r.date),
    };
  });
}

export async function loadAnnouncements(): Promise<Announcement[]> {
  return parseCsv<Announcement>(
    "announcements.csv",
    ANNOUNCEMENT_FIELDS,
    (r) => {
      const title = toStr(r.title);
      const body = toStr(r.body);
      if (!title || !body) return null;
      return {
        title,
        body,
        status: toStr(r.status),
        date: toStr(r.date),
        link: toStr(r.link),
        pinned: toBool(r.pinned),
      };
    },
  );
}

export async function loadTransactions(): Promise<Transaction[]> {
  return parseCsv<Transaction>("transactions.csv", TRANSACTION_FIELDS, (r) => {
    const id = toStr(r.transaction_id);
    if (!id) return null;
    return {
      transaction_id: id,
      season: toStr(r.season) || LEAGUE_CONFIG.currentSeason,
      date: toStr(r.date),
      type: toStr(r.type),
      player: toStr(r.player),
      secondary_player: toStr(r.secondary_player),
      previous_team_id: toStr(r.previous_team_id),
      new_team_id: toStr(r.new_team_id),
      status: toStr(r.status) || "Completed",
      description: toStr(r.description),
    };
  });
}

export async function loadPowerRankings(): Promise<PowerRankingEdition[]> {
  const rows = await parseCsv<
    PowerRankingEntry & {
      edition_id: string;
      season: string;
      title: string;
      round_label: string;
      publication_date: string;
      published: boolean;
    }
  >("power_rankings.csv", POWER_RANKING_FIELDS, (r) => {
    const editionId = toStr(r.edition_id);
    const teamId = toStr(r.team_id);
    const rank = toInt(r.current_rank);
    if (!editionId || !teamId || rank === null) return null;
    return {
      edition_id: editionId,
      season: toStr(r.season) || LEAGUE_CONFIG.currentSeason,
      title: toStr(r.title),
      round_label: toStr(r.round_label),
      publication_date: toStr(r.publication_date),
      published: toBool(r.published),
      team_id: teamId,
      current_rank: rank,
      previous_rank: toInt(r.previous_rank),
      record: toStr(r.record),
      commentary: toStr(r.commentary),
    };
  });

  // Group rows into editions
  const editionMap = new Map<string, PowerRankingEdition>();
  for (const row of rows) {
    let edition = editionMap.get(row.edition_id);
    if (!edition) {
      edition = {
        edition_id: row.edition_id,
        season: row.season,
        title: row.title,
        round_label: row.round_label,
        publication_date: row.publication_date,
        published: row.published,
        entries: [],
      };
      editionMap.set(row.edition_id, edition);
    }
    edition.entries.push({
      team_id: row.team_id,
      current_rank: row.current_rank,
      previous_rank: row.previous_rank,
      record: row.record,
      commentary: row.commentary,
    });
  }

  // Sort entries within each edition by rank, and editions newest-first
  const editions = Array.from(editionMap.values());
  for (const e of editions) {
    e.entries.sort((a, b) => a.current_rank - b.current_rank);
  }
  editions.sort((a, b) => b.publication_date.localeCompare(a.publication_date));
  return editions;
}

/** Load all league data in parallel. Individual file errors are surfaced per-file. */
export async function loadLeagueData(): Promise<LeagueData> {
  const [
    players,
    teams,
    schedule,
    standings,
    playoffs,
    announcements,
    transactions,
    powerRankings,
  ] = await Promise.all([
    loadPlayers().catch((e) => {
      console.error(e);
      return [] as Player[];
    }),
    loadTeams().catch((e) => {
      console.error(e);
      return [] as Team[];
    }),
    loadSchedule().catch((e) => {
      console.error(e);
      return [] as Match[];
    }),
    loadStandings().catch((e) => {
      console.error(e);
      return [] as Standing[];
    }),
    loadPlayoffs().catch((e) => {
      console.error(e);
      return [] as PlayoffMatch[];
    }),
    loadAnnouncements().catch((e) => {
      console.error(e);
      return [] as Announcement[];
    }),
    loadTransactions().catch((e) => {
      console.error(e);
      return [] as Transaction[];
    }),
    loadPowerRankings().catch((e) => {
      console.error(e);
      return [] as PowerRankingEdition[];
    }),
  ]);

  return {
    players,
    teams,
    schedule,
    standings,
    playoffs,
    announcements,
    transactions,
    powerRankings,
    config: LEAGUE_CONFIG,
  };
}

/** Per-file load status for error reporting. */
export async function loadLeagueDataWithErrors(): Promise<{
  data: LeagueData;
  errors: Record<string, string | null>;
}> {
  const errors: Record<string, string | null> = {
    players: null,
    teams: null,
    schedule: null,
    standings: null,
    playoffs: null,
    announcements: null,
    transactions: null,
    powerRankings: null,
  };

  const safe = async <T>(key: string, p: Promise<T[]>): Promise<T[]> => {
    try {
      return await p;
    } catch (e) {
      errors[key] = (e as Error).message;
      return [];
    }
  };

  const [
    players,
    teams,
    schedule,
    standings,
    playoffs,
    announcements,
    transactions,
    powerRankings,
  ] = await Promise.all([
    safe("players", loadPlayers()),
    safe("teams", loadTeams()),
    safe("schedule", loadSchedule()),
    safe("standings", loadStandings()),
    safe("playoffs", loadPlayoffs()),
    safe("announcements", loadAnnouncements()),
    safe("transactions", loadTransactions()),
    safe("powerRankings", loadPowerRankings()),
  ]);

  return {
    data: {
      players,
      teams,
      schedule,
      standings,
      playoffs,
      announcements,
      transactions,
      powerRankings,
      config: LEAGUE_CONFIG,
    },
    errors,
  };
}
