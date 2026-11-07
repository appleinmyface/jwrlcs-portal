/**
 * ManualGameCard — a compact manual-game entry rendered in the ordered mixed
 * series list (ReplayGameStatistics). Shows the source badge, score, inline
 * validation problems, move up/down + remove controls, and an expanded view of
 * the entered players. Identity is the stable local id; the display number is
 * derived from the ordered position by the parent and passed in.
 *
 * Expanded view shows the editable form (ManualGameForm) so the admin can fix
 * teams, scores, player mappings, stats, demos, played_at, and reason without
 * leaving the card. Blank required stats never render as NaN — they show
 * "Required"; blank optional demos show "—" (null), explicit zero shows 0.
 * Player rows show the original CSV name (raw_name) and an Unmapped indicator
 * with a searchable selector rather than positional placeholders (P1..P6).
 */
import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Trash2,
  ArrowUp,
  ArrowDown,
  Pencil,
} from "lucide-react";
import {
  type ManualGameEntry,
  type StableGameId,
  type ManualGameProblem,
  validateManualGame,
  isWholeNonnegative,
} from "@/lib/replay/mixedSeries";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";
import type { EligiblePlayer } from "@/lib/supabase/statistics";
import { ManualGameForm } from "./ManualGameForm";

export interface ManualGameCardProps {
  stableId: StableGameId;
  displayNumber: number;
  manual: ManualGameEntry;
  teamOptions: SeasonTeamOption[];
  eligiblePlayers: EligiblePlayer[];
  defaultBlueId?: string;
  defaultOrangeId?: string;
  isOpen: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onEdit: (next: Omit<ManualGameEntry, "stableId">) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  disabled?: boolean;
}

