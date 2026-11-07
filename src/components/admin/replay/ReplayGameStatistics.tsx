/**
 * ReplayGameStatistics — Section 4: per-game statistics as accordions.
 *
 * Renders the ordered MIXED series (replay + manual games) in ONE list using
 * stable local ids as identity. Replay games keep their parser game_number
 * internally (for gameStates/demoOverrides lookups); the displayed game number
 * is derived from the ordered position only (1..N). Manual games are inserted,
 * edited, removed, and reordered here; their player mappings, edits,
 * exclusions, raw evidence, and independent file hashes are never disturbed
 * because identity is the stable local id, never the display number.
 *
 * "Add Manual Game" mounts ManualGameForm with a chosen insertion position.
 * Replay/Manual badges distinguish sources. Move up/down reorders; remove
 * deletes a manual game (replay games cannot be removed here — they come from
 * uploaded files). The final ordered list is the single source of truth the
 * submission builder consumes; nothing is appended at the end or maintained
 * in a separate order.
 *
 * DEM/TAKEN override controls (DemoOverrideControl) are mounted for replay
 * games on both desktop (PlayerRow) and mobile (PlayerCard), wired to the
 * exact demoOverrides state the import builder consumes. The original parser
 * value/status stays visible; spectator inputs stay disabled; the parser
 * object is never mutated.
 */
import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  Plus,
  FileSpreadsheet,
} from "lucide-react";
import type { ReplayGame, ReplayPlayer } from "@/lib/replay/types";
import type { PlayerMappingState } from "./ReplayPlayerMapping";
import { friendlyMapName, type GameReviewState } from "./reviewHelpers";
import { PlayerRow, PlayerCard, type StatField } from "./ReplayStatCells";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ManualGameForm } from "./ManualGameForm";
import { ManualGameCard, SourceBadge } from "./ManualGameCard";
import {
  type SeriesGame,
  type ManualGameEntry,
  type StableGameId,
  insertManualGame,
  removeGame,
  moveGame,
  replaceManualGame,
} from "@/lib/replay/mixedSeries";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";
import type { EligiblePlayer } from "@/lib/supabase/statistics";
import type { PlayerDemoOverrides } from "@/lib/replay/demoOverrides";

export interface ReplayGameStatisticsProps {
  games: ReplayGame[];
  gameStates: Record<number, GameReviewState>;
  contractVersion: string;
  onGameChange: (gameNumber: number, next: GameReviewState) => void;
  disabled?: boolean;
  /** Ordered mixed series (replay + manual). Single source of truth for order. */
  series?: SeriesGame[];
  onSeriesChange?: (next: SeriesGame[]) => void;
  /** Per-game demo overrides keyed by parser game_number then replay_name. */
  demoOverrides?: Record<number, Record<string, PlayerDemoOverrides>>;
  onDemoOverridesChange?: (
    next: Record<number, Record<string, PlayerDemoOverrides>>,
  ) => void;
  teamOptions?: SeasonTeamOption[];
  eligiblePlayers?: EligiblePlayer[];
  defaultBlueId?: string;
  defaultOrangeId?: string;
  bestOf?: number;
  onOpenCsvModal?: () => void;
}

