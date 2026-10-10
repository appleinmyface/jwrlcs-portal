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
 *
 * "Mark as Spectator" (streamers/casters and other non-participants) applies to
 * every occurrence of a series identity. A spectator is excluded from official
 * statistics with the fixed audit reason, is not required to be mapped, and
 * never creates a player_statistics row. Its original parser record is
 * preserved. This affects only this replay/game — never the player's global
 * profile or roster membership. An identity with an observed participating car
 * in any game requires a short confirmation before being excluded. "Restore as
 * Participant" reruns all participation, identity, team, and readiness checks
 * without fabricating missing car/team evidence. It never auto-assumes every
 * unassigned entry is a spectator — the admin explicitly selects it.
 */
import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  EyeOff,
  Undo2,
} from "lucide-react";
import {
  SearchablePlayerSelect,
  type PlayerOption,
} from "@/components/admin/SearchablePlayerSelect";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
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
  hasObservedCar,
  type GameReviewState,
  type SeriesIdentity,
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
  // Pending spectator-mark action awaiting confirmation (an identity with an
  // observed participating car in any game must be confirmed first).
  const [pendingSpectator, setPendingSpectator] = useState<string | null>(null);

  const options: PlayerOption[] = useMemo(
    () =>
      players.map((p) => ({
        id: p.id,
        label: p.display_name,
        secondary: p.slug,
      })),
    [players],
  );

  /**
   * Apply a stable player UUID to every occurrence of a series identity. Each
   * occurrence lives in its own game's PlayerMappingState, keyed by replay_name.
   */
  const applyIdentity = (
    identityKey: string,
    playerUuid: string,
    rememberAlias: boolean | null,
  ) => {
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

  /** Mark every occurrence of a series identity as a spectator. */
  const markIdentitySpectator = (identityKey: string) => {
    const id = identities.find((i) => i.key === identityKey);
    if (!id) return;
    for (const occ of id.occurrences) {
      const st = gameStates[occ.gameNumber];
      if (!st) continue;
      const existing = st.players[occ.replayName];
      if (!existing) continue;
      onGameChange(occ.gameNumber, {
        ...st,
        players: {
          ...st.players,
          [occ.replayName]: {
            ...existing,
            // Spectator is an exclusion with the fixed audit reason; it removes
            // the requirement to map the entry and never creates a stat row.
            spectator: true,
            excludedFromGame: false,
            excludeReason: null,
          },
        },
      });
    }
  };

  /**
   * "Restore as Participant" — clears the spectator flag across every
   * occurrence so the entry must again satisfy participation, identity, team,
   * and readiness checks. It never fabricates missing car/team evidence.
   */
  const restoreIdentityParticipant = (identityKey: string) => {
    const id = identities.find((i) => i.key === identityKey);
    if (!id) return;
    for (const occ of id.occurrences) {
      const st = gameStates[occ.gameNumber];
      if (!st) continue;
      const existing = st.players[occ.replayName];
      if (!existing) continue;
      onGameChange(occ.gameNumber, {
        ...st,
        players: {
          ...st.players,
          [occ.replayName]: {
            ...existing,
            spectator: false,
            excludedFromGame: false,
            excludeReason: null,
          },
        },
      });
    }
  };

  /**
   * Request to mark an identity as a spectator; confirm first if any occurrence
   * has an observed participating car.
   */
  const requestIdentitySpectator = (id: SeriesIdentity) => {
    const anyObservedCar = id.occurrences.some((occ) => {
      const game = games.find((g) => g.game_number === occ.gameNumber);
      const p = game?.players.find((pp) => pp.replay_name === occ.replayName);
      return p ? hasObservedCar(p) : false;
    });
    if (anyObservedCar) {
      setPendingSpectator(id.key);
    } else {
      markIdentitySpectator(id.key);
    }
  };

  /** True when every occurrence of an identity is marked as a spectator. */
  const isIdentitySpectator = (id: SeriesIdentity): boolean =>
    id.occurrences.length > 0 &&
    id.occurrences.every((occ) => {
      const st = gameStates[occ.gameNumber];
      return !!st?.players[occ.replayName]?.spectator;
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-display text-sm font-bold text-foreground">
            Player Mapping
          </h3>
          <p className="text-xs text-muted">
            {
              identities
                .filter((id) => !isIdentitySpectator(id))
                .filter((id) => {
                  return id.occurrences.every((occ) => {
                    const st = gameStates[occ.gameNumber];
                    return st?.players[occ.replayName]?.mappedPlayerId;
                  });
                }).length
            }{" "}
            of {identities.length} replay identities mapped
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
          const firstOcc = id.occurrences[0];
          const firstState = gameStates[firstOcc.gameNumber];
          const current =
            firstState?.players[firstOcc.replayName]?.mappedPlayerId ?? "";
          const remember =
            firstState?.players[firstOcc.replayName]?.rememberAlias ?? false;
          const spectator = isIdentitySpectator(id);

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
              className={`rounded-lg border bg-card-grad card-edge p-4 ${
                spectator
                  ? "border-purple/40 bg-purple/[0.04]"
                  : "border-border"
              }`}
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
                    {spectator && (
                      <span className="rounded border border-purple/30 bg-purple/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-purple">
                        Spectator — excluded from statistics
                      </span>
                    )}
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
                    disabled={disabled || spectator}
                    placeholder="Search players by name or gamer tag..."
                  />

                  {!spectator && !current && suggestion && (
                    <button
                      type="button"
                      onClick={() => applyIdentity(id.key, suggestion, null)}
                      disabled={disabled}
                      className="touch-target inline-flex h-9 items-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Use suggested match
                    </button>
                  )}
                  {!spectator && !current && !suggestion && (
                    <p className="text-[11px] text-warning">
                      No exact match found. Select a player manually, or mark
                      this entry as a spectator if it is not a participant.
                    </p>
                  )}

                  {!spectator && (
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
                  )}

                  {spectator ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => restoreIdentityParticipant(id.key)}
                      disabled={disabled}
                      className="touch-target h-9"
                      title="Restore this identity as a participant and rerun validation"
                    >
                      <Undo2 className="h-3.5 w-3.5" /> Restore as Participant
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => requestIdentitySpectator(id)}
                      disabled={disabled}
                      className="touch-target h-9 text-secondary hover:text-foreground"
                      title="Mark this identity as a spectator — excluded from official statistics"
                    >
                      <EyeOff className="h-3.5 w-3.5" /> Mark as Spectator
                    </Button>
                  )}
                </div>

                {/* Occurrence summary */}
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-wide text-muted">
                    Occurrences ({id.occurrences.length})
                  </p>
                  <ul className="space-y-1 text-[11px]">
                    {id.occurrences.map((o, i) => {
                      const st = gameStates[o.gameNumber];
                      const ps = st?.players[o.replayName];
                      const occSpectator = !!ps?.spectator;
                      const occExcluded = !!ps?.excludedFromGame;
                      const mapped = ps?.mappedPlayerId ?? "";
                      const statusLabel = occSpectator
                        ? "Spectator"
                        : occExcluded
                          ? "Excluded"
                          : mapped
                            ? "Mapped"
                            : "Unmapped";
                      return (
                        <li
                          key={i}
                          className="flex items-center justify-between gap-2 rounded border border-border/60 bg-card-2 px-2 py-1"
                        >
                          <span className="text-secondary">
                            Game {o.gameNumber} · {o.teamColor}
                          </span>
                          <span
                            className={
                              occSpectator
                                ? "text-purple"
                                : occExcluded
                                  ? "text-muted"
                                  : mapped
                                    ? "text-success"
                                    : "text-warning"
                            }
                          >
                            {statusLabel}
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
                      const occLocked = !!ps.spectator || !!ps.excludedFromGame;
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
                          {ps.spectator && (
                            <span className="text-purple">Spectator</span>
                          )}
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
                            disabled={disabled || occLocked}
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

      {/* Confirmation before excluding an identity with an observed car. */}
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
              This identity has an observed participating car in at least one
              game. Marking it as a spectator excludes it from every game&apos;s
              official statistics, MVP selection, participant counts, and
              player/team aggregates. Each game must still satisfy six distinct
              participants (3 per team). This affects only this replay/game and
              never changes the player&apos;s global profile or roster
              membership.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 p-3 text-[11px] text-warning">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              The lineup must still contain six distinct participants per game.
              Excluding a real participant may leave games incomplete and block
              import.
            </span>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingSpectator) markIdentitySpectator(pendingSpectator);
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
