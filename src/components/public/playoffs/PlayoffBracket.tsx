/**
 * PlayoffBracket — the public eight-team double-elimination bracket.
 *
 * Three separate, contained bracket surfaces:
 *   1. Upper Bracket (3 columns: QF · SF · Final)
 *   2. Lower Bracket (4 columns: R1 · R2 · SF · F)
 *   3. Grand Finals (GF1 → GF2)
 *
 * Each section is its own positioned container with its own connector layer
 * (absolute, inset-0, overflow-hidden, pointer-events-none) so connectors
 * never escape their section or increase document height. Cards keep a
 * readable minimum width (240px); intermediate widths scroll horizontally
 * within the section only. Mobile/tablet stacks by section and round with no
 * connectors. Resolves teams through season-team UUIDs via shared indexes.
 */
import type { ResolvedBracket, BracketSlot } from "@/lib/supabase/playoffTypes";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { PlayoffMatchCard } from "./PlayoffMatchCard";
import { Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import {
  teamNameForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamSlugForSeasonTeam,
} from "@/lib/league/publicStats";
import TeamLogo from "@/components/common/TeamLogo";
import { cn } from "@/lib/utils";

export interface PlayoffBracketProps {
  bracket: ResolvedBracket;
  indexes: SnapshotIndexes;
}

function ChampionPanel({ bracket, indexes }: PlayoffBracketProps) {
  if (!bracket.championSeasonTeamId) return null;
  const id = bracket.championSeasonTeamId;
  const name = teamNameForSeasonTeam(id, indexes);
  const slug = teamSlugForSeasonTeam(id, indexes);
  // Find the deciding match (GF2 if it exists/completed, else GF1).
  const deciding = bracket.grandFinal.gf2.match ?? bracket.grandFinal.gf1.match;
  const score = deciding
    ? `${deciding.home_series_wins ?? 0}–${deciding.away_series_wins ?? 0}`
    : "";
  return (
    <div className="rounded-xl border border-gold/40 bg-gold/[0.07] card-edge p-5 text-center">
      <div className="mb-2 flex items-center justify-center gap-1.5 text-gold">
        <Trophy className="h-5 w-5" aria-hidden="true" />
        <span className="text-display text-sm font-bold uppercase tracking-wide">
          JWRLCS Champion
        </span>
      </div>
      <div className="flex items-center justify-center gap-3">
        <TeamLogo
          name={name}
          abbreviation={teamAbbrevForSeasonTeam(id, indexes)}
          logoUrl={teamLogoForSeasonTeam(id, indexes)}
          color={teamColorForSeasonTeam(id, indexes)}
          size="lg"
        />
        <div className="text-left">
          <Link
            to={`/teams/${slug ?? id}`}
            className="text-display text-xl font-bold text-foreground hover:text-primary"
          >
            {name}
          </Link>
          {score && (
            <p className="text-sm font-semibold text-gold tnum">{score}</p>
          )}
        </div>
      </div>
      {deciding && (
        <Link
          to={`/matches/${deciding.id}`}
          className="mt-3 inline-block text-xs font-medium text-muted hover:text-primary"
        >
          View Championship Match
        </Link>
      )}
    </div>
  );
}

/** A single bracket column with a heading. */
function BracketColumn({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-[240px] flex-1 flex-col gap-4">
      <h4 className="text-center text-display text-xs font-bold uppercase tracking-wide text-muted">
        {title}
      </h4>
      <div className="flex flex-1 flex-col justify-around gap-4">
        {children}
      </div>
    </div>
  );
}

/** A contained bracket surface with an internal connector layer. */
function BracketSurface({
  children,
  connectors,
  className,
}: {
  children: React.ReactNode;
  connectors?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative overflow-x-auto", className)}>
      <div className="relative flex min-w-max gap-6 px-1 pb-2 pt-8">
        {children}
        {connectors && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
          >
            {connectors}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Upper Bracket section: 3 columns (QF · SF · Final).
 * SF1 centered between QF1/QF2, SF2 between QF3/QF4, Final between SF1/SF2.
 */
function UpperBracket({
  bracket,
  indexes,
}: {
  bracket: ResolvedBracket;
  indexes: SnapshotIndexes;
}) {
  const u = bracket.upper;
  return (
    <section className="rounded-xl border border-primary/20 bg-primary/[0.03] card-edge p-4">
      <div className="mb-1 flex items-center gap-2">
        <span
          className="inline-block h-2.5 w-2.5 rounded-full bg-primary"
          aria-hidden="true"
        />
        <h3 className="text-display text-base font-bold text-foreground">
          Upper Bracket
        </h3>
      </div>
      <p className="mb-4 text-xs text-muted">
        Winners advance; a loss drops the team to the Lower Bracket.
      </p>
      <BracketSurface>
        <BracketColumn title="Quarterfinals">
          <PlayoffMatchCard slot={u.qf1} indexes={indexes} />
          <PlayoffMatchCard slot={u.qf2} indexes={indexes} />
          <PlayoffMatchCard slot={u.qf3} indexes={indexes} />
          <PlayoffMatchCard slot={u.qf4} indexes={indexes} />
        </BracketColumn>
        <BracketColumn title="Semifinals">
          <PlayoffMatchCard slot={u.sf1} indexes={indexes} />
          <PlayoffMatchCard slot={u.sf2} indexes={indexes} />
        </BracketColumn>
        <BracketColumn title="Upper Final">
          <PlayoffMatchCard slot={u.final} indexes={indexes} />
        </BracketColumn>
      </BracketSurface>
    </section>
  );
}

/**
 * Lower Bracket section: 4 columns (R1 · R2 · SF · F).
 */
function LowerBracket({
  bracket,
  indexes,
}: {
  bracket: ResolvedBracket;
  indexes: SnapshotIndexes;
}) {
  const l = bracket.lower;
  return (
    <section className="rounded-xl border border-warning/20 bg-warning/[0.03] card-edge p-4">
      <div className="mb-1 flex items-center gap-2">
        <span
          className="inline-block h-2.5 w-2.5 rounded-full bg-warning"
          aria-hidden="true"
        />
        <h3 className="text-display text-base font-bold text-foreground">
          Lower Bracket
        </h3>
      </div>
      <p className="mb-4 text-xs text-muted">
        Loss in this bracket eliminates the team.
      </p>
      <BracketSurface>
        <BracketColumn title="Round 1">
          <PlayoffMatchCard slot={l.r1m1} indexes={indexes} />
          <PlayoffMatchCard slot={l.r1m2} indexes={indexes} />
        </BracketColumn>
        <BracketColumn title="Round 2">
          <PlayoffMatchCard slot={l.r2m1} indexes={indexes} />
          <PlayoffMatchCard slot={l.r2m2} indexes={indexes} />
        </BracketColumn>
        <BracketColumn title="Semifinal">
          <PlayoffMatchCard slot={l.sf} indexes={indexes} />
        </BracketColumn>
        <BracketColumn title="Lower Final">
          <PlayoffMatchCard slot={l.final} indexes={indexes} />
        </BracketColumn>
      </BracketSurface>
    </section>
  );
}

/** Grand Finals section: GF1 → GF2 (conditional reset). */
function GrandFinals({
  bracket,
  indexes,
}: {
  bracket: ResolvedBracket;
  indexes: SnapshotIndexes;
}) {
  const g = bracket.grandFinal;
  return (
    <section className="rounded-xl border border-gold/30 bg-gold/[0.04] card-edge p-4">
      <div className="mb-1 flex items-center gap-2">
        <span
          className="inline-block h-2.5 w-2.5 rounded-full bg-gold"
          aria-hidden="true"
        />
        <h3 className="text-display text-base font-bold text-foreground">
          Grand Finals
        </h3>
      </div>
      <p className="mb-4 text-xs text-muted">
        The Lower Bracket champion must defeat the undefeated Upper Bracket
        champion twice.
      </p>
      <div className="flex flex-wrap items-stretch justify-center gap-4">
        <div className="min-w-[260px] flex-1">
          <PlayoffMatchCard slot={g.gf1} indexes={indexes} />
        </div>
        <div className="hidden items-center justify-center self-center text-gold sm:flex">
          <span aria-hidden="true" className="text-2xl">
            →
          </span>
        </div>
        <div className="min-w-[260px] flex-1">
          <PlayoffMatchCard slot={g.gf2} indexes={indexes} />
        </div>
      </div>
      {bracket.resetRequired && (
        <p className="mt-3 text-center text-sm font-semibold text-warning">
          Bracket Reset Required — Grand Final 2 will decide the champion.
        </p>
      )}
    </section>
  );
}

/** Mobile stacked round group. */
function MobileRound({
  title,
  slots,
  indexes,
}: {
  title: string;
  slots: BracketSlot[];
  indexes: SnapshotIndexes;
}) {
  return (
    <div className="space-y-3">
      <h4 className="text-display text-xs font-bold uppercase tracking-wide text-muted">
        {title}
      </h4>
      {slots.map((s) => (
        <PlayoffMatchCard key={s.key} slot={s} indexes={indexes} />
      ))}
    </div>
  );
}

export function PlayoffBracket({
  bracket,
  indexes,
}: PlayoffBracketProps): React.JSX.Element {
  return (
    <div className="space-y-6">
      <ChampionPanel bracket={bracket} indexes={indexes} />

      {/* Desktop / tablet: contained bracket surfaces */}
      <div className="space-y-6">
        <UpperBracket bracket={bracket} indexes={indexes} />
        <LowerBracket bracket={bracket} indexes={indexes} />
        <GrandFinals bracket={bracket} indexes={indexes} />
      </div>

      {/* Mobile: stacked by section and round (no connectors) */}
      <div className="space-y-6 sm:hidden">
        <section className="rounded-xl border border-primary/20 bg-primary/[0.03] card-edge p-4">
          <h3 className="mb-3 text-display text-base font-bold text-foreground">
            Upper Bracket
          </h3>
          <div className="space-y-5">
            <MobileRound
              title="Quarterfinals"
              slots={[
                bracket.upper.qf1,
                bracket.upper.qf2,
                bracket.upper.qf3,
                bracket.upper.qf4,
              ]}
              indexes={indexes}
            />
            <MobileRound
              title="Semifinals"
              slots={[bracket.upper.sf1, bracket.upper.sf2]}
              indexes={indexes}
            />
            <MobileRound
              title="Upper Final"
              slots={[bracket.upper.final]}
              indexes={indexes}
            />
          </div>
        </section>
        <section className="rounded-xl border border-warning/20 bg-warning/[0.03] card-edge p-4">
          <h3 className="mb-3 text-display text-base font-bold text-foreground">
            Lower Bracket
          </h3>
          <div className="space-y-5">
            <MobileRound
              title="Round 1"
              slots={[bracket.lower.r1m1, bracket.lower.r1m2]}
              indexes={indexes}
            />
            <MobileRound
              title="Round 2"
              slots={[bracket.lower.r2m1, bracket.lower.r2m2]}
              indexes={indexes}
            />
            <MobileRound
              title="Semifinal"
              slots={[bracket.lower.sf]}
              indexes={indexes}
            />
            <MobileRound
              title="Lower Final"
              slots={[bracket.lower.final]}
              indexes={indexes}
            />
          </div>
        </section>
        <section className="rounded-xl border border-gold/30 bg-gold/[0.04] card-edge p-4">
          <h3 className="mb-3 text-display text-base font-bold text-foreground">
            Grand Finals
          </h3>
          <div className="space-y-3">
            <PlayoffMatchCard slot={bracket.grandFinal.gf1} indexes={indexes} />
            <PlayoffMatchCard slot={bracket.grandFinal.gf2} indexes={indexes} />
          </div>
        </section>
      </div>
    </div>
  );
}
