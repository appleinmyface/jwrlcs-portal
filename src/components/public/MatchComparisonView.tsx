/**
 * MatchComparisonView — three-column team comparison for the match-detail page.
 *
 * Left team value | Statistic | Right team value, with subtle team-color
 * accents and restrained proportional bars where meaningful. Highlights the
 * larger recorded value where useful but distinguishes "higher" from "better"
 * (lower goals conceded is favorable; higher saves/shots/demos taken are not
 * automatically proof of better play). Never declares an overall winner by
 * counting categories.
 *
 * Also renders the "Matchup Notes" (≤3 factual observations) and the
 * "Estimated series win chance" two-team percentage bar with an accessible
 * methodology disclosure. Uses existing dark/navy/cyan styling and design
 * tokens. Mobile-safe (both teams readable together, ≥12px spacing).
 */
import { useState, type ReactNode } from "react";
import type {
  TeamComparisonData,
  TeamComparisonStat,
  FormEntry,
} from "@/lib/league/matchComparison";
import type { WinChanceResult } from "@/lib/league/matchPredictor";
import { MATCH_PREDICTOR_CONFIG } from "@/lib/league/matchPredictor";
import TeamLogo from "@/components/common/TeamLogo";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
} from "@/lib/league/publicStats";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

interface Props {
  comparison: TeamComparisonData;
  winChance: WinChanceResult | null;
  matchupNotes: string[];
  indexes: SnapshotIndexes;
  /** "upcoming" | "in_progress" | "completed" — controls win-chance display. */
  matchState: "upcoming" | "in_progress" | "completed";
  /** When true, render the estimated win chance (upcoming only). */
  showWinChance: boolean;
}

function fmtValue(stat: TeamComparisonStat, v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  switch (stat.format) {
    case "count2":
      return v.toFixed(2);
    case "pct1":
      return `${v.toFixed(1)}%`;
    case "record":
      return String(Math.round(v));
    case "int":
      return String(Math.round(v));
    case "rank":
      return `#${Math.round(v)}`;
    default:
      return String(v);
  }
}

/** Which side has the favorable value (null when neutral/no direction). */
function favorableSide(
  stat: TeamComparisonStat,
): "left" | "right" | null {
  if (stat.left == null || stat.right == null) return null;
  if (stat.higherIsBetter === null) return null;
  if (stat.left === stat.right) return null;
  if (stat.higherIsBetter) {
    return stat.left > stat.right ? "left" : "right";
  }
  // Lower is favorable (e.g. goals conceded, power rank number, demos taken).
  return stat.left < stat.right ? "left" : "right";
}

/** Proportion (0–1) for a restrained bar; handles negative differential. */
function barProportion(stat: TeamComparisonStat): {
  left: number;
  right: number;
} | null {
  if (stat.left == null || stat.right == null) return null;
  if (stat.format !== "count2") return null;
  if (stat.higherIsBetter === null) return null;
  const l = Math.abs(stat.left);
  const r = Math.abs(stat.right);
  const total = l + r;
  if (total <= 0) return { left: 0.5, right: 0.5 };
  return { left: l / total, right: r / total };
}

export default function MatchComparisonView({
  comparison,
  winChance,
  matchupNotes,
  indexes,
  showWinChance,
}: Props) {
  return (
    <div className="space-y-4">
      <TeamHeaders comparison={comparison} indexes={indexes} />
      <ComparisonTable comparison={comparison} indexes={indexes} />
      <RecentForm comparison={comparison} indexes={indexes} />
      {matchupNotes.length > 0 && <MatchupNotes notes={matchupNotes} />}
      {showWinChance && winChance && (
        <WinChanceBar result={winChance} comparison={comparison} />
      )}
    </div>
  );
}

/* ── team headers ─────────────────────────────────────────────────────── */

