/**
 * Home helper components: BroadcastMatchCard, TeamSide, StandingsPreview,
 * PlayoffPicture, sideLabel. Extracted from Home.tsx to keep the page focused.
 * All resolve teams through stable season-team UUIDs via shared indexes.
 */
import { Link } from "react-router-dom";
import { useMemo } from "react";
import { Trophy } from "lucide-react";
import TeamLogo from "@/components/common/TeamLogo";
import { StatusBadge } from "@/components/common/StatusBadge";
import { usePlayoffs } from "@/lib/usePlayoffs";
import { resolveBracket, sortedGroup } from "@/lib/league/playoffSelectors";
import { SEED_LABELS, seedForGroupRank } from "@/lib/supabase/playoffTypes";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  teamSlugForSeasonTeam,
  type StandingRow,
} from "@/lib/league/publicStats";
import type {
  PubMatch,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

export function sideLabel(side: string | null): string {
  switch ((side ?? "").toLowerCase()) {
    case "upper":
      return "Upper Bracket";
    case "lower":
      return "Lower Bracket";
    case "grand_final":
      return "Grand Finals";
    default:
      return "Playoff";
  }
}

/** Broadcast-style match card with both team logos, score, and status. */
export function BroadcastMatchCard({
  match,
  indexes,
  upcoming = false,
}: {
  match: PubMatch;
  indexes: SnapshotIndexes;
  upcoming?: boolean;
}) {
  const homeName = teamNameForSeasonTeam(match.home_season_team_id, indexes);
  const awayName = teamNameForSeasonTeam(match.away_season_team_id, indexes);
  const homeWon =
    !upcoming && match.winner_season_team_id === match.home_season_team_id;
  const awayWon =
    !upcoming && match.winner_season_team_id === match.away_season_team_id;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-center sm:gap-8">
      <TeamSide
        name={homeName}
        seasonTeamId={match.home_season_team_id}
        indexes={indexes}
        won={!!homeWon}
      />
      <div className="text-center">
        {upcoming ? (
          <>
            <p className="text-display text-3xl font-bold tnum text-foreground">
              VS
            </p>
            <p className="mt-1 text-xs text-muted">
              BO{match.best_of} ·{" "}
              {match.scheduled_at
                ? new Date(match.scheduled_at).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })
                : "TBA"}
            </p>
          </>
        ) : (
          <>
            <p className="text-display text-4xl font-bold tnum text-foreground">
              {match.home_series_wins ?? 0}
              <span className="mx-2 text-muted">–</span>
              {match.away_series_wins ?? 0}
            </p>
            <p className="mt-1 text-xs text-muted">
              BO{match.best_of}
              {match.completed_at
                ? ` · ${new Date(match.completed_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
                : ""}
            </p>
          </>
        )}
      </div>
      <TeamSide
        name={awayName}
        seasonTeamId={match.away_season_team_id}
        indexes={indexes}
        won={!!awayWon}
      />
    </div>
  );
}

function TeamSide({
  name,
  seasonTeamId,
  indexes,
  won,
}: {
  name: string;
  seasonTeamId: string | null;
  indexes: SnapshotIndexes;
  won: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-2 text-center sm:w-44">
      <TeamLogo
        name={name}
        abbreviation={teamAbbrevForSeasonTeam(seasonTeamId, indexes)}
        logoUrl={teamLogoForSeasonTeam(seasonTeamId, indexes)}
        color={teamColorForSeasonTeam(seasonTeamId, indexes)}
        size="lg"
        className="h-14 w-14"
      />
      <span
        className={`truncate text-sm font-semibold ${won ? "text-foreground" : "text-secondary"}`}
      >
        {name}
      </span>
    </div>
  );
}

/** Compact group standings preview (top 5). */
export function StandingsPreview({
  group,
  standings,
  indexes,
}: {
  group: "A" | "B";
  standings: StandingRow[];
  indexes: SnapshotIndexes;
}) {
  const rows = standings.filter((s) => s.groupCode === group).slice(0, 5);
  if (rows.length === 0) return null;
  return (
    <div className="surface-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <h3 className="text-card-title text-foreground">Group {group}</h3>
        <Link
          to="/standings"
          className="text-xs font-medium text-muted hover:text-primary"
        >
          All
        </Link>
      </div>
      <ol className="divide-y divide-border/50">
        {rows.map((s, i) => {
          const name = teamNameForSeasonTeam(s.seasonTeamId, indexes);
          return (
            <li
              key={s.seasonTeamId}
              className="flex items-center gap-2.5 px-3 py-2"
            >
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-bold tnum ${i < 4 ? "bg-primary/15 text-primary" : "bg-card-2 text-muted"}`}
              >
                {i + 1}
              </span>
              <TeamLogo
                name={name}
                abbreviation={teamAbbrevForSeasonTeam(s.seasonTeamId, indexes)}
                logoUrl={teamLogoForSeasonTeam(s.seasonTeamId, indexes)}
                color={teamColorForSeasonTeam(s.seasonTeamId, indexes)}
                size="sm"
                className="h-6 w-6"
              />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                {name}
              </span>
              <span className="text-xs tnum text-secondary">
                {s.seriesWins}-{s.seriesLosses}
              </span>
              <span className="text-[10px] tnum text-muted">
                {s.gameDifferential > 0 ? "+" : ""}
                {s.gameDifferential}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Compact Playoff Picture — double-elimination projected field, next matches,
 * reset notice, or resolved champion. Supplemental: a failure never blanks
 * Home. */
export function PlayoffPicture({
  seasonId,
  indexes,
}: {
  seasonId: string | null;
  indexes: SnapshotIndexes;
}) {
  const { standings, matches, matchesError } = usePlayoffs(seasonId);
  const bracket = useMemo(
    () => (standings ? resolveBracket(matches, standings) : null),
    [standings, matches],
  );

  if (matchesError && !bracket) return null;
  if (!standings || !bracket) return null;

  if (bracket.championSeasonTeamId) {
    const id = bracket.championSeasonTeamId;
    const name = teamNameForSeasonTeam(id, indexes);
    const slug = teamSlugForSeasonTeam(id, indexes);
    const deciding =
      bracket.grandFinal.gf2.match ?? bracket.grandFinal.gf1.match;
    return (
      <section className="surface-card border-gold/40 bg-gold/[0.07]">
        <div className="border-b border-gold/30 px-4 py-3">
          <h2 className="text-section-title text-foreground">
            Playoff Picture
          </h2>
        </div>
        <div className="flex items-center gap-3 px-4 py-3">
          <Trophy className="h-5 w-5 text-gold" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-micro uppercase text-gold">Champion</p>
            <Link
              to={`/teams/${slug ?? id}`}
              className="truncate text-sm font-bold text-foreground hover:text-primary"
            >
              {name}
            </Link>
            {deciding && (
              <p className="text-xs tnum text-secondary">
                {deciding.home_series_wins ?? 0}–
                {deciding.away_series_wins ?? 0}
              </p>
            )}
          </div>
        </div>
        <div className="border-t border-gold/30 px-4 py-2 text-right">
          <Link
            to="/playoffs"
            className="text-xs font-medium text-muted hover:text-primary"
          >
            View Bracket
          </Link>
        </div>
      </section>
    );
  }

  if (bracket.isOfficial) {
    if (bracket.resetRequired) {
      return (
        <section className="surface-card border-warning/30 bg-warning/10">
          <div className="border-b border-warning/30 px-4 py-3">
            <h2 className="text-section-title text-foreground">
              Playoff Picture
            </h2>
          </div>
          <div className="flex items-center gap-3 px-4 py-3">
            <Trophy className="h-5 w-5 text-warning" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-micro uppercase text-warning">
                Grand Final Reset Required
              </p>
              <p className="text-sm font-semibold text-foreground">
                Grand Final 2 will decide the champion.
              </p>
            </div>
          </div>
          <div className="border-t border-warning/30 px-4 py-2 text-right">
            <Link
              to="/playoffs"
              className="text-xs font-medium text-muted hover:text-primary"
            >
              View Bracket
            </Link>
          </div>
        </section>
      );
    }

    const upcoming = matches
      .filter(
        (m) =>
          (m.status ?? "").toLowerCase() !== "completed" &&
          (m.status ?? "").toLowerCase() !== "cancelled",
      )
      .slice(0, 3);
    if (upcoming.length === 0) return null;
    return (
      <section className="surface-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-section-title text-foreground">
            Playoff Picture
          </h2>
          <Link
            to="/playoffs"
            className="text-xs font-medium text-muted hover:text-primary"
          >
            Bracket
          </Link>
        </div>
        <ul className="divide-y divide-border/50">
          {upcoming.map((m) => (
            <li key={m.id} className="px-4 py-2.5">
              <Link
                to={`/matches/${m.id}`}
                className="block hover:text-primary"
              >
                <p className="truncate text-sm font-medium text-foreground">
                  {teamNameForSeasonTeam(m.home_season_team_id, indexes)} vs{" "}
                  {teamNameForSeasonTeam(m.away_season_team_id, indexes)}
                </p>
                <p className="text-xs text-muted">
                  {sideLabel(m.bracket_side)} · {m.round_name ?? "Playoff"} ·{" "}
                  {m.scheduled_at
                    ? new Date(m.scheduled_at).toLocaleDateString()
                    : "TBA"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const groupA = sortedGroup(standings, "A");
  const groupB = sortedGroup(standings, "B");
  if (groupA.length === 0 && groupB.length === 0) return null;

  const seedRow = (group: "A" | "B", rank: number) => {
    const list = group === "A" ? groupA : groupB;
    const s = list.find((x) => x.group_rank === rank);
    const seed = seedForGroupRank(group, rank);
    const label = seed != null ? SEED_LABELS[seed] : `${group}${rank}`;
    const name = s ? teamNameForSeasonTeam(s.season_team_id, indexes) : "TBD";
    return { label, name, id: s?.season_team_id ?? null };
  };

  const seeds = [
    seedRow("A", 1),
    seedRow("B", 1),
    seedRow("A", 2),
    seedRow("B", 2),
    seedRow("A", 3),
    seedRow("B", 3),
    seedRow("A", 4),
    seedRow("B", 4),
  ];

  return (
    <section className="surface-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-section-title text-foreground">Playoff Picture</h2>
        <StatusBadge variant="warning">Projected</StatusBadge>
      </div>
      <ul className="divide-y divide-border/50">
        {seeds.map((s) => (
          <li key={s.label} className="flex items-center gap-2 px-4 py-2">
            <span className="inline-flex h-5 w-7 shrink-0 items-center justify-center rounded bg-card-2 text-[10px] font-bold text-primary">
              {s.label}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm text-secondary">
              {s.name}
            </span>
          </li>
        ))}
      </ul>
      <div className="border-t border-border px-4 py-2 text-right">
        <Link
          to="/playoffs"
          className="text-xs font-medium text-muted hover:text-primary"
        >
          View Bracket
        </Link>
      </div>
    </section>
  );
}
