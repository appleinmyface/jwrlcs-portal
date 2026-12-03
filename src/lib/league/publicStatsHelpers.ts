/**
 * Pure helpers shared across the public statistic selectors.
 *
 * No network requests. All relationships use stable UUIDs.
 */
import type { PubGame, PubMatch } from "@/lib/supabase/publicSnapshotTypes";

export function safeDiv(n: number, d: number): number {
  return d > 0 ? n / d : 0;
}

export function shootingPercentage(goals: number, shots: number): number {
  return shots > 0 ? (goals / shots) * 100 : 0;
}

export function fmtPct(v: number): string {
  if (!Number.isFinite(v)) return "0%";
  return `${v.toFixed(1)}%`;
}

export function fmtNum(n: number, decimals = 0): string {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** A completed game is one whose status is "completed". */
export function isCompletedGame(g: PubGame): boolean {
  return (g.status ?? "").toLowerCase() === "completed";
}

/** A published final score can resolve an older game without a recorded winner ID. */
export function completedGameWinner(game: PubGame): string | null {
  const { blue_season_team_id: blue, orange_season_team_id: orange, winner_season_team_id: winner } = game;
  if (!isCompletedGame(game) || !blue || !orange || blue === orange) return null;
  if (winner) return winner === blue || winner === orange ? winner : null;
  const { blue_score: blueScore, orange_score: orangeScore } = game;
  if (blueScore == null || orangeScore == null || blueScore === orangeScore) return null;
  return blueScore > orangeScore ? blue : orange;
}

/** A completed match is one whose status is "completed". */
export function isCompletedMatch(m: PubMatch): boolean {
  return (m.status ?? "").toLowerCase() === "completed";
}
