/**
 * AwardRaceSection — the "Awards Race" tab body for the Statistics page.
 *
 * Layout:
 *  1. Concise header ("Awards Race" + the statistical-candidates disclaimer).
 *  2. Featured Regular Season MVP card (full-width).
 *  3. A shared "How qualification works" disclosure above the live-race grid
 *     (one shared explanation, not repeated inside every empty card).
 *  4. A balanced two-column desktop grid of the four other live races
 *     (Offensive Engine, Defensive Player, Best Playmaker, Best Second Man).
 *  5. A clearly separated "Additional Season Awards" section: compact accordion
 *     rows for the six informational awards (no fabricated rankings).
 *
 * Recomputes from the shared public snapshot whenever it changes
 * (imports/corrections); no separate polling. Pure presentation — all scoring
 * lives in ./awardRace.ts. Uses the esports design system with restrained gold
 * accents on the featured MVP card; no custom color classes.
 */
import { useMemo } from "react";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  computeAwardRaces,
  computePlayerAwardMetrics,
  type AwardId,
  type ActiveRaceResult,
} from "@/lib/league/awardRace";
import {
  FEATURED_AWARD_ID,
  ACTIVE_AWARDS,
  INFORMATIONAL_AWARDS,
} from "@/lib/league/awardRaceConfig";
import { AwardRaceCard } from "@/components/public/AwardRaceCard";
import { SubstituteRaceCard } from "@/components/public/SubstituteRaceCard";
import { AllStarPanel } from "@/components/public/AllStarPanel";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { Info, Trophy, Star } from "lucide-react";

export interface AwardRaceSectionProps {
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
}

export function AwardRaceSection({ snapshot, indexes }: AwardRaceSectionProps) {
  const { races, metricsByPlayer } = useMemo(() => {
    const metricsByPlayer = computePlayerAwardMetrics(snapshot, indexes);
    const { byId } = computeAwardRaces(snapshot, indexes);
    return { races: byId, metricsByPlayer };
  }, [snapshot, indexes]);

  const featuredId: AwardId = FEATURED_AWARD_ID;
  const featured = races.get(featuredId);

  // The four other live races, in the configured display order. The All-Star
  // Class award renders in its own dedicated section below the MVP card.
  const otherLiveIds: AwardId[] = ACTIVE_AWARDS.filter(
    (a) => a.id !== featuredId && a.variant !== "allStarClass",
  ).map((a) => a.id);

  // All-Star Class panel (JWRLCS All-Star Class with First/Second Team tiers),
  // in configured order.
  const allStarIds: AwardId[] = ACTIVE_AWARDS.filter(
    (a) => a.variant === "allStarClass",
  ).map((a) => a.id);

  return (
    <div className="space-y-6">
      {/* Concise header */}
      <div className="flex items-start gap-3 rounded-xl border border-border bg-card-grad card-edge p-4 sm:p-5">
        <span
          className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md"
          style={
            {
              backgroundColor: "hsl(var(--gold) / 0.15)",
              color: "hsl(var(--gold))",
            } as React.CSSProperties
          }
        >
          <Trophy className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-display text-lg font-bold text-foreground sm:text-xl">
            Awards Race
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Track the regular-season contenders. Final winners are selected by
            league administrators.
          </p>
        </div>
      </div>

      {/* Featured MVP */}
      {featured && (
        <AwardRaceCard
          result={featured}
          metricsByPlayer={metricsByPlayer}
          indexes={indexes}
          featured
        />
      )}

      {/* All-Star Honors — JWRLCS All-Star Class with First/Second Team tiers,
          immediately below the featured MVP. League-wide projected selections
          from one ranking (not the All-Star Game roster). Live projections from
          published regular-season results. */}
      <AllStarSelections
        allStarIds={allStarIds}
        races={races}
        metricsByPlayer={metricsByPlayer}
        indexes={indexes}
      />

      {/* Shared "How qualification works" disclosure — one explanation, not
          repeated inside every empty card. */}
      <QualificationDisclosure />

      {/* Four other live races — balanced two-column desktop grid. */}
      <div className="grid grid-cols-1 gap-4 px-3 sm:grid-cols-2 sm:px-4 lg:gap-5">
        {otherLiveIds.map((id) => {
          const result = races.get(id);
          if (!result) return null;
          // The substitute race uses a dedicated card with substitute-specific
          // metrics (games, production, per-game, limited-sample flag).
          if (id === "bestSubstitute" && result.kind === "active") {
            return (
              <SubstituteRaceCard key={id} result={result} indexes={indexes} />
            );
          }
          return (
            <AwardRaceCard
              key={id}
              result={result}
              metricsByPlayer={metricsByPlayer}
              indexes={indexes}
            />
          );
        })}
      </div>

      {/* Additional Season Awards — clearly separated, compact accordion rows
          (no fabricated top-three lists). */}
      <AdditionalAwards />
    </div>
  );
}

