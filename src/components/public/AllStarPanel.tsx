/**
 * AllStarPanel — JWRLCS All-Star Class projected selections.
 *
 * Renders the single league-wide All-Star Class (up to 20 players) from one
 * ranking, grouped into three recognition tiers derived from that ordering:
 *  - First Team All-JWRLCS  (positions 1–5) — stronger visual emphasis.
 *  - Second Team All-JWRLCS (positions 6–10).
 *  - All-Star (positions 11–20) — no team designation.
 *
 * There is NO one-player-per-league-team restriction; multiple teammates may
 * appear together in either honor tier. Each selection shows:
 *  - Selection position (1–20).
 *  - Player name linked to their profile.
 *  - Team name + logo linked to the team profile.
 *  - All-Star race score labelled out of 100.
 *  - Games and series sampled + supporting statistics.
 *  - A short, data-based explanation generated from real calculated strengths.
 *
 * All selections are explicitly PROVISIONAL — the official ranking formula and
 * participation requirement are not finalized. Fewer than 20 selections are
 * shown honestly with "Awaiting eligible player" slots; eligibility is never
 * lowered to fill the panel. A tie at the cutoff is disclosed. Includes a
 * compact "How selections work" expansion with the scoring source, component
 * weights, eligibility rules, season scope, and tie handling.
 *
 * Desktop: First/Second Team side by side, All-Star class below. Mobile:
 * stacked with ≥16px gutters, accessible profile links, no horizontal overflow.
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
import {
  type ActiveRaceResult,
  formatRaceScore,
} from "@/lib/league/awardRace";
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
  const { award } = result;
  const starResult = result as AllStarRaceResult;
  const filled = starResult.candidates;
  void metricsByPlayer;

  const firstTeam = filled.filter((c) => c.tier === "first");
  const secondTeam = filled.filter((c) => c.tier === "second");
  const classOnly = filled.filter((c) => c.tier === "class");

  return (
    <section
      aria-labelledby="allstar-class-title"
      className="surface-card flex flex-col overflow-hidden p-4 sm:p-5"
    >
      <header className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1.5 flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide"
              style={
                {
                  backgroundColor: "hsl(var(--gold) / 0.22)",
                  color: "hsl(var(--gold))",
                } as React.CSSProperties
              }
            >
              <Star className="h-3 w-3" aria-hidden="true" /> Projected
              selections
            </span>
          </div>
          <h3
            id="allstar-class-title"
            className="text-display text-base font-bold leading-tight text-foreground sm:text-lg"
          >
            {award.name}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Up to {ALL_STAR_CLASS_SIZE} league-wide projected All-Stars from one
            ranking · {filled.length} selected so far
          </p>
          <p className="mt-1.5 text-[11px] font-medium text-foreground/80">
            Positions 1–5 are also First Team All-JWRLCS; 6–10 are also Second
            Team All-JWRLCS; 11–20 are All-Stars without a team designation.
            These are projected selections under the current provisional model —
            the official ranking formula and participation requirement are not
            finalized.
          </p>
        </div>
      </header>

      {/* First Team — stronger emphasis */}
      <TierBlock
        title="First Team All-JWRLCS"
        subtitle={`Positions 1–${ALL_STAR_FIRST_TEAM_SIZE} · also All-Stars`}
        candidates={firstTeam}
        indexes={indexes}
        emphasis
        startSlot={1}
      />

      {/* Second Team */}
      <TierBlock
        title="Second Team All-JWRLCS"
        subtitle={`Positions 6–${ALL_STAR_FIRST_TEAM_SIZE + ALL_STAR_SECOND_TEAM_SIZE} · also All-Stars`}
        candidates={secondTeam}
        indexes={indexes}
        emphasis={false}
        startSlot={ALL_STAR_FIRST_TEAM_SIZE + 1}
      />

      {/* All-Star class (11–20) */}
      <TierBlock
        title="All-Star Class"
        subtitle={`Positions ${ALL_STAR_FIRST_TEAM_SIZE + ALL_STAR_SECOND_TEAM_SIZE + 1}–${ALL_STAR_CLASS_SIZE}`}
        candidates={classOnly}
        indexes={indexes}
        emphasis={false}
        startSlot={ALL_STAR_FIRST_TEAM_SIZE + ALL_STAR_SECOND_TEAM_SIZE + 1}
        compact
      />

      {result.missingData && (
        <p className="mt-2.5 text-[11px] leading-relaxed text-foreground/80">
          {result.missingData}
        </p>
      )}

      <div className="mt-auto pt-3">
        <AllStarHowItWorks award={award} />
      </div>
    </section>
  );
}

