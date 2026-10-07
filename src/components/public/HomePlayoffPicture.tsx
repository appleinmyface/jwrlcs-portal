/**
 * HomePlayoffPicture — compact Playoff Picture section for the Home sidebar.
 *
 * Double-elimination projected field, next scheduled matches, reset notice,
 * or resolved champion. Playoff data is supplemental: a failure to load it
 * never blanks the rest of Home.
 */
import { Link } from "react-router-dom";
import { Trophy } from "lucide-react";
import { usePlayoffs } from "@/lib/usePlayoffs";
import { resolveBracket, sortedGroup } from "@/lib/league/playoffSelectors";
import { SEED_LABELS, seedForGroupRank } from "@/lib/supabase/playoffTypes";
import {
  teamNameForSeasonTeam,
  teamSlugForSeasonTeam,
} from "@/lib/league/publicStats";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { useMemo } from "react";

export interface HomePlayoffPictureProps {
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
}

export function HomePlayoffPicture({
  snapshot,
  indexes,
}: HomePlayoffPictureProps) {
  const seasonId = snapshot?.selectedSeasonId ?? null;
  const { standings, matches, matchesError } = usePlayoffs(seasonId);
  const bracket = useMemo(
    () => (standings ? resolveBracket(matches, standings) : null),
    [standings, matches],
  );

  // A playoff-data failure must not blank Home — render nothing.
  if (matchesError && !bracket) return null;
  if (!standings || !bracket) return null;

  // Completed playoffs → champion.
  if (bracket.championSeasonTeamId) {
    const id = bracket.championSeasonTeamId;
    const name = teamNameForSeasonTeam(id, indexes);
    const slug = teamSlugForSeasonTeam(id, indexes);
    const deciding =
      bracket.grandFinal.gf2.match ?? bracket.grandFinal.gf1.match;
    return (
      <section className="rounded-lg border border-gold/40 bg-gold/[0.07] card-edge">
        <div className="border-b border-gold/30 px-4 py-3">
          <h2 className="text-display text-sm font-bold text-foreground">
            Playoff Picture
          </h2>
        </div>
        <div className="flex items-center gap-3 px-4 py-3">
          <Trophy className="h-5 w-5 text-gold" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-micro text-gold">Champion</p>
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

  // Official bracket exists → next scheduled playoff matches across all sides.
  if (bracket.isOfficial) {
    if (bracket.resetRequired) {
      return (
        <section className="rounded-lg border border-warning/30 bg-warning/10 card-edge">
          <div className="border-b border-warning/30 px-4 py-3">
            <h2 className="text-display text-sm font-bold text-foreground">
              Playoff Picture
            </h2>
          </div>
          <div className="flex items-center gap-3 px-4 py-3">
            <Trophy className="h-5 w-5 text-warning" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-micro text-warning">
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
          <h2 className="text-display text-sm font-bold text-foreground">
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

  // Projected mode → show current projected Upper Quarterfinal field.
  const groupA = sortedGroup(standings, "A");
  const groupB = sortedGroup(standings, "B");
  if (groupA.length === 0 && groupB.length === 0) return null;

  const seedRow = (group: "A" | "B", rank: number) => {
    const list = group === "A" ? groupA : groupB;
    const s = list.find((x) => x.group_rank === rank);
    const seed = seedForGroupRank(group, rank);
    const label = seed != null ? SEED_LABELS[seed] : `${group}${rank}`;
    const name = s ? teamNameForSeasonTeam(s.season_team_id, indexes) : "TBD";
    return { label, name };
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
        <h2 className="text-display text-sm font-bold text-foreground">
          Playoff Picture
        </h2>
        <span className="rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-micro text-warning">
          Projected
        </span>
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

/** Friendly label for a bracket side. */
function sideLabel(side: string | null): string {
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

export default HomePlayoffPicture;
