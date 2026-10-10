/**
 * ReplayPlayerMapping — maps a single parsed replay player to a stable JWRLCS
 * player UUID, with editable statistics and an optional "Remember Username
 * Alias" checkbox.
 *
 * Match suggestions use exact matching only:
 *   1. Exact platform + platform account ID.
 *   2. Existing confirmed username alias (handled by the parser/backend).
 *   3. Exact active platform username.
 * Never uses silent fuzzy matching. Submitting always uses the stable player
 * UUID. Both the original parsed value and the edited value are preserved in
 * the parent review state.
 */
import { useMemo } from "react";
import { RotateCcw } from "lucide-react";
import {
  SearchablePlayerSelect,
  type PlayerOption,
} from "@/components/admin/SearchablePlayerSelect";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import type { ReplayPlayer } from "@/lib/replay/types";
import type { ReplayAccountHint } from "@/lib/supabase/replay";
import type { AdminPlayer } from "@/lib/supabase/playerShared";

export interface EditedStats {
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
}

export interface PlayerMappingState {
  /** Stable JWRLCS player UUID, or "" when unmapped. */
  mappedPlayerId: string;
  rememberAlias: boolean;
  /** Current editable values. Initialized from the parsed statistics. */
  edited: EditedStats;
  /**
   * Immutable copy of the original parsed statistics. Override detection
   * compares each `edited` field against its corresponding `original` field —
   * never against team/player mappings, warning acknowledgments, or accordion
   * state. A Reset control restores these values.
   */
  original: EditedStats;
  /**
   * Admin-driven "Exclude from this game" flag. An unassigned header entry
   * (no observed participating car) may be excluded with a recorded reason
   * instead of being auto-assigned to a side. Excluded entries remain in the
   * original parser result but do NOT create a player_game_statistics row.
   * A real participant is never excluded silently — the admin chooses this.
   */
  excludedFromGame: boolean;
  /** Optional reason recorded when the entry is excluded from this game. */
  excludeReason: string | null;
  /**
   * Admin-driven "Mark as Spectator" flag (streamers/casters). When true the
   * entry is excluded from this game's official statistics with the fixed audit
   * reason "Marked as spectator by administrator.", is not required to be
   * mapped, and never creates a player_statistics row. Its original parser
   * record is preserved. Optional for back-compat with existing state literals.
   */
  spectator?: boolean;
}

/**
 * Build an EditedStats copy from a parsed player's nested statistics. Only the
 * five editable box-score stats are read here; advanced statistics are
 * preserved verbatim inside `parser_result` and never defaulted to zero.
 */
export function statsFromParsed(statistics: {
  score?: number | null;
  goals?: number | null;
  assists?: number | null;
  saves?: number | null;
  shots?: number | null;
}): EditedStats {
  return {
    score: statistics.score ?? 0,
    goals: statistics.goals ?? 0,
    assists: statistics.assists ?? 0,
    saves: statistics.saves ?? 0,
    shots: statistics.shots ?? 0,
  };
}

/**
 * A participant is a parsed entry with a valid observed team color (blue or
 * orange). A header entry whose `team_color` is neither "blue" nor "orange"
 * (or null) is NOT a participant and must never be auto-assigned to a side or
 * counted toward the six expected rows. The admin may explicitly exclude it.
 */
export function isParticipant(p: {
  team_color: string | null | undefined;
}): boolean {
  return p.team_color === "blue" || p.team_color === "orange";
}

function statEqual(a: EditedStats, b: EditedStats): boolean {
  return (
    a.score === b.score &&
    a.goals === b.goals &&
    a.assists === b.assists &&
    a.saves === b.saves &&
    a.shots === b.shots
  );
}

function shootingPct(goals: number, shots: number): string {
  if (!shots || shots <= 0) return "0%";
  return `${((goals / shots) * 100).toFixed(1)}%`;
}

/** Suggest a player UUID via exact matching only. Returns "" if none. */
function suggestPlayer(
  player: ReplayPlayer,
  accounts: ReplayAccountHint[],
): string {
  // 1. Exact platform + platform account ID.
  if (player.platform_user_id) {
    const byId = accounts.find(
      (a) =>
        a.platform === player.platform &&
        a.platform_user_id === player.platform_user_id,
    );
    if (byId) return byId.player_id;
  }
  // 3. Exact active platform username.
  const byName = accounts.find(
    (a) =>
      a.platform === player.platform &&
      a.is_active &&
      a.current_username === player.replay_name,
  );
  if (byName) return byName.player_id;
  return "";
}

