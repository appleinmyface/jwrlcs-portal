/**
 * ReplayStatCells — shared editable statistic cells/cards for the Game
 * Statistics section. Parsed values remain editable; shooting % is read-only;
 * goals > shots is allowed (a warning, not an error); edited values are
 * highlighted and show the original beside them.
 *
 * 0.3.0 additions:
 *   - Read-only DEM (demolitions inflicted) and TAKEN (demolitions taken)
 *     columns, computed from the verified per-player demolition helpers.
 *     Null renders as "—"; a verified zero renders as 0. They are never
 *     editable here.
 *   - "Mark as Spectator" / "Restore as Participant" actions. A spectator is
 *     excluded from official statistics with the fixed audit reason, never
 *     requires a mapping, disables editable stat inputs, and never creates a
 *     stat row. An entry with an observed participating car requires a short
 *     confirmation before being excluded.
 */
import { RotateCcw, UserX, Undo2, Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  normalizePlayerDemolitions,
  type ReplayPlayer,
} from "@/lib/replay/types";
import type { PlayerMappingState } from "./ReplayPlayerMapping";
import {
  shootingPct,
  isParticipant,
  SPECTATOR_REASON,
  hasObservedCar,
} from "./reviewHelpers";
import {
  type PlayerDemoOverrides,
  emptyPlayerDemoOverrides,
} from "@/lib/replay/demoOverrides";
import { DemoOverrideControl } from "./DemoOverrideControl";

export type StatField = keyof PlayerMappingState["edited"];

/** Shared props for the demo-override wiring on a row/card. */
export interface DemoOverrideProps {
  /** Per-player demo override state for this game (both fields). */
  demoOverrides?: PlayerDemoOverrides;
  /** Fired when the admin changes either field's override state. */
  onDemoOverrideChange?: (next: PlayerDemoOverrides) => void;
}

/** Render a verified demolition value; null/absent renders as "—". */
function renderDemo(v: number | null): string {
  return v === null ? "—" : String(v);
}

/** True when any edited field differs from its original parsed value. */
function hasOverride(state: PlayerMappingState): boolean {
  const e = state.edited;
  const o = state.original;
  return (
    e.score !== o.score ||
    e.goals !== o.goals ||
    e.assists !== o.assists ||
    e.saves !== o.saves ||
    e.shots !== o.shots
  );
}

/** Reset control — restores every field to its original replay value. */
export function ResetBar({
  state,
  onReset,
  disabled,
}: {
  state: PlayerMappingState;
  onReset: () => void;
  disabled?: boolean;
}) {
  if (!hasOverride(state)) return null;
  return (
    <button
      type="button"
      onClick={onReset}
      disabled={disabled}
      className="touch-target mt-2 inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card-2 px-3 text-xs font-semibold text-secondary hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <RotateCcw className="h-3.5 w-3.5" /> Reset to replay values
    </button>
  );
}

