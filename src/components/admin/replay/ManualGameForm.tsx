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
import { SearchablePlayerSelect } from "@/components/admin/SearchablePlayerSelect";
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
  score: null,
  goals: null,
  assists: null,
  saves: null,
  shots: null,
  demolitions_inflicted: null,
  demolitions_taken: null,
});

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
}

export function ManualGameForm({
  teamOptions,
  eligiblePlayers,
  defaultBlueId,
  defaultOrangeId,
  insertAfterGameNumber,
  onCancel,
  onSubmit,
}: ManualGameFormProps) {
  const [blueId, setBlueId] = useState(defaultBlueId);
  const [orangeId, setOrangeId] = useState(defaultOrangeId);
  const [blueScore, setBlueScore] = useState<string>("");
  const [orangeScore, setOrangeScore] = useState<string>("");
  const [playedAt, setPlayedAt] = useState<string>(() => {
    // Default to now in the local timezone with an explicit offset.
    const d = new Date();
    const off = -d.getTimezoneOffset();
    const sign = off >= 0 ? "+" : "-";
    const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, "0");
    const mm = String(Math.abs(off) % 60).padStart(2, "0");
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}${sign}${hh}:${mm}`;
  });
  const [reason, setReason] = useState(
    `Game ${insertAfterGameNumber + 1} replay unavailable; entered from postgame scoreboard.`,
  );
  const [rows, setRows] = useState<PlayerRow[]>([
    blankRow(defaultBlueId),
    blankRow(defaultBlueId),
    blankRow(defaultBlueId),
    blankRow(defaultOrangeId),
    blankRow(defaultOrangeId),
    blankRow(defaultOrangeId),
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const teamById = useMemo(
    () => new Map(teamOptions.map((t) => [t.id, t])),
    [teamOptions],
  );
  const eligibleOptions = useMemo(
    () =>
      eligiblePlayers.map((p) => ({
        value: p.player_id,
        label: p.display_name,
        seasonTeamId: p.season_team_id,
        role: p.membership_role,
        isCaptain: p.is_captain,
      })),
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
        score: r.score ?? NaN,
        goals: r.goals ?? NaN,
        assists: r.assists ?? NaN,
        saves: r.saves ?? NaN,
        shots: r.shots ?? NaN,
        demolitions_inflicted:
          r.demolitions_inflicted === null ? undefined : r.demolitions_inflicted,
        demolitions_taken:
          r.demolitions_taken === null ? undefined : r.demolitions_taken,
      })),
    };
  }

  const updateRow = (i: number, patch: Partial<PlayerRow>) =>
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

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
                prev.map((r, i) =>
                  i < 3 ? { ...r, season_team_id: v } : r,
                ),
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
                prev.map((r, i) =>
                  i >= 3 ? { ...r, season_team_id: v } : r,
                ),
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
                  isBlue ? "border-primary-2/40 bg-primary-2/5" : "border-warning/30 bg-warning/5"
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-muted">
                    {isBlue ? "Blue" : "Orange"} · {teamName}
                  </span>
                </div>
                <SearchablePlayerSelect
                  labelId={`mg-player-${i}`}
                  label="Player"
                  options={eligibleOptions}
                  value={r.player_id}
                  onChange={(pid) => {
                    const ep = eligiblePlayers.find(
                      (p) => p.player_id === pid,
                    );
                    updateRow(i, {
                      player_id: pid,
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
              <Loader2 className="h-4 w-4 animate-spin" /> Adding…
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" /> Add Manual Game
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