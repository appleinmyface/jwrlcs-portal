/**
 * PreseasonWorkflow — admin generate/review/publish flow for preseason power
 * rankings using the deployed QA backend contract.
 *
 * Workflow:
 *   1. Select season (inherited from the admin page's snapshot season).
 *   2. Generate Draft — calls generate_preseason_power_rankings; saves a draft.
 *      A blocked generation (incomplete rosters / missing ratings) can still
 *      save a draft — it is shown with its returned blockers.
 *   3. Review the saved draft (teams, starter MMR totals, ties, blockers).
 *   4. Publish through a review → Confirm & Publish dialog. The server's
 *      required_confirmation is sent automatically (the admin never types it).
 *   5. Refresh the public ranking display after confirmed publication.
 *
 * Generate and Publish are separate actions. Repeat submission is disabled
 * while a request is pending. An uncertain (timeout) publication is retried
 * with the identical payload/request_id. Drafts stay private (RLS-gated).
 * Changing season or project clears pending state.
 *
 * When the active project lacks the preseason backend (Production), this
 * shows an honest backend-blocker notice and falls back to the read-only
 * combined-MMR preview — it never fakes saved rankings.
 */
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Loader2,
  Sparkles,
  FileWarning,
  CheckCircle2,
  Upload,
  RefreshCw,
  AlertTriangle,
  Info,
} from "lucide-react";
import TeamLogo from "@/components/common/TeamLogo";
import EmptyState from "@/components/common/EmptyState";
import {
  buildPreseasonDraft,
  PRESEASON_METHOD_EXPLANATION,
} from "@/lib/league/preseasonRanking";
import { formatMmr } from "@/lib/league/mmrCap";
import {
  fetchSeasonTeams,
  fetchRosterMemberships,
  type AdminSeason,
  type SeasonTeam,
  type RosterMembership,
} from "@/lib/supabase/rosters";
import { usePreseasonRankings } from "@/lib/usePreseasonRankings";
import {
  describeBlocker,
  type PreseasonBlocker,
} from "@/lib/supabase/preseasonRankings";
import { DraftEntryTable } from "@/components/admin/PreseasonDraftTable";
import { getActiveProject } from "@/lib/supabase/config";
import { displayTeamName } from "@/lib/league/standingsDisplay";
import { buildTeamIdentityMap } from "@/lib/league/preseasonDraftDisplay";
import { cn } from "@/lib/utils";
import { useEffect, useMemo, useState } from "react";

interface Props {
  seasonId: string | null | undefined;
  seasons: AdminSeason[];
}

