/**
 * Shared per-game / totals statistic display model.
 *
 * One consistent mode vocabulary ("perGame" | "totals") used across Player
 * Profile, Players directory, and Statistics. Per Game is the default
 * everywhere. The toggle affects only Score/Goals/Assists/Saves/Shots;
 * Games Played, W–L, MVPs, and Shooting Percentage are context values that
 * never change with the toggle.
 *
 * Pure helpers only — no network requests, no React.
 */
import type { PlayerSeasonStats } from "./playerStats";
import { shootingPercentage, fmtPct, fmtNum } from "./publicStatsHelpers";

export type StatDisplayMode = "perGame" | "totals";

export const DEFAULT_STAT_MODE: StatDisplayMode = "perGame";

/** Rates use two decimals and shooting percentage uses one in both modes. */
export function formatLeaderboardValue(value: number | null, perGame: boolean, isPct = false): string {
  if (value == null) return "—";
  return isPct ? fmtPct(value) : fmtNum(value, perGame ? 2 : 0);
}

/** Normalize a raw mode string (e.g. from a URL param) to a valid mode. */
export function normalizeStatMode(
  raw: string | null | undefined,
): StatDisplayMode {
  if (raw === "totals") return "totals";
  return "perGame"; // absent or invalid → Per Game
}

/** URL-safe form of a mode (single boundary mapping). */
export function statModeToUrl(mode: StatDisplayMode): string {
  return mode === "totals" ? "totals" : "per-game";
}

export function statModeFromUrl(
  raw: string | null | undefined,
): StatDisplayMode {
  if (raw === "totals") return "totals";
  return "perGame";
}

export interface PerfStatCard {
  key:
    | "score"
    | "goals"
    | "assists"
    | "saves"
    | "shots"
    | "shootingPercentage"
    | "demosInflicted"
    | "demosTaken";
  label: string;
  value: string;
}

/**
 * Build the six performance cards for a player given the selected mode.
 * First row: Score, Goals, Assists. Second row: Saves, Shots, Shooting %.
 * Shooting % is always total goals / total shots (never averaged per game).
 */
export function buildPerfCards(
  stats: PlayerSeasonStats,
  mode: StatDisplayMode,
): PerfStatCard[] {
  const gp = stats.gamesPlayed;
  if (mode === "perGame") {
    return [
      {
        key: "score",
        label: "Score / Game",
        value: fmtNum(gp > 0 ? stats.totalScore / gp : 0, 2),
      },
      {
        key: "goals",
        label: "Goals / Game",
        value: fmtNum(gp > 0 ? stats.goals / gp : 0, 2),
      },
      {
        key: "assists",
        label: "Assists / Game",
        value: fmtNum(gp > 0 ? stats.assists / gp : 0, 2),
      },
      {
        key: "saves",
        label: "Saves / Game",
        value: fmtNum(gp > 0 ? stats.saves / gp : 0, 2),
      },
      {
        key: "shots",
        label: "Shots / Game",
        value: fmtNum(gp > 0 ? stats.shots / gp : 0, 2),
      },
      {
        key: "shootingPercentage",
        label: "Shooting Percentage",
        value: fmtPct(stats.shootingPercentage),
      },
    ];
  }
  return [
    { key: "score", label: "Total Score", value: fmtNum(stats.totalScore) },
    { key: "goals", label: "Goals", value: fmtNum(stats.goals) },
    { key: "assists", label: "Assists", value: fmtNum(stats.assists) },
    { key: "saves", label: "Saves", value: fmtNum(stats.saves) },
    { key: "shots", label: "Shots", value: fmtNum(stats.shots) },
    {
      key: "shootingPercentage",
      label: "Shooting Percentage",
      value: fmtPct(stats.shootingPercentage),
    },
  ];
}

/**
 * A compact one-line performance summary for a series, following the
 * selected display mode. Used inside Recent Series rows.
 *
 * Per Game: "226.00 Score/G · 0.71 G/G · 0.14 A/G · 0.43 Sv/G · 2.86 Sh/G · 25.0%"
 * Totals:   "1,582 Score · 5 G · 1 A · 3 Sv · 20 Sh · 25.0%"
 */
