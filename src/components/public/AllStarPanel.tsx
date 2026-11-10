/**
 * AllStarPanel — one five-player All-Star group panel for the Awards Race tab.
 *
 * Renders the top ALL_STAR_SLOTS (5) eligible players in a group, each with:
 *  - Selection position 1–5.
 *  - Player name linked to their profile.
 *  - Team name + logo.
 *  - All-Star race score (explicitly labelled, never a raw stat).
 *  - Games and series played.
 *  - A short, data-based explanation generated from the player's real
 *    calculated strengths (never hardcoded names/numbers).
 *
 * Fewer than five qualifiers are shown honestly with "Awaiting eligible
 * player" slots. A tie at the fifth slot is disclosed. Includes a compact
 * "How selections work" expansion with the scoring source, eligibility rules,
 * season scope, and tie handling.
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
  type AwardCandidate,
  type PlayerAwardMetrics,
  type AwardMetricKey,
  formatMetricValue,
  formatRaceScore,
  getMetricValue,
  ALL_STAR_SLOTS,
} from "@/lib/league/awardRace";
import type { ActiveAwardDef } from "@/lib/league/awardRaceConfig";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";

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
  const filled = result.candidates;
  const slots = Math.max(ALL_STAR_SLOTS, filled.length);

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
            Five players per group. Maximum one player per league team.
          </p>
        </div>
      </header>

      <ol className="flex flex-col gap-2">
        {Array.from({ length: slots }).map((_, i) => {
          const candidate = filled[i];
          if (!candidate) {
            return (
              <li
                key={`empty-${i}`}
                className="flex items-center gap-2.5 rounded-md border border-dashed border-border bg-card-2/20 px-2.5 py-2.5"
              >
                <span
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-card-2 text-xs font-bold tnum text-muted"
                  aria-label={`Slot ${i + 1} awaiting eligible player`}
                >
                  {i + 1}
                </span>
                <span className="text-[11px] italic text-muted">
                  Awaiting eligible player
                </span>
              </li>
            );
          }
          return (
            <AllStarRow
              key={candidate.playerId}
              position={i + 1}
              candidate={candidate}
              metrics={metricsByPlayer.get(candidate.playerId)}
              indexes={indexes}
              award={award}
            />
          );
        })}
      </ol>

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

/* ── one All-Star row ── */