export default function PreseasonWorkflow({ seasonId, seasons }: Props) {
  const pr = usePreseasonRankings(seasonId);

  // Local roster data for the read-only combined-MMR reference preview.
  const [seasonTeams, setSeasonTeams] = useState<SeasonTeam[]>([]);
  const [memberships, setMemberships] = useState<RosterMembership[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  // Review → Confirm & Publish dialog. Tracks the draft snapshot reviewed so
  // that a draft/season/project change invalidates an open confirmation.
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewedEditionId, setReviewedEditionId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!seasonId) return;
    let active = true;
    (async () => {
      setRosterLoading(true);
      const { seasonTeams } = await fetchSeasonTeams(seasonId);
      if (!active) return;
      setSeasonTeams(seasonTeams);
      const { memberships } = await fetchRosterMemberships(seasonId);
      if (!active) return;
      setMemberships(memberships);
      setRosterLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [seasonId]);

  const season = useMemo(
    () => seasons.find((s) => s.id === seasonId) ?? null,
    [seasons, seasonId],
  );

  const localDraft = useMemo(
    () => buildPreseasonDraft(seasonTeams, memberships, season),
    [seasonTeams, memberships, season],
  );

  // Resolve team logos/abbrev/colors for draft entries from existing loaded
  // season-team data (one batched lookup, never one request per row). The
  // preseason RPC supplies season_team_id but no logo URL in its documented
  // response.
  const teamMap = useMemo(
    () => buildTeamIdentityMap(seasonTeams),
    [seasonTeams],
  );

  const backendAvailable = pr.backendAvailable;
  const hasDraft = !!pr.draft;
  const draftCanPublish = pr.draft?.can_publish === true;
  const hasRequiredConfirmation = !!pr.requiredConfirmation;
  // The publish button is enabled only when the server says can_publish and a
  // required_confirmation exists (the admin confirms via the dialog, not by
  // typing). Blockers keep publication disabled.
  const publishEnabled =
    draftCanPublish && hasRequiredConfirmation && !pr.pending;

  // Invalidate an open review dialog when the draft, season, or project
  // changes. Missing required_confirmation must prevent submission.
  const activeProject = getActiveProject();
  useEffect(() => {
    const currentEditionId = pr.draft?.edition_id ?? null;
    if (reviewOpen && currentEditionId !== reviewedEditionId) {
      setReviewOpen(false);
      setReviewedEditionId(null);
    }
    if (!hasRequiredConfirmation && reviewOpen) {
      setReviewOpen(false);
    }
  }, [
    pr.draft?.edition_id,
    reviewedEditionId,
    reviewOpen,
    hasRequiredConfirmation,
    activeProject,
    seasonId,
  ]);

  const openReview = () => {
    setReviewedEditionId(pr.draft?.edition_id ?? null);
    setReviewOpen(true);
  };

  const closeReview = () => {
    setReviewOpen(false);
    setReviewedEditionId(null);
  };

  const confirmAndPublish = () => {
    // Only publish when the reviewed draft is still the current draft and a
    // required_confirmation is present. The hook sends the server's
    // required_confirmation automatically.
    if (
      pr.draft?.edition_id !== reviewedEditionId ||
      !hasRequiredConfirmation
    ) {
      closeReview();
      return;
    }
    closeReview();
    void pr.publish();
  };

  const rankedCount =
    pr.draft?.entries.filter((e) => e.rank != null).length ?? 0;
  const envLabel = activeProject === "qa" ? "QA" : "Production";
  const seasonName = season?.name ?? "Selected season";

  return (
    <Card className="border-border bg-card-grad card-edge">
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            <h3 className="text-sm font-bold text-foreground">
              Preseason Rankings
            </h3>
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                pr.phase === "published"
                  ? "border-success/30 bg-success/10 text-success"
                  : hasDraft
                    ? "border-warning/30 bg-warning/10 text-warning"
                    : "border-border bg-muted/30 text-muted",
              )}
            >
              {pr.phase === "published"
                ? "Published"
                : hasDraft
                  ? "Draft saved"
                  : "No draft"}
            </span>
          </div>
        </div>

        <p className="text-xs text-muted">{PRESEASON_METHOD_EXPLANATION}</p>

        {/* Backend availability */}
        {backendAvailable === false && (
          <div className="rounded-md border border-warning/25 bg-warning/5 p-3">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-bold text-foreground">
              <FileWarning
                className="h-3.5 w-3.5 text-warning"
                aria-hidden="true"
              />
              Preseason generation is blocked — backend not available
            </p>
            <p className="text-xs text-muted">
              The active project does not have the{" "}
              <code className="text-secondary">ranking_type</code> column or the
              preseason generate/publish RPCs. Switch to the QA staging project
              to use this workflow, or deploy the backend contract to
              Production. A read-only combined-MMR preview is shown below.
            </p>
          </div>
        )}

        {/* Action buttons — only when backend is available */}
        {backendAvailable === true && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => pr.generate()}
              disabled={pr.pending || !seasonId}
              className="touch-target"
            >
              {pr.phase === "generating" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              {hasDraft ? "Regenerate Draft" : "Generate Draft"}
            </Button>
          </div>
        )}

        {/* Error / result messages */}
        {pr.error && (
          <Alert variant="destructive">
            <AlertDescription className="space-y-2">
              <span>{pr.error}</span>
              {pr.publishUncertain && (
                <span className="block text-xs">
                  The publication outcome could not be confirmed. Retry the
                  identical request below — do not generate a new edition.
                </span>
              )}
            </AlertDescription>
          </Alert>
        )}
        {pr.resultMessage && !pr.error && (
          <Alert>
            <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
            <AlertDescription>{pr.resultMessage}</AlertDescription>
          </Alert>
        )}

        {/* Server-returned validation blockers (structured objects) */}
        {pr.blockers.length > 0 && (
          <BlockerList blockers={pr.blockers} title="Validation blockers" />
        )}

        {/* Saved draft review (from the DB via the draft RPC) */}
        {pr.draft && (
          <div>
            <p className="mb-2 flex flex-wrap items-center gap-2 text-xs font-bold text-foreground">
              <Info className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Saved draft — {pr.draft.entries.length} teams
              {pr.draft.publication_state && (
                <span className="rounded border border-border bg-muted/30 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted">
                  {pr.draft.publication_state}
                </span>
              )}
              {pr.draft.can_publish === false &&
                (pr.draft.publication_state ?? "").toLowerCase() !==
                  "published" && (
                  <span className="text-[10px] font-normal text-warning">
                    cannot publish until blockers are resolved
                  </span>
                )}
            </p>
            <DraftEntryTable entries={pr.draft.entries} teamMap={teamMap} />
          </div>
        )}

        {/* Publish controls */}
        {backendAvailable === true && hasDraft && pr.phase !== "published" && (
          <div className="space-y-3 rounded-md border border-border bg-card-2 p-3">
            <p className="text-xs font-bold text-foreground">
              Publish this draft
            </p>
            {hasRequiredConfirmation ? (
              <>
                <p className="text-xs text-muted">
                  Review the draft, then confirm to publish. The server
                  confirmation is sent automatically — you do not need to type
                  it.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    onClick={openReview}
                    disabled={!publishEnabled}
                    className="touch-target"
                  >
                    <Upload className="mr-2 h-4 w-4" />
                    Publish Draft
                  </Button>
                  {pr.publishUncertain && (
                    <Button
                      onClick={() => pr.retryPublish()}
                      disabled={pr.pending}
                      variant="secondary"
                      className="touch-target"
                    >
                      {pr.phase === "publishing" ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <RefreshCw className="mr-2 h-4 w-4" />
                      )}
                      Retry identical publication
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <p className="text-xs text-warning">
                This draft cannot be published (no confirmation required text
                returned). Regenerate the draft.
              </p>
            )}
          </div>
        )}

        {/* Read-only combined-MMR reference preview (always available) */}
        <div>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
            Combined starter MMR reference (read-only)
          </p>
          {rosterLoading ? (
            <div className="flex items-center justify-center py-4 text-muted">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading roster
              data…
            </div>
          ) : seasonTeams.length === 0 ? (
            <EmptyState
              title="No season teams"
              message="Assign teams to this season before generating a preseason draft."
              compact
            />
          ) : localDraft.ranked.length === 0 ? (
            <EmptyState
              title="No rankable teams yet"
              message="Teams need a complete starter roster and official ratings before they can be ranked."
              compact
            />
          ) : (
            <LocalDraftTable draft={localDraft} />
          )}
        </div>
      </CardContent>

      {/* Review → Confirm & Publish dialog */}
      <Dialog open={reviewOpen} onOpenChange={(o) => !o && closeReview()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Publish preseason ranking?</DialogTitle>
            <DialogDescription>
              Review the details below. Publishing makes this edition publicly
              visible on the Power Rankings page.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            <ReviewRow label="Season" value={seasonName} />
            <ReviewRow label="Edition" value="Preseason" />
            <ReviewRow label="Ranked teams" value={String(rankedCount)} />
            <ReviewRow label="Environment" value={envLabel} />
          </div>
          <p className="text-xs text-muted">
            This action is final — the published edition becomes part of the
            historical record and cannot be undone from this page.
          </p>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              variant="secondary"
              onClick={closeReview}
              disabled={pr.pending}
              className="touch-target"
            >
              Cancel
            </Button>
            <Button
              onClick={confirmAndPublish}
              disabled={pr.pending}
              className="touch-target"
            >
              {pr.phase === "publishing" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="mr-2 h-4 w-4" />
              )}
              Confirm &amp; Publish
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/40 py-1.5 last:border-0">
      <span className="text-xs text-muted">{label}</span>
      <span className="text-right text-xs font-semibold text-foreground">
        {value}
      </span>
    </div>
  );
}