export function ReplayPlayerMapping({
  player,
  players,
  accounts,
  state,
  onChange,
  disabled = false,
}: {
  player: ReplayPlayer;
  players: AdminPlayer[];
  accounts: ReplayAccountHint[];
  state: PlayerMappingState;
  onChange: (next: PlayerMappingState) => void;
  disabled?: boolean;
}) {
  const options: PlayerOption[] = useMemo(
    () =>
      players.map((p) => ({
        id: p.id,
        label: p.display_name,
        secondary: p.slug,
      })),
    [players],
  );

  const suggestion = useMemo(
    () => suggestPlayer(player, accounts),
    [player, accounts],
  );

  const isOverride = !statEqual(state.edited, state.original);
  const isMapped = state.mappedPlayerId !== "";

  return (
    <div className="rounded-md border border-border bg-card-2 p-3">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <p className="text-sm font-semibold text-foreground">
              {player.replay_name}
            </p>
            <span className="rounded border border-border bg-muted/30 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">
              {player.platform}
            </span>
            <span className="text-[11px] text-muted">{player.team_color}</span>
          </div>
          {player.platform_user_id ? (
            <p className="font-mono text-[11px] text-muted">
              {player.platform_user_id}
            </p>
          ) : (
            <p className="text-[11px] text-warning">
              The replay did not provide a permanent account ID for this player.
              Confirm which JWRLCS player owns this gamer tag.
            </p>
          )}

          <SearchablePlayerSelect
            options={options}
            value={state.mappedPlayerId}
            onChange={(id) => onChange({ ...state, mappedPlayerId: id })}
            labelId={`player-map-${player.replay_name}`}
            label="JWRLCS Player"
            disabled={disabled}
            placeholder="Search players by name or gamer tag..."
          />

          {!isMapped && suggestion && (
            <button
              type="button"
              onClick={() => onChange({ ...state, mappedPlayerId: suggestion })}
              disabled={disabled}
              className="touch-target inline-flex h-9 items-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Use suggested match
            </button>
          )}
          {!isMapped && !suggestion && (
            <p className="text-[11px] text-warning">
              No exact match found. Select a player manually.
            </p>
          )}

          <label className="flex items-center gap-2 text-xs text-secondary">
            <Checkbox
              checked={state.rememberAlias}
              onCheckedChange={(v) =>
                onChange({ ...state, rememberAlias: v === true })
              }
              disabled={disabled || !isMapped}
            />
            Remember Username Alias
          </label>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-secondary">
            Statistics
            {isOverride && (
              <span className="ml-2 rounded border border-gold/30 bg-gold/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gold">
                Administrator Override
              </span>
            )}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <StatField
              label="Score"
              value={state.edited.score}
              original={state.original.score}
              onChange={(v) =>
                onChange({
                  ...state,
                  edited: { ...state.edited, score: v },
                })
              }
              disabled={disabled}
            />
            <StatField
              label="Goals"
              value={state.edited.goals}
              original={state.original.goals}
              onChange={(v) =>
                onChange({
                  ...state,
                  edited: { ...state.edited, goals: v },
                })
              }
              disabled={disabled}
            />
            <StatField
              label="Assists"
              value={state.edited.assists}
              original={state.original.assists}
              onChange={(v) =>
                onChange({
                  ...state,
                  edited: { ...state.edited, assists: v },
                })
              }
              disabled={disabled}
            />
            <StatField
              label="Saves"
              value={state.edited.saves}
              original={state.original.saves}
              onChange={(v) =>
                onChange({
                  ...state,
                  edited: { ...state.edited, saves: v },
                })
              }
              disabled={disabled}
            />
            <StatField
              label="Shots"
              value={state.edited.shots}
              original={state.original.shots}
              onChange={(v) =>
                onChange({
                  ...state,
                  edited: { ...state.edited, shots: v },
                })
              }
              disabled={disabled}
            />
            <div className="space-y-1">
              <Label className="text-[11px] text-muted">Shooting %</Label>
              <p className="flex h-9 items-center text-sm font-semibold text-foreground">
                {shootingPct(state.edited.goals, state.edited.shots)}
              </p>
            </div>
          </div>
          {isOverride && (
            <button
              type="button"
              onClick={() =>
                onChange({ ...state, edited: { ...state.original } })
              }
              disabled={disabled}
              className="touch-target inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card-2 px-3 text-xs font-semibold text-secondary hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset to replay values
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function StatField({
  label,
  value,
  original,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  original: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const isOverride = value !== original;
  return (
    <div className="space-y-1">
      <Label className="flex items-center gap-1 text-[11px] text-muted">
        {label}
        {isOverride && (
          <span className="text-gold" title="Administrator override">
            *
          </span>
        )}
      </Label>
      <Input
        type="number"
        min={0}
        step={1}
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          onChange(Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0);
        }}
        disabled={disabled}
        className={`h-9 ${isOverride ? "border-gold/40" : ""}`}
      />
    </div>
  );
}
