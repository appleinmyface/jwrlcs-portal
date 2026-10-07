/**
 * ReplayTeamMapping — Section 2: dedicated team-mapping workspace.
 *
 * Shows the two scheduled-match teams at the top. Game 1's Blue/Orange
 * assignment can be copied to every game via "Apply this mapping to all
 * games". Below, one compact row per game with its own Blue/Orange assignment
 * and Swap control — because teams may change colors between games.
 *
 * Prevents: the same team on both colors, a team outside the scheduled match,
 * and completion while any game remains unmapped.
 */
import { ArrowLeftRight, CopyCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";
import type { GameReviewState } from "./reviewHelpers";

export interface ReplayTeamMappingProps {
  games: {
    game_number: number;
    final_score: { blue: number; orange: number };
  }[];
  gameStates: Record<number, GameReviewState>;
  home: SeasonTeamOption | undefined;
  away: SeasonTeamOption | undefined;
  onChange: (gameNumber: number, next: GameReviewState) => void;
  disabled?: boolean;
}

export function ReplayTeamMapping({
  games,
  gameStates,
  home,
  away,
  onChange,
  disabled = false,
}: ReplayTeamMappingProps) {
  const teamOptions = [home, away].filter(Boolean) as SeasonTeamOption[];

  const applyToAll = () => {
    const first = games[0];
    if (!first) return;
    const st = gameStates[first.game_number];
    if (!st || !st.blueSeasonTeamId || !st.orangeSeasonTeamId) return;
    for (const g of games) {
      onChange(g.game_number, {
        ...gameStates[g.game_number],
        blueSeasonTeamId: st.blueSeasonTeamId,
        orangeSeasonTeamId: st.orangeSeasonTeamId,
      });
    }
  };

  const firstState = games[0] ? gameStates[games[0].game_number] : undefined;
  const canApplyAll =
    !!firstState &&
    !!firstState.blueSeasonTeamId &&
    !!firstState.orangeSeasonTeamId &&
    firstState.blueSeasonTeamId !== firstState.orangeSeasonTeamId;

  const mappedCount = games.filter((g) => {
    const st = gameStates[g.game_number];
    return (
      st &&
      st.blueSeasonTeamId &&
      st.orangeSeasonTeamId &&
      st.blueSeasonTeamId !== st.orangeSeasonTeamId
    );
  }).length;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-card-grad card-edge p-4">
        <h3 className="text-display text-sm font-bold text-foreground">
          Scheduled Teams
        </h3>
        <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {teamOptions.map((t) => (
            <div
              key={t.id}
              className="rounded-md border border-border bg-card-2 px-3 py-2"
            >
              <p className="text-[10px] uppercase tracking-wide text-muted">
                {t.id === home?.id ? "Home" : "Away"}
              </p>
              <p className="truncate text-sm font-semibold text-foreground">
                {t.team.name}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Game 1 quick-assign + apply to all */}
      <div className="rounded-lg border border-border bg-card-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-secondary">Game 1 mapping</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={applyToAll}
            disabled={disabled || !canApplyAll}
            className="touch-target h-9"
            title="Copy Game 1 Blue/Orange to every game"
          >
            <CopyCheck className="h-3.5 w-3.5" /> Apply this mapping to all
            games
          </Button>
        </div>
        {games[0] && (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TeamSelect
              label="Blue side (Game 1)"
              value={gameStates[games[0].game_number]?.blueSeasonTeamId ?? ""}
              onChange={(v) =>
                onChange(games[0].game_number, {
                  ...(gameStates[games[0].game_number] ?? emptyState()),
                  blueSeasonTeamId: v,
                })
              }
              options={teamOptions}
              disabled={disabled}
            />
            <TeamSelect
              label="Orange side (Game 1)"
              value={gameStates[games[0].game_number]?.orangeSeasonTeamId ?? ""}
              onChange={(v) =>
                onChange(games[0].game_number, {
                  ...(gameStates[games[0].game_number] ?? emptyState()),
                  orangeSeasonTeamId: v,
                })
              }
              options={teamOptions}
              disabled={disabled}
            />
          </div>
        )}
      </div>

      {/* Per-game compact rows */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-secondary">
            Per-game mapping
          </p>
          <span className="text-[11px] text-muted">
            {mappedCount}/{games.length} mapped
          </span>
        </div>
        <ul className="space-y-2">
          {games.map((g) => {
            const st = gameStates[g.game_number] ?? emptyState();
            const blueName = st.blueSeasonTeamId
              ? teamName(st.blueSeasonTeamId, teamOptions)
              : "TBD";
            const orangeName = st.orangeSeasonTeamId
              ? teamName(st.orangeSeasonTeamId, teamOptions)
              : "TBD";
            const swap = () =>
              onChange(g.game_number, {
                ...st,
                blueSeasonTeamId: st.orangeSeasonTeamId,
                orangeSeasonTeamId: st.blueSeasonTeamId,
              });
            const sameTeam =
              st.blueSeasonTeamId &&
              st.orangeSeasonTeamId &&
              st.blueSeasonTeamId === st.orangeSeasonTeamId;
            return (
              <li
                key={g.game_number}
                className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-card-2 px-3 py-2"
              >
                <span className="font-mono text-xs font-bold text-muted">
                  Game {g.game_number}
                </span>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-xs">
                  <span className="rounded border border-primary-2/40 bg-primary-2/10 px-2 py-0.5 text-foreground">
                    Blue: {blueName}
                  </span>
                  <span className="text-muted">vs</span>
                  <span className="rounded border border-warning/30 bg-warning/10 px-2 py-0.5 text-foreground">
                    Orange: {orangeName}
                  </span>
                  <span className="text-muted">
                    ({g.final_score.blue}–{g.final_score.orange})
                  </span>
                  {sameTeam && (
                    <span className="text-destructive">
                      Same team on both sides
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Blue team for game ${g.game_number}`}
                    value={st.blueSeasonTeamId}
                    onChange={(e) =>
                      onChange(g.game_number, {
                        ...st,
                        blueSeasonTeamId: e.target.value,
                      })
                    }
                    disabled={disabled}
                    className="h-9 rounded-md border border-border bg-card-2 px-2 text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Blue…</option>
                    {teamOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.team.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`Orange team for game ${g.game_number}`}
                    value={st.orangeSeasonTeamId}
                    onChange={(e) =>
                      onChange(g.game_number, {
                        ...st,
                        orangeSeasonTeamId: e.target.value,
                      })
                    }
                    disabled={disabled}
                    className="h-9 rounded-md border border-border bg-card-2 px-2 text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Orange…</option>
                    {teamOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.team.name}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={swap}
                    disabled={disabled}
                    className="touch-target h-9 w-9 p-0"
                    aria-label={`Swap teams for game ${g.game_number}`}
                    title="Swap teams"
                  >
                    <ArrowLeftRight className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function emptyState(): GameReviewState {
  return {
    blueSeasonTeamId: "",
    orangeSeasonTeamId: "",
    players: {},
    warningsAcknowledged: {},
  };
}

function teamName(id: string, options: SeasonTeamOption[]): string {
  return options.find((o) => o.id === id)?.team.name ?? "TBD";
}

function TeamSelect({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: SeasonTeamOption[];
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px] text-muted">{label}</Label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="flex h-9 w-full rounded-md border border-border bg-card-2 px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="">Select team…</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.team.name}
          </option>
        ))}
      </select>
    </div>
  );
}
