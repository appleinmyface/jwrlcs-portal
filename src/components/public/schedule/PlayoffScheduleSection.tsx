/**
 * PlayoffScheduleSection — the complete 15-node playoff schedule.
 *
 * Organized into Upper Bracket (cyan), Lower Bracket (magenta), and Grand
 * Finals (gold) sections, each with readable round headings. Merges official
 * `public.matches` rows (authoritative when present) with presentation-only
 * placeholders from playoffTopology. Placeholders show source labels ("Winner
 * of UB-QF1"), "Date/Time TBD", and "Awaiting Participants" — they never carry
 * a fake UUID or a Match Details link. GF2 is always shown, marked "If
 * Necessary" until an official row activates it. Official rows show real
 * participants, status, date, score, and link to Match Details.
 *
 * Participant text uses strong contrast (min 14px). Long team names use the
 * stored abbreviation while preserving the full name in accessible text.
 */
import { Link } from "react-router-dom";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type {
  PlayoffScheduleSlot,
  PlayoffSection,
  PlayoffSectionAccent,
} from "@/lib/league/scheduleSelectors";
import type { BracketParticipant } from "@/lib/supabase/playoffTypes";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
} from "@/lib/league/publicStats";
import {
  formatMatchDate,
  friendlyStatus,
  isAwaitingScheduling,
} from "@/lib/league/scheduleSelectors";
import TeamLogo from "@/components/common/TeamLogo";
import { cn } from "@/lib/utils";

interface Props {
  sections: PlayoffSection[];
  indexes: SnapshotIndexes;
}

const ACCENT_BORDER: Record<PlayoffSectionAccent, string> = {
  primary: "border-primary/30",
  magenta: "border-magenta/30",
  gold: "border-gold/40",
};
const ACCENT_TEXT: Record<PlayoffSectionAccent, string> = {
  primary: "text-primary",
  magenta: "text-magenta",
  gold: "text-gold",
};
const ACCENT_BAR: Record<PlayoffSectionAccent, string> = {
  primary: "bg-primary",
  magenta: "bg-magenta",
  gold: "bg-gold",
};

