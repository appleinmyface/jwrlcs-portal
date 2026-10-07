/**
 * PreseasonDraftTable — renders the server-returned draft entries (already
 * server-sorted) with team logos resolved from existing loaded season-team
 * data, consistent tie_position rank labels, and % of cap display.
 */
import TeamLogo from "@/components/common/TeamLogo";
import { formatMmr } from "@/lib/league/mmrCap";
import { displayTeamName } from "@/lib/league/standingsDisplay";
import {
  resolveEntryTeam,
  rankLabel,
} from "@/lib/league/preseasonDraftDisplay";
import type { SeasonTeam } from "@/lib/supabase/rosters";
import type { PreseasonDraftEntry } from "@/lib/supabase/preseasonRankings";

type TeamRef = SeasonTeam["team"];

/** Render the server-returned draft entries (already server-sorted). */
export function DraftEntryTable({
  entries,
  teamMap,
}: {
  entries: PreseasonDraftEntry[];
  teamMap: Map<string, TeamRef>;
}) {
  if (entries.length === 0) return null;
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted">
            <th className="px-3 py-2.5">Rank</th>
            <th className="px-3 py-2.5">Team</th>
            <th className="px-3 py-2.5 text-right">Combined MMR</th>
            <th className="px-3 py-2.5 text-right">% of cap</th>
            <th className="px-3 py-2.5">Note</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e, i) => (
            <DraftEntryRow
              key={e.season_team_id ?? i}
              e={e}
              teamMap={teamMap}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DraftEntryRow({
  e,
  teamMap,
}: {
  e: PreseasonDraftEntry;
  teamMap: Map<string, TeamRef>;
}) {
  // Resolve the team's saved logo/abbrev/color from existing loaded data by
  // season_team_id (one batched lookup). Abbreviation is the fallback only
  // when the logo is genuinely missing or fails to load.
  const { fullName, logoUrl, abbreviation, color } = resolveEntryTeam(
    e,
    teamMap,
  );
  // Use the stored abbreviation for long team names; preserve the full name
  // accessibly via title + sr-only text.
  const visibleName = displayTeamName(fullName, abbreviation);
  const usingAbbrev = !!abbreviation && visibleName === abbreviation;
  // % of cap: the `score` field is a percentage of the season cap (not raw
  // MMR). When it is null, the cap may be missing or the response did not map
  // it — display "—" and explain, never hardcode a value.
  const scoreLabel = e.score != null ? `${e.score.toFixed(1)}%` : "—";
  const scoreMissing = e.score == null;
  return (
    <tr className="border-b border-border/40 last:border-0">
      <td className="px-3 py-2.5 font-bold tnum text-foreground">
        {rankLabel(e)}
      </td>
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-2">
          <TeamLogo
            name={fullName}
            abbreviation={abbreviation}
            logoUrl={logoUrl}
            color={color}
            size="sm"
            className="h-6 w-6 shrink-0"
          />
          <span className="font-medium text-foreground" title={fullName}>
            {visibleName}
          </span>
          {usingAbbrev && <span className="sr-only">{fullName}</span>}
        </div>
      </td>
      <td className="px-3 py-2.5 text-right font-bold tnum text-primary">
        {e.combined_starter_mmr != null
          ? formatMmr(e.combined_starter_mmr)
          : "—"}
      </td>
      <td className="px-3 py-2.5 text-right tnum text-secondary">
        {scoreLabel}
        {scoreMissing && (
          <span className="block text-[9px] text-muted">cap not set</span>
        )}
      </td>
      <td className="px-3 py-2.5 text-[10px] text-muted">
        {e.blocker ?? (e.is_tied ? "Tied" : "")}
      </td>
    </tr>
  );
}
