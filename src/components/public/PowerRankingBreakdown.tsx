/**
 * Power Rankings entry breakdown — the expanded per-team statistical panel.
 *
 * Extracted from the PowerRankings page so the page stays focused. Renders the
 * recomputed supporting statistics (per-game metrics, series & games records,
 * coverage) OR an explicit unavailable state when the edition's supporting
 * statistics cannot be reliably reconstructed (a published/historical edition
 * without a trustworthy calculation cutoff). The stored rationale and
 * component scores remain authoritative and are always shown.
 */
import { AlertTriangle } from "lucide-react";
import type { ResolvedRankingEntry } from "@/lib/league/powerRankingSelectors";
import { fmtPerGame, fmtRankPct } from "@/lib/league/powerRankingSelectors";

export function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-border/40 py-1.5 last:border-0">
      <span className="text-xs text-muted">{label}</span>
      <span className="text-xs font-semibold tnum text-foreground">
        {value}
      </span>
    </div>
  );
}

export function EntryBreakdown({ e }: { e: ResolvedRankingEntry }) {
  return (
    <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
      {e.supportUnavailable ? (
        <div className="sm:col-span-2">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
            Supporting Statistics
          </p>
          <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2">
            <AlertTriangle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning"
              aria-hidden="true"
            />
            <p className="text-xs text-secondary">
              Historical supporting statistics are unavailable for this edition.
              The Power Score, rank, and movement are authoritative, but the
              supporting statistics cannot be reliably reconstructed without a
              trustworthy calculation cutoff.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
              Per-Game Metrics
            </p>
            <StatRow
              label="Goals For / Game"
              value={fmtPerGame(e.entry.goals_per_game)}
            />
            <StatRow
              label="Goals Against / Game"
              value={fmtPerGame(e.entry.goals_against_per_game)}
            />
            <StatRow
              label="Goal Diff / Game"
              value={fmtPerGame(e.entry.goal_differential_per_game)}
            />
            <StatRow
              label="Team Score / Game"
              value={fmtPerGame(e.entry.team_score_per_game)}
            />
            <StatRow
              label="Assists / Game"
              value={fmtPerGame(e.entry.assists_per_game)}
            />
            <StatRow
              label="Saves / Game"
              value={fmtPerGame(e.entry.saves_per_game)}
            />
            <StatRow
              label="Shots / Game"
              value={fmtPerGame(e.entry.shots_per_game)}
            />
            <StatRow
              label="Shooting %"
              value={fmtRankPct(e.entry.shooting_percentage)}
            />
            <StatRow
              label="Strength of Schedule"
              value={fmtPerGame(e.entry.strength_of_schedule)}
            />
          </div>
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
              Series & Games
            </p>
            <StatRow
              label="Series Played"
              value={String(e.entry.series_played ?? 0)}
            />
            <StatRow
              label="Series W–L"
              value={`${e.entry.series_wins ?? 0}–${e.entry.series_losses ?? 0}`}
            />
            <StatRow
              label="Series Win %"
              value={fmtRankPct(e.entry.series_win_pct)}
            />
            <StatRow
              label="Games Played"
              value={String(e.entry.games_played ?? 0)}
            />
            <StatRow
              label="Games W–L"
              value={`${e.entry.games_wins ?? 0}–${e.entry.games_losses ?? 0}`}
            />
            <StatRow
              label="Game Win %"
              value={fmtRankPct(e.entry.game_win_pct)}
            />
            <StatRow label="Goals For" value={String(e.entry.goals_for ?? 0)} />
            <StatRow
              label="Goals Against"
              value={String(e.entry.goals_against ?? 0)}
            />
            <StatRow
              label="Goal Differential"
              value={String(e.entry.goal_differential ?? 0)}
            />
            <StatRow
              label="Stat Coverage"
              value={
                e.entry.stat_coverage != null
                  ? `${Math.round(e.entry.stat_coverage * 100)}%`
                  : "—"
              }
            />
          </div>
        </>
      )}
      {e.rationale && (
        <div className="sm:col-span-2">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
            Automated Rationale
          </p>
          <p className="text-xs text-secondary">{e.rationale}</p>
        </div>
      )}
      {Object.keys(e.componentScores).length > 0 && (
        <div className="sm:col-span-2">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
            Component Scores
          </p>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(e.componentScores).map(([k, v]) => (
              <span
                key={k}
                className="rounded border border-border bg-card-2 px-1.5 py-0.5 text-[10px] tnum text-muted"
              >
                {k}: {v.toFixed(2)}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
