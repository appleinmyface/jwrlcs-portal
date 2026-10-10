/**
 * ReplayGameStatistics — Section 4: per-game statistics as accordions.
 *
 * All games are collapsed by default except Game 1. Only the selected game
 * expands. Each collapsed header shows the score and mapping status. The
 * expanded view shows one compact table (Player | Team | Score | Goals |
 * Assists | Saves | Shots | Shot % | DEM | TAKEN | Actions) on desktop, and
 * per-player cards on mobile.
 *
 * Technical details (filename, full hash, raw map code, raw date, parser
 * version, replay id) live in a collapsed "Technical Details" area — never in
 * the main heading. Parsed values remain editable; shooting % is read-only;
 * goals > shots is allowed (a warning, not an error); edited values are
 * highlighted and show the original beside them.
 *
 * 0.3.0: DEM (demolitions inflicted) and TAKEN (demolitions taken) are
 * read-only, derived from the verified per-player demolition helpers; null
 * renders as "—" and a verified zero renders as 0. The table scrolls inside
 * its container and keeps at least 12px mobile page gutters. "Mark as
 * Spectator" excludes an entry from official statistics with the fixed audit
 * reason; an entry with an observed participating car requires a short
 * confirmation first. "Restore as Participant" reruns all validation.
 */
import { useState } from "react";
import { ChevronDown, ChevronRight, AlertTriangle } from "lucide-react";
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

export interface ReplayGameStatisticsProps {
  games: ReplayGame[];
  gameStates: Record<number, GameReviewState>;
  contractVersion: string;
  onGameChange: (gameNumber: number, next: GameReviewState) => void;
  disabled?: boolean;
}

export function ReplayGameStatistics({
  games,
  gameStates,
  contractVersion,
  onGameChange,
  disabled = false,
}: ReplayGameStatisticsProps) {
  const [openGame, setOpenGame] = useState<number | null>(
    games[0]?.game_number ?? null,
  );
  // Pending spectator-mark action awaiting confirmation (an entry with an
  // observed participating car must be confirmed before being excluded).
  const [pendingSpectator, setPendingSpectator] = useState<{
    gameNumber: number;
    replayName: string;
  } | null>(null);

  const setStat = (
    gameNumber: number,
    replayName: string,
    field: StatField,
    value: number,
  ) => {
    const st = gameStates[gameNumber];
    if (!st) return;
    const existing: PlayerMappingState | undefined = st.players[replayName];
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

  /** Apply "Mark as Spectator" to one entry in one game. */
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
          // Spectator is an exclusion with the fixed audit reason; it removes
          // the requirement to map the entry and never creates a stat row.
          spectator: true,
          excludedFromGame: false,
          excludeReason: null,
        },
      },
    });
  };

  /**
   * "Restore as Participant" — clears the spectator flag so the entry must
   * again satisfy participation, identity, team, and readiness checks. It
   * never fabricates missing car/team evidence; the parser record is unchanged.
   */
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

  /** Toggle the general "Exclude from this game" action (other reasons). */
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
          // Clearing spectator when using the general exclude keeps the two
          // exclusion modes mutually exclusive.
          spectator: excluded ? false : existing.spectator,
          excludeReason: excluded
            ? (existing.excludeReason ??
              "Excluded from this game by administrator")
            : existing.excludeReason,
        },
      },
    });
  };

  /** Request to mark an entry as a spectator; confirm if it has a car. */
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

  return (
    <div className="space-y-3">
      <h3 className="text-display text-sm font-bold text-foreground">
        Game Statistics
      </h3>
      <ul className="space-y-2">
        {games.map((g) => {
          const st = gameStates[g.game_number];
          const isOpen = openGame === g.game_number;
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
          return (
            <li
              key={g.game_number}
              className="rounded-lg border border-border bg-card-grad card-edge"
            >
              <header
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                role="button"
                tabIndex={0}
                onClick={() => setOpenGame(isOpen ? null : g.game_number)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setOpenGame(isOpen ? null : g.game_number);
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
                    Game {g.game_number}
                  </span>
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
                  {/* Desktop table — scrolls inside its container. */}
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
                            />
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile cards */}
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

      {/* Confirmation before excluding an observed participating car. */}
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
