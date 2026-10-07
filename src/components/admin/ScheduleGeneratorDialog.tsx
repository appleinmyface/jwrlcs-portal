/**
 * ScheduleGeneratorDialog — Season 8 automatic group-schedule generator.
 *
 * Validates the two-groups-of-six structure, previews the full 30-match
 * round-robin, classifies each match as new/exists/conflict against existing
 * group-stage matches, and inserts only the missing matches after explicit
 * confirmation. All writes use the authenticated Supabase client + RLS.
 *
 * Deterministic (circle method, sorted by season_team.id). No randomness,
 * no service-role key, no manual audit inserts.
 */
import { useCallback, useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Sparkles, CheckCircle2, AlertTriangle } from "lucide-react";
import {
  previewSchedule,
  saveMissingMatches,
  type GenerationPreview,
} from "@/lib/supabase/scheduleGeneratorOps";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";

interface Props {
  open: boolean;
  seasonId: string;
  seasonTeams: SeasonTeamOption[];
  onClose: () => void;
  onSaved: (created: number) => void;
}

export function ScheduleGeneratorDialog({
  open,
  seasonId,
  seasonTeams,
  onClose,
  onSaved,
}: Props) {
  const [preview, setPreview] = useState<GenerationPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadPreview = useCallback(async () => {
    if (!seasonId || seasonTeams.length === 0) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    const result = await previewSchedule(seasonId, seasonTeams);
    setPreview(result);
    setLoading(false);
    if (result.error) setError(result.error);
  }, [seasonId, seasonTeams]);

  useEffect(() => {
    if (open) {
      setPreview(null);
      setError(null);
      setSuccess(null);
      loadPreview();
    }
  }, [open, loadPreview]);

  const canGenerate =
    !!preview &&
    preview.validation.valid &&
    preview.error === null &&
    !preview.alreadyComplete &&
    preview.newCount > 0 &&
    preview.conflictCount === 0;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    const { created, error } = await saveMissingMatches(seasonId, seasonTeams);
    setSaving(false);
    if (error) {
      setError(error);
      return;
    }
    setSuccess(
      created > 0
        ? `Season 8 group schedule generated. ${created} match(es) created.`
        : "No new matches were created.",
    );
    onSaved(created);
    await loadPreview();
  };

  const statusBadge = (s: string) =>
    s === "new"
      ? "border-success/30 bg-success/10 text-success"
      : s === "exists"
        ? "border-border bg-muted/30 text-muted"
        : "border-destructive/30 bg-destructive/10 text-destructive";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />
            Generate Group Schedule
          </DialogTitle>
          <DialogDescription>
            JWRLCS Season 8 · Two groups of six · single round-robin · best-of-7
            · five rounds · 30 matches total.
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="flex items-center justify-center py-10 text-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Building schedule
            preview…
          </div>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {success && (
          <Alert className="border-success/30 bg-success/10 text-success">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>{success}</AlertDescription>
          </Alert>
        )}

        {preview && !loading && (
          <div className="space-y-4">
            {/* Validation summary */}
            <div className="rounded-lg border border-border bg-card-2 p-4">
              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <Stat label="Groups" value={preview.validation.groups.length} />
                <Stat label="Teams" value={preview.validation.teams} />
                <Stat label="Rounds" value={preview.validation.rounds} />
                <Stat
                  label="Matches/group"
                  value={preview.validation.matchesPerGroup}
                />
                <Stat
                  label="Total matches"
                  value={preview.validation.totalMatches}
                />
                <Stat
                  label="Matches/team"
                  value={preview.validation.matchesPerTeam}
                />
              </div>
            </div>

            {!preview.validation.valid && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>
                  <p className="mb-1 font-semibold">
                    Season 8 setup is incomplete.
                  </p>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {preview.validation.problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                  {preview.validation.missingGroupTeams.length > 0 && (
                    <p className="mt-1">
                      Missing group assignments:{" "}
                      {preview.validation.missingGroupTeams.join(", ")}
                    </p>
                  )}
                </AlertDescription>
              </Alert>
            )}

            {preview.validation.valid && (
              <>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded border px-2 py-1 font-semibold text-success">
                    New: {preview.newCount}
                  </span>
                  <span className="rounded border border-border bg-muted/30 px-2 py-1 font-semibold text-muted">
                    Already exist: {preview.existsCount}
                  </span>
                  {preview.conflictCount > 0 && (
                    <span className="rounded border border-destructive/30 bg-destructive/10 px-2 py-1 font-semibold text-destructive">
                      Conflicts: {preview.conflictCount}
                    </span>
                  )}
                </div>

                {preview.alreadyComplete && (
                  <Alert className="border-success/30 bg-success/10 text-success">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <AlertDescription>
                      Season 8 group schedule is already complete.
                    </AlertDescription>
                  </Alert>
                )}

                {preview.matches.length > 0 && (
                  <div className="max-h-72 overflow-y-auto rounded-lg border border-border">
                    <table className="w-full min-w-[560px] border-collapse text-sm">
                      <caption className="sr-only">
                        Generated schedule preview
                      </caption>
                      <thead className="sticky top-0 bg-muted/40 text-left text-xs uppercase tracking-wide text-muted">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Code</th>
                          <th className="px-3 py-2 font-semibold">Week</th>
                          <th className="px-3 py-2 font-semibold">Group</th>
                          <th className="px-3 py-2 font-semibold">Matchup</th>
                          <th className="px-3 py-2 font-semibold">When</th>
                          <th className="px-3 py-2 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.matches.map((m) => (
                          <tr
                            key={m.match_code}
                            className="border-b border-border/60 last:border-0"
                          >
                            <td className="px-3 py-2 font-mono text-xs text-foreground">
                              {m.match_code}
                            </td>
                            <td className="px-3 py-2 text-muted">
                              {m.round_name}
                            </td>
                            <td className="px-3 py-2 text-muted">
                              {m.group_code}
                            </td>
                            <td className="px-3 py-2 text-foreground">
                              {m.homeTeamName} vs {m.awayTeamName}
                            </td>
                            <td className="px-3 py-2 text-muted">TBD</td>
                            <td className="px-3 py-2">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${statusBadge(m.genStatus)}`}
                              >
                                {m.genStatus === "new"
                                  ? "Draft"
                                  : m.genStatus === "exists"
                                    ? "Exists"
                                    : "Conflict"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Close
          </Button>
          {preview && !preview.alreadyComplete && canGenerate && (
            <Button onClick={handleSave} disabled={saving || loading}>
              {saving ? (
                <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Saving…
                </>
              ) : (
                <>
                  <Sparkles className="mr-1.5 h-4 w-4" /> Generate Missing
                  Matches ({preview.newCount})
                </>
              )}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="text-lg font-bold text-foreground">{value}</p>
    </div>
  );
}
