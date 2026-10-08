/**
 * ReplayPlayerMappingSection — Section 3: series-level player identity mapping.
 *
 * Builds a deduplicated list of unique replay identities across the series
 * (grouped by platform + platform account ID, else platform + replay username).
 * Mapping a series-level identity applies that stable JWRLCS player UUID to
 * every matching occurrence across all games. Uses SearchablePlayerSelect with
 * exact-match suggestions only — never silent fuzzy matching.
 *
 * Per-game overrides are available behind an "Advanced per-game overrides"
 * disclosure but are NOT shown by default.
 */
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, AlertTriangle } from "lucide-react";
import {
  SearchablePlayerSelect,
  type PlayerOption,
} from "@/components/admin/SearchablePlayerSelect";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import type { ParseSeriesResponse, ReplayGame } from "@/lib/replay/types";
import type { AdminPlayer } from "@/lib/supabase/playerShared";
import type { ReplayAccountHint } from "@/lib/supabase/replay";
import {
  statsFromParsed,
  type PlayerMappingState,
} from "./ReplayPlayerMapping";
import {
  buildIdentities,
  gameRangeLabel,
  suggestPlayer,
  type GameReviewState,
} from "./reviewHelpers";

export interface ReplayPlayerMappingSectionProps {
  response: ParseSeriesResponse;
  games: ReplayGame[];
  gameStates: Record<number, GameReviewState>;
  players: AdminPlayer[];
  accounts: ReplayAccountHint[];
  onGameChange: (gameNumber: number, next: GameReviewState) => void;
  disabled?: boolean;
}

