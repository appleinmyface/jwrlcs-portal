/**
 * ManualGameForm — collect an administrator-entered manual game for a mixed
 * replay/manual series.
 *
 * Collects both teams + final scores, a played-at ISO timestamp with an
 * explicit timezone, six distinct eligible players (three per team), the five
 * required box-score stats for each player (blank is invalid — zero must be
 * entered explicitly), optional demolitions (blank = null, never zero), and a
 * required source/reason. Rejects fractions and invalid numbers without
 * truncating. Stats start blank and must be explicitly entered, including
 * zero. Blank optional demos mean null, never zero.
 *
 * The form is used by ReplayGameStatistics' "Add Manual Game" flow. It
 * validates via validateManualGame and reports problems inline. On a valid
 * submit it calls onSubmit with the manual entry (without stableId — the
 * caller assigns it).
 */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Plus, Trash2 } from "lucide-react";
import {
  type ManualGameEntry,
  type ManualPlayerEntry,
  type ManualGameProblem,
  validateManualGame,
  isWholeNonnegative,
} from "@/lib/replay/mixedSeries";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";
import {
  SearchablePlayerSelect,
  toEligibleOptions,
} from "@/components/admin/SearchablePlayerSelect";
import type { EligiblePlayer } from "@/lib/supabase/statistics";

const REQUIRED_STATS = ["score", "goals", "assists", "saves", "shots"] as const;
const STAT_LABELS: Record<(typeof REQUIRED_STATS)[number], string> = {
  score: "Score",
  goals: "Goals",
  assists: "Assists",
  saves: "Saves",
  shots: "Shots",
};

interface PlayerRow {
  player_id: string;
  season_team_id: string;
  /** Original CSV/manual name, shown beside the selector. Display-only. */
  raw_name?: string;
  score: number | null;
  goals: number | null;
  assists: number | null;
  saves: number | null;
  shots: number | null;
  demolitions_inflicted: number | null;
  demolitions_taken: number | null;
}

const blankRow = (season_team_id: string): PlayerRow => ({
  player_id: "",
  season_team_id,
  raw_name: undefined,
  score: null,
  goals: null,
  assists: null,
  saves: null,
  shots: null,
  demolitions_inflicted: null,
  demolitions_taken: null,
});

