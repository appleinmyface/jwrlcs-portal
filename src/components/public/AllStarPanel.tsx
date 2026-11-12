/**
 * AllStarPanel — JWRLCS All-Star Class projected selections.
 *
 * Renders the single league-wide All-Star Class (up to 20 players) from one
 * ranking, grouped into three recognition tiers derived from that ordering:
 *  - First Team All-JWRLCS  (positions 1–5) — stronger visual emphasis.
 *  - Second Team All-JWRLCS (positions 6–10).
 *  - All-Star (positions 11–20) — no team designation.
 *
 * Layout (per the presentation spec):
 *  - Full-width section (never compressed into a half-width column).
 *  - Desktop: First Team (left) + Second Team (right) side by side, equal
 *    width; All-Star class 11–20 underneath in a two-column grid.
 *  - Mobile: everything stacks into one column with ≥16px gutters.
 *
 * There is NO one-player-per-league-team restriction; multiple teammates may
 * appear together in either honor tier. Each selection shows position, team
 * logo, player name + profile link, team name + profile link, right-aligned
 * race score, and a compact supporting line. All selections are explicitly
 * PROVISIONAL. Fewer than 20 selections show "Awaiting eligible player"
 * slots; eligibility is never lowered to fill the panel.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Star, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  teamNameForSeasonTeam,
  teamSlugForSeasonTeam,
  playerSlug,
} from "@/lib/league/publicStats";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { type ActiveRaceResult, formatRaceScore } from "@/lib/league/awardRace";
import {
  ALL_STAR_CLASS_SIZE,
  ALL_STAR_FIRST_TEAM_SIZE,
  ALL_STAR_SECOND_TEAM_SIZE,
  ALL_STAR_WEIGHTS,
  ALL_STAR_TEAM_WIN_CAP,
} from "@/lib/league/awardRaceConfig";
import type { ActiveAwardDef } from "@/lib/league/awardRaceConfig";
import type {
  AllStarScored,
  AllStarRaceResult,
} from "@/lib/league/allStarRaceScoring";
import type { PlayerAwardMetrics } from "@/lib/league/awardRace";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";
import { fmtNum, fmtPct } from "@/lib/league/publicStatsHelpers";

export interface AllStarPanelProps {
  result: ActiveRaceResult;
  metricsByPlayer: Map<string, PlayerAwardMetrics>;
  indexes: SnapshotIndexes;
}

export function AllStarPanel({
  result,
  metricsByPlayer,
  indexes,
}: AllStarPanelProps) {
  void metricsByPlayer;
  const { award } = result;
  const starResult = result as AllStarRaceResult;
  const filled = starResult.candidates;

  const firstTeam = filled.filter((c) => c.tier === "first");
  const secondTeam = filled.filter((c) => c.tier === "second");
  const classOnly = filled.filter((c) => c.tier === "class");

  return (
    <section
      aria-labelledby="allstar-class-title"
      className="flex flex-col gap-4"
    >
      {/* Section header — full width */}
      <header className="flex items-start gap-3">
        <span
          className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md"
          style={
            {
              backgroundColor: "hsl(var(--gold) / 0.15)",
              color: "hsl(var(--gold))",
            } as React.CSSProperties
          }
        >
          <Star className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2
            id="allstar-class-title"
            className="text-display text-lg font-bold leading-tight text-foreground sm:text-xl"
          >
            JWRLCS All-Star Class
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            {filled.length} projected selection{filled.length === 1 ? "" : "s"}{" "}
            · up to {ALL_STAR_CLASS_SIZE} league-wide All-Stars from one
            ranking. Positions 1–5 are also First Team All-JWRLCS; 6–10 are also
            Second Team All-JWRLCS; 11–20 are All-Stars without a team
            designation. Multiple teammates may appear together — there is no
            one-player-per-league-team restriction.
          </p>
          <p className="mt-1.5 text-[11px] font-medium text-foreground/80">
            Projected selections under the current provisional model — the
            official ranking formula and participation requirement are not
            finalized.
          </p>
        </div>
      </header>

      {/* First Team + Second Team — side by side on desktop, equal width */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TierPanel
          title="First Team All-JWRLCS"
          subtitle={`Positions 1–${ALL_STAR_FIRST_TEAM_SIZE} · also All-Stars`}
          candidates={firstTeam}
          capacity={ALL_STAR_FIRST_TEAM_SIZE}
          indexes={indexes}
          startSlot={1}
          emphasis
        />
        <TierPanel
          title="Second Team All-JWRLCS"
          subtitle={`Positions ${ALL_STAR_FIRST_TEAM_SIZE + 1}–${
            ALL_STAR_FIRST_TEAM_SIZE + ALL_STAR_SECOND_TEAM_SIZE
          } · also All-Stars`}
          candidates={secondTeam}
          capacity={ALL_STAR_SECOND_TEAM_SIZE}
          indexes={indexes}
          startSlot={ALL_STAR_FIRST_TEAM_SIZE + 1}
          emphasis={false}
        />
      </div>

      {/* All-Star class 11–20 — full width, two-column grid of rows */}
      <TierPanel
        title="JWRLCS All-Stars"
        subtitle={`Positions ${
          ALL_STAR_FIRST_TEAM_SIZE + ALL_STAR_SECOND_TEAM_SIZE + 1
        }–${ALL_STAR_CLASS_SIZE}`}
        candidates={classOnly}
        capacity={
          ALL_STAR_CLASS_SIZE -
          ALL_STAR_FIRST_TEAM_SIZE -
          ALL_STAR_SECOND_TEAM_SIZE
        }
        indexes={indexes}
        startSlot={ALL_STAR_FIRST_TEAM_SIZE + ALL_STAR_SECOND_TEAM_SIZE + 1}
        emphasis={false}
        twoColumnRows
      />

      {result.missingData && (
        <p className="text-[11px] leading-relaxed text-foreground/80">
          {result.missingData}
        </p>
      )}

      {/* All-Star Game note — full width */}
      <AllStarGameNote />

      {/* Scoring & eligibility disclosure — full width */}
      <AllStarHowItWorks award={award} />
    </section>
  );
}

