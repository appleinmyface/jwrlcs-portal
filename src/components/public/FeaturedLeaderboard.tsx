/**
 * FeaturedLeaderboard — the single full-width featured leaderboard for the
 * Statistics page (Goals / Game in Per Game mode, Total Goals in Totals mode;
 * up to 10 eligible entries in one vertical list).
 *
 * Shared by the Players and Teams views. For teams, rows are TeamLeaderRow
 * objects carrying both totals and per-game rates. The featured metric key is
 * supplied by the caller for the active mode, so every card — including this
 * featured one — follows the selected Per Game / Totals mode.
 *
 * Prominent styling: larger rank chips, stronger typography, and a restrained
 * accent gradient. Same entity (players/teams) + per-game/totals toggle
 * behavior as the secondary LeaderboardCards. Clickable profile links; no
 * demographic data.
 *
 * Sorting: rows are sorted by the actual selected metric (descending) BEFORE
 * taking the top 10 — never alphabetical. Unavailable metric values (null, or
 * shooting-% with no shots) are excluded from ranking. Zero-game teams are
 * excluded via the caller's eligibility filter.
 *
 * Players view applies the shared 10-game season-to-date eligibility gate
 * (passed as `eligibility`) BEFORE ranking and BEFORE the limit, so a
 * two-game outlier never consumes a slot. When nobody qualifies, a clear
 * developing state explains the minimum instead of listing ineligible
 * players. Teams view has no such gate (eligibility is undefined).
 */
import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  fmtNum,
  fmtPct,
  teamSlugForSeasonTeam,
  type PlayerLeaderRow,
} from "@/lib/league/publicStats";
import type { TeamLeaderRow } from "@/lib/league/teamStats";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";
import type {
  PubTeam,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  isPlayerFeaturedEligible,
  type PlayerFeaturedEligibility,
} from "@/lib/league/statsEligibility";

type Entity = "players" | "teams";

type AnyRow = PlayerLeaderRow | TeamLeaderRow;

export interface FeaturedLeaderboardProps {
  title: string;
  metricKey: string;
  metricLabel: string;
  isPct?: boolean;
  rows: AnyRow[];
  entity: Entity;
  perGame: boolean;
  indexes: SnapshotIndexes;
  /**
   * Season-to-date featured eligibility map (players view). When provided,
   * the 10-game gate is applied before ranking and before the limit. When
   * undefined (teams view), no eligibility gate is applied.
   */
  eligibility?: Map<string, PlayerFeaturedEligibility>;
  /** Optional metric-specific eligibility note (e.g. demo measured games). */
  metricNote?: string;
  limit?: number;
}

function rowValue(row: AnyRow, key: string): number | null {
  const v = (row as unknown as Record<string, number | null>)[key];
  return v == null ? null : v;
}

/**
 * Whether a row's shooting-percentage value is available for ranking.
 *
 * Shooting % is computed from aggregate goals/shots: `shots > 0 ?
 * (goals/shots)*100 : 0`. A 0% with recorded shots (0 goals from N>0 shots)
 * is a VALID, rankable zero and must NOT be excluded — only a no-shot row
 * (shots === 0) is unavailable. Availability is decided by the recorded-shot
 * count, never by "percentage greater than zero".
 */
function shootingPctAvailable(row: AnyRow): boolean {
  const shots = (row as unknown as Record<string, number | null>).shots;
  return (shots ?? 0) > 0;
}

function fmtValue(
  v: number | null,
  isPct?: boolean,
  perGame?: boolean,
): string {
  if (v == null) return "—";
  if (isPct) return v === 0 ? "0.0%" : fmtPct(v);
  if (perGame) return fmtNum(v, 2);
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
  eligibility,
  metricNote,
  limit = 10,
}: FeaturedLeaderboardProps) {
  const top = useMemo(() => {
    // Eligibility (players view) is applied BEFORE ranking and BEFORE the
    // limit, so a two-game outlier never consumes a slot — the next
    // eligible player backfills it. Teams view (eligibility undefined)
    // applies no gate.
    const gated = rows.filter((r) => {
      if (entity !== "players") return true;
      if (!eligibility) return true;
      return isPlayerFeaturedEligible(
        r as PlayerLeaderRow,
        eligibility,
        metricKey,
        perGame,
      );
    });
    // Exclude entries whose metric value is unavailable (null) or, for
    // shooting %, a no-shot row. A valid 0% (0 goals from N>0 shots) IS
    // ranked.
    const rankable = gated.filter((r) => {
      const v = rowValue(r, metricKey);
      if (v == null) return false;
      if (isPct && !shootingPctAvailable(r)) return false;
      return true;
    });
    const sorted = [...rankable].sort((a, b) => {
      const av = rowValue(a, metricKey) ?? 0;
      const bv = rowValue(b, metricKey) ?? 0;
      const cmp = bv - av;
      if (cmp !== 0) return cmp;
      // Stable tie-break by name.
      const an =
        entity === "players"
          ? (a as PlayerLeaderRow).displayName
          : (teamNameFor((a as TeamLeaderRow).seasonTeamId, indexes) ??
            (a as TeamLeaderRow).seasonTeamId);
      const bn =
        entity === "players"
          ? (b as PlayerLeaderRow).displayName
          : (teamNameFor((b as TeamLeaderRow).seasonTeamId, indexes) ??
            (b as TeamLeaderRow).seasonTeamId);
      return an.localeCompare(bn);
    });
    return sorted.slice(0, limit);
  }, [rows, eligibility, entity, metricKey, limit, isPct, perGame, indexes]);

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
        <div className="px-4 py-6 text-center">
          <p className="text-sm font-medium text-foreground">
            {entity === "players" && eligibility
              ? "No qualified leaders yet"
              : "No eligible entries."}
          </p>
          <p className="mt-1 text-xs text-muted">
            {entity === "players" && eligibility
              ? `${metricNote ? metricNote + " " : ""}Minimum 10 season games played to qualify.`
              : "Eligible entries will appear here once published."}
          </p>
        </div>
      ) : (
        <ol className="divide-y divide-border/50">
          {top.map((row, i) => {
            if (entity === "players") {
              const p = row as PlayerLeaderRow;
              const teamSlug =
                teamSlugForSeasonTeam(p.teamId, indexes) ?? p.teamId;
              const value = fmtValue(
                rowValue(p, metricKey),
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
            const t = row as TeamLeaderRow;
            const slug =
              teamSlugForSeasonTeam(t.seasonTeamId, indexes) ?? t.teamId;
            const name = teamNameFor(t.seasonTeamId, indexes) ?? t.teamId;
            const value = fmtValue(
              rowValue(t, metricKey),
              isPct,
              perGame && !isPct,
            );
            return (
              <li
                key={t.seasonTeamId}
                className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/20 sm:px-5"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-card-2 text-display text-sm font-black tnum text-foreground">
                  {i + 1}
                </span>
                <Link to={`/teams/${slug}`}>
                  <TeamLogoMark
                    seasonTeamId={t.seasonTeamId}
                    indexes={indexes}
                    className="h-6 w-6 hover:opacity-80"
                  />
                </Link>
                <Link
                  to={`/teams/${slug}`}
                  className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground hover:text-primary sm:text-base"
                >
                  {name}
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

/** Resolve a team display name for a season_team id. */
function teamNameFor(
  seasonTeamId: string,
  indexes: SnapshotIndexes,
): string | null {
  const st = indexes.seasonTeamsById.get(seasonTeamId);
  if (!st) return null;
  const team = indexes.teamsById.get(st.team_id);
  return team?.name ?? null;
}
