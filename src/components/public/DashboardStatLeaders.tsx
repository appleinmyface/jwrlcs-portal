/**
 * DashboardStatLeaders — season-wide top three for the featured metric and six secondary Stats categories.
 *
 * Visual 2.0: each category has its own accent color, gradient top edge,
 * colored icon container, gold/silver/bronze medallions for the top three,
 * 24px team logos, and a proportional mini performance bar behind each value.
 * Per Game is the default. Player names link to profiles; logos link to teams.
 */
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";
import { StatModeToggle } from "@/components/public/StatModeToggle";
import { computePlayerLeaderboard, teamSlugForSeasonTeam } from "@/lib/league/publicStats";
import { leaderboardValue, rankFeaturedPlayers } from "@/lib/league/featuredLeaderboardFilter";
import { featuredMetric, secondaryCategories } from "@/lib/league/statsCategories";
import { buildFeaturedEligibility, FEATURED_ELIGIBILITY_LABEL } from "@/lib/league/statsEligibility";
import { formatLeaderboardValue, type StatDisplayMode } from "@/lib/league/statDisplay";
import type { PublicSnapshot, SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { cn } from "@/lib/utils";

export interface DashboardStatLeadersProps {
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
  mode: StatDisplayMode;
  onModeChange: (m: StatDisplayMode) => void;
}

// Home uses its dashboard colors for the categories supplied by Stats.
const scoreAccent = { edge: "edge-accent-blue", text: "text-electric-blue" };
const assistAccent = { edge: "edge-accent-purple", text: "text-purple" };
const saveAccent = { edge: "edge-accent-blue", text: "text-primary-2" };
const shotAccent = { edge: "edge-accent-magenta", text: "text-magenta" };
const metricAccents: Record<string, { edge: string; text: string }> = {
  avgScore: scoreAccent, totalScore: scoreAccent,
  avgAssists: assistAccent, assists: assistAccent,
  avgSaves: saveAccent, saves: saveAccent,
  avgShots: shotAccent, shots: shotAccent,
  shootingPercentage: { edge: "edge-accent-gold", text: "text-gold" },
};
const defaultAccent = { edge: "edge-accent-cyan", text: "text-primary" };

function medalClass(i: number): string {
  if (i === 0) return "medallion medallion-gold";
  if (i === 1) return "medallion medallion-silver";
  if (i === 2) return "medallion medallion-bronze";
  return "medallion medallion-default";
}

export function DashboardStatLeaders({
  snapshot,
  indexes,
  mode,
  onModeChange,
}: DashboardStatLeadersProps) {
  const leaders = useMemo(() => computePlayerLeaderboard(snapshot, indexes), [snapshot, indexes]);
  const eligibility = useMemo(() => buildFeaturedEligibility(snapshot, indexes, "all"), [snapshot, indexes]);
  const perGame = mode === "perGame";
  const featured = featuredMetric(perGame);
  const categories = [featured, ...secondaryCategories(perGame)];

  return (
    <section className="surface-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <h2 className="text-display text-sm font-bold text-foreground">Season Stat Leaders</h2>
          <p className="text-xs text-muted">{FEATURED_ELIGIBILITY_LABEL}</p>
        </div>
        <StatModeToggle value={mode} onChange={onModeChange} />
      </div>
      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((cat) => {
          const isFeatured = cat === featured;
          const isPct = "isPct" in cat && cat.isPct === true;
          const top = rankFeaturedPlayers(leaders, eligibility, cat.key, perGame, isPct, 3);
          const max = top.length ? leaderboardValue(top[0], cat.key) ?? 0 : 0;
          const accent = metricAccents[cat.key] ?? defaultAccent;
          return (
            <div
              key={cat.key}
              className={cn(
                "card-interactive relative overflow-hidden p-3",
                accent.edge,
                isFeatured && "sm:col-span-full",
              )}
            >
              <h3
                className={cn(
                  "mb-2.5 text-[10px] font-bold uppercase tracking-wide",
                  accent.text,
                )}
              >
                {cat.label}
              </h3>
              {top.length === 0 ? (
                <p className="py-2 text-center text-xs text-muted">
                  No eligible players
                </p>
              ) : (
                <ol className={isFeatured ? "grid gap-2 lg:grid-cols-3 lg:gap-5" : "space-y-2"}>
                  {top.map((l, i) => {
                    const tslug = teamSlugForSeasonTeam(l.teamId, indexes);
                    const value = leaderboardValue(l, cat.key);
                    const pct =
                      max > 0 ? Math.max(0, ((value ?? 0) / max) * 100) : 0;
                    return (
                      <li
                        key={l.playerId}
                        className="group/row flex items-center gap-2"
                      >
                        <span className={medalClass(i)}>{i + 1}</span>
                        {tslug ? (
                          <Link
                            to={`/teams/${tslug}`}
                            aria-label={`${l.displayName}'s team`}
                          >
                            <TeamLogoMark
                              seasonTeamId={l.teamId}
                              indexes={indexes}
                              className="h-6 w-6 transition-transform group-hover/row:scale-105"
                            />
                          </Link>
                        ) : (
                          <TeamLogoMark
                            seasonTeamId={l.teamId}
                            indexes={indexes}
                            className="h-6 w-6"
                          />
                        )}
                        <Link
                          to={`/players/${l.slug ?? l.playerId}`}
                          className="min-w-0 flex-1 truncate text-sm font-medium text-foreground hover:text-primary"
                        >
                          {l.displayName}
                        </Link>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span
                            className={cn("text-sm font-bold tnum", accent.text)}
                          >
                            {formatLeaderboardValue(value, perGame, isPct)}
                          </span>
                          <span className="mini-bar w-16">
                            <span
                              style={{
                                width: `${pct}%`,
                                background: "var(--gradient-primary)",
                              }}
                            />
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