export function ReplayPlayerMappingSection({
  games,
  gameStates,
  players,
  accounts,
  onGameChange,
  disabled = false,
}: ReplayPlayerMappingSectionProps) {
  const identities = useMemo(() => buildIdentities(games), [games]);
  const [showOverrides, setShowOverrides] = useState(false);

  const options: PlayerOption[] = useMemo(
    () =>
      players.map((p) => ({
        id: p.id,
        label: p.display_name,
        secondary: p.slug,
      })),
    [players],
  );

  const mappedCount = identities.filter((id) => {
    return id.occurrences.every((occ) => {
      const st = gameStates[occ.gameNumber];
      return st?.players[occ.replayName]?.mappedPlayerId;
    });
  }).length;

  /**
   * Apply a stable player UUID to every occurrence of a series identity. Each
   * occurrence lives in its own game's PlayerMappingState, keyed by replay_name.
   */
  const applyIdentity = (
    identityKey: string,
    playerUuid: string,
    rememberAlias: boolean | null,
  ) => {
    // Apply the stable player UUID to every occurrence of this series identity.
    const id = identities.find((i) => i.key === identityKey);
    if (!id) return;
    for (const occ of id.occurrences) {
      const st = gameStates[occ.gameNumber];
      if (!st) continue;
      // Preserve the parsed statistics (edited + original) — only the mapping
      // changes. Never reset editable values to zero here.
      const game = games.find((g) => g.game_number === occ.gameNumber);
      const parsedPlayer = game?.players.find(
        (p) => p.replay_name === occ.replayName,
      );
      const existing: PlayerMappingState =
        st.players[occ.replayName] ??
        (parsedPlayer
          ? {
              mappedPlayerId: "",
              rememberAlias: false,
              edited: statsFromParsed(parsedPlayer.statistics),
              original: statsFromParsed(parsedPlayer.statistics),
              excludedFromGame: false,
              excludeReason: null,
            }
          : {
              mappedPlayerId: "",
              rememberAlias: false,
              edited: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
              original: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 },
              excludedFromGame: false,
              excludeReason: null,
            });
      const next: PlayerMappingState = {
        ...existing,
        mappedPlayerId: playerUuid,
        ...(rememberAlias !== null ? { rememberAlias } : {}),
      };
      onGameChange(occ.gameNumber, {
        ...st,
        players: { ...st.players, [occ.replayName]: next },
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-display text-sm font-bold text-foreground">
            Player Mapping
          </h3>
          <p className="text-xs text-muted">
            {mappedCount} of {identities.length} replay identities mapped
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setShowOverrides((s) => !s)}
          className="touch-target h-9"
        >
          {showOverrides ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
          Advanced per-game overrides
        </Button>
      </div>

      <ul className="space-y-3">
        {identities.map((id) => {
          // Resolve the current mapping from the first occurrence (they share
          // a single series-level selector). If any occurrence is unmapped,
          // treat the identity as unmapped.
          const firstOcc = id.occurrences[0];
          const firstState = gameStates[firstOcc.gameNumber];
          const current =
            firstState?.players[firstOcc.replayName]?.mappedPlayerId ?? "";
          const remember =
            firstState?.players[firstOcc.replayName]?.rememberAlias ?? false;

          // Suggest via the first occurrence's parsed player data.
          const samplePlayer = games
            .find((g) => g.game_number === firstOcc.gameNumber)
            ?.players.find((p) => p.replay_name === firstOcc.replayName);
          const suggestion = samplePlayer
            ? suggestPlayer(samplePlayer, accounts)
            : "";
          const hasPlatformId = !!id.platformUserId;

          return (
            <li
              key={id.key}
              className="rounded-lg border border-border bg-card-grad card-edge p-4"
            >
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <p className="text-sm font-semibold text-foreground">
                      {id.replayName}
                    </p>
                    <span className="rounded border border-border bg-muted/30 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">
                      {id.platform}
                    </span>
                    <span className="text-[11px] text-muted">
                      {gameRangeLabel(id.occurrences.map((o) => o.gameNumber))}
                    </span>
                  </div>
                  {hasPlatformId ? (
                    <p className="font-mono text-[11px] text-muted">
                      {id.platformUserId}
                    </p>
                  ) : (
                    <p className="flex items-center gap-1 text-[11px] text-warning">
                      <AlertTriangle className="h-3 w-3" /> The replay did not
                      provide a permanent account ID for this player. Confirm
                      which JWRLCS player owns this gamer tag.
                    </p>
                  )}
                  <p className="text-[11px] text-muted">
                    Appears in{" "}
                    {id.occurrences
                      .map((o) => `Game ${o.gameNumber} (${o.teamColor})`)
                      .join(", ")}
                  </p>

                  <SearchablePlayerSelect
                    options={options}
                    value={current}
                    onChange={(uuid) => applyIdentity(id.key, uuid, null)}
                    labelId={`identity-${id.key}`}
                    label="JWRLCS Player"
                    disabled={disabled}
                    placeholder="Search players by name or gamer tag..."
                  />

                  {!current && suggestion && (
                    <button
                      type="button"
                      onClick={() => applyIdentity(id.key, suggestion, null)}
                      disabled={disabled}
                      className="touch-target inline-flex h-9 items-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Use suggested match
                    </button>
                  )}
                  {!current && !suggestion && (
                    <p className="text-[11px] text-warning">
                      No exact match found. Select a player manually.
                    </p>
                  )}

                  <label className="flex items-center gap-2 text-xs text-secondary">
                    <Checkbox
                      checked={remember}
                      onCheckedChange={(v) =>
                        applyIdentity(id.key, current, v === true)
                      }
                      disabled={disabled || !current}
                    />
                    Remember Username Alias
                  </label>
                </div>

                {/* Occurrence summary */}
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-wide text-muted">
                    Occurrences ({id.occurrences.length})
                  </p>
                  <ul className="space-y-1 text-[11px]">
                    {id.occurrences.map((o, i) => {
                      const st = gameStates[o.gameNumber];
                      const mapped =
                        st?.players[o.replayName]?.mappedPlayerId ?? "";
                      return (
                        <li
                          key={i}
                          className="flex items-center justify-between gap-2 rounded border border-border/60 bg-card-2 px-2 py-1"
                        >
                          <span className="text-secondary">
                            Game {o.gameNumber} · {o.teamColor}
                          </span>
                          <span
                            className={mapped ? "text-success" : "text-warning"}
                          >
                            {mapped ? "Mapped" : "Unmapped"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {showOverrides && (
        <div className="rounded-lg border border-dashed border-border bg-card-2 p-4">
          <p className="text-xs font-semibold text-secondary">
            Advanced per-game overrides
          </p>
          <p className="mt-1 text-[11px] text-muted">
            Use these only when a single occurrence needs a different mapping
            than the series-level identity. Series-level mapping above is the
            default and recommended path.
          </p>
          <div className="mt-3 space-y-4">
            {games.map((g) => {
              const st = gameStates[g.game_number];
              return (
                <div
                  key={g.game_number}
                  className="rounded-md border border-border/60 bg-card-2 p-3"
                >
                  <p className="mb-2 font-mono text-xs font-bold text-muted">
                    Game {g.game_number}
                  </p>
                  <ul className="space-y-2">
                    {g.players.map((p) => {
                      const ps = st?.players[p.replay_name];
                      if (!ps) return null;
                      return (
                        <li
                          key={p.replay_name}
                          className="flex flex-wrap items-center gap-2 text-[11px]"
                        >
                          <span className="font-semibold text-foreground">
                            {p.replay_name}
                          </span>
                          <span className="text-muted">
                            {p.platform} · {p.team_color}
                          </span>
                          <select
                            aria-label={`Override player for ${p.replay_name} in game ${g.game_number}`}
                            value={ps.mappedPlayerId}
                            onChange={(e) =>
                              onGameChange(g.game_number, {
                                ...(st ?? {
                                  blueSeasonTeamId: "",
                                  orangeSeasonTeamId: "",
                                  players: {},
                                  warningsAcknowledged: {},
                                }),
                                players: {
                                  ...(st?.players ?? {}),
                                  [p.replay_name]: {
                                    ...ps,
                                    mappedPlayerId: e.target.value,
                                  },
                                },
                              })
                            }
                            disabled={disabled}
                            className="h-8 rounded-md border border-border bg-card-2 px-2 text-[11px] text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <option value="">Unmapped…</option>
                            {options.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
