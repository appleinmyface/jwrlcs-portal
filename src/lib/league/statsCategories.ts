/**
 * Shared Statistics-page leaderboard category configuration.
 *
 * One category set drives BOTH the Players and Teams views on the Statistics
 * page, so switching Players ↔ Teams changes only the ranked entities and the
 * underlying calculations — never the categories, names, or order.
 *
 * Featured (full-width, up to 10 entries): Goals / Game (Per Game) or
 * Total Goals (Totals).
 *
 * Six secondary cards, in this exact order:
 *   1. Score / Game
 *   2. Assists / Game
 *   3. Saves / Game
 *   4. Shots / Game
 *   5. Shooting Percentage
 *   6. Demos / Game
 *
 * Shooting Percentage is a percentage in BOTH modes. In Totals mode the other
 * five cards show totals (Total Score, Assists, Saves, Shots, Total Demos).
 *
 * `key` is the row field name shared by PlayerLeaderRow and TeamLeaderRow for
 * the active mode. `demo` marks nullable demolition metrics (null → "—").
 */
import {
  BarChart3,
  Users,
  ShieldHalf,
  Target,
  Percent,
  Hammer,
} from "lucide-react";
import type { CategoryDef } from "@/components/public/LeaderboardCard";

/** Featured metric key + label for the active mode. */
export interface FeaturedMetric {
  key: string;
  label: string;
}

export const FEATURED_PER_GAME: FeaturedMetric = {
  key: "avgGoals",
  label: "Goals / Game",
};

export const FEATURED_TOTALS: FeaturedMetric = {
  key: "goals",
  label: "Total Goals",
};

/** Six secondary cards — Per Game mode (shared by Players & Teams). */
export const SECONDARY_PER_GAME_CATS: CategoryDef[] = [
  { key: "avgScore", label: "Score / Game", icon: BarChart3 },
  { key: "avgAssists", label: "Assists / Game", icon: Users },
  { key: "avgSaves", label: "Saves / Game", icon: ShieldHalf },
  { key: "avgShots", label: "Shots / Game", icon: Target },
  {
    key: "shootingPercentage",
    label: "Shooting Percentage",
    icon: Percent,
    isPct: true,
  },
  { key: "avgDemosInflicted", label: "Demos / Game", icon: Hammer, demo: true },
];

/** Six secondary cards — Totals mode (shared by Players & Teams). */
export const SECONDARY_TOTALS_CATS: CategoryDef[] = [
  { key: "totalScore", label: "Total Score", icon: BarChart3 },
  { key: "assists", label: "Assists", icon: Users },
  { key: "saves", label: "Saves", icon: ShieldHalf },
  { key: "shots", label: "Shots", icon: Target },
  {
    key: "shootingPercentage",
    label: "Shooting Percentage",
    icon: Percent,
    isPct: true,
  },
  {
    key: "demolitionsInflicted",
    label: "Total Demos",
    icon: Hammer,
    demo: true,
  },
];

/** Secondary categories for the active mode. */
export function secondaryCategories(perGame: boolean): CategoryDef[] {
  return perGame ? SECONDARY_PER_GAME_CATS : SECONDARY_TOTALS_CATS;
}

/** Featured metric for the active mode. */
export function featuredMetric(perGame: boolean): FeaturedMetric {
  return perGame ? FEATURED_PER_GAME : FEATURED_TOTALS;
}