function TeamHeaders({
  comparison,
  indexes,
}: {
  comparison: TeamComparisonData;
  indexes: SnapshotIndexes;
}) {
  const homeName = teamNameForSeasonTeam(comparison.homeSeasonTeamId, indexes);
  const awayName = teamNameForSeasonTeam(comparison.awaySeasonTeamId, indexes);
  return (
    <div className="grid grid-cols-3 items-center gap-3 rounded-lg border border-border bg-card-grad card-edge p-4">
      <TeamHeader
        name={homeName}
        abbrev={teamAbbrevForSeasonTeam(comparison.homeSeasonTeamId, indexes)}
        logoUrl={teamLogoForSeasonTeam(comparison.homeSeasonTeamId, indexes)}
        color={teamColorForSeasonTeam(comparison.homeSeasonTeamId, indexes)}
        align="left"
      />
      <div className="text-center">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
          {comparison.scopeLabel}
        </p>
        <p className="mt-0.5 text-[10px] text-muted">
          {comparison.homeSeries}–{comparison.awaySeries} series ·{" "}
          {comparison.homeGames}–{comparison.awayGames} games sampled
        </p>
      </div>
      <TeamHeader
        name={awayName}
        abbrev={teamAbbrevForSeasonTeam(comparison.awaySeasonTeamId, indexes)}
        logoUrl={teamLogoForSeasonTeam(comparison.awaySeasonTeamId, indexes)}
        color={teamColorForSeasonTeam(comparison.awaySeasonTeamId, indexes)}
        align="right"
      />
    </div>
  );
}

function TeamHeader({
  name,
  abbrev,
  logoUrl,
  color,
  align,
}: {
  name: string;
  abbrev: string;
  logoUrl?: string;
  color: string;
  align: "left" | "right";
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-2",
        align === "right" && "flex-row-reverse text-right",
      )}
      title={name}
    >
      <TeamLogo
        name={name}
        abbreviation={abbrev}
        logoUrl={logoUrl}
        color={color}
        size="md"
      />
      <span className="min-w-0 truncate text-sm font-bold text-foreground">
        {name}
      </span>
    </div>
  );
}

/* ── comparison table ─────────────────────────────────────────────────── */

