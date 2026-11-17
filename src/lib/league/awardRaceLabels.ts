import type { AwardId } from "@/lib/league/awardRaceConfig";

/**
 * Resolve the main weighted-value label for an award card. The three
 * category-specific awards (Offensive Engine, Defensive Player, Best
 * Playmaker) present their weighted score as the corresponding player
 * rating; other active awards keep the generic "Race score" label.
 * Supporting statistics retain their actual units regardless.
 */
const RATING_LABELS: Partial<Record<AwardId, string>> = {
  offensiveEngine: "Offensive Rating",
  defensivePlayer: "Defensive Rating",
  bestPlaymaker: "Playmaker Rating",
};

export function scoreLabelForAward(id: AwardId): string {
  return RATING_LABELS[id] ?? "Race score";
}