/* ── All-Star honors section (First Team + Second Team panels) ── */

function AllStarSelections({
  allStarIds,
  races,
  metricsByPlayer,
  indexes,
}: {
  allStarIds: AwardId[];
  races: Map<AwardId, import("@/lib/league/awardRace").AwardRaceResult>;
  metricsByPlayer: Map<
    string,
    import("@/lib/league/awardRace").PlayerAwardMetrics
  >;
  indexes: SnapshotIndexes;
}) {
  const panels = allStarIds
    .map((id) => races.get(id))
    .filter((r): r is ActiveRaceResult => r != null && r.kind === "active");
  if (panels.length === 0) return null;

  return (
    <section aria-labelledby="allstar-selections-title" className="space-y-3">
      <div className="flex items-center gap-2">
        <span
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
          style={
            {
              backgroundColor: "hsl(var(--gold) / 0.15)",
              color: "hsl(var(--gold))",
            } as React.CSSProperties
          }
        >
          <Star className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h2
            id="allstar-selections-title"
            className="text-display text-lg font-bold text-foreground"
          >
            All-Star Honors
          </h2>
          <p className="text-xs text-muted">
            JWRLCS All-Star Class — up to twenty league-wide projected
            All-Stars from one ranking. Positions 1–5 are also First Team
            All-JWRLCS; 6–10 are also Second Team All-JWRLCS; 11–20 are
            All-Stars without a team designation. There is no
            one-player-per-league-team restriction. These are projected
            selections under the current provisional model — the official
            ranking formula and participation requirement are not finalized.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 px-4 sm:grid-cols-2 sm:px-4 lg:gap-5">
        {panels.map((result) => (
          <AllStarPanel
            key={result.award.id}
            result={result}
            metricsByPlayer={metricsByPlayer}
            indexes={indexes}
          />
        ))}
      </div>
      <AllStarGameNote />
    </section>
  );
}

/* ── All-Star Game separation note ── */

function AllStarGameNote() {
  return (
    <p className="rounded-lg border border-border bg-card-2/30 px-3 py-2 text-[11px] leading-relaxed text-muted">
      The All-Star Game is a separate event from these honors. Its rosters are
      chosen through a captain-led draft: the highest-ranked selected All-Star
      from Group A becomes one captain and the highest-ranked selected All-Star
      from Group B becomes the other. Captains are automatically placed on
      their own teams and alternate picks from the remaining eligible All-Star
      pool; players may be drafted regardless of regular-season group. First
      and Second Team honors do not grant an automatic All-Star Game roster
      position. The interactive draft, roster size, and first-pick procedure
      remain separate work.
    </p>
  );
}

/* ── shared qualification disclosure ── */