export function buildSeriesPerfSummary(
  totals: {
    score: number;
    goals: number;
    assists: number;
    saves: number;
    shots: number;
    gamesPlayed: number;
  },
  mode: StatDisplayMode,
): string {
  const { score, goals, assists, saves, shots, gamesPlayed: gp } = totals;
  const pct = fmtPct(shootingPercentage(goals, shots));
  if (mode === "perGame") {
    const div = (n: number) => fmtNum(gp > 0 ? n / gp : 0, 2);
    return [
      `${div(score)} Score/G`,
      `${div(goals)} G/G`,
      `${div(assists)} A/G`,
      `${div(saves)} Sv/G`,
      `${div(shots)} Sh/G`,
      pct,
    ].join(" · ");
  }
  return [
    `${fmtNum(score)} Score`,
    `${fmtNum(goals)} G`,
    `${fmtNum(assists)} A`,
    `${fmtNum(saves)} Sv`,
    `${fmtNum(shots)} Sh`,
    pct,
  ].join(" · ");
}

/**
 * Format a verified demolition COUNT (total): null → "—" (unavailable); 0 → "0";
 * n → integer string. Never manufactures a value. Use fmtDemoAvg for per-game
 * averages, which display to two decimals.
 */
export function fmtDemo(v: number | null | undefined): string {
  if (v == null) return "—";
  return fmtNum(v);
}

/**
 * Format a verified demolition per-game AVERAGE: null → "—" (unavailable);
 * 0 → "0.00"; n → two-decimal string. Distinct from fmtDemo (a count) because
 * per-game averages must display to two decimals, not be truncated to an
 * integer (20/14 = 1.43, not "1").
 */
export function fmtDemoAvg(v: number | null | undefined): string {
  if (v == null) return "—";
  return fmtNum(v, 2);
}

/**
 * Build the two demolition performance cards for a player/team profile, in the
 * selected display mode. Per Game: "Demos / Game" and "Demos Taken / Game";
 * Totals: "Total Demos" and "Total Demos Taken". Null (no verified sample)
 * renders as "—".
 */
export function buildDemoPerfCards(
  demos: {
    demolitionsInflicted: number | null;
    demolitionsTaken: number | null;
    avgDemosInflicted: number | null;
    avgDemosTaken: number | null;
  },
  mode: StatDisplayMode,
): PerfStatCard[] {
  if (mode === "perGame") {
    return [
      {
        key: "demosInflicted",
        label: "Demos / Game",
        value: fmtDemoAvg(demos.avgDemosInflicted),
      },
      {
        key: "demosTaken",
        label: "Demos Taken / Game",
        value: fmtDemoAvg(demos.avgDemosTaken),
      },
    ];
  }
  return [
    {
      key: "demosInflicted",
      label: "Total Demos",
      value: fmtDemo(demos.demolitionsInflicted),
    },
    {
      key: "demosTaken",
      label: "Total Demos Taken",
      value: fmtDemo(demos.demolitionsTaken),
    },
  ];
}

/** Tournament MMR display — whole number, or "—" when missing. */
export function fmtMmr(rating: number | null | undefined): string {
  if (rating == null || !Number.isFinite(rating)) return "—";
  return fmtNum(rating);
}

/**
 * Build the six team performance cards for the Per Game / Totals toggle.
 * First row: Combined Score, Goals For, Goals Against.
 * Second row: Assists, Saves, Shots, Shooting %.
 * Goals For/Against use authoritative game scores; combined score, assists,
 * saves, shots come from summed player statistics. Shooting % is always
 * player goals / player shots (never averaged per game).
 */
export interface TeamPerfInput {
  playerScore: number;
  goalsFor: number;
  goalsAgainst: number;
  assists: number;
  saves: number;
  shots: number;
  playerGoals: number;
  gamesPlayed: number;
}

