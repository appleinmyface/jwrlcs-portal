import { getSupabaseClient } from "./client";
import type { GroupStandingsResponse } from "./playoffTypes";

type GroupMatch = {
  id: string;
  match_code: string | null;
  phase: string;
  status: string;
  publication_state: string;
  published_at: string | null;
  completed_at: string | null;
};
type Team = {
  id: string;
  group_code: string | null;
  group_seed: number | null;
};
type Season = {
  id: string;
  status: string;
  group_count: number;
  publication_state: string;
  published_at: string | null;
  regular_season_best_of: number | null;
};
export function inspectBracketInputs(
  season: Season,
  teams: Team[],
  rows: GroupMatch[],
) {
  const active = rows.filter((m) => m.status !== "cancelled");
  const blockers = active.filter(
    (m) =>
      m.phase === "group" &&
      (m.status !== "completed" ||
        m.publication_state !== "published" ||
        !m.published_at ||
        !m.completed_at),
  );
  const issues: string[] = [];
  if (season.status !== "playoffs")
    issues.push(
      "Set the season status to Playoffs after group play is complete.",
    );
  if (season.publication_state !== "published" || !season.published_at)
    issues.push("Publish the season.");
  if (season.group_count !== 2) issues.push("Configure exactly two groups.");
  const bestOf = season.regular_season_best_of ?? 7;
  if (
    !Number.isInteger(bestOf) ||
    bestOf < 1 ||
    bestOf > 15 ||
    bestOf % 2 !== 1
  )
    issues.push("Set a valid odd best-of value (1–15).");
  if (
    teams.some(
      (t) => !["A", "B"].includes(t.group_code ?? "") || t.group_seed == null,
    )
  )
    issues.push("Assign a group and original seed to every published team.");
  if (
    ["A", "B"].some((g) => teams.filter((t) => t.group_code === g).length < 4)
  )
    issues.push("Publish at least four teams in each group.");
  if (!active.some((m) => m.phase === "group"))
    issues.push("No active group schedule is available.");
  const hasBracket = active.some((m) => m.phase === "playoff");
  if (hasBracket)
    issues.push(
      "An active bracket already exists, including unpublished matches.",
    );
  if (blockers.length)
    issues.push(
      "Complete and publish every active group match, including its completion timestamp.",
    );
  return {
    seasonId: season.id,
    status: season.status,
    teams,
    blockers,
    hasBracket,
    issues,
  };
}
export type BracketPreflight = ReturnType<typeof inspectBracketInputs>;
export function compareBracketSeeds(
  preflight: BracketPreflight,
  standings: GroupStandingsResponse | null,
  locked: GroupStandingsResponse | null,
): string | null {
  if (
    !standings ||
    !locked ||
    standings.season_id !== preflight.seasonId ||
    locked.season_id !== preflight.seasonId
  )
    return null;
  const seeds: string[] = [];
  for (const g of ["A", "B"] as const) {
    const all = g === "A" ? standings.group_a : standings.group_b,
      fixed = g === "A" ? locked.group_a : locked.group_b;
    const teams = preflight.teams.filter((t) => t.group_code === g);
    if (
      all.length !== teams.length ||
      all.some((r) => r.series_played < 1) ||
      !teams.every((t) => all.some((r) => r.season_team_id === t.id))
    )
      return null;
    for (let rank = 1; rank <= 4; rank++) {
      const current = all.find((r) => r.group_rank === rank),
        projected = fixed.find((r) => r.group_rank === rank);
      if (!current || current.season_team_id !== projected?.season_team_id)
        return null;
      seeds.push(current.season_team_id);
    }
  }
  return seeds.length === new Set(seeds).size ? JSON.stringify(seeds) : null;
}
export async function loadBracketPreflight(
  seasonId: string,
): Promise<BracketPreflight> {
  const db = getSupabaseClient();
  if (!db) throw Error("Database is not configured.");
  const [season, teams, matches] = await Promise.all([
    db
      .from("seasons")
      .select(
        "id,status,group_count,publication_state,published_at,regular_season_best_of",
      )
      .eq("id", seasonId)
      .single(),
    db
      .from("season_teams")
      .select("id,group_code,group_seed", { count: "exact" })
      .eq("season_id", seasonId)
      .eq("publication_state", "published")
      .not("published_at", "is", null),
    db
      .from("matches")
      .select(
        "id,match_code,phase,status,publication_state,published_at,completed_at",
        { count: "exact" },
      )
      .eq("season_id", seasonId)
      .in("phase", ["group", "playoff"])
      .neq("status", "cancelled"),
  ]);
  const error = season.error ?? teams.error ?? matches.error;
  if (error) throw Error(error.message);
  if (
    !season.data ||
    !teams.data ||
    !matches.data ||
    teams.count !== teams.data.length ||
    matches.count !== matches.data.length
  )
    throw Error("Bracket checks returned incomplete data.");
  return inspectBracketInputs(season.data, teams.data, matches.data);
}