export default function PlayoffScheduleSection({ sections, indexes }: Props) {
  return (
    <div className="space-y-6">
      {sections.map((section) => (
        <section key={section.id} aria-label={section.label}>
          <div className="mb-3 flex items-center gap-2">
            <span
              className={cn("h-5 w-1 rounded-full", ACCENT_BAR[section.accent])}
              aria-hidden="true"
            />
            <h3
              className={cn(
                "text-display text-base font-bold uppercase tracking-wide",
                ACCENT_TEXT[section.accent],
              )}
            >
              {section.label}
            </h3>
          </div>
          {section.rounds.map((round) => (
            <div key={round.label} className="mb-4 last:mb-0">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">
                {round.label}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {round.slots.map((slot) => (
                  <PlayoffSlotCard
                    key={slot.code}
                    slot={slot}
                    indexes={indexes}
                    accent={section.accent}
                  />
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function PlayoffSlotCard({
  slot,
  indexes,
  accent,
}: {
  slot: PlayoffScheduleSlot;
  indexes: SnapshotIndexes;
  accent: PlayoffSectionAccent;
}) {
  const { slot: brSlot, isOfficial, code } = slot;
  const match = brSlot.match;
  const isReset = brSlot.isConditionalReset;

  if (isOfficial && match) {
    const completed = (match.status ?? "").toLowerCase() === "completed";
    const homeName = teamNameForSeasonTeam(match.home_season_team_id, indexes);
    const awayName = teamNameForSeasonTeam(match.away_season_team_id, indexes);
    const homeAbbrev = teamAbbrevForSeasonTeam(
      match.home_season_team_id,
      indexes,
    );
    const awayAbbrev = teamAbbrevForSeasonTeam(
      match.away_season_team_id,
      indexes,
    );
    const homeWins = match.home_series_wins ?? 0;
    const awayWins = match.away_series_wins ?? 0;
    const awaiting = !completed && isAwaitingScheduling(match);
    const dateStr = completed
      ? formatMatchDate(match.completed_at)
      : formatMatchDate(match.scheduled_at);
    const statusLabel = awaiting
      ? "Awaiting scheduling"
      : friendlyStatus(match.status);

    return (
      <Link
        to={`/matches/${match.id}`}
        className={cn(
          "block rounded-lg border bg-card-grad card-edge p-4 transition-all hover:-translate-y-0.5 hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isReset ? "border-gold/30" : ACCENT_BORDER[accent],
        )}
      >
        <SlotHeader
          code={code}
          roundName={brSlot.roundName}
          reset={isReset}
          accent={accent}
        />
        <div className="flex items-center justify-between gap-3">
          <TeamSide
            name={homeName}
            abbrev={homeAbbrev}
            logoUrl={teamLogoForSeasonTeam(match.home_season_team_id, indexes)}
            color={teamColorForSeasonTeam(match.home_season_team_id, indexes)}
            accent={accent}
          />
          <span className="shrink-0 text-display text-lg font-bold tnum text-foreground">
            {completed ? (
              <>
                {homeWins} <span className="text-muted">–</span> {awayWins}
              </>
            ) : (
              <span className="text-xs font-medium text-muted">vs</span>
            )}
          </span>
          <TeamSide
            name={awayName}
            abbrev={awayAbbrev}
            logoUrl={teamLogoForSeasonTeam(match.away_season_team_id, indexes)}
            color={teamColorForSeasonTeam(match.away_season_team_id, indexes)}
            accent={accent}
            rightAlign
          />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted">
            BO{match.best_of}
          </span>
          <div className="flex items-center gap-1.5">
            <StatusBadge
              label={statusLabel}
              status={match.status}
              awaiting={awaiting}
            />
            <p className="text-xs text-muted tnum">{dateStr}</p>
          </div>
        </div>
      </Link>
    );
  }

  // Placeholder — no UUID, no Match Details link.
  const homeLabel = participantLabel(brSlot.home, indexes);
  const awayLabel = participantLabel(brSlot.away, indexes);
  const homeIsSource = brSlot.home.kind === "source";
  const awayIsSource = brSlot.away.kind === "source";

  return (
    <div
      className={cn(
        "block rounded-lg border border-dashed bg-card-2/30 p-4",
        isReset ? "border-gold/20" : ACCENT_BORDER[accent],
      )}
      aria-label={`${code} — awaiting participants`}
    >
      <SlotHeader
        code={code}
        roundName={brSlot.roundName}
        reset={isReset}
        accent={accent}
        placeholder
      />
      <div className="flex items-center justify-between gap-3">
        <ParticipantSide
          label={homeLabel}
          isSource={homeIsSource}
          accent={accent}
        />
        <span className="shrink-0 text-xs font-medium text-muted">vs</span>
        <ParticipantSide
          label={awayLabel}
          isSource={awayIsSource}
          accent={accent}
          rightAlign
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="rounded-full border border-border bg-muted/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">
          Awaiting Participants
        </span>
        <p className="text-xs text-muted tnum">Date/Time TBD</p>
      </div>
    </div>
  );
}

function participantLabel(
  p: BracketParticipant,
  indexes: SnapshotIndexes,
): string {
  if (p.kind === "team") {
    return teamNameForSeasonTeam(p.seasonTeamId, indexes);
  }
  if (p.kind === "source") {
    return p.label;
  }
  return "TBD";
}

function SlotHeader({
  code,
  roundName,
  reset,
  accent,
  placeholder,
}: {
  code: string;
  roundName: string;
  reset?: boolean;
  accent: PlayoffSectionAccent;
  placeholder?: boolean;
}) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <span
        className={cn(
          "text-[11px] font-bold uppercase tracking-wide",
          ACCENT_TEXT[accent],
        )}
      >
        {code}
        <span className="ml-1 font-normal text-muted">· {roundName}</span>
      </span>
      {reset && (
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
            placeholder
              ? "border-gold/20 bg-gold/5 text-gold/70"
              : "border-gold/30 bg-gold/15 text-gold",
          )}
        >
          If Necessary
        </span>
      )}
    </div>
  );
}

function TeamSide({
  name,
  abbrev,
  logoUrl,
  color,
  accent,
  rightAlign,
}: {
  name: string;
  abbrev: string;
  logoUrl?: string;
  color: string;
  accent: PlayoffSectionAccent;
  rightAlign?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 items-center gap-2",
        rightAlign && "flex-row-reverse text-right",
      )}
      title={name}
    >
      <TeamLogo
        name={name}
        abbreviation={abbrev}
        logoUrl={logoUrl}
        color={color}
        size="sm"
      />
      <span className="truncate text-sm font-semibold text-foreground">
        {name}
      </span>
    </div>
  );
}

function ParticipantSide({
  label,
  isSource,
  accent,
  rightAlign,
}: {
  label: string;
  isSource: boolean;
  accent: PlayoffSectionAccent;
  rightAlign?: boolean;
}) {
  return (
    <span
      className={cn(
        "min-w-0 flex-1 truncate text-sm font-medium",
        rightAlign && "text-right",
        isSource ? ACCENT_TEXT[accent] : "text-muted",
      )}
    >
      {label}
    </span>
  );
}

function StatusBadge({
  label,
  status,
  awaiting,
}: {
  label: string;
  status: string;
  awaiting: boolean;
}) {
  const s = (status ?? "").toLowerCase();
  const cls = awaiting
    ? "border-warning/30 bg-warning/15 text-warning"
    : s === "completed"
      ? "border-success/30 bg-success/15 text-success"
      : s === "in_progress" || s === "live"
        ? "border-warning/30 bg-warning/15 text-warning"
        : s === "cancelled" || s === "canceled"
          ? "border-loss/30 bg-loss/15 text-loss"
          : "border-border bg-muted/30 text-muted";
  return (
    <span
      className={cn(
        "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
        cls,
      )}
    >
      {label}
    </span>
  );
}
