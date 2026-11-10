/**
 * StarPlayerCard — compact Star Player section for the team profile.
 *
 * Shows the team's selected Star Player (one player) with:
 *  - Player name + avatar + profile link.
 *  - "Star Player" designation.
 *  - Games played for this team.
 *  - Three useful supporting statistics with accurate units.
 *  - A short, data-backed explanation generated from the player's metrics.
 *  - The provisional label when applicable.
 *
 * The Star Player impact score (if shown) is labelled distinctly from the
 * player's Overall rating and award Race score. Uses the esports design
 * system; no custom color classes. Long names stay readable on mobile.
 *
 * Pure presentation only — all selection/scoring lives in ./starPlayer.ts.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Star, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  playerDisplayName,
  playerSlug,
  teamLogoForSeasonTeam,
} from "@/lib/league/publicStats";
import { fmtNum, fmtPct } from "@/lib/league/publicStatsHelpers";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type { StarPlayerResult } from "@/lib/league/starPlayer";
import {
  STAR_PLAYER_MIN_GAMES,
  STAR_PLAYER_WEIGHTS,
  starPlayerExplanation,
} from "@/lib/league/starPlayer";
import { PlayerAvatarOrTeamLogo } from "@/components/common/PlayerAvatarOrTeamLogo";

export interface StarPlayerCardProps {
  result: StarPlayerResult;
  seasonTeamId: string;
  indexes: SnapshotIndexes;
}

export function StarPlayerCard({
  result,
  seasonTeamId,
  indexes,
}: StarPlayerCardProps) {
  if (result.status === "empty" || !result.player) {
    return (
      <section
        aria-labelledby="star-player-title"
        className="rounded-lg border border-border bg-card-grad card-edge p-4"
      >
        <StarPlayerHeader />
        <div className="flex flex-col items-center gap-1 py-4 text-center">
          <Star className="h-5 w-5 text-muted" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">
            No Star Player yet
          </p>
          <p className="text-xs text-muted">
            {result.note ??
              "No rostered player has valid regular-season appearances for this team yet."}
          </p>
        </div>
      </section>
    );
  }

  const p = result.player;
  const m = p.metrics;
  const slug = playerSlug(p.playerId, indexes);
  const name = playerDisplayName(p.playerId, indexes);
  const teamLogoUrl = teamLogoForSeasonTeam(seasonTeamId, indexes) ?? null;
  const isProvisional = result.status === "provisional";
  const explanation = starPlayerExplanation(result, indexes);

  // Three supporting statistics with accurate units.
  const stats: { label: string; value: string }[] = [
    { label: "Score / Game", value: fmtNum(m.rawScorePerGame, 1) },
    { label: "Goals / Game", value: fmtNum(m.rawGoalsPerGame, 1) },
    {
      label: "Shot %",
      value: m.rawShootingPct == null ? "—" : fmtPct(m.rawShootingPct),
    },
  ];

  return (
    <section
      aria-labelledby="star-player-title"
      className="rounded-lg border border-border bg-card-grad card-edge p-4"
    >
      <StarPlayerHeader />

      <div className="mt-3 flex items-center gap-3">
        <PlayerAvatarOrTeamLogo
          playerName={name}
          teamLogoUrl={teamLogoUrl}
          teamName={undefined}
          size={48}
          className="h-12 w-12"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Star className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
            <Link
              to={`/players/${slug ?? p.playerId}`}
              className="truncate text-display text-base font-bold text-foreground hover:text-primary"
            >
              {name}
            </Link>
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gold">
            Star Player
          </p>
          {isProvisional && (
            <p className="mt-0.5 inline-flex items-center rounded bg-warning/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-warning">
              Provisional — limited sample
            </p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-display text-sm font-bold tnum text-primary">
            {fmtNum(p.starScore, 1)}
          </p>
          <p className="text-[9px] uppercase tracking-wide text-muted">
            Impact score
          </p>
        </div>
      </div>

      {/* Supporting statistics */}
      <div className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-border/60 bg-border/40">
        {stats.map((s) => (
          <div key={s.label} className="bg-card-grad px-2 py-2 text-center">
            <p className="text-display text-sm font-bold tnum text-foreground">
              {s.value}
            </p>
            <p className="text-micro text-muted">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Games played + series context */}
      <p className="mt-2 text-[11px] text-muted">
        <span className="font-semibold text-foreground/80">{m.games}</span> game
        {m.games === 1 ? "" : "s"} played for this team ·{" "}
        <span className="font-semibold text-foreground/80">{m.series}</span>{" "}
        series · regular season
      </p>

      {/* Data-backed explanation */}
      <p className="mt-2 text-xs leading-relaxed text-secondary">
        {explanation}
      </p>

      {result.note && isProvisional && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
          {result.note}
        </p>
      )}

      <div className="mt-auto pt-3">
        <StarPlayerScoringExpansion />
      </div>
    </section>
  );
}