export function ManualGameCard({
  stableId,
  displayNumber,
  manual,
  teamOptions,
  eligiblePlayers,
  defaultBlueId,
  defaultOrangeId,
  isOpen,
  onToggle,
  onRemove,
  onMoveUp,
  onMoveDown,
  onEdit,
  canMoveUp,
  canMoveDown,
  disabled,
}: ManualGameCardProps) {
  const [editing, setEditing] = useState(false);
  const teamName = (id: string) =>
    teamOptions.find((t) => t.id === id)?.team.name ?? "—";
  const eligibleIds = useMemo(
    () => new Set(eligiblePlayers.map((p) => p.player_id)),
    [eligiblePlayers],
  );
  const problems: ManualGameProblem[] = useMemo(
    () =>
      validateManualGame(manual, eligibleIds, {
        blue: manual.blue_season_team_id,
        orange: manual.orange_season_team_id,
      }),
    [manual, eligibleIds],
  );

  const scoreLabel =
    isWholeNonnegative(manual.blue_score) &&
    isWholeNonnegative(manual.orange_score)
      ? `${manual.blue_score}–${manual.orange_score}`
      : "Scores incomplete";

  const blueName = teamName(manual.blue_season_team_id);
  const orangeName = teamName(manual.orange_season_team_id);
  const teamsResolved =
    !!manual.blue_season_team_id &&
    !!manual.orange_season_team_id &&
    manual.blue_season_team_id !== manual.orange_season_team_id;

  return (
    <li className="rounded-lg border border-primary-2/40 bg-primary-2/[0.04] card-edge">
      <header
        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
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
          <SourceBadge kind="manual" />
          <span className="text-sm font-semibold text-foreground">
            {teamsResolved
              ? `${blueName} vs ${orangeName}`
              : "Teams unresolved"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-foreground">{scoreLabel}</span>
          {problems.length === 0 ? (
            <Badge tone="success">Complete</Badge>
          ) : (
            <Badge tone="warning">{problems.length} issue(s)</Badge>
          )}
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Move game up"
              title="Move up"
              onClick={(e) => {
                e.stopPropagation();
                onMoveUp();
              }}
              disabled={disabled || !canMoveUp}
              className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-muted hover:text-foreground disabled:opacity-40"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Move game down"
              title="Move down"
              onClick={(e) => {
                e.stopPropagation();
                onMoveDown();
              }}
              disabled={disabled || !canMoveDown}
              className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-muted hover:text-foreground disabled:opacity-40"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Remove manual game"
              title="Remove manual game"
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              disabled={disabled}
              className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card-2 text-destructive hover:border-destructive/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>
      {isOpen && (
        <div className="space-y-3 border-t border-border px-4 py-3 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Detail
              label="Played at"
              value={manual.played_at || "Required"}
              mono
            />
            <Detail
              label="Source / reason"
              value={manual.reason || "Required"}
            />
          </div>
          {problems.length > 0 && (
            <ul className="space-y-1 rounded-md border border-warning/30 bg-warning/10 p-2 text-warning">
              {problems.slice(0, 12).map((p, i) => (
                <li key={i}>
                  <span className="font-mono text-[10px] text-warning/70">
                    {p.field}:
                  </span>{" "}
                  {p.message}
                </li>
              ))}
            </ul>
          )}
          {editing ? (
            <ManualGameForm
              teamOptions={teamOptions}
              eligiblePlayers={eligiblePlayers}
              defaultBlueId={defaultBlueId ?? teamOptions[0]?.id ?? ""}
              defaultOrangeId={
                defaultOrangeId ??
                teamOptions[1]?.id ??
                teamOptions[0]?.id ??
                ""
              }
              insertAfterGameNumber={displayNumber - 1}
              initialEntry={manual}
              submitLabel="Save Changes"
              onCancel={() => setEditing(false)}
              onSubmit={(next) => {
                onEdit(next);
                setEditing(false);
              }}
            />
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full min-w-[600px] border-collapse text-xs">
                <thead className="bg-card-2 text-left text-[10px] uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-2 py-1.5 font-semibold">Player</th>
                    <th className="px-2 py-1.5 font-semibold">Team</th>
                    <th className="px-2 py-1.5 text-right font-semibold">
                      Score
                    </th>
                    <th className="px-2 py-1.5 text-right font-semibold">G</th>
                    <th className="px-2 py-1.5 text-right font-semibold">A</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Sv</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Sh</th>
                    <th className="px-2 py-1.5 text-right font-semibold">
                      DEM
                    </th>
                    <th className="px-2 py-1.5 text-right font-semibold">
                      TAKEN
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {manual.players.map((p, i) => (
                    <tr key={i} className="border-t border-border/40">
                      <td className="px-2 py-1.5 text-foreground">
                        <div className="min-w-[120px]">
                          <span className="font-medium">
                            {p.raw_name || "—"}
                          </span>
                          {!p.player_id && (
                            <span className="ml-1 inline-block rounded bg-warning/15 px-1 text-[9px] font-bold uppercase tracking-wide text-warning">
                              Unmapped
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-muted">
                        {p.season_team_id === manual.blue_season_team_id
                          ? blueName
                          : p.season_team_id === manual.orange_season_team_id
                            ? orangeName
                            : "—"}
                      </td>
                      <StatCell v={p.score} />
                      <StatCell v={p.goals} />
                      <StatCell v={p.assists} />
                      <StatCell v={p.saves} />
                      <StatCell v={p.shots} />
                      <DemoCell v={p.demolitions_inflicted} />
                      <DemoCell v={p.demolitions_taken} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!editing && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditing(true)}
              disabled={disabled}
              className="touch-target"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit Game
            </Button>
          )}
          <p className="text-[10px] text-muted">
            Manual — CSV · no replay evidence is fabricated.
          </p>
        </div>
      )}
    </li>
  );
}

export function SourceBadge({ kind }: { kind: "replay" | "manual" }) {
  return (
    <span
      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
        kind === "replay"
          ? "bg-success/15 text-success"
          : "bg-primary-2/20 text-cyan-bright"
      }`}
    >
      {kind === "replay" ? "Replay" : "Manual — CSV"}
    </span>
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

/** A required stat cell: NaN/blank shows "Required"; a real number shows it. */
function StatCell({ v }: { v: number }) {
  if (!Number.isFinite(v))
    return <td className="px-2 py-1.5 text-right text-warning">Required</td>;
  return (
    <td className="px-2 py-1.5 text-right tabular-nums text-foreground">{v}</td>
  );
}

/** An optional demo cell: blank/undefined shows "—" (null); 0 shows 0. */
function DemoCell({ v }: { v?: number | null }) {
  if (v === undefined || v === null)
    return <td className="px-2 py-1.5 text-right text-muted">—</td>;
  return (
    <td className="px-2 py-1.5 text-right tabular-nums text-foreground">{v}</td>
  );
}

import { Button } from "@/components/ui/button";
