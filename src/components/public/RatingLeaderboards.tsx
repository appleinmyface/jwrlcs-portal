/**
 * RatingLeaderboards — the top-five rating cards for the Statistics page.
 *
 * Players view: three cards (Offensive / Defensive / Playmaker Rating /100).
 * Teams view: two cards (Offensive / Defensive Rating /100).
 *
 * Consumes the shared player-rating and team-rating engines via the batch
 * adapters in `ratingLeaderboards.ts` — one league-wide calculation per
 * snapshot/scope, projected from the FULL ranked output (not the award cards'
 * five-candidate slice). Ratings match profiles and the corresponding award
 * calculations whenever season and data scope match.
 *
 * Each entry shows: rank, player/team name with a working profile link, team
 * identity where relevant, rating to one decimal with /100, and games sampled.
 * Lengthy eligibility/calculation explanations live in accessible disclosures
 * that read effective weights + demolition mode from the shared results (no
 * duplicated copies). Developing/unavailable states surface the shared
 * engine's reason. Valid zero ratings are preserved; unavailable ratings are
 * never zeroed.
 *
 * Three columns for player cards, two for team cards where space permits;
 * stacked on smaller screens. Uses semantic design tokens only. Full precision
 * is kept in the calculation; rounding happens here for display.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { Info, Target, Shield, Zap, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtNum } from "@/lib/league/publicStatsHelpers";
import {
  teamNameForSeasonTeam,
  teamSlugForSeasonTeam,
  playerDisplayName,
  playerSlug,
} from "@/lib/league/publicStats";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import {
  PLAYER_RATING_CATEGORIES,
  type PlayerRatingCategory,
} from "@/lib/league/playerRating";
import {
  METRIC_LABELS,
  RATING_KIND_LABELS,
  WEIGHTS_BY_KIND,
  TEAM_RATING_MIN_GAMES,
  TEAM_RATING_MIN_SERIES,
  TEAM_RATING_MIN_MEASURED_GAMES,
  TEAM_RATING_MIN_COVERAGE_PCT,
} from "@/lib/league/teamRatingConfig";
import {
  buildPlayerRatingLeaderboards,
  buildTeamRatingLeaderboards,
  type PlayerRatingLeaderEntry,
  type TeamRatingLeaderEntry,
  type RatingLeaderResult,
  type RatingDevelopingSummary,
} from "@/lib/league/ratingLeaderboards";
import type { PublicSnapshot } from "@/lib/supabase/publicSnapshotTypes";

type Entity = "players" | "teams";

function fmtRating(r: number | null): string {
  if (r == null || !Number.isFinite(r)) return "—";
  return fmtNum(r, 1);
}

function playerCategoryIcon(category: PlayerRatingCategory) {
  switch (category) {
    case "offensive":
      return Target;
    case "defensive":
      return Shield;
    case "playmaker":
      return Zap;
  }
}

function teamKindIcon(kind: "offensive" | "defensive") {
  return kind === "offensive" ? Target : Shield;
}

/* ── player card ─────────────────────────────────────────────────────────── */