function ComparisonTable({
  comparison,
  indexes,
}: {
  comparison: TeamComparisonData;
  indexes: SnapshotIndexes;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card-grad card-edge">
      <div className="scroll-x">
        <table className="w-full min-w-[600px] text-sm">
          <thead className="bg-card-2 text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2 font-semibold">
                {teamAbbrevForSeasonTeam(comparison.homeSeasonTeamId, indexes)}
              </th>
              <th className="px-3 py-2 text-center font-semibold">Statistic</th>
              <th className="px-3 py-2 text-right font-semibold">
                {teamAbbrevForSeasonTeam(comparison.awaySeasonTeamId, indexes)}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {comparison.rows.map((stat) => (
              <ComparisonRow key={stat.key} stat={stat} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ComparisonRow({ stat }: { stat: TeamComparisonStat }) {
  const fav = favorableSide(stat);
  const bar = barProportion(stat);
  return (
    <tr className="hover:bg-muted/10">
      <td
        className={cn(
          "px-3 py-2 tnum",
          fav === "left"
            ? "font-bold text-cyan-bright"
            : "text-secondary",
        )}
      >
        {fmtValue(stat, stat.left)}
      </td>
      <td className="px-3 py-2 text-center">
        <span className="text-xs font-medium text-foreground">
          {stat.label}
        </span>
        {stat.note && (
          <span className="mt-0.5 block text-[10px] text-muted">{stat.note}</span>
        )}
        {bar && (
          <span className="mt-1 flex h-1 overflow-hidden rounded-full bg-muted/40">
            <span
              className="bg-primary/60"
              style={{ width: `${bar.left * 100}%` }}
            />
            <span
              className="bg-purple/50"
              style={{ width: `${bar.right * 100}%` }}
            />
          </span>
        )}
      </td>
      <td
        className={cn(
          "px-3 py-2 text-right tnum",
          fav === "right"
            ? "font-bold text-cyan-bright"
            : "text-secondary",
        )}
      >
        {fmtValue(stat, stat.right)}
      </td>
    </tr>
  );
}

/* ── recent form ──────────────────────────────────────────────────────── */

function RecentForm({
  comparison,
  indexes,
}: {
  comparison: TeamComparisonData;
  indexes: SnapshotIndexes;
}) {
  const homeName = teamNameForSeasonTeam(comparison.homeSeasonTeamId, indexes);
  const awayName = teamNameForSeasonTeam(comparison.awaySeasonTeamId, indexes);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <FormCard
        title={homeName}
        form={comparison.homeForm}
        indexes={indexes}
      />
      <FormCard
        title={awayName}
        form={comparison.awayForm}
        indexes={indexes}
      />
    </div>
  );
}

function FormCard({
  title,
  form,
  indexes,
}: {
  title: string;
  form: FormEntry[];
  indexes: SnapshotIndexes;
}) {
  return (
    <div className="rounded-lg border border-border bg-card-2/40 p-3">
      <p className="mb-2 truncate text-xs font-bold uppercase tracking-wide text-foreground">
        {title} — Recent Form
      </p>
      {form.length === 0 ? (
        <p className="text-xs text-muted">No completed series yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {form.map((f) => {
            const opp = teamNameForSeasonTeam(f.opponentSeasonTeamId, indexes);
            return (
              <li
                key={f.matchId}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span
                  className={cn(
                    "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px] font-bold",
                    f.result === "W"
                      ? "bg-success/20 text-success"
                      : "bg-destructive/20 text-destructive",
                  )}
                >
                  {f.result}
                </span>
                <span className="min-w-0 flex-1 truncate text-secondary">
                  vs {opp}
                </span>
                <Link
                  to={`/matches/${f.matchId}`}
                  className="shrink-0 tnum text-muted hover:text-primary"
                >
                  {f.scoreLabel}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ── matchup notes ────────────────────────────────────────────────────── */

function MatchupNotes({ notes }: { notes: string[] }) {
  return (
    <div className="rounded-lg border border-border bg-card-2/40 p-4">
      <h3 className="mb-2 text-display text-sm font-bold text-foreground">
        Matchup Notes
      </h3>
      <ul className="space-y-1.5">
        {notes.map((n, i) => (
          <li key={i} className="flex gap-2 text-xs text-secondary">
            <span className="mt-0.5 text-primary" aria-hidden="true">
              •
            </span>
            <span>{n}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[10px] text-muted">
        Factual observations from published season statistics. Not tactical
        conclusions about positioning, possession, or rotations.
      </p>
    </div>
  );
}

/* ── estimated series win chance ──────────────────────────────────────── */

function WinChanceBar({
  result,
  comparison,
}: {
  result: WinChanceResult;
  comparison: TeamComparisonData;
}) {
  const [open, setOpen] = useState(false);
  if (!result.available) {
    return (
      <div className="rounded-lg border border-border bg-card-2/40 p-4">
        <h3 className="text-display text-sm font-bold text-foreground">
          Estimated Series Win Chance
        </h3>
        <p className="mt-1 text-xs text-muted">
          {result.unavailableReason ?? "Not enough comparable data"}. The
          statistics comparison above still applies.
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-border bg-card-grad card-edge p-4">
      <h3 className="text-display text-sm font-bold text-foreground">
        Estimated Series Win Chance
      </h3>
      <div className="mt-3 flex h-8 overflow-hidden rounded-md border border-border">
        <div
          className="flex items-center justify-center bg-primary/70 text-xs font-bold text-primary-foreground"
          style={{ width: `${result.homePct}%` }}
        >
          <span className="tnum">{result.homePct}%</span>
        </div>
        <div
          className="flex items-center justify-center bg-purple/60 text-xs font-bold text-purple-foreground"
          style={{ width: `${result.awayPct}%` }}
        >
          <span className="tnum">{result.awayPct}%</span>
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-muted">
        Heuristic estimate — not calibrated betting odds.
      </p>
      <DisclosureToggle open={open} onToggle={() => setOpen((o) => !o)} />
      {open && (
        <div className="mt-3 space-y-2 border-t border-border/60 pt-3 text-[11px] text-secondary">
          <p>
            Model {MATCH_PREDICTOR_CONFIG.modelVersion}:{" "}
            {Math.round(MATCH_PREDICTOR_CONFIG.powerScoreWeight * 100)}%
            published regular-season power-score strength +{" "}
            {Math.round(MATCH_PREDICTOR_CONFIG.gameWinWeight * 100)}% season
            game-win strength, both on a 0–1 league-relative scale (tie-aware
            percentiles), combined through a logistic function (k ={" "}
            {MATCH_PREDICTOR_CONFIG.logisticK}). Equal strength → 50/50.
          </p>
          <p>
            Eligible teams compared: {result.populationSize}. Home:{" "}
            {result.homeGames} games · Away: {result.awayGames} games. Power
            ranking edition:{" "}
            {result.editionLabel ?? "unlabelled"}.
          </p>
          <p>
            Schedule strength and the overlap between power-score and win
            inputs limit the model. It is an initial transparent heuristic,
            not a validated forecast. Higher saves or demos are not treated as
            automatic win bonuses.
          </p>
        </div>
      )}
    </div>
  );
}

export function DisclosureToggle({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => void;
}): ReactNode {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-muted transition-colors hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {open ? "Hide methodology" : "How is this estimated?"}
    </button>
  );
}