/* ── tier panel (a titled group of rows) ── */

function TierPanel({
  title,
  subtitle,
  candidates,
  capacity,
  indexes,
  startSlot,
  emphasis,
  twoColumnRows = false,
}: {
  title: string;
  subtitle: string;
  candidates: AllStarScored[];
  capacity: number;
  indexes: SnapshotIndexes;
  startSlot: number;
  emphasis: boolean;
  twoColumnRows?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card-2/30 p-3 sm:p-4",
        emphasis && "ring-1 ring-[hsl(var(--gold)/0.35)]",
      )}
    >
      <div className="mb-2.5 flex items-baseline justify-between gap-2">
        <h3 className="text-display text-sm font-bold text-foreground sm:text-base">
          {title}
        </h3>
        <span className="text-[10px] uppercase tracking-wide text-muted">
          {subtitle}
        </span>
      </div>
      <ol
        className={cn(
          "flex flex-col gap-2",
          twoColumnRows && "sm:grid sm:grid-cols-2 sm:gap-x-4",
        )}
      >
        {Array.from({ length: Math.max(capacity, candidates.length) }).map(
          (_, i) => {
            const candidate = candidates[i];
            if (!candidate) {
              return (
                <EmptySlot
                  key={`empty-${startSlot + i}`}
                  position={startSlot + i}
                />
              );
            }
            return (
              <AllStarRow
                key={candidate.playerId}
                position={candidate.rank}
                candidate={candidate}
                indexes={indexes}
                emphasis={emphasis}
              />
            );
          },
        )}
      </ol>
    </div>
  );
}

/* ── empty slot ── */

