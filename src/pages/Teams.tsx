import { usePageFilters } from "@/hooks/usePageFilters";
/**
 * Teams — public teams page using the normalized Supabase snapshot.
 *
 * Teams are organized into Group A and Group B sections (spec: never four
 * cramped cards per row). Each group renders a 3/2/1 responsive card grid:
 *   - 3 per row on large desktop (lg+)
 *   - 2 per row on tablet (sm)
 *   - 1 per row on mobile
 *
 * Every published team receives a TeamCard. A globally published team without
 * a published season assignment shows "Not assigned to this season". Keeps
 * existing search and sort, updated to search normalized fields.
 */
import { useMemo } from "react";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import {
  computeTeamSeasonStats,
  teamNameForSeasonTeam,
} from "@/lib/league/publicStats";
import type {
  PubTeam,
  PubSeasonTeam,
} from "@/lib/supabase/publicSnapshotTypes";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import { TeamCard } from "@/components/public/TeamCard";
import { useArchetypes } from "@/lib/league/useArchetypes";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Search, X, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type SortKey = "name" | "record" | "group";

/** Responsive card grid: 3 cols (desktop) / 2 (tablet) / 1 (mobile).
 *  minmax(0,1fr) prevents overflow at every width. */
const CARD_GRID = "grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";