/**
 * Render structured blocker objects with readable messages, the affected team
 * name, the code (for error handling), and a corrective-action hint for
 * recognized codes. Never stringifies an object into the UI.
 */
function BlockerList({
  blockers,
  title,
}: {
  blockers: PreseasonBlocker[];
  title: string;
}) {
  return (
    <div className="rounded-md border border-warning/25 bg-warning/5 p-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-foreground">
        <AlertTriangle
          className="h-3.5 w-3.5 text-warning"
          aria-hidden="true"
        />
        {title}
      </p>
      <ul className="space-y-2">
        {blockers.map((b, i) => {
          const { message, action } = describeBlocker(b);
          return (
            <li
              key={`${b.code ?? "blk"}-${i}`}
              className="rounded border border-border/60 bg-card-2/50 px-2.5 py-2"
            >
              <p className="text-xs text-secondary">{message}</p>
              {b.team_name && (
                <p className="mt-0.5 text-[10px] text-muted">
                  Team: {b.team_name}
                </p>
              )}
              {b.player_name && (
                <p className="mt-0.5 text-[10px] text-muted">
                  Player: {b.player_name}
                </p>
              )}
              {action && (
                <p className="mt-1 text-[10px] font-semibold text-primary">
                  {action}
                </p>
              )}
              {b.code && (
                <p className="mt-0.5 text-[10px] text-muted">
                  Code: <span className="tnum">{b.code}</span>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// DraftEntryTable + DraftEntryRow live in ./PreseasonDraftTable (extracted so
// this file stays focused). They resolve team logos from existing loaded
// season-team data by season_team_id and use tie_position consistently.

/** Render the read-only local combined-MMR preview. */
function LocalDraftTable({
  draft,
}: {
  draft: ReturnType<typeof buildPreseasonDraft>;
}) {
  return (
    <div className="space-y-3">
      {draft.ranked.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted">
                <th className="px-3 py-2.5">Rank</th>
                <th className="px-3 py-2.5">Team</th>
                <th className="px-3 py-2.5 text-right">Combined MMR</th>
                <th className="px-3 py-2.5 text-right">Note</th>
              </tr>
            </thead>
            <tbody>
              {draft.ranked.map((e) => {
                const visibleName = displayTeamName(e.teamName, e.abbrev);
                const usingAbbrev = !!e.abbrev && visibleName === e.abbrev;
                return (
                  <tr
                    key={e.seasonTeamId}
                    className="border-b border-border/40 last:border-0"
                  >
                    <td className="px-3 py-2.5 font-bold tnum text-foreground">
                      {e.tied ? `${e.rank} (tie)` : e.rank}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <TeamLogo
                          name={e.teamName}
                          abbreviation={e.abbrev}
                          logoUrl={e.logoUrl ?? undefined}
                          color={e.color ?? undefined}
                          size="sm"
                          className="h-6 w-6 shrink-0"
                        />
                        <span
                          className="font-medium text-foreground"
                          title={e.teamName}
                        >
                          {visibleName}
                        </span>
                        {usingAbbrev && (
                          <span className="sr-only">{e.teamName}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold tnum text-primary">
                      {formatMmr(e.combinedMmr)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-[10px] text-muted">
                      {e.tied ? "Tied" : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {draft.unranked.length > 0 && (
        <div>
          <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-foreground">
            <AlertTriangle
              className="h-3.5 w-3.5 text-warning"
              aria-hidden="true"
            />
            Cannot rank — incomplete
          </h4>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {draft.unranked.map((e) => {
              const visibleName = displayTeamName(e.teamName, e.abbrev);
              const usingAbbrev = !!e.abbrev && visibleName === e.abbrev;
              return (
                <div
                  key={e.seasonTeamId}
                  className="flex items-center gap-2 rounded-md border border-border bg-card-2 px-3 py-2"
                >
                  <TeamLogo
                    name={e.teamName}
                    abbreviation={e.abbrev}
                    logoUrl={e.logoUrl ?? undefined}
                    color={e.color ?? undefined}
                    size="sm"
                    className="h-5 w-5 shrink-0"
                  />
                  <span
                    className="min-w-0 flex-1 truncate text-sm text-secondary"
                    title={e.teamName}
                  >
                    {visibleName}
                  </span>
                  {usingAbbrev && <span className="sr-only">{e.teamName}</span>}
                  <span className="text-[10px] text-warning">
                    {e.blockReason ?? "Incomplete"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
