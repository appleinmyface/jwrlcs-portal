/**
 * LeaderboardCard — one leaderboard category card for the Stats page.
 *
 * Ranks the provided rows by the category metric, shows the top entries with
 * [Rank] [Team Logo] [Player/Team Name] [Value], and animates rank-position
 * indicators (+1 / -2) whenever the sorted order changes (filters, sort
 * direction, mode toggle, or a data refresh).
 *
 * Rank movement is tracked per category+entity via a small position-tracking
 * hook; new entries render no badge. Uses semantic design tokens only.
 */
import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  fmtNum,
  fmtPct,
  teamSlugForSeasonTeam,
  type PlayerLeaderRow,
} from "@/lib/league/publicStats";
import type { TeamSeasonStats } from "@/lib/league/teamStats";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";
import {
  RankMovementBadge,
  useRankMovements,
} from "@/components/public/RankMovementBadge";
import type {
  PubTeam,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

export interface CategoryDef {
  key: string;
  label: string;
  icon: React.ElementType;
  isPct?: boolean;
}

type Entity = "players" | "teams";

function playerValue(row: PlayerLeaderRow, key: string): number {
  return (row as unknown as Record<string, number>)[key] ?? 0;
}

function teamValue(row: TeamSeasonStats, key: string): number {
  return (row as unknown as Record<string, number>)[key] ?? 0;
}

function fmtValue(v: number, isPct?: boolean, perGame?: boolean): string {
  if (isPct) return fmtPct(v);
  if (perGame) return fmtNum(v, 1);
  return fmtNum(v);
}

export interface LeaderboardCardProps {
  category: CategoryDef;
  rows: (PlayerLeaderRow | { team: PubTeam; stats: TeamSeasonStats })[];
  perGame: boolean;
  indexes: SnapshotIndexes;
  entity: Entity;
  /**
   * Optional eligibility filter applied before ranking (e.g. demolition
   * leaderboards exclude entries with no verified sample for the metric).
   * Players/teams filtered out never appear in the top-5.
   */
  eligible?: (
    row: PlayerLeaderRow | { team: PubTeam; stats: TeamSeasonStats },
  ) => boolean;
}

export function LeaderboardCard({
  category,
  rows,
  perGame,
  indexes,
  entity,
}: LeaderboardCardProps) {
  const top = useMemo(() => {
    const sorted = [...rows].sort((a, b) => {
      const av =
        entity === "players"
          ? playerValue(a as PlayerLeaderRow, category.key)
          : teamValue((a as { stats: TeamSeasonStats }).stats, category.key);
      const bv =
        entity === "players"
          ? playerValue(b as PlayerLeaderRow, category.key)
          : teamValue((b as { stats: TeamSeasonStats }).stats, category.key);
      return bv - av;
    });
    return sorted.slice(0, 5);
  }, [rows, category, entity]);

  // Track per-entry id for rank movement (players use playerId, teams use team id).
  const movementKey = `${entity}:${category.key}`;
  const rankedIds = useMemo(
    () =>
      top.map((r) =>
        entity === "players"
          ? (r as PlayerLeaderRow).playerId
          : (r as { team: PubTeam }).team.id,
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
          <li className="px-3 py-4 text-center text-xs text-muted">No data</li>
        ) : (
          top.map((row, i) => {
            const id =
              entity === "players"
                ? (row as PlayerLeaderRow).playerId
                : (row as { team: PubTeam }).team.id;
            const movement = movements.get(id);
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
                  {/* Team Logo immediately beside player name */}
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
                    {fmtValue(
                      playerValue(p, category.key),
                      category.isPct,
                      perGame && !category.isPct,
                    )}
                  </span>
                </li>
              );
            }
            const t = row as { team: PubTeam; stats: TeamSeasonStats };
            const slug =
              teamSlugForSeasonTeam(t.stats.seasonTeamId, indexes) ?? t.team.id;
            return (
              <li key={t.team.id} className="flex items-center gap-2 px-3 py-2">
                <span className="inline-flex h-5 shrink-0 items-center gap-0.5">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-card-2 text-[11px] font-bold text-muted">
                    {i + 1}
                  </span>
                  <RankMovementBadge movement={movement} />
                </span>
                <Link to={`/teams/${slug}`}>
                  <TeamLogoMark
                    seasonTeamId={t.stats.seasonTeamId}
                    indexes={indexes}
                    className="h-5 w-5 hover:opacity-80"
                  />
                </Link>
                <Link
                  to={`/teams/${slug}`}
                  className="min-w-0 flex-1 truncate text-sm font-medium text-foreground hover:text-primary"
                >
                  {t.team.name}
                </Link>
                <span className="shrink-0 text-sm font-bold tnum text-primary">
                  {fmtValue(teamValue(t.stats, category.key), category.isPct)}
                </span>
              </li>
            );
          })
        )}
      </ol>
    </div>
  );
}