/* ── header ── */

function StarPlayerHeader() {
  return (
    <div className="flex items-center gap-2">
      <Star className="h-4 w-4 text-gold" aria-hidden="true" />
      <h2
        id="star-player-title"
        className="text-display text-sm font-bold text-foreground"
      >
        Star Player
      </h2>
    </div>
  );
}

/* ── scoring & eligibility expansion ── */

function StarPlayerScoringExpansion() {
  const [open, setOpen] = useState(false);
  const total = Object.values(STAR_PLAYER_WEIGHTS).reduce((a, b) => a + b, 0);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="star-player-scoring"
        className="touch-target inline-flex w-full items-center justify-between gap-1 rounded border border-border bg-card-2 px-2.5 py-1.5 text-[11px] font-medium text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="inline-flex items-center gap-1">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" /> Selection &amp;
          eligibility
        </span>
        <ChevronDown
          className={cn("h-3 w-3 transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div
          id="star-player-scoring"
          className="mt-2 rounded-lg border border-border bg-card-2/60 p-3 text-[11px] leading-relaxed text-muted"
        >
          <p className="mb-2 font-semibold text-foreground/90">
            Eligibility — regular-season appearances for this team
          </p>
          <p className="mb-2">
            A Star Player is selected from individual performance for this team
            during the selected season. Only appearances where the
            player&rsquo;s stat row belongs to this team count; a traded
            player&rsquo;s previous-team statistics are excluded. Distinct game
            IDs are counted; duplicate stat rows never inflate appearances. For
            the active season, a player who has left the team is not eligible.
            Regular-season performance only (playoff/exhibition/draft/spectator
            phases excluded).
          </p>
          <p className="mb-2">
            {STAR_PLAYER_MIN_GAMES} games establish a selection. With fewer
            appearances, the leading candidate is shown as &ldquo;Provisional —
            limited sample.&rdquo; If no rostered player has usable appearances,
            an empty state is shown honestly.
          </p>
          <p className="mb-2 font-semibold text-foreground/90">
            Impact score (weights sum to {total})
          </p>
          <ul className="mb-2 ml-4 list-disc space-y-0.5">
            <li>
              {STAR_PLAYER_WEIGHTS.goalsPerGame}% goals/game — scoring
              production.
            </li>
            <li>
              {STAR_PLAYER_WEIGHTS.assistsPerGame}% assists/game — playmaking.
            </li>
            <li>
              {STAR_PLAYER_WEIGHTS.savesPerGame}% saves/game — defensive
              contribution.
            </li>
            <li>
              {STAR_PLAYER_WEIGHTS.scorePerGame}% score/game — overall per-game
              production.
            </li>
            <li>
              {STAR_PLAYER_WEIGHTS.shootingPct}% shooting % — efficiency from
              total goals/shots.
            </li>
            <li>
              {STAR_PLAYER_WEIGHTS.goalParticipation}% goal participation —
              contribution relative to teammates in the games played.
            </li>
          </ul>
          <p className="mb-2">
            Per-game rates are shrunk toward the team-candidate baseline so a
            brief appearance does not dominate via inflated averages. Shooting %
            is computed from total goals and shots, not averaged percentages.
            Goal participation uses team goals in the games the player appeared
            in; a game with no team goals is a neutral prior, never a poor
            ratio.
          </p>
          <p>
            Team wins, standings, captain designation, and MMR are never used.
            Demolition statistics may provide context but incomplete demolition
            coverage never excludes an otherwise eligible player and never
            enters the score. The impact score is distinct from the
            player&rsquo;s Overall rating and award Race score.
          </p>
        </div>
      )}
    </div>
  );
}