/* ── tier block ── */

function TierBlock({
  title,
  subtitle,
  candidates,
  indexes,
  emphasis,
  startSlot,
  compact = false,
}: {
  title: string;
  subtitle: string;
  candidates: AllStarScored[];
  indexes: SnapshotIndexes;
  emphasis: boolean;
  startSlot: number;
  compact?: boolean;
}) {
  const tierSize = candidates.length;
  return (
    <div className={cn("mb-3", emphasis && "rounded-lg ring-1 ring-[hsl(var(--gold)/0.35)] p-2.5 bg-card-2/30")}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h4
          className={cn(
            "text-display font-bold text-foreground",
            compact ? "text-xs" : "text-sm",
          )}
        >
          {title}
        </h4>
        <span className="text-[10px] uppercase tracking-wide text-muted">
          {subtitle}
        </span>
      </div>
      <ol className="flex flex-col gap-2">
        {Array.from({ length: tierSize }).map((_, i) => {
          const candidate = candidates[i];
          if (!candidate) {
            return <EmptySlot key={`empty-${startSlot + i}`} position={startSlot + i} />;
          }
          return (
            <AllStarRow
              key={candidate.playerId}
              position={candidate.rank}
              candidate={candidate}
              indexes={indexes}
              emphasis={emphasis}
              compact={compact}
            />
          );
        })}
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
  compact,
}: {
  position: number;
  candidate: AllStarScored;
  indexes: SnapshotIndexes;
  emphasis: boolean;
  compact: boolean;
}) {
  const m = candidate.metrics;
  const slug = playerSlug(candidate.playerId, indexes);
  const teamId = resolveTeamId(candidate.playerId, indexes);
  const teamSlug = teamSlugForSeasonTeam(teamId, indexes) ?? undefined;
  const teamName = teamNameForSeasonTeam(teamId, indexes);
  const name = indexes.playersById.get(candidate.playerId)?.display_name ?? "—";
  const explanation = compact ? "" : buildAllStarExplanation(candidate);

  return (
    <li className="flex flex-col gap-1.5 rounded-md border border-border/60 bg-card-2/40 p-2.5 transition-colors hover:border-primary/30">
      <div className="flex items-center gap-2.5">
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
            Race score
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted">
        <span>
          <span className="font-semibold text-foreground/80">
            {candidate.games}
          </span>{" "}
          games
        </span>
        <span>
          <span className="font-semibold text-foreground/80">
            {fmtNum(m.rawGoalsPerGame, 1)}
          </span>{" "}
          G/g
        </span>
        <span>
          <span className="font-semibold text-foreground/80">
            {fmtNum(m.rawAssistsPerGame, 1)}
          </span>{" "}
          A/g
        </span>
        <span>
          <span className="font-semibold text-foreground/80">
            {fmtPct(m.rawTeamWinPct)}
          </span>{" "}
          team win
        </span>
        {candidate.tier !== "class" && (
          <span
            className={cn(
              "inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide",
              emphasis ? "bg-primary/15 text-primary" : "bg-card-2 text-muted",
            )}
          >
            {candidate.tier === "first" ? "First Team" : "Second Team"}
          </span>
        )}
      </div>
      {explanation && (
        <p className="text-[11px] leading-relaxed text-muted">{explanation}</p>
      )}
      <p className="text-[10px] text-muted">
        {candidate.games} games · {candidate.series} series sampled
      </p>
    </li>
  );
}

/* ── explanation generation (from real calculated strengths) ── */

function buildAllStarExplanation(candidate: AllStarScored): string {
  const m = candidate.metrics;
  const parts: string[] = [];
  const top = candidate.topContributors[0];
  if (top) {
    parts.push(`leads in ${top.label.toLowerCase()}`);
  }
  if (m.rawGoalsPerGame > 0 || m.rawAssistsPerGame > 0) {
    parts.push(
      `${fmtNum(m.rawGoalsPerGame, 1)} goals/game and ${fmtNum(
        m.rawAssistsPerGame,
        1,
      )} assists/game`,
    );
  }
  if (m.rawSavesPerGame > 0) {
    parts.push(`${fmtNum(m.rawSavesPerGame, 1)} saves/game`);
  }
  if (parts.length === 0) {
    return "Eligible by meeting the minimum games and series requirement.";
  }
  const joined = parts.join("; ");
  return joined.charAt(0).toUpperCase() + joined.slice(1) + ".";
}

