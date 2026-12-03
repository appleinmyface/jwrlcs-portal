/**
 * WinChanceBar — estimated series win chance, placed immediately below the
 * hero. One balanced segmented bar with both team names + percentages, sample
 * size and power-ranking date nearby, methodology behind a disclosure.
 * Suppressed (existing state preserved) when evidence is insufficient.
 * Prediction formula/rounding are untouched.
 */
import { useState } from "react";
import { MATCH_PREDICTOR_CONFIG } from "@/lib/league/matchPredictor";
import type { TeamComparisonData } from "@/lib/league/matchComparison";
import type { WinChanceResult } from "@/lib/league/matchPredictor";
import { DisclosureToggle } from "./shared";

export function WinChanceBar({
  result,
  comparison,
}: {
  result: WinChanceResult;
  comparison: TeamComparisonData;
}) {
  const [open, setOpen] = useState(false);
  if (!result.available) {
    return (
      <section className="rounded-xl border border-border bg-card-grad card-edge p-4">
        <h3 className="text-section-title text-foreground">
          Estimated Series Win Chance
        </h3>
        <p className="mt-1.5 text-sm text-muted">
          {result.unavailableReason ?? "Not enough comparable data"}. The
          statistics comparison below still applies.
        </p>
      </section>
    );
  }
  return (
    <section className="rounded-xl border border-border bg-card-grad card-edge p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-section-title text-foreground">
          Estimated Series Win Chance
        </h3>
        <span className="text-[11px] font-medium text-muted">
          Model estimate — not calibrated odds
        </span>
      </div>
      <div className="forecast-pair">
        <p>{comparison.homeName}<strong>{result.homePct}%</strong></p>
        <p>{comparison.awayName}<strong>{result.awayPct}%</strong></p>
      </div>
      <div aria-hidden="true" className="forecast-track">
        <span style={{ width: `${result.homePct}%` }} />
      </div>
      <p className="mt-2 text-[11px] text-muted">
        Based on {result.populationSize} eligible teams · {comparison.homeName}{" "}
        {result.homeGames} games, {comparison.awayName} {result.awayGames} games
        {result.editionLabel ? ` · power ranking: ${result.editionLabel}` : ""}.
      </p>
      <DisclosureToggle
        open={open}
        onToggle={() => setOpen((o) => !o)}
        label={open ? "Hide methodology" : "How this is calculated"}
      />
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
            Schedule strength and the overlap between power-score and win inputs
            limit the model. It is an initial transparent heuristic, not a
            validated forecast. Higher saves or demos are not treated as
            automatic win bonuses.
          </p>
        </div>
      )}
    </section>
  );
}
