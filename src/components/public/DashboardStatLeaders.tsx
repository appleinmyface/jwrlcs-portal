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

export interface DashboardStatLeadersProps {
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
  mode: StatDisplayMode;
  onModeChange: (m: StatDisplayMode) => void;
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
    <section>
      <header className="section-heading">
        <div>
          <h2>Season stat leaders</h2>
          <p className="text-sm text-muted">{FEATURED_ELIGIBILITY_LABEL}</p>
        </div>
        <StatModeToggle value={mode} onChange={onModeChange} />
      </header>
      <div className="home-leaders">
        {categories.map(cat => {
          const isPct = "isPct" in cat && cat.isPct === true;
          const top = rankFeaturedPlayers(leaders, eligibility, cat.key, perGame, isPct, 3);
          const search = mode === "totals" ? "?mode=totals" : "";
          return (
            <section key={cat.key} className="scorebook-metric">
              <h3><Link to={`/stats${search}#metric-${cat.key}`}>{cat.label}</Link></h3>
              {!top.length && <p className="text-sm text-muted">No eligible players</p>}
              <ol>{top.map((player, index) => {
                const teamSlug = teamSlugForSeasonTeam(player.teamId, indexes);
                const logo = <TeamLogoMark seasonTeamId={player.teamId} indexes={indexes} className="h-6 w-6" />;
                return <li key={player.playerId}>
                  <span className="scorebook-rank">{index + 1}</span>
                  {teamSlug ? <Link to={`/teams/${teamSlug}`} aria-label={`${player.displayName}'s team`}>{logo}</Link> : logo}
                  <Link className="scorebook-name" to={`/players/${player.slug ?? player.playerId}`}>{player.displayName}</Link>
                  <strong className="tnum">{formatLeaderboardValue(leaderboardValue(player, cat.key), perGame, isPct)}</strong>
                </li>;
              })}</ol>
            </section>
          );
        })}
      </div>
    </section>
  );
}
