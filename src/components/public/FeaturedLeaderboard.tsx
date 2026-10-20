/**
 * FeaturedLeaderboard — the single full-width featured leaderboard for the
 * Statistics page (Goals / Game, up to 10 eligible entries in one vertical
 * list).
 *
 * Prominent styling: larger rank chips, stronger typography, and a restrained
 * accent gradient. Same entity (players/teams) + per-game/totals toggle
 * behavior as the secondary LeaderboardCards. Clickable profile links; no
 * demographic data.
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
import type {
  PubTeam,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

type Entity = "players" | "teams";

export interface FeaturedLeaderboardProps {
  title: string;
  metricKey: string;
  metricLabel: string;
  isPct?: boolean;
  rows: (PlayerLeaderRow | { team: PubTeam; stats: TeamSeasonStats })[];
  entity: Entity;
  perGame: boolean;
  indexes: SnapshotIndexes;
  /** Eligibility filter applied before ranking (e.g. min covered games). */
  eligible?: (
    row: PlayerLeaderRow | { team: PubTeam; stats: TeamSeasonStats },
  ) => boolean;
  limit?: number;
}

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

export function FeaturedLeaderboard({
  title,
  metricKey,
  metricLabel,
  isPct,
  rows,
  entity,
  perGame,
  indexes,
  eligible,
  limit = 10,
}: FeaturedLeaderboardProps) {
  const top = useMemo(() => {
    const filtered = eligible ? rows.filter(eligible) : rows;
    const sorted = [...filtered].sort((a, b) => {
      const av =
        entity === "players"
          ? playerValue(a as PlayerLeaderRow, metricKey)
          : teamValue((b as { stats: TeamSeasonStats }).stats, metricKey);
      const bv =
        entity === "players"
          ? playerValue(b as PlayerLeaderRow, metricKey)
          : teamValue((b as { stats: TeamSeasonStats }).stats, metricKey);
      return bv - av;
    });
    return sorted.slice(0, limit);
  }, [rows, eligible, entity, metricKey, limit]);

  return (
    <section className="overflow-hidden rounded-xl border border-primary/25 bg-card-grad card-edge">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-gradient-to-r from-primary/10 via-primary/5 to-transparent px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-primary/30 bg-primary/15 text-primary">
            <span className="text-display text-sm font-black">#1</span>
          </span>
          <div>
            <h3 className="text-display text-base font-black tracking-tight text-foreground sm:text-lg">
              {title}
            </h3>
            <p className="text-[11px] text-muted">{metricLabel}</p>
          </div>
        </div>
      </div>
      {top.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted">
          No eligible entries.
        </p>
      ) : (
        <ol className="divide-y divide-border/50">
          {top.map((row, i) => {
            if (entity === "players") {
              const p = row as PlayerLeaderRow;
              const teamSlug =
                teamSlugForSeasonTeam(p.teamId, indexes) ?? p.teamId;
              const value = fmtValue(
                playerValue(p, metricKey),
                isPct,
                perGame && !isPct,
              );
              return (
                <li
                  key={p.playerId}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/20 sm:px-5"
                >
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-card-2 text-display text-sm font-black tnum text-foreground">
                    {i + 1}
                  </span>
                  {teamSlug ? (
                    <Link to={`/teams/${teamSlug}`}>
                      <TeamLogoMark
                        seasonTeamId={p.teamId}
                        indexes={indexes}
                        className="h-6 w-6 hover:opacity-80"
                      />
                    </Link>
                  ) : (
                    <TeamLogoMark
                      seasonTeamId={p.teamId}
                      indexes={indexes}
                      className="h-6 w-6"
                    />
                  )}
                  <Link
                    to={`/players/${p.slug ?? p.playerId}`}
                    className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground hover:text-primary sm:text-base"
                  >
                    {p.displayName}
                  </Link>
                  <span className="shrink-0 text-display text-base font-black tnum text-primary sm:text-lg">
                    {value}
                  </span>
                </li>
              );
            }
            const t = row as { team: PubTeam; stats: TeamSeasonStats };
            const slug =
              teamSlugForSeasonTeam(t.stats.seasonTeamId, indexes) ?? t.team.id;
            const value = fmtValue(teamValue(t.stats, metricKey), isPct);
            return (
              <li
                key={t.team.id}
                className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/20 sm:px-5"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-card-2 text-display text-sm font-black tnum text-foreground">
                  {i + 1}
                </span>
                <Link to={`/teams/${slug}`}>
                  <TeamLogoMark
                    seasonTeamId={t.stats.seasonTeamId}
                    indexes={indexes}
                    className="h-6 w-6 hover:opacity-80"
                  />
                </Link>
                <Link
                  to={`/teams/${slug}`}
                  className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground hover:text-primary sm:text-base"
                >
                  {t.team.name}
                </Link>
                <span className="shrink-0 text-display text-base font-black tnum text-primary sm:text-lg">
                  {value}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
