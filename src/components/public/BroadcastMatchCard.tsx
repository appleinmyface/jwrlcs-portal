import { Link } from "react-router-dom";
import type { PubMatch, SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { teamNameForSeasonTeam, teamSlugForSeasonTeam, isCompletedMatch } from "@/lib/league/publicStats";
import { isUnplayedCoinFlip } from "@/lib/league/matchRulings";
import { TeamLogoMark } from "./TeamLogoMark";

export interface BroadcastMatchCardProps {
  match: PubMatch;
  indexes: SnapshotIndexes;
}

export function BroadcastMatchCard({ match, indexes }: BroadcastMatchCardProps) {
  const final = isCompletedMatch(match);
  const time = final ? match.completed_at : match.scheduled_at;
  const teams = [
    { id: match.home_season_team_id, score: match.home_series_wins },
    { id: match.away_season_team_id, score: match.away_series_wins },
  ];

  return (
    <section className="match-report">
      <header>
        <h2>{final ? "Latest result" : "Next series"}</h2>
        <span>{isUnplayedCoinFlip(match, indexes) ? "Coin flip" : final ? "Final" : "Scheduled"}</span>
      </header>
      <ol>
        {teams.map(({ id, score }, side) => {
          const slug = teamSlugForSeasonTeam(id, indexes);
          const name = teamNameForSeasonTeam(id, indexes);
          return (
            <li key={side} data-winner={final && id === match.winner_season_team_id || undefined}>
              <TeamLogoMark seasonTeamId={id} indexes={indexes} className="h-10 w-10" />
              {slug ? <Link to={`/teams/${slug}`}>{name}</Link> : <span>{name}</span>}
              {final && <strong>{score ?? "–"}</strong>}
            </li>
          );
        })}
      </ol>
      <footer>
        <span>
          {time && <time dateTime={time}>{new Date(time).toLocaleString(undefined, {
            month: "short", day: "numeric", ...(!final && { hour: "numeric", minute: "2-digit", timeZoneName: "short" }),
          })}</time>}
          {time && match.best_of && " · "}{match.best_of && `Best of ${match.best_of}`}
        </span>
        <Link to={`/matches/${match.id}`}>Match details</Link>
      </footer>
    </section>
  );
}

export default BroadcastMatchCard;