export function StatCell({
  value,
  original,
  onChange,
  disabled,
}: {
  value: number;
  original: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const isOverride = value !== original;
  return (
    <td className="px-2 py-2 text-right">
      <div className="flex items-center justify-end gap-1">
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
          className="h-8 w-16 text-right text-sm tabular-nums"
          style={{ minWidth: "3.5rem" }}
          aria-label={`Stat value (original ${original})`}
        />
        {isOverride && (
          <span
            className="text-[10px] text-muted"
            title={`Original: ${original}`}
          >
            ({original})
          </span>
        )}
      </div>
    </td>
  );
}

/**
 * Read-only demolition cell, OR an editable override cell when the admin is
 * authorized and override wiring is provided. Null renders "—"; zero renders 0.
 * When `overrides` + `onChange` are present, the cell renders the
 * DemoOverrideControl (Set/Clear/Reset + reason) for this field; the original
 * parser value/status stays visible inside the control and is never mutated.
 */
export function DemoCell({
  value,
  title,
  field,
  overrides,
  onChange,
  disabled,
}: {
  value: number | null;
  title: string;
  field?: "demolitions_inflicted" | "demolitions_taken";
  overrides?: PlayerDemoOverrides;
  onChange?: (next: PlayerDemoOverrides) => void;
  disabled?: boolean;
}) {
  if (field && overrides && onChange) {
    const state = overrides[field];
    const status = value === null ? "unavailable" : "verified";
    return (
      <td className="px-2 py-2 text-right align-top">
        <div className="flex justify-end">
          <DemoOverrideControl
            field={field}
            label={field === "demolitions_inflicted" ? "DEM" : "TAKEN"}
            parserValue={value}
            parserStatus={status}
            state={state}
            disabled={disabled}
            onChange={(next) =>
              onChange({ ...overrides, [field]: next })
            }
          />
        </div>
      </td>
    );
  }
  return (
    <td className="px-2 py-2 text-right">
      <span
        className="text-sm tabular-nums text-foreground"
        title={title}
        aria-label={`${title}: ${value === null ? "unavailable" : value}`}
      >
        {renderDemo(value)}
      </span>
    </td>
  );
}

export interface EntryActionsProps {
  state: PlayerMappingState;
  disabled?: boolean;
  /** The entry has an observed participating car — require confirmation. */
  observedCar: boolean;
  onSpectator: () => void;
  onRestoreParticipant: () => void;
  onExclude?: (excluded: boolean) => void;
}

/** The Mark as Spectator / Restore / Exclude actions shared by row + card. */
export function EntryActions({
  state,
  disabled,
  observedCar,
  onSpectator,
  onRestoreParticipant,
  onExclude,
}: EntryActionsProps) {
  const spectator = !!state.spectator;
  const excluded = state.excludedFromGame;
  return (
    <div className="flex items-center justify-end gap-1">
      {spectator ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRestoreParticipant}
          disabled={disabled}
          className="touch-target h-8 px-2 text-[11px] text-secondary hover:text-foreground"
          title="Restore this entry as a participant and rerun validation"
        >
          <Undo2 className="h-3.5 w-3.5" /> Restore as Participant
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onSpectator}
          disabled={disabled}
          className="touch-target h-8 px-2 text-[11px] text-secondary hover:text-foreground"
          title="Mark this entry as a spectator — excluded from official statistics"
        >
          <EyeOff className="h-3.5 w-3.5" /> Mark as Spectator
        </Button>
      )}
      {onExclude && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onExclude(!excluded)}
          disabled={disabled}
          className="touch-target h-8 px-2 text-[11px] text-muted hover:text-foreground"
          aria-label={
            excluded ? "Restore this entry" : "Exclude from this game"
          }
          title={
            excluded
              ? "Restore this entry to the game"
              : "Exclude from this game (no stat row created)"
          }
        >
          {excluded ? (
            <>
              <Undo2 className="h-3.5 w-3.5" /> Restore
            </>
          ) : (
            <>
              <UserX className="h-3.5 w-3.5" /> Exclude
            </>
          )}
        </Button>
      )}
      {/* observedCar is consulted by the parent for confirmation gating; the
          icon is shown as a visual hint that this is a participating car. */}
      {observedCar && !spectator && !excluded && (
        <span title="Observed participating car — confirm before excluding">
          <Eye className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
        </span>
      )}
    </div>
  );
}