function EmptySlot({ position }: { position: number }) {
  return (
    <li className="flex items-center gap-2.5 rounded-md border border-dashed border-border bg-card-2/20 px-2.5 py-2.5">
      <span
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-card-2 text-xs font-bold tnum text-muted"
        aria-label={`Slot ${position} awaiting eligible player`}
      >
        {position}
      </span>
      <span className="text-[11px] italic text-muted">
        Awaiting eligible player
      </span>
    </li>
  );
}

/* ── one All-Star row ── */

function AllStarRow({
  position,
  candidate,
  indexes,
  emphasis,
}: {
  position: number;
  candidate: AllStarScored;
  indexes: SnapshotIndexes;
  emphasis: boolean;
}) {
  const m = candidate.metrics;
  const slug = playerSlug(candidate.playerId, indexes);
  const teamId = resolveTeamId(candidate.playerId, indexes);
  const teamSlug = teamSlugForSeasonTeam(teamId, indexes) ?? undefined;
  const teamName = teamNameForSeasonTeam(teamId, indexes);
  const name = indexes.playersById.get(candidate.playerId)?.display_name ?? "—";

  return (
    <li className="flex items-center gap-2.5 rounded-md border border-border/60 bg-card-2/40 px-2.5 py-2 transition-colors hover:border-primary/30">
      <span
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-xs font-bold tnum"
        style={
          {
            backgroundColor: emphasis
              ? "hsl(var(--gold) / 0.25)"
              : "hsl(var(--gold) / 0.15)",
            color: "hsl(var(--gold))",
          } as React.CSSProperties
        }
        aria-label={`Selection ${position}`}
      >
        {position}
      </span>
      {teamId && (
        <Link
          to={teamSlug ? `/teams/${teamSlug}` : "#"}
          aria-hidden="true"
          className="shrink-0"
        >
          <TeamLogoMark
            seasonTeamId={teamId}
            indexes={indexes}
            className="h-5 w-5"
          />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <Link
          to={`/players/${slug ?? candidate.playerId}`}
          className="block truncate text-sm font-semibold text-foreground hover:text-primary"
        >
          {name}
        </Link>
        <Link
          to={teamSlug ? `/teams/${teamSlug}` : "#"}
          className="block truncate text-[11px] text-muted hover:text-foreground"
        >
          {teamName}
        </Link>
      </div>
      <div className="shrink-0 text-right">
        <p
          className="text-display text-sm font-bold tnum"
          style={{ color: "hsl(var(--gold))" } as React.CSSProperties}
        >
          {formatRaceScore(candidate.raceScore)}
          <span className="text-[9px] font-normal text-muted"> /100</span>
        </p>
        <p className="text-[9px] uppercase tracking-wide text-muted">
          {candidate.games}g · {candidate.series}s
        </p>
      </div>
    </li>
  );
}

/* ── All-Star Game separation note ── */

function AllStarGameNote() {
  return (
    <p className="rounded-lg border border-border bg-card-2/30 px-3 py-2 text-[11px] leading-relaxed text-muted">
      The All-Star Game is a separate event from these honors. Its rosters are
      chosen through a captain-led draft: the highest-ranked selected All-Star
      from Group A becomes one captain and the highest-ranked selected All-Star
      from Group B becomes the other. Captains are automatically placed on their
      own teams and alternate picks from the remaining eligible All-Star pool;
      players may be drafted regardless of regular-season group. First and
      Second Team honors do not grant an automatic All-Star Game roster
      position. The interactive draft, roster size, and first-pick procedure
      remain separate work.
    </p>
  );
}

/* ── "How selections work" expansion ── */

function AllStarHowItWorks({ award }: { award: ActiveAwardDef }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="group rounded-lg border border-border bg-card-2/40 p-3"
      open={open}
    >
      <summary
        onClick={(e) => {
          e.preventDefault();
          setOpen((v) => !v);
        }}
        className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-foreground/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck
            className="h-3.5 w-3.5 text-primary"
            aria-hidden="true"
          />{" "}
          Scoring & eligibility
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 transition-transform",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </summary>
      {open && (
        <div className="mt-2 space-y-2.5 text-[11px] leading-relaxed text-muted">
          <div>
            <p className="mb-1 font-semibold text-foreground/90">
              Recognition structure
            </p>
            <p>
              One league-wide ranking selects up to {ALL_STAR_CLASS_SIZE}{" "}
              projected All-Stars. Positions 1–5 are also First Team All-JWRLCS;
              6–10 are also Second Team All-JWRLCS; 11–20 are All-Stars without
              a team designation. There is no one-player-per-league-team
              restriction — multiple teammates may appear together in either
              honor tier. {ALL_STAR_CLASS_SIZE} is a hard maximum, including
              when scores are tied. These are projected selections under the
              current provisional model — the official ranking formula and
              participation requirement are not finalized.
            </p>
          </div>
          <div>
            <p className="mb-1 font-semibold text-foreground/90">
              Scoring source
            </p>
            <p>
              All-Star race score uses a DEDICATED 40/30/20/10 model — not the
              MVP model. Scores are computed against the full eligible
              league-wide population (both competition groups together, never
              separately normalized and concatenated). The scoring calculation
              is separate from the recognition boundaries, so a later scoring
              update feeds the same structure without a selection-system
              rewrite. The ranking method is provisional and is not the Stats
              page&rsquo;s ten-game requirement adopted as finalized All-Star
              policy.
            </p>
          </div>
          <div>
            <p className="mb-1 font-semibold text-foreground/90">
              Component weights (sum to 100)
            </p>
            <ul className="ml-4 list-disc space-y-0.5">
              <li>
                {ALL_STAR_WEIGHTS.individualPerformance}% individual statistical
                performance — balanced goals, assists, saves, shooting
                efficiency, score, and goal participation, each shrunk toward
                league averages so one strong game does not dominate.
              </li>
              <li>
                {ALL_STAR_WEIGHTS.teamPerformance}% contribution to team
                performance — the player&rsquo;s own win-rate contribution; raw
                team win-rate influence is capped at {ALL_STAR_TEAM_WIN_CAP}{" "}
                points so a strong team record does not elevate every teammate
                and an excellent player on a losing team remains competitive.
              </li>
              <li>
                {ALL_STAR_WEIGHTS.consistency}% consistency — sustained useful
                performance across appearances; low variance alone does not
                reward a consistently unproductive player.
              </li>
              <li>
                {ALL_STAR_WEIGHTS.roleContext}% measurable role and opponent
                context — saves volume as a role indicator; opponent quality is
                drawn from authoritative competition data, not Power Rankings
                text or stale presentation fields.
              </li>
            </ul>
          </div>
          <div>
            <p className="mb-1 font-semibold text-foreground/90">
              Eligibility & scope
            </p>
            <p>
              Eligibility requires ≥{award.minGames} games across ≥
              {award.minSeries} distinct series. Only published, completed
              regular-season games count; playoffs, exhibitions, drafts, and
              spectators are excluded. Approved manual and corrected statistics
              are included. Historical team attribution follows each stat
              row&rsquo;s season team. Missing optional data (e.g. demolitions)
              never disqualifies an otherwise eligible player and genuine zero
              is kept separate from unknown.
            </p>
          </div>
          <div>
            <p className="mb-1 font-semibold text-foreground/90">
              Tie handling
            </p>
            <p>
              Selections use full-precision scores (not rounded display values).
              A tie at the {ALL_STAR_CLASS_SIZE}th slot is broken
              deterministically by score, then sample size (games), then a
              stable id order; an exact statistical tie is disclosed rather than
              presented as a performance advantage. If fewer than{" "}
              {ALL_STAR_CLASS_SIZE} eligible selections are available, the
              remaining slots show &ldquo;Awaiting eligible player&rdquo; —
              eligibility is never lowered to fill the panel.
            </p>
          </div>
        </div>
      )}
    </details>
  );
}

/* ── identity helper (local, mirrors AwardRaceCard) ── */

function resolveTeamId(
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
