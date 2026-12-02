/**
 * LeaderboardCard — one leaderboard category card for the Stats page.
 *
 * Ranks the provided rows by the category metric, shows the top entries with
 * [Rank] [Team Logo] [Player/Team Name] [Value], and animates rank-position
 * indicators (+1 / -2) whenever the sorted order changes (filters, sort
 * direction, mode toggle, or a data refresh).
 *
 * Shared by the Players and Teams views via the shared category config in
 * `statsCategories.ts`. For teams, rows are TeamLeaderRow objects carrying
 * both totals and per-game rates plus nullable demolition fields.
 *
 * Null/zero semantics: a demolition metric with no verified sample (null) is
 * rendered "—" and excluded from ranking; a verified 0 is a real zero and is
 * ranked. Shooting percentage with no shots (0) is rendered "—" and excluded.
 *
 * Rank movement is tracked per category+entity via a small position-tracking
 * hook; new entries render no badge. Uses semantic design tokens only.
 */
import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  teamSlugForSeasonTeam,
  type PlayerLeaderRow,
} from "@/lib/league/publicStats";
import type { TeamLeaderRow } from "@/lib/league/teamStats";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";
import {
  RankMovementBadge,
  useRankMovements,
} from "@/components/public/RankMovementBadge";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type { PlayerFeaturedEligibility } from "@/lib/league/statsEligibility";
import {
  leaderboardValue,
  rankLeaderboardRows,
} from "@/lib/league/featuredLeaderboardFilter";
import { formatLeaderboardValue } from "@/lib/league/statDisplay";

export interface CategoryDef {
  key: string;
  label: string;
  icon: React.ElementType;
  isPct?: boolean;
  /**
   * Nullable demolition metric. For players/teams with no verified sample the
   * value is null → rendered as "—" and excluded from ranking (never coerced
   * to 0). A verified 0 is a real zero and IS ranked.
   */
  demo?: boolean;
}

type Entity = "players" | "teams";

/** A row in either view: a player leader row or a team leader row. */
type AnyRow = PlayerLeaderRow | TeamLeaderRow;

export interface LeaderboardCardProps {
  category: CategoryDef;
  rows: AnyRow[];
  perGame: boolean;
  indexes: SnapshotIndexes;
  entity: Entity;
  /**
   * Season-to-date featured eligibility map (players view). When provided,
   * the 10-game gate is applied before ranking and before the 5-row limit,
   * so a two-game outlier never consumes a slot. When undefined (teams view),
   * no eligibility gate is applied.
   */
  eligibility?: Map<string, PlayerFeaturedEligibility>;
  /** Optional metric-specific eligibility note (e.g. demo measured games). */
  metricNote?: string;
}

export function LeaderboardCard({
  category,
  rows,
  perGame,
  indexes,
  entity,
  eligibility,
  metricNote,
}: LeaderboardCardProps) {
  const top = useMemo(
    () => rankLeaderboardRows(
      rows, entity === "players" ? eligibility : undefined,
      category.key, perGame, !!category.isPct, 5, indexes,
    ),
    [rows, entity, eligibility, category, perGame, indexes],
  );

  const movementKey = `${entity}:${category.key}`;
  const rankedIds = useMemo(
    () =>
      top.map((r) =>
        entity === "players"
          ? (r as PlayerLeaderRow).playerId
          : (r as TeamLeaderRow).seasonTeamId,
      ),
    [top, entity],
  );
  const movements = useRankMovements(movementKey, rankedIds);

  const Icon = category.icon;

  return (
    <div className="group rounded-lg border border-border bg-card-grad card-edge transition-colors hover:border-primary/30">
      <div className="flex items-center gap-2 border-b border-border bg-gradient-to-r from-primary/[0.06] to-transparent px-3 py-2.5">
        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
        <h4 className="text-display text-sm font-bold text-foreground">
          {category.label}
        </h4>
      </div>
      <ol className="divide-y divide-border/50">
        {top.length === 0 ? (
          <li className="px-3 py-4 text-center">
            <p className="text-xs font-medium text-foreground">
              {entity === "players" && eligibility
                ? "No qualified leaders yet"
                : "No data"}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              {entity === "players" && eligibility
                ? `${metricNote ? metricNote + " " : ""}Minimum 10 season games played to qualify.`
                : "Eligible entries will appear here once published."}
            </p>
          </li>
        ) : (
          top.map((row, i) => {
            const id =
              entity === "players"
                ? (row as PlayerLeaderRow).playerId
                : (row as TeamLeaderRow).seasonTeamId;
            const movement = movements.get(id);
            const value = formatLeaderboardValue(leaderboardValue(row, category.key), perGame, category.isPct);
            if (entity === "players") {
              const p = row as PlayerLeaderRow;
              const teamSlug =
                teamSlugForSeasonTeam(p.teamId, indexes) ?? p.teamId;
              return (
                <li
                  key={p.playerId}
                  className="flex items-center gap-2 px-3 py-2"
                >
                  <span className="inline-flex h-5 shrink-0 items-center gap-0.5">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-card-2 text-[11px] font-bold text-muted">
                      {i + 1}
                    </span>
                    <RankMovementBadge movement={movement} />
                  </span>
                  {teamSlug ? (
                    <Link to={`/teams/${teamSlug}`}>
                      <TeamLogoMark
                        seasonTeamId={p.teamId}
                        indexes={indexes}
                        className="h-5 w-5 hover:opacity-80"
                      />
                    </Link>
                  ) : (
                    <TeamLogoMark
                      seasonTeamId={p.teamId}
                      indexes={indexes}
                      className="h-5 w-5"
                    />
                  )}
                  <Link
                    to={`/players/${p.slug ?? p.playerId}`}
                    className="min-w-0 flex-1 truncate text-sm font-medium text-foreground hover:text-primary"
                  >
                    {p.displayName}
                  </Link>
                  <span className="shrink-0 text-sm font-bold tnum text-primary">
                    {value}
                  </span>
                </li>
              );
            }
            const t = row as TeamLeaderRow;
            const slug =
              teamSlugForSeasonTeam(t.seasonTeamId, indexes) ?? t.teamId;
            const name = teamNameFor(t.seasonTeamId, indexes) ?? t.teamId;
            return (
              <li
                key={t.seasonTeamId}
                className="flex items-center gap-2 px-3 py-2"
              >
                <span className="inline-flex h-5 shrink-0 items-center gap-0.5">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-card-2 text-[11px] font-bold text-muted">
                    {i + 1}
                  </span>
                  <RankMovementBadge movement={movement} />
                </span>
                <Link to={`/teams/${slug}`}>
                  <TeamLogoMark
                    seasonTeamId={t.seasonTeamId}
                    indexes={indexes}
                    className="h-5 w-5 hover:opacity-80"
                  />
                </Link>
                <Link
                  to={`/teams/${slug}`}
                  className="min-w-0 flex-1 truncate text-sm font-medium text-foreground hover:text-primary"
                >
                  {name}
                </Link>
                <span className="shrink-0 text-sm font-bold tnum text-primary">
                  {value}
                </span>
              </li>
            );
          })
        )}
      </ol>
    </div>
  );
}

/** Resolve a team display name for a season_team id (for tie-break labels). */
function teamNameFor(
  seasonTeamId: string,
  indexes: SnapshotIndexes,
): string | null {
  const st = indexes.seasonTeamsById.get(seasonTeamId);
  if (!st) return null;
  const team = indexes.teamsById.get(st.team_id);
  return team?.name ?? null;
}
