/**
 * DashboardStatLeaders — six per-game/totals leaderboard cards in a 3×2 grid.
 *
 * Visual 2.0: each category has its own accent color, gradient top edge,
 * colored icon container, gold/silver/bronze medallions for the top three,
 * 24px team logos, and a proportional mini performance bar behind each value.
 * Per Game is the default. Player names link to profiles; logos link to teams.
 */
import { Link } from "react-router-dom";
import { TeamLogoMark } from "@/components/public/TeamLogoMark";
import { StatModeToggle } from "@/components/public/StatModeToggle";
import {
  teamSlugForSeasonTeam,
  type PlayerLeaderRow,
} from "@/lib/league/publicStats";
import { fmtNum, fmtPct } from "@/lib/league/publicStatsHelpers";
import type { StatDisplayMode } from "@/lib/league/statDisplay";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { cn } from "@/lib/utils";

export type LeaderCat =
  "score" | "goals" | "assists" | "saves" | "shots" | "shootingPercentage";

export interface DashboardStatLeadersProps {
  leaders: PlayerLeaderRow[];
  indexes: SnapshotIndexes;
  mode: StatDisplayMode;
  onModeChange: (m: StatDisplayMode) => void;
  minGames: number;
}

type Accent = "blue" | "cyan" | "purple" | "blue2" | "magenta" | "gold";

interface CatDef {
  key: LeaderCat;
  perGameLabel: string;
  totalsLabel: string;
  accent: Accent;
  value: (l: PlayerLeaderRow, mode: StatDisplayMode) => string;
  raw: (l: PlayerLeaderRow, mode: StatDisplayMode) => number;
}

const CATS: CatDef[] = [
  {
    key: "score",
    perGameLabel: "Score / Game",
    totalsLabel: "Total Score",
    accent: "blue",
    value: (l, m) =>
      m === "perGame"
        ? fmtNum(l.gamesPlayed > 0 ? l.totalScore / l.gamesPlayed : 0, 2)
        : fmtNum(l.totalScore),
    raw: (l, m) =>
      m === "perGame"
        ? l.gamesPlayed > 0
          ? l.totalScore / l.gamesPlayed
          : 0
        : l.totalScore,
  },
  {
    key: "goals",
    perGameLabel: "Goals / Game",
    totalsLabel: "Goals",
    accent: "cyan",
    value: (l, m) =>
      m === "perGame"
        ? fmtNum(l.gamesPlayed > 0 ? l.goals / l.gamesPlayed : 0, 2)
        : fmtNum(l.goals),
    raw: (l, m) =>
      m === "perGame"
        ? l.gamesPlayed > 0
          ? l.goals / l.gamesPlayed
          : 0
        : l.goals,
  },
  {
    key: "assists",
    perGameLabel: "Assists / Game",
    totalsLabel: "Assists",
    accent: "purple",
    value: (l, m) =>
      m === "perGame"
        ? fmtNum(l.gamesPlayed > 0 ? l.assists / l.gamesPlayed : 0, 2)
        : fmtNum(l.assists),
    raw: (l, m) =>
      m === "perGame"
        ? l.gamesPlayed > 0
          ? l.assists / l.gamesPlayed
          : 0
        : l.assists,
  },
  {
    key: "saves",
    perGameLabel: "Saves / Game",
    totalsLabel: "Saves",
    accent: "blue2",
    value: (l, m) =>
      m === "perGame"
        ? fmtNum(l.gamesPlayed > 0 ? l.saves / l.gamesPlayed : 0, 2)
        : fmtNum(l.saves),
    raw: (l, m) =>
      m === "perGame"
        ? l.gamesPlayed > 0
          ? l.saves / l.gamesPlayed
          : 0
        : l.saves,
  },
  {
    key: "shots",
    perGameLabel: "Shots / Game",
    totalsLabel: "Shots",
    accent: "magenta",
    value: (l, m) =>
      m === "perGame"
        ? fmtNum(l.gamesPlayed > 0 ? l.shots / l.gamesPlayed : 0, 2)
        : fmtNum(l.shots),
    raw: (l, m) =>
      m === "perGame"
        ? l.gamesPlayed > 0
          ? l.shots / l.gamesPlayed
          : 0
        : l.shots,
  },
  {
    key: "shootingPercentage",
    perGameLabel: "Shooting Percentage",
    totalsLabel: "Shooting Percentage",
    accent: "gold",
    value: (l) => fmtPct(l.shootingPercentage),
    raw: (l) => l.shootingPercentage,
  },
];

