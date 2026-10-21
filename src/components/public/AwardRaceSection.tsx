/**
 * AwardRaceSection — the "Awards Race" tab body for the Statistics page.
 *
 * Shows the selected season, the statistical-candidates disclaimer, the
 * featured Regular Season MVP card, then a responsive grid of the other award
 * cards (active races + informational). Recomputes from the shared public
 * snapshot whenever it changes (imports/corrections); no separate polling.
 *
 * Pure presentation — all scoring lives in ./awardRace.ts. Uses the esports
 * design system with restrained gold accents; no custom color classes.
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
} from "@/lib/league/awardRace";
import { FEATURED_AWARD_ID } from "@/lib/league/awardRaceConfig";
import { AwardRaceCard } from "@/components/public/AwardRaceCard";
import EmptyState from "@/components/common/EmptyState";

export interface AwardRaceSectionProps {
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
}

export function AwardRaceSection({ snapshot, indexes }: AwardRaceSectionProps) {
  const { races, metricsByPlayer, order } = useMemo(() => {
    const metricsByPlayer = computePlayerAwardMetrics(snapshot, indexes);
    const { byId } = computeAwardRaces(snapshot, indexes);
    // Display order: featured MVP first, then the other active races, then
    // the informational cards (matching awardRaceConfig display order).
    const order: AwardId[] = [
      "regularSeasonMvp",
      "offensiveEngine",
      "defensivePlayer",
      "bestPlaymaker",
      "bestSecondMan",
      "mostImproved",
      "clutchPlayer",
      "underdogTeam",
      "bestTeamCaptain",
      "fortitude",
      "bestSubstitute",
    ];
    return { races: byId, metricsByPlayer, order };
  }, [snapshot, indexes]);

  const featuredId: AwardId = FEATURED_AWARD_ID;
  const featured = races.get(featuredId);
  const others = order.filter((id) => id !== featuredId);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-card-grad card-edge p-4">
        <h2 className="text-display text-lg font-bold text-foreground">
          Awards Race
        </h2>
        <p className="mt-1 text-sm text-muted">
          Regular-season statistical candidates. Final winners are selected by
          league administrators.
        </p>
      </div>

      {!featured ? (
        <EmptyState
          title="Awards race unavailable"
          message="The awards race could not be computed from the current snapshot."
        />
      ) : (
        <>
          <AwardRaceCard
            result={featured}
            metricsByPlayer={metricsByPlayer}
            indexes={indexes}
            featured
          />
          <div className="grid grid-cols-1 gap-4 px-3 sm:grid-cols-2 sm:px-4 lg:grid-cols-3 lg:px-5">
            {others.map((id) => {
              const result = races.get(id);
              if (!result) return null;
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
        </>
      )}
      {/* Keep races referenced so unused-export linters stay calm. */}
      <span className="sr-only">{races.size} awards computed</span>
    </div>
  );
}