/* ── "How selections work" expansion ── */

function AllStarHowItWorks({ award }: { award: ActiveAwardDef }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={`allstar-${award.id}-how`}
        className="touch-target inline-flex w-full items-center justify-between gap-1 rounded border border-border bg-card-2 px-2.5 py-1.5 text-[11px] font-medium text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="inline-flex items-center gap-1">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" /> How selections
          work
        </span>
        <ChevronDown
          className={cn("h-3 w-3 transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div
          id={`allstar-${award.id}-how`}
          className="mt-2 rounded-lg border border-border bg-card-2/60 p-3 text-[11px] leading-relaxed text-muted"
        >
          <p className="mb-1.5 font-semibold text-foreground/90">
            Recognition structure
          </p>
          <p className="mb-2">
            One league-wide ranking selects up to {ALL_STAR_CLASS_SIZE}{" "}
            projected All-Stars. Positions 1–5 are also First Team All-JWRLCS;
            6–10 are also Second Team All-JWRLCS; 11–20 are All-Stars without a
            team designation. There is no one-player-per-league-team
            restriction — multiple teammates may appear together in either
            honor tier. {ALL_STAR_CLASS_SIZE} is a hard maximum, including when
            scores are tied. These are projected selections under the current
            provisional model — the official ranking formula and participation
            requirement are not finalized.
          </p>
          <p className="mb-1.5 font-semibold text-foreground/90">
            Scoring source
          </p>
          <p className="mb-2">
            All-Star race score uses a DEDICATED 40/30/20/10 model — not the MVP
            model. Scores are computed against the full eligible league-wide
            population (both competition groups together, never separately
            normalized and concatenated). The scoring calculation is separate
            from the recognition boundaries, so a later scoring update feeds the
            same structure without a selection-system rewrite. The ranking method
            is provisional and is not the Stats page&rsquo;s ten-game requirement
            adopted as finalized All-Star policy.
          </p>
          <p className="mb-1.5 font-semibold text-foreground/90">
            Component weights (sum to 100)
          </p>
          <ul className="mb-2 ml-4 list-disc space-y-0.5">
            <li>
              {ALL_STAR_WEIGHTS.individualPerformance}% individual statistical
              performance — balanced goals, assists, saves, shooting efficiency,
              score, and goal participation, each shrunk toward league averages
              so one strong game does not dominate.
            </li>
            <li>
              {ALL_STAR_WEIGHTS.teamPerformance}% contribution to team
              performance — the player&rsquo;s own win-rate contribution; raw
              team win-rate influence is capped at {ALL_STAR_TEAM_WIN_CAP}{" "}
              points so a strong team record does not elevate every teammate and
              an excellent player on a losing team remains competitive.
            </li>
            <li>
              {ALL_STAR_WEIGHTS.consistency}% consistency — sustained useful
              performance across appearances; low variance alone does not reward
              a consistently unproductive player.
            </li>
            <li>
              {ALL_STAR_WEIGHTS.roleContext}% measurable role and opponent
              context — saves volume as a role indicator; opponent quality is
              drawn from authoritative competition data, not Power Rankings text
              or stale presentation fields.
            </li>
          </ul>
          <p className="mb-1.5 font-semibold text-foreground/90">
            Eligibility & scope
          </p>
          <p className="mb-2">
            Eligibility requires ≥{award.minGames} games across ≥
            {award.minSeries} distinct series. Only published, completed
            regular-season games count; playoffs, exhibitions, drafts, and
            spectators are excluded. Approved manual and corrected statistics
            are included. Historical team attribution follows each stat
            row&rsquo;s season team. Missing optional data (e.g. demolitions)
            never disqualifies an otherwise eligible player and genuine zero is
            kept separate from unknown.
          </p>
          <p className="mb-1.5 font-semibold text-foreground/90">
            Tie handling
          </p>
          <p>
            Selections use full-precision scores (not rounded display values). A
            tie at the {ALL_STAR_CLASS_SIZE}th slot is broken deterministically
            by score, then sample size (games), then a stable id order; an exact
            statistical tie is disclosed rather than presented as a performance
            advantage. If fewer than {ALL_STAR_CLASS_SIZE} eligible selections
            are available, the remaining slots show &ldquo;Awaiting eligible
            player&rdquo; — eligibility is never lowered to fill the panel.
          </p>
        </div>
      )}
    </div>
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