export function ReplayGameStatistics({
  games,
  gameStates,
  contractVersion,
  onGameChange,
  disabled = false,
  series,
  onSeriesChange,
  demoOverrides,
  onDemoOverridesChange,
  teamOptions,
  eligiblePlayers,
  defaultBlueId,
  defaultOrangeId,
  bestOf,
  onOpenCsvModal,
}: ReplayGameStatisticsProps) {
  const ordered: SeriesGame[] = useMemo(
    () =>
      series ??
      games.map((g) => ({
        kind: "replay" as const,
        stableId: `replay:${g.game_number}`,
        replay: g,
      })),
    [series, games],
  );

  const [openStableId, setOpenStableId] = useState<StableGameId | null>(
    ordered[0]?.stableId ?? null,
  );
  const [pendingSpectator, setPendingSpectator] = useState<{
    gameNumber: number;
    replayName: string;
  } | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [insertAfterIndex, setInsertAfterIndex] = useState(0);

  const setStat = (
    gameNumber: number,
    replayName: string,
    field: StatField,
    value: number,
  ) => {
    const st = gameStates[gameNumber];
    if (!st) return;
    const existing = st.players[replayName];
    if (!existing) return;
    onGameChange(gameNumber, {
      ...st,
      players: {
        ...st.players,
        [replayName]: {
          ...existing,
          edited: { ...existing.edited, [field]: value },
        },
      },
    });
  };

  const setDemoOverride = (
    gameNumber: number,
    replayName: string,
    next: PlayerDemoOverrides,
  ) => {
    if (!onDemoOverridesChange) return;
    const gameMap = demoOverrides?.[gameNumber] ?? {};
    onDemoOverridesChange({
      ...(demoOverrides ?? {}),
      [gameNumber]: { ...gameMap, [replayName]: next },
    });
  };

  const markSpectator = (gameNumber: number, replayName: string) => {
    const st = gameStates[gameNumber];
    if (!st) return;
    const existing = st.players[replayName];
    if (!existing) return;
    onGameChange(gameNumber, {
      ...st,
      players: {
        ...st.players,
        [replayName]: {
          ...existing,
          spectator: true,
          excludedFromGame: false,
          excludeReason: null,
        },
      },
    });
  };

  const restoreParticipant = (gameNumber: number, replayName: string) => {
    const st = gameStates[gameNumber];
    if (!st) return;
    const existing = st.players[replayName];
    if (!existing) return;
    onGameChange(gameNumber, {
      ...st,
      players: {
        ...st.players,
        [replayName]: {
          ...existing,
          spectator: false,
          excludedFromGame: false,
          excludeReason: null,
        },
      },
    });
  };

  const toggleExclude = (
    gameNumber: number,
    replayName: string,
    excluded: boolean,
  ) => {
    const st = gameStates[gameNumber];
    if (!st) return;
    const existing = st.players[replayName];
    if (!existing) return;
    onGameChange(gameNumber, {
      ...st,
      players: {
        ...st.players,
        [replayName]: {
          ...existing,
          excludedFromGame: excluded,
          spectator: excluded ? false : existing.spectator,
          excludeReason: excluded
            ? (existing.excludeReason ??
              "Excluded from this game by administrator")
            : existing.excludeReason,
        },
      },
    });
  };

  const requestSpectator = (gameNumber: number, p: ReplayPlayer) => {
    const st = gameStates[gameNumber];
    const ps = st?.players[p.replay_name];
    const observedCar =
      (p.team_color === "blue" || p.team_color === "orange") &&
      (p.participation?.status ?? "car_observed") === "car_observed" &&
      !ps?.excludedFromGame;
    if (observedCar) {
      setPendingSpectator({ gameNumber, replayName: p.replay_name });
    } else {
      markSpectator(gameNumber, p.replay_name);
    }
  };

  const canAddManual =
    !!onSeriesChange &&
    !!teamOptions &&
    teamOptions.length >= 2 &&
    (!bestOf || ordered.length < bestOf);

  const handleManualSubmit = (entry: Omit<ManualGameEntry, "stableId">) => {
    if (!onSeriesChange) return;
    const { series: next } = insertManualGame(
      ordered,
      entry,
      insertAfterIndex + 1,
    );
    onSeriesChange(next);
    setManualOpen(false);
  };

  const handleRemoveManual = (stableId: StableGameId) => {
    if (!onSeriesChange) return;
    onSeriesChange(removeGame(ordered, stableId));
    if (openStableId === stableId) setOpenStableId(null);
  };

  const handleMove = (from: number, to: number) => {
    if (!onSeriesChange) return;
    onSeriesChange(moveGame(ordered, from, to));
  };

  const handleEditManual = (
    stableId: StableGameId,
    next: Omit<ManualGameEntry, "stableId">,
  ) => {
    if (!onSeriesChange) return;
    onSeriesChange(replaceManualGame(ordered, stableId, next));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-display text-sm font-bold text-foreground">
          Game Statistics
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenCsvModal && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenCsvModal}
              disabled={disabled}
              className="touch-target"
            >
              <FileSpreadsheet className="h-4 w-4" /> Import Scoreboard CSV
            </Button>
          )}
          {canAddManual && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setInsertAfterIndex(ordered.length - 1);
                setManualOpen(true);
              }}
              disabled={disabled}
              className="touch-target"
            >
              <Plus className="h-4 w-4" /> Add Manual Game
            </Button>
          )}
        </div>
      </div>
      <ul className="space-y-2">
        {ordered.map((sg, index) => {
          const displayNumber = index + 1;
          const isOpen = openStableId === sg.stableId;
          if (sg.kind === "manual") {
            return (
              <ManualGameCard
                key={sg.stableId}
                stableId={sg.stableId}
                displayNumber={displayNumber}
                manual={sg.manual}
                teamOptions={teamOptions ?? []}
                eligiblePlayers={eligiblePlayers ?? []}
                defaultBlueId={defaultBlueId}
                defaultOrangeId={defaultOrangeId}
                isOpen={isOpen}
                onToggle={() => setOpenStableId(isOpen ? null : sg.stableId)}
                onRemove={() => handleRemoveManual(sg.stableId)}
                onMoveUp={() => handleMove(index, index - 1)}
                onMoveDown={() => handleMove(index, index + 1)}
                onEdit={(next) => handleEditManual(sg.stableId, next)}
                canMoveUp={index > 0}
                canMoveDown={index < ordered.length - 1}
                disabled={disabled}
              />
            );
          }
          const g = sg.replay;
          const st = gameStates[g.game_number];
          const teamMapped =
            st &&
            st.blueSeasonTeamId &&
            st.orangeSeasonTeamId &&
            st.blueSeasonTeamId !== st.orangeSeasonTeamId;
          const playersMapped = g.players.every(
            (p) =>
              st?.players[p.replay_name]?.spectator ||
              st?.players[p.replay_name]?.excludedFromGame ||
              st?.players[p.replay_name]?.mappedPlayerId,
          );
          const gameDemoOverrides = demoOverrides?.[g.game_number];
          return (
            <li
              key={sg.stableId}
              className="rounded-lg border border-border bg-card-grad card-edge"
            >
              <header
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                role="button"
                tabIndex={0}
                onClick={() => setOpenStableId(isOpen ? null : sg.stableId)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setOpenStableId(isOpen ? null : sg.stableId);
                  }
                }}
              >
                <div className="flex items-center gap-2">
                  {isOpen ? (
                    <ChevronDown className="h-4 w-4 text-muted" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-muted" />
                  )}
                  <span className="font-mono text-xs text-muted">
                    Game {displayNumber}
                  </span>
                  <SourceBadge kind="replay" />
                  <span className="text-sm font-semibold text-foreground">
                    {friendlyMapName(g.map_code)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-foreground">
                    {g.final_score.blue}–{g.final_score.orange}
                  </span>
                  {!teamMapped && (
                    <Badge tone="warning">Needs team mapping</Badge>
                  )}
                  {teamMapped && !playersMapped && (
                    <Badge tone="warning">Needs player mapping</Badge>
                  )}
                  {teamMapped && playersMapped && (
                    <Badge tone="success">Complete</Badge>
                  )}
                </div>
              </header>

              {isOpen && (
                <div className="space-y-4 border-t border-border px-4 py-3">
                  <div className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
                    <table className="w-full min-w-[980px] border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted">
                          <th className="px-2 py-2 font-semibold">Player</th>
                          <th className="px-2 py-2 font-semibold">Team</th>
                          <th className="px-2 py-2 text-right font-semibold">
                            Score
                          </th>
                          <th className="px-2 py-2 text-right font-semibold">
                            Goals
                          </th>
                          <th className="px-2 py-2 text-right font-semibold">
                            Assists
                          </th>
                          <th className="px-2 py-2 text-right font-semibold">
                            Saves
                          </th>
                          <th className="px-2 py-2 text-right font-semibold">
                            Shots
                          </th>
                          <th className="px-2 py-2 text-right font-semibold">
                            Shot %
                          </th>
                          <th
                            className="px-2 py-2 text-right font-semibold"
                            title="Demolitions inflicted"
                          >
                            DEM
                          </th>
                          <th
                            className="px-2 py-2 text-right font-semibold"
                            title="Demolitions taken"
                          >
                            TAKEN
                          </th>
                          <th className="px-2 py-2 text-right font-semibold">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.players.map((p) => {
                          const ps = st?.players[p.replay_name];
                          if (!ps) return null;
                          return (
                            <PlayerRow
                              key={p.replay_name}
                              player={p}
                              state={ps}
                              onStat={(field, v) =>
                                setStat(g.game_number, p.replay_name, field, v)
                              }
                              onSpectator={() =>
                                requestSpectator(g.game_number, p)
                              }
                              onRestoreParticipant={() =>
                                restoreParticipant(g.game_number, p.replay_name)
                              }
                              onExclude={(excluded) =>
                                toggleExclude(
                                  g.game_number,
                                  p.replay_name,
                                  excluded,
                                )
                              }
                              disabled={disabled}
                              demoOverrides={gameDemoOverrides?.[p.replay_name]}
                              onDemoOverrideChange={(next) =>
                                setDemoOverride(
                                  g.game_number,
                                  p.replay_name,
                                  next,
                                )
                              }
                            />
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="space-y-3 sm:hidden">
                    {g.players.map((p) => {
                      const ps = st?.players[p.replay_name];
                      if (!ps) return null;
                      return (
                        <PlayerCard
                          key={p.replay_name}
                          player={p}
                          state={ps}
                          onStat={(field, v) =>
                            setStat(g.game_number, p.replay_name, field, v)
                          }
                          onSpectator={() => requestSpectator(g.game_number, p)}
                          onRestoreParticipant={() =>
                            restoreParticipant(g.game_number, p.replay_name)
                          }
                          onExclude={(excluded) =>
                            toggleExclude(
                              g.game_number,
                              p.replay_name,
                              excluded,
                            )
                          }
                          disabled={disabled}
                          demoOverrides={gameDemoOverrides?.[p.replay_name]}
                          onDemoOverrideChange={(next) =>
                            setDemoOverride(g.game_number, p.replay_name, next)
                          }
                        />
                      );
                    })}
                  </div>

                  <TechnicalDetails
                    game={g}
                    contractVersion={contractVersion}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <AlertDialog
        open={!!pendingSpectator}
        onOpenChange={(open) => {
          if (!open) setPendingSpectator(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark as Spectator?</AlertDialogTitle>
            <AlertDialogDescription>
              This entry has an observed participating car. Marking it as a
              spectator excludes it from this game's official statistics, MVP
              selection, participant counts, and player/team aggregates. The
              game must still satisfy six distinct participants (3 per team).
              This affects only this replay/game and never changes the player's
              global profile or roster membership.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 p-3 text-[11px] text-warning">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              The lineup must still contain six distinct participants. Excluding
              a real participant may leave the game incomplete and block import.
            </span>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingSpectator) {
                  markSpectator(
                    pendingSpectator.gameNumber,
                    pendingSpectator.replayName,
                  );
                }
                setPendingSpectator(null);
              }}
            >
              Mark as Spectator
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {manualOpen && teamOptions && teamOptions.length >= 2 && (
        <Dialog open onOpenChange={(o) => !o && setManualOpen(false)}>
          <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>Add Manual Game</DialogTitle>
              <DialogDescription>
                Enter a game from a postgame scoreboard when its replay is
                unavailable. It will be inserted at position{" "}
                {insertAfterIndex + 2} in the ordered series.
              </DialogDescription>
            </DialogHeader>
            <ManualGameForm
              teamOptions={teamOptions}
              eligiblePlayers={eligiblePlayers ?? []}
              defaultBlueId={defaultBlueId ?? teamOptions[0].id}
              defaultOrangeId={
                defaultOrangeId ?? teamOptions[1]?.id ?? teamOptions[0].id
              }
              insertAfterGameNumber={insertAfterIndex + 1}
              onCancel={() => setManualOpen(false)}
              onSubmit={handleManualSubmit}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function TechnicalDetails({
  game,
  contractVersion,
}: {
  game: ReplayGame;
  contractVersion: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-md border border-border/60 bg-card-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
      >
        {open ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
        Technical Details
      </button>
      {open && (
        <dl className="grid grid-cols-1 gap-x-4 gap-y-1 px-3 pb-3 text-[11px] sm:grid-cols-2">
          <Detail label="Source filename" value={game.source_file_name} />
          <Detail label="SHA-256" value={game.replay_hash_sha256} mono />
          <Detail label="Raw map code" value={game.map_code ?? "—"} mono />
          <Detail
            label="Raw replay date"
            value={game.played_at_local ?? "—"}
            mono
          />
          <Detail label="Parser version" value={contractVersion} mono />
          <Detail label="Replay ID" value={game.replay_id ?? "—"} mono />
        </dl>
      )}
    </div>
  );
}

function Detail({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-wide text-muted">
        {label}
      </dt>
      <dd
        className={`truncate text-secondary ${mono ? "font-mono" : ""}`}
        title={value}
      >
        {value}
      </dd>
    </div>
  );
}

function Badge({
  tone,
  children,
}: {
  tone: "success" | "warning";
  children: React.ReactNode;
}) {
  const cls =
    tone === "success"
      ? "border-success/30 bg-success/10 text-success"
      : "border-warning/30 bg-warning/10 text-warning";
  return (
    <span
      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${cls}`}
    >
      {children}
    </span>
  );
}
