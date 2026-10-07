/**
 * ReplayGameStatistics — Section 4: per-game statistics as accordions.
 *
 * All games are collapsed by default except Game 1. Only the selected game
 * expands. Each collapsed header shows the score and mapping status. The
 * expanded view shows one compact table (Player | Team | Score | Goals |
 * Assists | Saves | Shots | Shot %) on desktop, and per-player cards on mobile.
 *
 * Technical details (filename, full hash, raw map code, raw date, parser
 * version, replay id) live in a collapsed "Technical Details" area — never in
 * the main heading. Parsed values remain editable; shooting % is read-only;
 * goals > shots is allowed (a warning, not an error); edited values are
 * highlighted and show the original beside them.
 */
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { ReplayGame } from "@/lib/replay/types";
import type { PlayerMappingState } from "./ReplayPlayerMapping";
import { friendlyMapName, type GameReviewState } from "./reviewHelpers";
import { PlayerRow, PlayerCard, type StatField } from "./ReplayStatCells";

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
            (p) => st?.players[p.replay_name]?.mappedPlayerId,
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
                  {/* Desktop table */}
                  <div className="hidden overflow-x-auto sm:block">
                    <table className="w-full min-w-[760px] border-collapse text-sm">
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
