/**
 * AllStarPanel — one five-player All-Star group panel for the Awards Race tab.
 *
 * Renders the top ALL_STAR_SLOTS (5) eligible players in a group — three
 * Starters (positions 1–3) and two Reserves (positions 4–5) — each with:
 *  - Starter/Reserve designation + selection position.
 *  - Player name linked to their profile.
 *  - Team name + logo.
 *  - All-Star race score labelled out of 100 (never a raw stat).
 *  - Games and series played + three supporting statistics.
 *  - A short, data-based explanation generated from the player's real
 *    calculated strengths (never hardcoded names/numbers).
 *
 * Multiple players from the same league team may qualify; no team is
 * guaranteed a representative. Fewer than five qualifiers are shown honestly
 * with "Awaiting eligible player" slots. A tie at the fifth slot is disclosed.
 * Includes a compact "How selections work" expansion with the scoring source,
 * component weights, eligibility rules, season scope, and tie handling.
 *
 * Desktop: two balanced panels side by side (rendered by the parent grid).
 * Mobile: stacked panels with ≥16px page gutters, accessible profile links,
 * and no horizontal overflow.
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
  ALL_STAR_SLOTS,
} from "@/lib/league/awardRace";
import {
  ALL_STAR_SLOTS as CFG_SLOTS,
  ALL_STAR_STARTER_SLOTS,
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

void CFG_SLOTS; // ALL_STAR_SLOTS is re-exported from awardRace; avoid unused.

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
  const groupCode = award.groupCode ?? "?";
  // The All-Star race result carries AllStarScored candidates (with the
  // dedicated 40/30/20/10 metrics) at runtime; it flows through the shared
  // AwardRaceResult map as ActiveRaceResult, so narrow it once here.
  const starResult = result as AllStarRaceResult;
  const filled = starResult.candidates;
  const slots = Math.max(ALL_STAR_SLOTS, filled.length);
  void metricsByPlayer;

  return (
    <section
      aria-labelledby={`allstar-${award.id}-title`}
      className="surface-card flex flex-col overflow-hidden p-4 sm:p-5"
    >
      <header className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1.5 flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide"
              style={
                {
                  backgroundColor: "hsl(var(--gold) / 0.15)",
                  color: "hsl(var(--gold))",
                } as React.CSSProperties
              }
            >
              <Star className="h-3 w-3" aria-hidden="true" /> Group {groupCode}
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
              <span
                className="h-1.5 w-1.5 rounded-full bg-primary"
                aria-hidden="true"
              />
              Live projections
            </span>
          </div>
          <h3
            id={`allstar-${award.id}-title`}
            className="text-display text-base font-bold leading-tight text-foreground sm:text-lg"
          >
            {award.name}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Top {ALL_STAR_SLOTS} eligible players · {filled.length} qualified so
            far
          </p>
          <p className="mt-1.5 text-[11px] font-medium text-foreground/80">
            Five players per group — three Starters, two Reserves.
          </p>
        </div>
      </header>

      {/* Starters (positions 1–3) */}
      <ol className="flex flex-col gap-2">
        {Array.from({ length: ALL_STAR_STARTER_SLOTS }).map((_, i) => {
          const candidate = filled[i];
          if (!candidate) {
            return <EmptySlot key={`empty-${i}`} position={i + 1} />;
          }
          return (
            <AllStarRow
              key={candidate.playerId}
              position={i + 1}
              candidate={candidate}
              indexes={indexes}
            />
          );
        })}
      </ol>

      {/* Reserves (positions 4–5) */}
      {slots > ALL_STAR_STARTER_SLOTS && (
        <>
          <p className="mt-3 mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">
            Reserves
          </p>
          <ol className="flex flex-col gap-2">
            {Array.from({
              length: Math.max(0, slots - ALL_STAR_STARTER_SLOTS),
            }).map((_, j) => {
              const i = ALL_STAR_STARTER_SLOTS + j;
              const candidate = filled[i];
              if (!candidate) {
                return <EmptySlot key={`empty-${i}`} position={i + 1} />;
              }
              return (
                <AllStarRow
                  key={candidate.playerId}
                  position={i + 1}
                  candidate={candidate}
                  indexes={indexes}
                />
              );
            })}
          </ol>
        </>
      )}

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
}: {
  position: number;
  candidate: AllStarScored;
  indexes: SnapshotIndexes;
}) {
  const m = candidate.metrics;
  const slug = playerSlug(candidate.playerId, indexes);
  const teamId = resolveTeamId(candidate.playerId, indexes);
  const teamSlug = teamSlugForSeasonTeam(teamId, indexes) ?? undefined;
  const teamName = teamNameForSeasonTeam(teamId, indexes);
  const name = indexes.playersById.get(candidate.playerId)?.display_name ?? "—";
  const isStarter = candidate.selectionRole === "starter";
  const explanation = buildAllStarExplanation(candidate);

  return (
    <li className="flex flex-col gap-1.5 rounded-md border border-border/60 bg-card-2/40 p-2.5 transition-colors hover:border-primary/30">
      <div className="flex items-center gap-2.5">
        <span
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-xs font-bold tnum"
          style={
            {
              backgroundColor: "hsl(var(--gold) / 0.18)",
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
            All-Star score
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
        <span
          className={cn(
            "inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide",
            isStarter
              ? "bg-primary/15 text-primary"
              : "bg-card-2 text-muted",
          )}
        >
          {isStarter ? "Starter" : "Reserve"}
        </span>
      </div>
      <p className="text-[11px] leading-relaxed text-muted">{explanation}</p>
      <p className="text-[10px] text-muted">
        {candidate.games} games · {candidate.series} series sampled
      </p>
    </li>
  );
}

/* ── explanation generation (from real calculated strengths) ── */

/**
 * Build a short, data-based explanation from the player's actual top
 * components and raw statistics. Never hardcodes names or numbers.
 */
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
            Scoring source
          </p>
          <p className="mb-2">
            All-Star race score uses a DEDICATED 40/30/20/10 model — not the MVP
            model. Scores are computed against the full eligible league-wide
            population, then the top {ALL_STAR_SLOTS} in this group are
            selected: positions 1–3 are Starters, positions 4–5 are Reserves.
            Multiple players from the same league team may qualify; no team is
            guaranteed a representative.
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
              team win-rate influence is capped at {ALL_STAR_TEAM_WIN_CAP} points
              so a strong team record does not elevate every teammate and an
              excellent player on a losing team remains competitive.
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
            Eligibility &amp; scope
          </p>
          <p className="mb-2">
            Eligibility requires ≥{award.minGames} games across ≥
            {award.minSeries} distinct series. Only published, completed
            regular-season games count; playoffs, exhibitions, drafts, and
            spectators are excluded. Approved manual and corrected statistics are
            included. Historical team attribution follows each stat
            row&rsquo;s season team; group membership follows the selected
            season&rsquo;s authoritative roster — a player occupies exactly one
            group. Missing optional data (e.g. demolitions) never disqualifies an
            otherwise eligible player and genuine zero is kept separate from
            unknown.
          </p>
          <p className="mb-1.5 font-semibold text-foreground/90">
            Tie handling
          </p>
          <p>
            Selections use full-precision scores (not rounded display values). A
            tie at the fifth slot is broken deterministically by score, then
            sample size (games), then a stable id order; an exact statistical tie
            is disclosed rather than presented as a performance advantage. If
            fewer than {ALL_STAR_SLOTS} players qualify, the remaining slots show
            &ldquo;Awaiting eligible player&rdquo; — eligibility is never lowered
            to fill the panel.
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