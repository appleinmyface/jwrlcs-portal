/**
 * MatchComparisonView — broadcast/scouting team comparison for the match-detail
 * page (slim root that composes focused section modules).
 *
 * Layout (top → bottom):
 *  1. MatchHero — larger logos + full team names, center VS (upcoming) or
 *     actual series score, compact metadata + status/date line.
 *  2. WinChanceBar — estimated series win chance immediately below the hero.
 *  3. SeasonSnapshot — paired series record, game record, power-rank, form.
 *  4. StatComparison — grouped Attack / Defense & physical activity / Overall
 *     production panels with paired bars.
 *  5. MatchupStorylines — up to three factual observations.
 *
 * Presentation pass only. Preserves existing statistics, eligibility, prediction
 * formula, publication rules, and data sources. Reuses team-stat selectors,
 * power rankings, logos, and design tokens. No scroll animations or oversized
 * decorative panels. Mobile-safe: ≥12px gutters, no page-wide overflow,
 * keyboard/touch accessible (no hover-only info).
 */
import { MatchHero } from "./match/MatchHero";
import { WinChanceBar } from "./match/WinChanceBar";
import { SeasonSnapshot } from "./match/SeasonSnapshot";
import { StatComparison } from "./match/StatComparison";
import { MatchupStorylines } from "./match/MatchupStorylines";
import type { MatchComparisonViewProps } from "./match/types";

export type { MatchComparisonViewProps, MatchHeroMeta } from "./match/types";
export { DisclosureToggle } from "./match/shared";

export default function MatchComparisonView({
  comparison,
  winChance,
  matchupNotes,
  indexes,
  showWinChance,
  heroMeta,
}: MatchComparisonViewProps) {
  return (
    <div className="space-y-4">
      <MatchHero comparison={comparison} indexes={indexes} meta={heroMeta} />
      {showWinChance && winChance && (
        <WinChanceBar result={winChance} comparison={comparison} />
      )}
      <SeasonSnapshot comparison={comparison} indexes={indexes} />
      <StatComparison comparison={comparison} indexes={indexes} />
      {matchupNotes.length > 0 && <MatchupStorylines notes={matchupNotes} />}
    </div>
  );
}