function AllStarRow({
  position,
  candidate,
  metrics,
  indexes,
  award,
}: {
  position: number;
  candidate: AwardCandidate;
  metrics: PlayerAwardMetrics | undefined;
  indexes: SnapshotIndexes;
  award: ActiveAwardDef;
}) {
  if (!metrics) return null;
  const slug = playerSlug(candidate.playerId, indexes);
  const teamId = resolveTeamId(candidate.playerId, indexes);
  const teamSlug = teamSlugForSeasonTeam(teamId, indexes) ?? undefined;
  const teamName = teamNameForSeasonTeam(teamId, indexes);
  const name = indexes.playersById.get(candidate.playerId)?.display_name ?? "—";
  const explanation = buildExplanation(candidate, metrics, award);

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
          </p>
          <p className="text-[9px] uppercase tracking-wide text-muted">
            Race score
          </p>
        </div>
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
 * contributors and raw statistics. Never hardcodes names or numbers.
 */
function buildExplanation(
  candidate: AwardCandidate,
  metrics: PlayerAwardMetrics,
  _award: ActiveAwardDef,
): string {
  const parts: string[] = [];
  const gpg = metrics.goalsPerGame;
  const apg = metrics.assistsPerGame;
  const spg = metrics.savesPerGame;
  const goalPart = metrics.shareTeamGoalsAssists;

  // Lead with the strongest weighted contributor label + its raw value.
  const top = candidate.topContributors[0];
  if (top) {
    const raw = rawForLabel(top.label, metrics);
    if (raw != null) {
      parts.push(
        `${top.label.toLowerCase()} of ${formatMetricValue(
          labelToKey(top.label),
          raw,
        )}`,
      );
    }
  }

  // Add a contextual sentence about scoring + goal participation when both
  // are meaningful and available.
  if (gpg > 0 && goalPart != null) {
    parts.push(
      `Strong scoring and goal participation: ${formatMetricValue(
        "goalsPerGame",
        gpg,
      )} goals/game and involvement in ${formatMetricValue(
        "shareTeamGoalsAssists",
        goalPart,
      )} of team goals`,
    );
  } else if (apg > 0) {
    parts.push(
      `Playmaking contribution of ${formatMetricValue(
        "assistsPerGame",
        apg,
      )} assists/game`,
    );
  }
  if (spg > 0) {
    parts.push(
      `${formatMetricValue("savesPerGame", spg)} saves/game in support`,
    );
  }

  if (parts.length === 0) {
    return "Eligible by meeting the minimum games and series requirement.";
  }
  // Capitalize the first letter of the joined explanation.
  const joined = parts.join("; ");
  return joined.charAt(0).toUpperCase() + joined.slice(1) + ".";
}

/** Map a contributor label back to its metric key for formatting. */
function labelToKey(label: string): AwardMetricKey {
  switch (label) {
    case "Goals / Game":
      return "goalsPerGame";
    case "Assists / Game":
      return "assistsPerGame";
    case "Saves / Game":
      return "savesPerGame";
    case "Shots / Game":
      return "shotsPerGame";
    case "Score / Game":
      return "scorePerGame";
    case "Shooting %":
      return "shootingPct";
    case "Share of Team Goals + Assists":
      return "shareTeamGoalsAssists";
    case "Share of Team Assists":
      return "shareTeamAssists";
    case "Share of Team Saves":
      return "shareTeamSaves";
    case "Team Game-Win %":
      return "teamWinPct";
    case "Team Goals Conceded / Game":
      return "teamGoalsConcededPerGame";
    case "Team Goals / Game (appearances)":
      return "teamGoalsPerGame";
    default:
      return "goalsPerGame";
  }
}

/** Raw metric value for a contributor label. */
function rawForLabel(
  label: string,
  metrics: PlayerAwardMetrics,
): number | null {
  return getMetricValue(metrics, labelToKey(label));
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
            All-Star race score reuses the Regular Season MVP performance model
            — the same weighted, tie-aware percentile components and the same
            eligibility gates. Scores are computed against the full eligible
            league population, then the top {ALL_STAR_SLOTS} in this group are
            selected.
          </p>
          <p className="mb-1.5 font-semibold text-foreground/90">
            Eligibility &amp; scope
          </p>
          <p className="mb-2">
            Eligibility requires ≥{award.minGames} games across ≥
            {award.minSeries} distinct series, with complete inputs for every
            weighted metric (shooting-% awards require ≥20 recorded shots). Only
            published, completed regular-season games count; playoffs,
            exhibitions, drafts, and spectators are excluded. Approved manual
            and corrected statistics are included. Historical team attribution
            follows each stat row&rsquo;s season team; group membership and the
            one-per-league-team representation limit follow the selected
            season&rsquo;s authoritative roster. Search, team filters, and week
            filters do not change these selections.
          </p>
          <p className="mb-1.5 font-semibold text-foreground/90">
            Representation rule
          </p>
          <p className="mb-2">
            Five players per group, with a maximum of one player from each
            league team. The full ranked group list is walked in score order and
            a player is selected only when their league team is not already
            represented; this continues until five distinct league teams are
            represented or eligible candidates are exhausted. Eligibility is
            never lowered and the representation limit is never violated to fill
            a slot.
          </p>
          <p className="mb-1.5 font-semibold text-foreground/90">
            Tie handling
          </p>
          <p>
            Selections use full-precision scores (not rounded display values). A
            tie at the fifth slot is broken deterministically by score, then
            sample size (games), then a stable id order; an exact statistical
            tie is disclosed rather than presented as a performance advantage.
            If fewer than {ALL_STAR_SLOTS} players qualify, the remaining slots
            show &ldquo;Awaiting eligible player&rdquo; — eligibility is never
            lowered to fill the panel.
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
