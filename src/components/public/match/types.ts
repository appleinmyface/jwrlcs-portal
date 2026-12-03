import type { MatchupNote } from "@/lib/league/matchPredictor";
import type { WinChanceResult } from "@/lib/league/matchPredictor";
import type {
  TeamComparisonData,
  TeamComparisonStat,
  FormEntry,
  StatGroup,
} from "@/lib/league/matchComparison";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";

export type MatchState = "upcoming" | "in_progress" | "postponed" | "cancelled" | "completed";

export interface MatchHeroMeta {
  /** e.g. "Regular Season · Group A · Week 2 · Best of 7". */
  metaLine: string;
  /** e.g. "Upcoming · Not scheduled" or "Upcoming · Oct 28, 2026, 7:00 PM". */
  statusLine: string;
  /** Center display: "VS" for upcoming, actual series score otherwise. */
  centerLabel: string;
  /** When true the center is a live series score (completed/partial). */
  centerIsScore: boolean;
  /** Winner name for completed hero accent, or null. */
  winnerName: string | null;
}

export interface MatchComparisonViewProps {
  comparison: TeamComparisonData;
  winChance: WinChanceResult | null;
  matchupNotes: MatchupNote[];
  indexes: SnapshotIndexes;
  matchState: MatchState;
  showWinChance: boolean;
  heroMeta: MatchHeroMeta;
}

export type {
  MatchupNote,
  WinChanceResult,
  TeamComparisonData,
  TeamComparisonStat,
  FormEntry,
  StatGroup,
  SnapshotIndexes,
};