/** Local-now ISO timestamp with an explicit timezone offset (never naive UTC). */
function localNowIsoWithTz(d: Date = new Date()): string {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, "0");
  const mm = String(Math.abs(off) % 60).padStart(2, "0");
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}${sign}${hh}:${mm}`;
}

export interface ManualGameFormProps {
  /** The two season-team options (home/away) available for this match. */
  teamOptions: SeasonTeamOption[];
  /** Eligible roster players for the two teams (player_id + season_team_id). */
  eligiblePlayers: EligiblePlayer[];
  /** Default blue/orange team assignment. */
  defaultBlueId: string;
  defaultOrangeId: string;
  /** Suggested insertion display index (0 = before Game 1). */
  insertAfterGameNumber: number;
  onCancel: () => void;
  onSubmit: (entry: Omit<ManualGameEntry, "stableId">) => void;
  /**
   * When provided, the form is editing an EXISTING manual game: the form
   * hydrates with its teams, scores, played_at, reason, and players (six rows
   * carrying raw_name + entered stats). Edits replace the game in place via the
   * caller's onEdit handler — identity (stable id) and order are preserved by
   * the caller. When omitted, the form creates a fresh manual game.
   */
  initialEntry?: Omit<ManualGameEntry, "stableId">;
  /** Submit button label (defaults to "Add Manual Game"). */
  submitLabel?: string;
}

// Hydrate a PlayerRow from an existing manual player entry. A NaN stat becomes
// a blank editable field (null) — never displayed as NaN. Demos are kept as
// numbers/null. raw_name is preserved so the editable card still shows the
// original CSV name alongside the mapped player selector.
function rowFromPlayer(
  p: ManualPlayerEntry,
  season_team_id: string,
): PlayerRow {
  return {
    player_id: p.player_id,
    season_team_id,
    // Preserve the original CSV name so the editable card keeps showing it.
    raw_name: p.raw_name,
    score: Number.isFinite(p.score) ? p.score : null,
    goals: Number.isFinite(p.goals) ? p.goals : null,
    assists: Number.isFinite(p.assists) ? p.assists : null,
    saves: Number.isFinite(p.saves) ? p.saves : null,
    shots: Number.isFinite(p.shots) ? p.shots : null,
    demolitions_inflicted:
      p.demolitions_inflicted === undefined ? null : p.demolitions_inflicted,
    demolitions_taken:
      p.demolitions_taken === undefined ? null : p.demolitions_taken,
  };
}

export function ManualGameForm({
  teamOptions,
  eligiblePlayers,
  defaultBlueId,
  defaultOrangeId,
  insertAfterGameNumber,
  onCancel,
  onSubmit,
  initialEntry,
  submitLabel = "Add Manual Game",
}: ManualGameFormProps) {
  const editing = !!initialEntry;
  const [blueId, setBlueId] = useState(
    initialEntry?.blue_season_team_id || defaultBlueId,
  );
  const [orangeId, setOrangeId] = useState(
    initialEntry?.orange_season_team_id || defaultOrangeId,
  );
  const [blueScore, setBlueScore] = useState<string>(
    initialEntry && Number.isFinite(initialEntry.blue_score)
      ? String(initialEntry.blue_score)
      : "",
  );
  const [orangeScore, setOrangeScore] = useState<string>(
    initialEntry && Number.isFinite(initialEntry.orange_score)
      ? String(initialEntry.orange_score)
      : "",
  );
  const [playedAt, setPlayedAt] = useState<string>(
    // An explicitly-entered played_at (including the CSV value) is preserved
    // exactly. Only a brand-new (non-editing) game defaults to the local-now
    // timestamp so the admin can confirm/correct it. Edit mode never overwrites
    // an existing value with upload time.
    initialEntry?.played_at ?? localNowIsoWithTz(),
  );
  const [reason, setReason] = useState(
    initialEntry?.reason ??
      `Game ${insertAfterGameNumber + 1} replay unavailable; entered from postgame scoreboard.`,
  );
  const [rows, setRows] = useState<PlayerRow[]>(() => {
    if (initialEntry) {
      const init = initialEntry.players;
      const blueRows = init
        .filter((p) => p.season_team_id === initialEntry.blue_season_team_id)
        .map((p) => rowFromPlayer(p, initialEntry.blue_season_team_id));
      const orangeRows = init
        .filter((p) => p.season_team_id === initialEntry.orange_season_team_id)
        .map((p) => rowFromPlayer(p, initialEntry.orange_season_team_id));
      // Pad to exactly three per side with blank rows so the admin can fill
      // missing lineups; extra rows beyond three per side are dropped.
      return [
        ...blueRows.slice(0, 3),
        ...Array.from({ length: Math.max(0, 3 - blueRows.length) }, () =>
          blankRow(initialEntry.blue_season_team_id),
        ),
        ...orangeRows.slice(0, 3),
        ...Array.from({ length: Math.max(0, 3 - orangeRows.length) }, () =>
          blankRow(initialEntry.orange_season_team_id),
        ),
      ];
    }
    return [
      blankRow(defaultBlueId),
      blankRow(defaultBlueId),
      blankRow(defaultBlueId),
      blankRow(defaultOrangeId),
      blankRow(defaultOrangeId),
      blankRow(defaultOrangeId),
    ];
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const teamById = useMemo(
    () => new Map(teamOptions.map((t) => [t.id, t])),
    [teamOptions],
  );
  const eligibleOptions = useMemo(
    () => toEligibleOptions(eligiblePlayers),
    [eligiblePlayers],
  );

  const teamIds = { blue: blueId, orange: orangeId };
  const eligibleIds = useMemo(
    () => new Set(eligiblePlayers.map((p) => p.player_id)),
    [eligiblePlayers],
  );

  const problems: ManualGameProblem[] = useMemo(() => {
    const entry = toEntry();
    return validateManualGame(entry, eligibleIds, teamIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    blueId,
    orangeId,
    blueScore,
    orangeScore,
    playedAt,
    reason,
    rows,
    eligibleIds,
    blueId,
    orangeId,
  ]);

  function toEntry(): ManualGameEntry {
    return {
      stableId: "",
      blue_season_team_id: blueId,
      orange_season_team_id: orangeId,
      blue_score: parseScore(blueScore),
      orange_score: parseScore(orangeScore),
      played_at: playedAt,
      reason,
      players: rows.map((r) => ({
        player_id: r.player_id,
        season_team_id: r.season_team_id,
        // Preserve the original CSV name on the row so the editable card keeps
        // showing it; this is display-only and never sent to the backend.
        raw_name: r.raw_name,
        score: r.score ?? NaN,
        goals: r.goals ?? NaN,
        assists: r.assists ?? NaN,
        saves: r.saves ?? NaN,
        shots: r.shots ?? NaN,
        demolitions_inflicted:
          r.demolitions_inflicted === null
            ? undefined
            : r.demolitions_inflicted,
        demolitions_taken:
          r.demolitions_taken === null ? undefined : r.demolitions_taken,
      })),
    };
  }

  const updateRow = (i: number, patch: Partial<PlayerRow>) =>
    setRows((prev) =>
      prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)),
    );

  const setStat = (
    i: number,
    field: (typeof REQUIRED_STATS)[number],
    raw: string,
  ) => {
    if (raw === "") {
      updateRow(i, { [field]: null } as Partial<PlayerRow>);
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) {
      updateRow(i, { [field]: null } as Partial<PlayerRow>);
      return;
    }
    // Reject fractions without truncating.
    if (!Number.isInteger(n)) {
      updateRow(i, { [field]: null } as Partial<PlayerRow>);
      return;
    }
    updateRow(i, { [field]: n } as Partial<PlayerRow>);
  };

  const setDemo = (
    i: number,
    field: "demolitions_inflicted" | "demolitions_taken",
    raw: string,
  ) => {
    if (raw === "") {
      updateRow(i, { [field]: null } as Partial<PlayerRow>);
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
      updateRow(i, { [field]: null } as Partial<PlayerRow>);
      return;
    }
    updateRow(i, { [field]: n } as Partial<PlayerRow>);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (problems.length > 0) {
      setError(
        problems
          .slice(0, 6)
          .map((p) => p.message)
          .join(" "),
      );
      return;
    }
    setSubmitting(true);
    try {
      onSubmit(toEntry());
    } finally {
      setSubmitting(false);
    }
  };

  const blueName = teamById.get(blueId)?.team.name ?? "Blue";
  const orangeName = teamById.get(orangeId)?.team.name ?? "Orange";

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="mg-blue-team">Blue team</Label>
          <Select
            value={blueId}
            onValueChange={(v) => {
              setBlueId(v);
              setRows((prev) =>
                prev.map((r, i) => (i < 3 ? { ...r, season_team_id: v } : r)),
              );
            }}
          >
            <SelectTrigger id="mg-blue-team" disabled={submitting}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {teamOptions.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.team.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="mg-orange-team">Orange team</Label>
          <Select
            value={orangeId}
            onValueChange={(v) => {
              setOrangeId(v);
              setRows((prev) =>
                prev.map((r, i) => (i >= 3 ? { ...r, season_team_id: v } : r)),
              );
            }}
          >
            <SelectTrigger id="mg-orange-team" disabled={submitting}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {teamOptions.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.team.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="mg-blue-score">Blue score</Label>
          <Input
            id="mg-blue-score"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={blueScore}
            onChange={(e) => setBlueScore(e.target.value)}
            disabled={submitting}
            placeholder="Enter 0 or more"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="mg-orange-score">Orange score</Label>
          <Input
            id="mg-orange-score"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={orangeScore}
            onChange={(e) => setOrangeScore(e.target.value)}
            disabled={submitting}
            placeholder="Enter 0 or more"
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="mg-played-at">
            Played-at (ISO timestamp with timezone)
          </Label>
          <Input
            id="mg-played-at"
            type="text"
            value={playedAt}
            onChange={(e) => setPlayedAt(e.target.value)}
            disabled={submitting}
            placeholder="2026-10-21T19:00:00-04:00"
            className="font-mono text-xs"
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="mg-reason">Source / reason (required)</Label>
          <Input
            id="mg-reason"
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={submitting}
            placeholder="Game 4 replay unavailable; entered from postgame scoreboard."
          />
        </div>
      </div>

      <div className="rounded-md border border-border bg-card-2 p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-semibold text-secondary">
            Players ({blueName} · 3 / {orangeName} · 3)
          </p>
        </div>
        <div className="space-y-3">
          {rows.map((r, i) => {
            const isBlue = i < 3;
            const teamName = isBlue ? blueName : orangeName;
            return (
              <div
                key={i}
                className={`rounded-md border p-2 ${
                  isBlue
                    ? "border-primary-2/40 bg-primary-2/5"
                    : "border-warning/30 bg-warning/5"
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-muted">
                    {isBlue ? "Blue" : "Orange"} · {teamName}
                  </span>
                  {r.raw_name && (
                    <span className="truncate text-[10px] text-secondary">
                      CSV: “{r.raw_name}”
                    </span>
                  )}
                </div>
                <SearchablePlayerSelect
                  labelId={`mg-player-${i}`}
                  label="Player"
                  options={eligibleOptions}
                  value={r.player_id}
                  onChange={(pid) => {
                    const ep = eligiblePlayers.find((p) => p.player_id === pid);
                    updateRow(i, {
                      player_id: pid,
                      // Keep the original CSV name alongside the mapped player.
                      raw_name: r.raw_name ?? ep?.display_name,
                      season_team_id: ep?.season_team_id ?? r.season_team_id,
                    });
                  }}
                  disabled={submitting}
                />
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {REQUIRED_STATS.map((f) => (
                    <div key={f} className="space-y-1">
                      <Label className="text-[10px] text-muted">
                        {STAT_LABELS[f]}
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        value={r[f] === null ? "" : String(r[f])}
                        onChange={(e) => setStat(i, f, e.target.value)}
                        disabled={submitting}
                        placeholder="0"
                        className="h-8 text-sm tabular-nums"
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[10px] text-muted">
                      Demos inflicted (optional)
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={
                        r.demolitions_inflicted === null
                          ? ""
                          : String(r.demolitions_inflicted)
                      }
                      onChange={(e) =>
                        setDemo(i, "demolitions_inflicted", e.target.value)
                      }
                      disabled={submitting}
                      placeholder="blank = unknown"
                      className="h-8 text-sm tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] text-muted">
                      Demos taken (optional)
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={
                        r.demolitions_taken === null
                          ? ""
                          : String(r.demolitions_taken)
                      }
                      onChange={(e) =>
                        setDemo(i, "demolitions_taken", e.target.value)
                      }
                      disabled={submitting}
                      placeholder="blank = unknown"
                      className="h-8 text-sm tabular-nums"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={submitting || problems.length > 0}>
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Saving…
            </>
          ) : editing ? (
            submitLabel
          ) : (
            <>
              <Plus className="h-4 w-4" /> {submitLabel}
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

function parseScore(raw: string): number {
  if (raw === "") return NaN;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return NaN;
  return n;
}

export { isWholeNonnegative };
