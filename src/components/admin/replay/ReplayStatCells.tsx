/**
 * ReplayStatCells — shared editable statistic cells/cards for the Game
 * Statistics section. Parsed values remain editable; shooting % is read-only;
 * goals > shots is allowed (a warning, not an error); edited values are
 * highlighted and show the original beside them.
 */
import { RotateCcw, UserX, Undo2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import type { ReplayPlayer } from "@/lib/replay/types";
import type { PlayerMappingState } from "./ReplayPlayerMapping";
import { shootingPct, isParticipant } from "./reviewHelpers";

export type StatField = keyof PlayerMappingState["edited"];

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
          className={`h-8 w-16 text-right text-sm ${
            isOverride ? "border-gold/50 text-gold" : ""
          }`}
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

export function PlayerRow({
  player,
  state,
  onStat,
  onExclude,
  disabled,
}: {
  player: ReplayPlayer;
  state: PlayerMappingState;
  onStat: (field: StatField, v: number) => void;
  onExclude?: (excluded: boolean) => void;
  disabled?: boolean;
}) {
  const isBlue = player.team_color === "blue";
  const isOrange = player.team_color === "orange";
  const participant = isParticipant(player);
  const excluded = state.excludedFromGame;
  return (
    <tr
      className={`border-b border-border/40 last:border-0 ${
        excluded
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
        {excluded ? (
          <p className="text-[10px] text-muted">Excluded from this game</p>
        ) : state.mappedPlayerId ? (
          <p className="text-[10px] text-success">Mapped</p>
        ) : participant ? (
          <p className="text-[10px] text-warning">Unmapped</p>
        ) : (
          <p className="text-[10px] text-muted">Unassigned header entry</p>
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
        disabled={disabled}
      />
      <StatCell
        value={state.edited.goals}
        original={state.original.goals}
        onChange={(v) => onStat("goals", v)}
        disabled={disabled}
      />
      <StatCell
        value={state.edited.assists}
        original={state.original.assists}
        onChange={(v) => onStat("assists", v)}
        disabled={disabled}
      />
      <StatCell
        value={state.edited.saves}
        original={state.original.saves}
        onChange={(v) => onStat("saves", v)}
        disabled={disabled}
      />
      <StatCell
        value={state.edited.shots}
        original={state.original.shots}
        onChange={(v) => onStat("shots", v)}
        disabled={disabled}
      />
      <td className="px-2 py-2 text-right text-sm font-semibold text-foreground">
        {shootingPct(state.edited.goals, state.edited.shots)}
      </td>
      <td className="px-2 py-2 text-right">
        <div className="flex items-center justify-end gap-1">
          {hasOverride(state) && !excluded && (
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
        </div>
      </td>
    </tr>
  );
}

export function PlayerCard({
  player,
  state,
  onStat,
  onExclude,
  disabled,
}: {
  player: ReplayPlayer;
  state: PlayerMappingState;
  onStat: (field: StatField, v: number) => void;
  onExclude?: (excluded: boolean) => void;
  disabled?: boolean;
}) {
  const isBlue = player.team_color === "blue";
  const isOrange = player.team_color === "orange";
  const participant = isParticipant(player);
  const excluded = state.excludedFromGame;
  return (
    <div
      className={`rounded-md border p-3 ${
        excluded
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
          {excluded ? (
            <p className="text-[10px] text-muted">Excluded from this game</p>
          ) : !participant ? (
            <p className="text-[10px] text-muted">Unassigned header entry</p>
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
                disabled={disabled || excluded}
                className={`h-9 text-sm ${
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
      <div className="mt-2 flex items-center justify-between">
        <ResetBar
          state={state}
          onReset={() => {
            (["score", "goals", "assists", "saves", "shots"] as const).forEach(
              (f) => onStat(f, state.original[f]),
            );
          }}
          disabled={disabled || excluded}
        />
        {onExclude && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onExclude(!excluded)}
            disabled={disabled}
            className="touch-target h-8 px-2 text-[11px] text-muted hover:text-foreground"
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
      </div>
    </div>
  );
}