const ACCENT_EDGE: Record<Accent, string> = {
  blue: "edge-accent-blue",
  cyan: "edge-accent-cyan",
  purple: "edge-accent-purple",
  blue2: "edge-accent-blue",
  magenta: "edge-accent-magenta",
  gold: "edge-accent-gold",
};
const ACCENT_ICON: Record<Accent, string> = {
  blue: "text-electric-blue",
  cyan: "text-primary",
  purple: "text-purple",
  blue2: "text-primary-2",
  magenta: "text-magenta",
  gold: "text-gold",
};
const ACCENT_VALUE: Record<Accent, string> = {
  blue: "text-electric-blue",
  cyan: "text-primary",
  purple: "text-purple",
  blue2: "text-primary-2",
  magenta: "text-magenta",
  gold: "text-gold",
};

function medalClass(i: number): string {
  if (i === 0) return "medallion medallion-gold";
  if (i === 1) return "medallion medallion-silver";
  if (i === 2) return "medallion medallion-bronze";
  return "medallion medallion-default";
}

export function DashboardStatLeaders({
  leaders,
  indexes,
  mode,
  onModeChange,
  minGames,
}: DashboardStatLeadersProps) {
  const eligible = leaders.filter((l) => l.gamesPlayed >= minGames);

  return (
    <section className="surface-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-display text-sm font-bold text-foreground">
          Season Stat Leaders
        </h2>
        <StatModeToggle value={mode} onChange={onModeChange} />
      </div>
      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
        {CATS.map((cat) => {
          const top = [...eligible]
            .sort((a, b) => cat.raw(b, mode) - cat.raw(a, mode))
            .slice(0, 3);
          const max = top.length > 0 ? cat.raw(top[0], mode) : 0;
          return (
            <div
              key={cat.key}
              className={cn(
                "card-interactive relative overflow-hidden p-3",
                ACCENT_EDGE[cat.accent],
              )}
            >
              <p
                className={cn(
                  "mb-2.5 text-[10px] font-bold uppercase tracking-wide",
                  ACCENT_ICON[cat.accent],
                )}
              >
                {mode === "perGame" ? cat.perGameLabel : cat.totalsLabel}
              </p>
              {top.length === 0 ? (
                <p className="py-2 text-center text-xs text-muted">
                  No eligible players
                </p>
              ) : (
                <ol className="space-y-2">
                  {top.map((l, i) => {
                    const tslug = teamSlugForSeasonTeam(l.teamId, indexes);
                    const pct =
                      max > 0 ? Math.max(0, (cat.raw(l, mode) / max) * 100) : 0;
                    return (
                      <li
                        key={l.playerId}
                        className="group/row flex items-center gap-2"
                      >
                        <span className={medalClass(i)}>{i + 1}</span>
                        {tslug ? (
                          <Link
                            to={`/teams/${tslug}`}
                            aria-label={`${l.displayName}'s team`}
                          >
                            <TeamLogoMark
                              seasonTeamId={l.teamId}
                              indexes={indexes}
                              className="h-6 w-6 transition-transform group-hover/row:scale-105"
                            />
                          </Link>
                        ) : (
                          <TeamLogoMark
                            seasonTeamId={l.teamId}
                            indexes={indexes}
                            className="h-6 w-6"
                          />
                        )}
                        <Link
                          to={`/players/${l.slug ?? l.playerId}`}
                          className="min-w-0 flex-1 truncate text-sm font-medium text-foreground hover:text-primary"
                        >
                          {l.displayName}
                        </Link>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span
                            className={cn(
                              "text-sm font-bold tnum",
                              ACCENT_VALUE[cat.accent],
                            )}
                          >
                            {cat.value(l, mode)}
                          </span>
                          <span className="mini-bar w-16">
                            <span
                              style={{
                                width: `${pct}%`,
                                background: "var(--gradient-primary)",
                              }}
                            />
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