export default function Teams() {
  const { snapshot, indexes, isLoading, isError, error, usingCsv, invalidate } =
    usePublicSnapshot();
  const { params, choice, update } = usePageFilters();
  const query = params.get("q") ?? "";
  const sort = choice<SortKey>("sort", ["name", "record", "group"], "name");

  const teamSeasonMap = useMemo(() => {
    const m = new Map<string, PubSeasonTeam>();
    if (snapshot)
      for (const st of snapshot.seasonTeams) {
        if (!m.has(st.team_id)) m.set(st.team_id, st);
      }
    return m;
  }, [snapshot]);

  const teams = useMemo(() => (snapshot ? snapshot.teams : []), [snapshot]);

  const statsByTeamId = useMemo(() => {
    if (!snapshot || !indexes) return new Map();
    const m = new Map<string, ReturnType<typeof computeTeamSeasonStats>>();
    for (const [teamId, st] of teamSeasonMap) {
      m.set(teamId, computeTeamSeasonStats(st.id, snapshot, indexes));
    }
    return m;
  }, [snapshot, indexes, teamSeasonMap]);

  const rosterIdsByTeamId = useMemo(() => {
    const m = new Map<string, string[]>();
    if (indexes)
      for (const [teamId, st] of teamSeasonMap) {
        const mems = indexes.membershipsBySeasonTeamId.get(st.id) ?? [];
        m.set(
          teamId,
          mems
            .filter(
              (mm) =>
                (mm.membership_status ?? "").toLowerCase() === "active" &&
                mm.ended_at === null,
            )
            .map((mm) => mm.player_id),
        );
      }
    return m;
  }, [indexes, teamSeasonMap]);

  const lastFiveByTeamId = useMemo(() => {
    const m = new Map<string, ("W" | "L")[]>();
    if (statsByTeamId)
      for (const [teamId, st] of statsByTeamId) m.set(teamId, st.lastFive);
    return m;
  }, [statsByTeamId]);

  // Play styles are season-wide; the listing search must NOT change the
  // comparison population. Distributions are built from the full eligible
  // team set, so the badge stays stable regardless of the filtered subset.
  const { getTeamPlayStyle } = useArchetypes(snapshot, indexes);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = teams.filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.abbreviation.toLowerCase().includes(q),
    );
    list = [...list].sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "group") {
        const ga = teamSeasonMap.get(a.id)?.group_code ?? "ZZZ";
        const gb = teamSeasonMap.get(b.id)?.group_code ?? "ZZZ";
        return ga.localeCompare(gb) || a.name.localeCompare(b.name);
      }
      // record
      const sa = statsByTeamId.get(a.id);
      const sb = statsByTeamId.get(b.id);
      const wa = sa?.seriesWins ?? -1;
      const wb = sb?.seriesWins ?? -1;
      return wb - wa || a.name.localeCompare(b.name);
    });
    return list;
  }, [teams, query, sort, teamSeasonMap, statsByTeamId]);

  // Split filtered teams into groups A / B / unassigned.
  const grouped = useMemo(() => {
    const a: PubTeam[] = [];
    const b: PubTeam[] = [];
    const none: PubTeam[] = [];
    for (const t of filtered) {
      const code = (teamSeasonMap.get(t.id)?.group_code ?? "").toUpperCase();
      if (code === "A") a.push(t);
      else if (code === "B") b.push(t);
      else none.push(t);
    }
    return { a, b, none };
  }, [filtered, teamSeasonMap]);

  const hasFilters = !!query || sort !== "name";
  const clearFilters = () => {
    update({ q: null, sort: null });
  };

  if (usingCsv)
    return (
      <EmptyState
        title="Teams"
        message="Live data will appear once the database is connected."
      />
    );
  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (isError)
    return (
      <ErrorState
        message={error ?? "Unable to load team data."}
        onRetry={invalidate}
      />
    );
  if (!snapshot || !indexes) return <EmptyState title="No teams available." />;

  const renderTeam = (t: PubTeam) => {
    const st = teamSeasonMap.get(t.id) ?? null;
    const stats = st ? (statsByTeamId.get(t.id) ?? null) : null;
    return (
      <TeamCard
        key={t.id}
        team={t}
        seasonTeamId={st?.id ?? null}
        stats={stats}
        indexes={indexes}
        rosterPlayerIds={rosterIdsByTeamId.get(t.id) ?? []}
        lastFive={lastFiveByTeamId.get(t.id) ?? []}
        playStyle={st ? getTeamPlayStyle(st.id) : undefined}
      />
    );
  };

  const GroupHeading = ({
    label,
    count,
    accent,
  }: {
    label: string;
    count: number;
    accent: "cyan" | "purple" | "default";
  }) => (
    <div className="mb-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            "inline-flex h-7 w-7 items-center justify-center rounded-md border",
            accent === "cyan" && "border-primary/30 bg-primary/15 text-primary",
            accent === "purple" && "border-purple/30 bg-purple/15 text-purple",
            accent === "default" && "border-border bg-card-2 text-muted",
          )}
          aria-hidden="true"
        >
          <Users className="h-4 w-4" />
        </span>
        <h2 className="text-section-title text-foreground">{label}</h2>
        <span className="badge border-border bg-card-2 text-muted">
          {count} {count === 1 ? "team" : "teams"}
        </span>
      </div>
    </div>
  );

  return (
    <div>
      <PageHeader
        title="Teams"
        description={`${filtered.length} team${filtered.length === 1 ? "" : "s"} visible`}
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative w-full sm:w-56">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={e => update({ q: e.target.value })}
                placeholder="Search teams…"
                className="w-full pl-8"
                aria-label="Search teams by name or abbreviation"
              />
            </div>
            <Select value={sort} onValueChange={sort => update({ sort })}>
              <SelectTrigger className="w-full sm:w-40" aria-label="Sort teams">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name">Alphabetical</SelectItem>
                <SelectItem value="record">By Record</SelectItem>
                <SelectItem value="group">By Group</SelectItem>
              </SelectContent>
            </Select>
            {hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="h-9 w-full sm:w-auto"
              >
                <X className="h-3.5 w-3.5" /> Clear
              </Button>
            )}
          </div>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="No teams found"
          message="Try adjusting your search or sort."
        />
      ) : (
        <div className="space-y-8">
          {grouped.a.length > 0 && (
            <section>
              <GroupHeading
                label="Group A"
                count={grouped.a.length}
                accent="cyan"
              />
              <div className={CARD_GRID}>{grouped.a.map(renderTeam)}</div>
            </section>
          )}
          {grouped.b.length > 0 && (
            <section>
              <GroupHeading
                label="Group B"
                count={grouped.b.length}
                accent="purple"
              />
              <div className={CARD_GRID}>{grouped.b.map(renderTeam)}</div>
            </section>
          )}
          {grouped.none.length > 0 && (
            <section>
              <GroupHeading
                label="Not assigned to this season"
                count={grouped.none.length}
                accent="default"
              />
              <div className={CARD_GRID}>{grouped.none.map(renderTeam)}</div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
