/**
 * TeamLeadersSection — the "Team Leaders" sidebar card for TeamProfile.
 * Extracted to keep TeamProfile within the per-file line limit. Renders the
 * per-category leader rows (Score, Goals, Assists, Saves, Shots, Shot %, MVPs,
 * Demos) using the shared TeamLeaderRow + TeamDemoLeaderRow presentational
 * helpers and the real TeamLeader shape.
 */
import {
  Star,
  Trophy,
  Goal,
  Shield,
  Target,
  BarChart3,
} from "lucide-react";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import { fmtNum, fmtPct, playerDisplayName } from "@/lib/league/publicStats";
import type { StatDisplayMode } from "@/lib/league/statDisplay";
import { StatModeToggle } from "@/components/public/StatModeToggle";
import {
  TeamLeaderRow,
  TeamDemoLeaderRow,
} from "@/components/team/teamPerformanceBits";
import type { TeamLeader } from "@/lib/league/teamStats";

export function TeamLeadersSection({
  leaders,
  mode,
  setMode,
  indexes,
}: {
  leaders: TeamLeader[];
  mode: StatDisplayMode;
  setMode: (m: StatDisplayMode) => void;
  indexes: SnapshotIndexes;
}) {
  return (
    <section className="rounded-lg border border-border bg-card-grad card-edge p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-display text-sm font-bold text-foreground">
          Team Leaders
        </h2>
        <StatModeToggle value={mode} onChange={setMode} />
      </div>
      {leaders.length === 0 ? (
        <p className="text-sm text-muted">No statistics yet.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          <TeamLeaderRow
            label="Score"
            icon={BarChart3}
            leaders={leaders}
            mode={mode}
            indexes={indexes}
            nameFor={(l) => playerDisplayName(l.playerId, indexes)}
            pick={(l) =>
              mode === "perGame"
                ? fmtNum(l.gamesPlayed > 0 ? l.score / l.gamesPlayed : 0, 2)
                : fmtNum(l.score)
            }
          />
          <TeamLeaderRow
            label="Goals"
            icon={Goal}
            leaders={leaders}
            mode={mode}
            indexes={indexes}
            nameFor={(l) => playerDisplayName(l.playerId, indexes)}
            pick={(l) =>
              mode === "perGame"
                ? fmtNum(l.gamesPlayed > 0 ? l.goals / l.gamesPlayed : 0, 2)
                : fmtNum(l.goals)
            }
          />
          <TeamLeaderRow
            label="Assists"
            icon={BarChart3}
            leaders={leaders}
            mode={mode}
            indexes={indexes}
            nameFor={(l) => playerDisplayName(l.playerId, indexes)}
            pick={(l) =>
              mode === "perGame"
                ? fmtNum(l.gamesPlayed > 0 ? l.assists / l.gamesPlayed : 0, 2)
                : fmtNum(l.assists)
            }
          />
          <TeamLeaderRow
            label="Saves"
            icon={Shield}
            leaders={leaders}
            mode={mode}
            indexes={indexes}
            nameFor={(l) => playerDisplayName(l.playerId, indexes)}
            pick={(l) =>
              mode === "perGame"
                ? fmtNum(l.gamesPlayed > 0 ? l.saves / l.gamesPlayed : 0, 2)
                : fmtNum(l.saves)
            }
          />
          <TeamLeaderRow
            label="Shots"
            icon={Target}
            leaders={leaders}
            mode={mode}
            indexes={indexes}
            nameFor={(l) => playerDisplayName(l.playerId, indexes)}
            pick={(l) =>
              mode === "perGame"
                ? fmtNum(l.gamesPlayed > 0 ? l.shots / l.gamesPlayed : 0, 2)
                : fmtNum(l.shots)
            }
          />
          <TeamLeaderRow
            label="Shot %"
            icon={Target}
            leaders={leaders}
            mode={mode}
            indexes={indexes}
            nameFor={(l) => playerDisplayName(l.playerId, indexes)}
            pick={(l) => fmtPct(l.shootingPercentage)}
          />
          <TeamLeaderRow
            label="MVPs"
            icon={Trophy}
            leaders={leaders}
            mode="totals"
            indexes={indexes}
            nameFor={(l) => playerDisplayName(l.playerId, indexes)}
            pick={(l) => String(l.mvps)}
          />
          {/* Demolition leader — same scope + toggle as the other leaders.
              Eligible only on verified-sample games; the leading player is
              identified by name. Null (no verified sample) shows "—" not 0. */}
          <TeamDemoLeaderRow leaders={leaders} mode={mode} indexes={indexes} />
        </ul>
      )}
    </section>
  );
}

// Re-export the icon used in the hero so TeamProfile keeps a single import.
export { Star };