export function PlayerRow({
  player,
  state,
  onStat,
  onSpectator,
  onRestoreParticipant,
  onExclude,
  disabled,
  demoOverrides,
  onDemoOverrideChange,
}: {
  player: ReplayPlayer;
  state: PlayerMappingState;
  onStat: (field: StatField, v: number) => void;
  onSpectator: () => void;
  onRestoreParticipant: () => void;
  onExclude?: (excluded: boolean) => void;
  disabled?: boolean;
  demoOverrides?: PlayerDemoOverrides;
  onDemoOverrideChange?: (next: PlayerDemoOverrides) => void;
}) {
  const isBlue = player.team_color === "blue";
  const isOrange = player.team_color === "orange";
  const participant = isParticipant(player);
  const spectator = !!state.spectator;
  const excluded = state.excludedFromGame;
  const observedCar = hasObservedCar(player);
  const locked = spectator || excluded;
  const demos = normalizePlayerDemolitions(player);
  return (
    <tr
      className={`border-b border-border/40 last:border-0 ${
        spectator
          ? "bg-purple/[0.06] opacity-70"
          : excluded
            ? "bg-muted/10 opacity-60"
            : isBlue
              ? "bg-primary-2/5"
              : isOrange
                ? "bg-warning/5"
                : ""
      }`}
    >
      <td className="px-2 py-2">
        <p className="text-sm font-semibold text-foreground">
          {player.replay_name}
        </p>
        {spectator ? (
          <p className="text-[10px] text-purple">
            Spectator — excluded from statistics
          </p>
        ) : excluded ? (
          <p className="text-[10px] text-muted">Excluded from this game</p>
        ) : state.mappedPlayerId ? (
          <p className="text-[10px] text-success">Mapped</p>
        ) : participant ? (
          <p className="text-[10px] text-warning">Unmapped</p>
        ) : (
          <p className="text-[10px] text-muted">Unassigned — no car observed</p>
        )}
      </td>
      <td className="px-2 py-2">
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
            isBlue
              ? "bg-primary-2/20 text-cyan-bright"
              : isOrange
                ? "bg-warning/20 text-warning"
                : "bg-muted/40 text-muted"
          }`}
        >
          {participant ? player.team_color : "—"}
        </span>
      </td>
      <StatCell
        value={state.edited.score}
        original={state.original.score}
        onChange={(v) => onStat("score", v)}
        disabled={disabled || locked}
      />
      <StatCell
        value={state.edited.goals}
        original={state.original.goals}
        onChange={(v) => onStat("goals", v)}
        disabled={disabled || locked}
      />
      <StatCell
        value={state.edited.assists}
        original={state.original.assists}
        onChange={(v) => onStat("assists", v)}
        disabled={disabled || locked}
      />
      <StatCell
        value={state.edited.saves}
        original={state.original.saves}
        onChange={(v) => onStat("saves", v)}
        disabled={disabled || locked}
      />
      <StatCell
        value={state.edited.shots}
        original={state.original.shots}
        onChange={(v) => onStat("shots", v)}
        disabled={disabled || locked}
      />
      <td className="px-2 py-2 text-right text-sm font-semibold text-foreground">
        {shootingPct(state.edited.goals, state.edited.shots)}
      </td>
      <DemoCell
        value={demos.demolitions_inflicted}
        title="Demolitions inflicted"
        field="demolitions_inflicted"
        overrides={demoOverrides}
        onChange={onDemoOverrideChange}
        disabled={disabled || locked}
      />
      <DemoCell
        value={demos.demolitions_taken}
        title="Demolitions taken"
        field="demolitions_taken"
        overrides={demoOverrides}
        onChange={onDemoOverrideChange}
        disabled={disabled || locked}
      />
      <td className="px-2 py-2 text-right">
        <div className="flex items-center justify-end gap-1">
          {hasOverride(state) && !locked && (
            <button
              type="button"
              onClick={() => {
                (
                  ["score", "goals", "assists", "saves", "shots"] as const
                ).forEach((f) => onStat(f, state.original[f]));
              }}
              disabled={disabled}
              className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Reset statistics to replay values"
              title="Reset to replay values"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          <EntryActions
            state={state}
            disabled={disabled}
            observedCar={observedCar}
            onSpectator={onSpectator}
            onRestoreParticipant={onRestoreParticipant}
            onExclude={onExclude}
          />
        </div>
      </td>
    </tr>
  );
}

export function PlayerCard({
  player,
  state,
  onStat,
  onSpectator,
  onRestoreParticipant,
  onExclude,
  disabled,
  demoOverrides,
  onDemoOverrideChange,
}: {
  player: ReplayPlayer;
  state: PlayerMappingState;
  onStat: (field: StatField, v: number) => void;
  onSpectator: () => void;
  onRestoreParticipant: () => void;
  onExclude?: (excluded: boolean) => void;
  disabled?: boolean;
  demoOverrides?: PlayerDemoOverrides;
  onDemoOverrideChange?: (next: PlayerDemoOverrides) => void;
}) {
  const isBlue = player.team_color === "blue";
  const isOrange = player.team_color === "orange";
  const participant = isParticipant(player);
  const spectator = !!state.spectator;
  const excluded = state.excludedFromGame;
  const observedCar = hasObservedCar(player);
  const locked = spectator || excluded;
  const demos = normalizePlayerDemolitions(player);
  return (
    <div
      className={`rounded-md border p-3 ${
        spectator
          ? "border-purple/40 bg-purple/[0.06] opacity-70"
          : excluded
            ? "border-border bg-muted/10 opacity-60"
            : isBlue
              ? "border-primary-2/40 bg-primary-2/5"
              : isOrange
                ? "border-warning/30 bg-warning/5"
                : "border-border"
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            {player.replay_name}
          </p>
          {spectator ? (
            <p className="text-[10px] text-purple">
              Spectator — excluded from statistics
            </p>
          ) : excluded ? (
            <p className="text-[10px] text-muted">Excluded from this game</p>
          ) : !participant ? (
            <p className="text-[10px] text-muted">
              Unassigned — no car observed
            </p>
          ) : state.mappedPlayerId ? (
            <p className="text-[10px] text-success">Mapped</p>
          ) : (
            <p className="text-[10px] text-warning">Unmapped</p>
          )}
        </div>
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
            isBlue
              ? "bg-primary-2/20 text-cyan-bright"
              : isOrange
                ? "bg-warning/20 text-warning"
                : "bg-muted/40 text-muted"
          }`}
        >
          {participant ? player.team_color : "—"}
        </span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {(
          [
            ["Score", "score"],
            ["Goals", "goals"],
            ["Assists", "assists"],
            ["Saves", "saves"],
            ["Shots", "shots"],
          ] as const
        ).map(([label, field]) => {
          const original = state.original[field];
          const isOverride = state.edited[field] !== original;
          return (
            <div key={field} className="space-y-1">
              <Label className="flex items-center gap-1 text-[10px] text-muted">
                {label}
                {isOverride && <span className="text-gold">*</span>}
              </Label>
              <Input
                type="number"
                min={0}
                step={1}
                value={state.edited[field]}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  onStat(
                    field,
                    Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0,
                  );
                }}
                disabled={disabled || locked}
                className={`h-9 text-sm tabular-nums ${
                  isOverride ? "border-gold/50 text-gold" : ""
                }`}
              />
              {isOverride && (
                <p className="text-[9px] text-muted">orig {original}</p>
              )}
            </div>
          );
        })}
        <div className="space-y-1">
          <Label className="text-[10px] text-muted">Shot %</Label>
          <p className="flex h-9 items-center text-sm font-semibold text-foreground">
            {shootingPct(state.edited.goals, state.edited.shots)}
          </p>
        </div>
      </div>
      {/* Demolitions (0.3.0). Read-only unless admin override wiring is
          provided, in which case the DemoOverrideControl is rendered. */}
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {demoOverrides && onDemoOverrideChange ? (
          <>
            <DemoOverrideControl
              field="demolitions_inflicted"
              label="DEM"
              parserValue={demos.demolitions_inflicted}
              parserStatus={
                demos.demolitions_inflicted === null
                  ? "unavailable"
                  : "verified"
              }
              state={demoOverrides.demolitions_inflicted}
              disabled={disabled || locked}
              onChange={(next) =>
                onDemoOverrideChange({
                  ...demoOverrides,
                  demolitions_inflicted: next,
                })
              }
            />
            <DemoOverrideControl
              field="demolitions_taken"
              label="TAKEN"
              parserValue={demos.demolitions_taken}
              parserStatus={
                demos.demolitions_taken === null ? "unavailable" : "verified"
              }
              state={demoOverrides.demolitions_taken}
              disabled={disabled || locked}
              onChange={(next) =>
                onDemoOverrideChange({
                  ...demoOverrides,
                  demolitions_taken: next,
                })
              }
            />
          </>
        ) : (
          <>
            <div className="space-y-1">
              <Label className="text-[10px] text-muted">
                Demolitions inflicted
              </Label>
              <p
                className="flex h-9 items-center text-sm font-semibold text-foreground"
                aria-label={`Demolitions inflicted: ${demos.demolitions_inflicted === null ? "unavailable" : demos.demolitions_inflicted}`}
              >
                {renderDemo(demos.demolitions_inflicted)}
              </p>
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] text-muted">
                Demolitions taken
              </Label>
              <p
                className="flex h-9 items-center text-sm font-semibold text-foreground"
                aria-label={`Demolitions taken: ${demos.demolitions_taken === null ? "unavailable" : demos.demolitions_taken}`}
              >
                {renderDemo(demos.demolitions_taken)}
              </p>
            </div>
          </>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between">
        <ResetBar
          state={state}
          onReset={() => {
            (["score", "goals", "assists", "saves", "shots"] as const).forEach(
              (f) => onStat(f, state.original[f]),
            );
          }}
          disabled={disabled || locked}
        />
        <EntryActions
          state={state}
          disabled={disabled}
          observedCar={observedCar}
          onSpectator={onSpectator}
          onRestoreParticipant={onRestoreParticipant}
          onExclude={onExclude}
        />
      </div>
    </div>
  );
}

export { SPECTATOR_REASON };
