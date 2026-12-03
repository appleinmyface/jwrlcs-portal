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
  const status = isUnplayedCoinFlip(match, indexes) ? "Coin flip" : final ? "Final" : "Scheduled";
  const teams = [
    { side: "home", id: match.home_season_team_id, score: match.home_series_wins },
    { side: "away", id: match.away_season_team_id, score: match.away_series_wins },
  ];

  return (
    <section className="match-report">
      <header>
        <h2>{final ? "Latest result" : "Next series"}</h2>
        <span className="match-report-status">{status}</span>
      </header>
      <div className="match-report-board">
        <span className="match-report-divider" aria-hidden="true">{final ? "–" : "vs"}</span>
        <ol className="match-report-teams">
          {teams.map(({ side, id, score }) => {
            const slug = teamSlugForSeasonTeam(id, indexes);
            const winner = final && id != null && id === match.winner_season_team_id;
            const club = (
              <>
                <span aria-hidden="true">
                  <TeamLogoMark seasonTeamId={id} indexes={indexes} className="match-report-crest" />
                </span>
                <span>{teamNameForSeasonTeam(id, indexes)}</span>
              </>
            );

            return (
              <li key={side}>
                {slug ? (
                  <Link className="match-report-club" to={`/teams/${slug}`}>{club}</Link>
                ) : (
                  <span className="match-report-club">{club}</span>
                )}
                {final && (
                  <div className="match-report-score" data-winner={winner || undefined}>
                    <strong><span className="sr-only">Series wins: </span>{score ?? "–"}</strong>
                    {winner && <span className="match-report-winner">Winner</span>}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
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
