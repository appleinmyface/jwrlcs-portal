import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { MatchFormDialog } from "./MatchForm";
import { SeasonFormDialog } from "./SeasonForm";
import { fetchAllSeasons } from "@/lib/supabase/seasons";
import { fetchMatches, fetchSeasonTeamsForSelect, type AdminMatch } from "@/lib/supabase/schedule";
import type { BracketPreflight } from "@/lib/supabase/bracketPreflight";

export function PlayoffSeriesTasks({ check }: { check: BracketPreflight }) {
  const client = useQueryClient();
  const seasonId = check.seasonId;
  const [editing, setEditing] = useState<AdminMatch | null>(null);
  const [seasonOpen, setSeasonOpen] = useState(false);
  const needsSeries = check.hasBracket || check.blockers.length > 0;
  const list = useQuery({
    queryKey: ["admin-playoff-series", seasonId],
    enabled: needsSeries,
    queryFn: async () => {
      const result = await fetchMatches(seasonId);
      if (result.error) throw new Error(result.error);
      return result.matches;
    },
  });
  const teams = useQuery({
    queryKey: ["admin-playoff-team-options", seasonId],
    enabled: !!editing,
    queryFn: async () => {
      const result = await fetchSeasonTeamsForSelect(seasonId);
      if (result.error) throw new Error(result.error);
      return result.options;
    },
  });
  const season = useQuery({
    queryKey: ["admin-playoff-season-edit", seasonId],
    enabled: seasonOpen,
    queryFn: async () => {
      const result = await fetchAllSeasons();
      const row = result.seasons.find((s) => s.id === seasonId);
      if (result.error || !row) throw new Error(result.error || "Season unavailable.");
      return row;
    },
  });
  function saved() {
    setEditing(null);
    setSeasonOpen(false);
    void client.invalidateQueries();
  }
  const blockers = new Set(check.blockers.map((m) => m.id));
  const series = (list.data ?? []).filter((m) => check.hasBracket
    ? m.phase === "playoff" && m.status !== "cancelled"
    : blockers.has(m.id));
  const active = series.filter((m) => m.status !== "completed");
  const finished = series.filter((m) => m.status === "completed");
  function row(m: AdminMatch) {
    const title = m.home_team?.team.name && m.away_team?.team.name
      ? m.home_team.team.name + " vs " + m.away_team.team.name : m.match_code;
    const status = m.status === "postponed" ? "Postponed · " : m.status === "in_progress" ? "In progress · " : "";
    const time = m.scheduled_at ? new Date(m.scheduled_at).toLocaleString(undefined, {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
    }) : "Time pending";
    return <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3">
      <div><strong>{title}</strong><p className="text-sm text-muted">
        {m.round_name || m.match_code} · {m.status === "completed" ? "Completed" : status + time} · {m.publication_state}
      </p></div>
      <div className="flex flex-wrap gap-2">
        {m.status !== "completed" && <>
          <Button variant="outline" size="sm" onClick={() => setEditing(m)}>{m.scheduled_at ? "Edit schedule" : "Schedule series"}</Button>
          {["scheduled", "in_progress"].includes(m.status) && m.home_season_team_id && m.away_season_team_id && <Button asChild size="sm"><Link to={`/admin/replay-import?matchId=${encodeURIComponent(m.id)}&from=playoffs`}>Enter replays</Link></Button>}
        </>}
        {m.status === "completed" && (
          <Link className="text-sm text-primary underline" to={`/admin/results?season=${encodeURIComponent(seasonId)}&matchId=${encodeURIComponent(m.id)}&from=playoffs`}>
            Review result
          </Link>
        )}
      </div>
    </li>;
  }
  if (!needsSeries && check.status === "playoffs") return null;
  return <section aria-label="Playoff tasks" className="rounded-lg border border-border bg-card p-4">
    <h3 className="text-display text-lg font-bold">{check.hasBracket ? "Playoff series" : needsSeries ? "Finish group play" : "Season settings"}</h3>
    {!needsSeries && <Button className="mt-3" onClick={() => setSeasonOpen(true)}>Edit season status</Button>}
    {needsSeries && list.isLoading && <p role="status">Loading series…</p>}
    {list.isError && <Button variant="outline" onClick={() => void list.refetch()}>Retry loading series</Button>}
    {!!active.length && <ul>{active.map(row)}</ul>}
    {check.hasBracket && !list.isError && list.data && !active.length && <p className="text-sm text-muted">No open playoff series.</p>}
    {!!finished.length && (check.hasBracket
      ? <details><summary className="cursor-pointer text-sm text-primary">Completed series ({finished.length})</summary><ul>{finished.map(row)}</ul></details>
      : <ul>{finished.map(row)}</ul>)}
    {editing && teams.isLoading && <p role="status">Opening schedule…</p>}
    {editing && teams.isError && <Button onClick={() => void teams.refetch()}>Retry opening schedule</Button>}
    {editing && teams.data && <MatchFormDialog key={editing.id} seasonId={seasonId} seasonTeamOptions={teams.data} editing={editing} onClose={() => setEditing(null)} onSaved={saved} />}
    {seasonOpen && season.isLoading && <p role="status">Opening season…</p>}
    {seasonOpen && season.isError && <Button onClick={() => void season.refetch()}>Retry opening season</Button>}
    {seasonOpen && season.data && <SeasonFormDialog season={season.data} onClose={() => setSeasonOpen(false)} onSaved={saved} />}
  </section>;
}