export function buildTeamPerfCards(
  t: TeamPerfInput,
  mode: StatDisplayMode,
): PerfStatCard[] {
  const gp = t.gamesPlayed;
  const pct = fmtPct(shootingPercentage(t.playerGoals, t.shots));
  if (mode === "perGame") {
    const div = (n: number) => fmtNum(gp > 0 ? n / gp : 0, 2);
    return [
      { key: "score", label: "Score / Game", value: div(t.playerScore) },
      { key: "goals", label: "Goals For / Game", value: div(t.goalsFor) },
      {
        key: "assists",
        label: "Goals Against / Game",
        value: div(t.goalsAgainst),
      },
      { key: "saves", label: "Assists / Game", value: div(t.assists) },
      { key: "shots", label: "Saves / Game", value: div(t.saves) },
      {
        key: "shootingPercentage",
        label: "Shots / Game",
        value: div(t.shots),
      },
      // Shooting % is appended as a 7th context value by callers when needed.
    ];
  }
  return [
    { key: "score", label: "Total Player Score", value: fmtNum(t.playerScore) },
    { key: "goals", label: "Goals For", value: fmtNum(t.goalsFor) },
    { key: "assists", label: "Goals Against", value: fmtNum(t.goalsAgainst) },
    { key: "saves", label: "Assists", value: fmtNum(t.assists) },
    { key: "shots", label: "Saves", value: fmtNum(t.saves) },
    { key: "shootingPercentage", label: "Shots", value: fmtNum(t.shots) },
  ];
}

/** Shooting-percentage card shared by both modes (always total goals/shots). */
export function shootingPctCard(goals: number, shots: number): PerfStatCard {
  return {
    key: "shootingPercentage",
    label: "Shooting Percentage",
    value: fmtPct(shootingPercentage(goals, shots)),
  };
}

/**
 * Build the two demolition performance cards for a team profile, following the
 * selected display mode. Team rates divide by complete-coverage TEAM GAMES for
 * that metric (not player appearances). `null` (no complete-coverage game)
 * renders as "—"; `0` is a verified zero. Coverage ("N of M games") is returned
 * alongside so the caller can label partial totals.
 */
export interface TeamDemoCardsResult {
  cards: PerfStatCard[];
  /** "N of M games" for the inflicted metric; M is eligible team games. */
  inflictedCoverage: string;
  /** "N of M games" for the taken metric. */
  takenCoverage: string;
  /** True when at least one eligible game exists for that metric. */
  hasInflictedCoverage: boolean;
  hasTakenCoverage: boolean;
}

function fmtCoverageN(covered: number, eligible: number): string {
  if (eligible === 0) return "—";
  return `${covered} of ${eligible} game${eligible === 1 ? "" : "s"}`;
}

export function buildTeamDemoPerfCards(
  demos: {
    demolitionsInflicted: number | null;
    demolitionsTaken: number | null;
    avgDemosInflicted: number | null;
    avgDemosTaken: number | null;
    demosInflictedCoveredGames: number;
    demosTakenCoveredGames: number;
    demosEligibleTeamGames: number;
  },
  mode: StatDisplayMode,
): TeamDemoCardsResult {
  const cards: PerfStatCard[] =
    mode === "perGame"
      ? [
          {
            key: "demosInflicted",
            label: "Demos / Game",
            value: fmtDemo(demos.avgDemosInflicted),
          },
          {
            key: "demosTaken",
            label: "Demos Taken / Game",
            value: fmtDemo(demos.avgDemosTaken),
          },
        ]
      : [
          {
            key: "demosInflicted",
            label: "Total Demos",
            value: fmtDemo(demos.demolitionsInflicted),
          },
          {
            key: "demosTaken",
            label: "Total Demos Taken",
            value: fmtDemo(demos.demolitionsTaken),
          },
        ];
  return {
    cards,
    inflictedCoverage: fmtCoverageN(
      demos.demosInflictedCoveredGames,
      demos.demosEligibleTeamGames,
    ),
    takenCoverage: fmtCoverageN(
      demos.demosTakenCoveredGames,
      demos.demosEligibleTeamGames,
    ),
    hasInflictedCoverage: demos.demosInflictedCoveredGames > 0,
    hasTakenCoverage: demos.demosTakenCoveredGames > 0,
  };
}

/**
 * Build the six player-leader performance cards for a team's leaders section.
 * Uses a single TeamLeader's totals; per-game divides by gamesPlayed.
 */
export function buildLeaderPerfCards(
  l: {
    score: number;
    goals: number;
    assists: number;
    saves: number;
    shots: number;
    shootingPercentage: number;
    gamesPlayed: number;
  },
  mode: StatDisplayMode,
): PerfStatCard[] {
  return buildPerfCards(
    {
      gamesPlayed: l.gamesPlayed,
      totalScore: l.score,
      goals: l.goals,
      assists: l.assists,
      saves: l.saves,
      shots: l.shots,
      shootingPercentage: l.shootingPercentage,
    } as Parameters<typeof buildPerfCards>[0],
    mode,
  );
}