function PlayerRatingCard({
  category,
  result,
  indexes,
}: {
  category: (typeof PLAYER_RATING_CATEGORIES)[number];
  result: RatingLeaderResult<PlayerRatingLeaderEntry> & RatingDevelopingSummary;
  indexes: SnapshotIndexes;
}) {
  const [open, setOpen] = useState(false);
  const Icon = playerCategoryIcon(category.category);
  const hasEntries = result.entries.length > 0;

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card-grad card-edge">
      <div className="flex items-center gap-2 border-b border-border/60 px-4 py-3">
        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
        <h4 className="text-display text-sm font-bold text-foreground">
          {category.title}
        </h4>
        <span className="ml-auto text-[10px] font-semibold text-muted">
          /100
        </span>
      </div>

      {hasEntries ? (
        <ol className="divide-y divide-border/50">
          {result.entries.map((e, i) => {
            const name = playerDisplayName(e.playerId, indexes);
            const slug = playerSlug(e.playerId, indexes);
            const teamId = indexes.playersById.get(e.playerId)
              ? currentTeamForPlayer(e.playerId, indexes)
              : null;
            const teamSlug =
              teamSlugForSeasonTeam(teamId, indexes) ?? undefined;
            return (
              <li
                key={e.playerId}
                className="flex items-center gap-2.5 px-4 py-2.5 hover:bg-muted/20"
              >
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-card-2 text-display text-xs font-black tnum text-foreground">
                  {i + 1}
                </span>
                {teamId && (
                  <Link to={`/teams/${teamSlug ?? ""}`}>
                    <TeamLogoMark
                      seasonTeamId={teamId}
                      indexes={indexes}
                      className="h-5 w-5"
                    />
                  </Link>
                )}
                <Link
                  to={`/players/${slug ?? e.playerId}`}
                  className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground hover:text-primary"
                >
                  {name}
                </Link>
                <span className="shrink-0 text-display text-sm font-black tnum text-primary">
                  {fmtRating(e.rating)}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="px-4 py-5 text-center">
          <p className="text-sm font-medium text-foreground">
            No qualified leaders yet
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {result.reason ?? "Ratings develop once enough players qualify."}
          </p>
        </div>
      )}

      {result.tiedBeyondCutoff && (
        <p className="px-4 py-1.5 text-[11px] text-muted">
          Additional entries tie the fifth rating.
        </p>
      )}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 border-t border-border/50 px-4 py-2 text-[11px] font-semibold text-foreground/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
        aria-controls={`stats-rating-${category.category}-scoring`}
      >
        <span className="inline-flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          How this rating is calculated
        </span>
        <span className="text-[10px] font-medium text-muted">
          {open ? "Hide" : "Show"}
        </span>
      </button>
      {open && (
        <div
          id={`stats-rating-${category.category}-scoring`}
          className="space-y-1.5 px-4 pb-3 text-[11px] leading-relaxed text-muted"
        >
          <p>{category.description}</p>
          <p>
            A relative statistical rating from published, completed
            regular-season games only. Each game is counted once. Ratings
            compare qualified players across the selected season — they are not
            opponent-adjusted ratings or percentages of games won. The
            team-relative Star Player score is a separate calculation and does
            not supply this rating.
          </p>
          <p>
            The rating is a weighted sum of tie-aware percentiles within the
            league-wide qualified population. Lower-is-better metrics invert the
            percentile; identical values are neutral at 50. A higher score is
            better.
          </p>
          <p className="font-semibold text-foreground/90">
            Eligibility &amp; scope
          </p>
          <p>
            Eligibility requires ≥10 games across ≥3 distinct series, plus each
            category&apos;s shot-volume, measured-data, and
            comparison-population requirements. The three ratings are evaluated
            independently. Missing data is never replaced with zero and weights
            are never redistributed. A specific week scopes the calculation
            cumulatively through that week; later-week results never influence
            earlier-week ratings.
          </p>
        </div>
      )}
    </section>
  );
}

/* ── team card ───────────────────────────────────────────────────────────── */

function TeamRatingCard({
  kind,
  result,
  indexes,
}: {
  kind: "offensive" | "defensive";
  result: RatingLeaderResult<TeamRatingLeaderEntry> & RatingDevelopingSummary;
  indexes: SnapshotIndexes;
}) {
  const [open, setOpen] = useState(false);
  const Icon = teamKindIcon(kind);
  const hasEntries = result.entries.length > 0;

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card-grad card-edge">
      <div className="flex items-center gap-2 border-b border-border/60 px-4 py-3">
        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
        <h4 className="text-display text-sm font-bold text-foreground">
          {RATING_KIND_LABELS[kind]}
        </h4>
        <span className="ml-auto text-[10px] font-semibold text-muted">
          /100
        </span>
      </div>

      {hasEntries ? (
        <ol className="divide-y divide-border/50">
          {result.entries.map((e, i) => {
            const slug =
              teamSlugForSeasonTeam(e.seasonTeamId, indexes) ?? undefined;
            const name = teamNameForSeasonTeam(e.seasonTeamId, indexes);
            return (
              <li
                key={e.seasonTeamId}
                className="flex items-center gap-2.5 px-4 py-2.5 hover:bg-muted/20"
              >
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-card-2 text-display text-xs font-black tnum text-foreground">
                  {i + 1}
                </span>
                <Link to={`/teams/${slug ?? ""}`}>
                  <TeamLogoMark
                    seasonTeamId={e.seasonTeamId}
                    indexes={indexes}
                    className="h-5 w-5"
                  />
                </Link>
                <Link
                  to={`/teams/${slug ?? ""}`}
                  className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground hover:text-primary"
                >
                  {name}
                </Link>
                <span className="shrink-0 text-display text-sm font-black tnum text-primary">
                  {fmtRating(e.rating)}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="px-4 py-5 text-center">
          <p className="text-sm font-medium text-foreground">
            No qualified leaders yet
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {result.reason ?? "Ratings develop once enough teams qualify."}
          </p>
        </div>
      )}

      {result.tiedBeyondCutoff && (
        <p className="px-4 py-1.5 text-[11px] text-muted">
          Additional entries tie the fifth rating.
        </p>
      )}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 border-t border-border/50 px-4 py-2 text-[11px] font-semibold text-foreground/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
        aria-controls={`stats-team-rating-${kind}-scoring`}
      >
        <span className="inline-flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          How this rating is calculated
        </span>
        <span className="text-[10px] font-medium text-muted">
          {open ? "Hide" : "Show"}
        </span>
      </button>
      {open && (
        <div
          id={`stats-team-rating-${kind}-scoring`}
          className="space-y-1.5 px-4 pb-3 text-[11px] leading-relaxed text-muted"
        >
          <p>
            A relative statistical team rating from published, completed
            regular-season games only. Each game is counted once. It is not
            opponent-adjusted and does not measure every aspect of team play.
          </p>
          <p>
            The rating is a weighted sum of tie-aware percentiles within the
            league-wide qualified population. Lower-is-better metrics invert the
            percentile; identical values are neutral at 50. A higher score is
            better.
          </p>
          <p className="font-semibold text-foreground/90">
            Weighted metrics (sum to 100)
          </p>
          <ul className="space-y-0.5 pl-3">
            {WEIGHTS_BY_KIND[kind].map((w) => (
              <li key={w.metric}>
                {METRIC_LABELS[w.metric]} — {w.weight}% weight ·{" "}
                {w.direction === "low" ? "lower is better" : "higher is better"}
              </li>
            ))}
          </ul>
          <p className="font-semibold text-foreground/90">
            Eligibility &amp; scope
          </p>
          <p>
            Eligibility requires ≥{TEAM_RATING_MIN_GAMES} games across ≥
            {TEAM_RATING_MIN_SERIES} distinct series, with every weighted metric
            measured in ≥{TEAM_RATING_MIN_MEASURED_GAMES} games and ≥
            {TEAM_RATING_MIN_COVERAGE_PCT}% coverage. Offensive and defensive
            availability are evaluated independently. The player ten-game rule
            is never applied to teams. A specific week scopes the calculation
            cumulatively through that week.
          </p>
          {kind === "defensive" && (
            <p>
              Saves are not weighted in the defensive formula — high save counts
              alone do not distinguish strong defense from sustained pressure.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/* ── exported section ────────────────────────────────────────────────────── */

export interface RatingLeaderboardsProps {
  entity: Entity;
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
  /** Section label, e.g. "Ratings" or "Ratings through Week 2". */
  sectionLabel: string;
}

/**
 * Compute the shared ratings once for the active snapshot/scope and render the
 * rating cards. The caller scopes the snapshot to the selected week BEFORE
 * passing it here, so the calculation is cumulative through that week.
 */
export function RatingLeaderboards({
  entity,
  snapshot,
  indexes,
  sectionLabel,
}: RatingLeaderboardsProps) {
  if (entity === "players") {
    const boards = buildPlayerRatingLeaderboards(snapshot, indexes);
    return (
      <div>
        <SectionHeading label={sectionLabel} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PLAYER_RATING_CATEGORIES.map((def) => (
            <PlayerRatingCard
              key={def.category}
              category={def}
              result={boards[def.category]}
              indexes={indexes}
            />
          ))}
        </div>
      </div>
    );
  }
  const boards = buildTeamRatingLeaderboards(snapshot, indexes);
  return (
    <div>
      <SectionHeading label={sectionLabel} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TeamRatingCard
          kind="offensive"
          result={boards.offensive}
          indexes={indexes}
        />
        <TeamRatingCard
          kind="defensive"
          result={boards.defensive}
          indexes={indexes}
        />
      </div>
    </div>
  );
}

function SectionHeading({ label }: { label: string }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <Trophy />
      <h3 className="text-display text-base font-bold text-foreground">
        {label}
      </h3>
    </div>
  );
}

// Local Trophy import to avoid an extra named import line above.

/** Resolve a player's current (active) season_team id for the team logo. */
function currentTeamForPlayer(
  playerId: string,
  indexes: SnapshotIndexes,
): string | null {
  const mems = indexes.membershipsByPlayerId.get(playerId) ?? [];
  const active = mems
    .filter((m) => (m.membership_status ?? "").toLowerCase() === "active")
    .filter((m) => m.ended_at === null)
    .sort((a, b) => (b.joined_at ?? "").localeCompare(a.joined_at ?? ""));
  return active[0]?.season_team_id ?? null;
}