function QualificationDisclosure() {
  // Shared requirements derived from the active award config (no hardcoded
  // second copy of thresholds). Min games/series come from the active awards;
  // the shooting sample gate applies only where an award uses shootingPct.
  const minGames = Math.min(...ACTIVE_AWARDS.map((a) => a.minGames));
  const minSeries = Math.min(...ACTIVE_AWARDS.map((a) => a.minSeries));
  const hasShootingMin = ACTIVE_AWARDS.some((a) =>
    a.metrics.some((m) => m.minSamples),
  );

  return (
    <details className="group rounded-lg border border-border bg-card-2/40 p-3">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-foreground/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="inline-flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          How qualification works
        </span>
        <span className="text-[10px] font-medium text-muted group-open:hidden">
          Show details
        </span>
        <span className="hidden text-[10px] font-medium text-muted group-open:inline">
          Hide
        </span>
      </summary>
      <div className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-muted">
        <p>
          Statistical award candidates are computed from published, completed
          regular-season games only. Playoff, exhibition, draft, and spectator
          matches are excluded. Approved manual and corrected results count
          normally; historical team attribution follows each stat row&rsquo;s
          season team.
        </p>
        <p>
          Eligibility requires ≥{minGames} eligible games across ≥{minSeries}{" "}
          distinct series, with complete inputs for every weighted metric.
          Missing data is never replaced with zero and weights are never
          redistributed.
          {hasShootingMin
            ? " Awards using shooting percentage require ≥20 recorded shots; zero shots means unavailable."
            : ""}{" "}
          At least three qualified candidates are required for a competitive
          ranking; otherwise the race shows &ldquo;Race developing.&rdquo;
        </p>
        <p>
          Race scores are tie-aware percentiles within each award&rsquo;s
          qualified season population. Equal scores share rank; alphabetical
          order is only a stable display order, never a performance tiebreaker.
          Up to five candidates are shown per award; ties at the cutoff are
          disclosed. Scores are computed against the full eligible population
          before the display limit is applied, so the number shown never changes
          anyone&rsquo;s score.
        </p>
        <p>
          Best Second Man additionally requires a genuine season roster / MMR
          snapshot — statistical rank, current Rocket League rank, or guessed
          historical MMR are not substitutes. Players tied for their
          team&rsquo;s highest official MMR are excluded.
        </p>
      </div>
    </details>
  );
}

/* ── additional season awards (informational, accordion rows) ── */

function AdditionalAwards() {
  return (
    <section
      aria-labelledby="additional-awards-title"
      className="rounded-xl border border-border bg-card-2/30 p-4 sm:p-5"
    >
      <div className="mb-3 flex items-center gap-2">
        <h2
          id="additional-awards-title"
          className="text-display text-base font-bold text-foreground"
        >
          Additional Season Awards
        </h2>
      </div>
      <p className="mb-3 text-xs text-muted">
        These awards are not ranked automatically in this release. Selection is
        administrator-led or awaits the data noted below.
      </p>
      <Accordion type="single" collapsible className="w-full">
        {INFORMATIONAL_AWARDS.map((award) => (
          <AccordionItem
            key={award.id}
            value={award.id}
            className="border-border/60"
          >
            <AccordionTrigger className="hover:no-underline">
              <span className="flex items-center gap-2 text-left">
                <span className="inline-flex items-center rounded bg-card-2 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">
                  {award.accent}
                </span>
                <span className="text-sm font-semibold text-foreground">
                  {award.name}
                </span>
                <span className="text-[11px] font-normal text-muted">
                  — {shortStatus(award.reason)}
                </span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="text-[11px] leading-relaxed text-muted">
              <p>{award.reason}</p>
              {award.guard && (
                <p className="mt-1.5 text-foreground/70">{award.guard}</p>
              )}
              <p className="mt-1.5">
                No automated ranking is presented for this award in this
                release.
              </p>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}

/** Derive a short, truthful status label from the informational reason. */
function shortStatus(reason: string): string {
  const r = reason.toLowerCase();
  if (r.includes("administrator")) return "Administrator-selected";
  if (r.includes("pending")) return "Criteria pending";
  if (r.includes("requires") || r.includes("not yet available"))
    return "Data required";
  return "Not ranked";
}
