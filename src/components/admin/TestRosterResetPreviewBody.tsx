/**
 * TestRosterResetPreviewBody — extracted preview content for the Test Roster
 * Reset dialog. Keeps TestRosterResetDialog.tsx under the line limit.
 *
 * Renders: selected teams (with removable chips), connected teams, counts,
 * affected players, transaction batches, blockers, warnings, preserved/deleted
 * records, and confirmation controls.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  AlertTriangle,
  Link2,
  X,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import {
  requiredTeamIdsForReset,
  type TestRosterResetPreview,
} from "@/lib/supabase/testRosterReset";
import type { SeasonTeam } from "@/lib/supabase/rosters";
import TeamLogo from "@/components/common/TeamLogo";

const REASON_MIN = 1;
const REASON_MAX = 500;

/** Resolve a season_team_id to its SeasonTeam from the admin list. */
function resolveTeam(
  allSeasonTeams: SeasonTeam[],
  seasonTeamId: string,
): SeasonTeam | undefined {
  return allSeasonTeams.find((st) => st.id === seasonTeamId);
}

export interface TestRosterResetPreviewBodyProps {
  preview: TestRosterResetPreview;
  initialTeam: SeasonTeam;
  allSeasonTeams: SeasonTeam[];
  selectedIds: string[];
  onRerunPreview: (ids: string[]) => void;
  phase: "previewing" | "previewed" | "preview-error" | "deleting" | "done";
  confirmation: string;
  onConfirmationChange: (v: string) => void;
  reason: string;
  onReasonChange: (v: string) => void;
  ack: boolean;
  onAckChange: (v: boolean) => void;
  allRequiredSelected: boolean;
  onIncludeRequired: () => void;
  onRemoveOptionalTeam: (id: string) => void;
}

export default function TestRosterResetPreviewBody({
  preview,
  initialTeam,
  allSeasonTeams,
  selectedIds,
  phase,
  confirmation,
  onConfirmationChange,
  reason,
  onReasonChange,
  ack,
  onAckChange,
  allRequiredSelected,
  onIncludeRequired,
  onRemoveOptionalTeam,
}: TestRosterResetPreviewBodyProps) {
  const [showPlayers, setShowPlayers] = useState(false);
  const [showBatches, setShowBatches] = useState(false);

  const connectedIds = new Set(
    preview.connected_teams.map((t) => t.season_team_id),
  );
  const initialId = initialTeam.id;

  const removeTeam = (id: string) => {
    if (id === initialId) return; // never remove the initial team
    if (connectedIds.has(id)) return; // never remove a required connected team
    onRemoveOptionalTeam(id);
  };

  const includeRequiredTeams = () => {
    onIncludeRequired();
  };

  const hasConnected = preview.connected_teams.length > 0;

  return (
    <div className="space-y-4">
      {/* Selected teams */}
      <section>
        <h3 className="mb-2 text-sm font-semibold text-foreground">
          Selected teams ({selectedIds.length})
        </h3>
        <ul className="space-y-1">
          {preview.selected_teams.map((t) => {
            const isRequired = connectedIds.has(t.season_team_id);
            const isInitial = t.season_team_id === initialId;
            const removable = !isInitial && !isRequired;
            const resolved = resolveTeam(allSeasonTeams, t.season_team_id);
            return (
              <li
                key={t.season_team_id}
                className="flex items-center justify-between gap-2 rounded border border-border bg-card-2 px-3 py-2 text-sm text-foreground"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <TeamLogo
                    name={resolved?.team.name ?? t.team_name}
                    abbreviation={resolved?.team.abbreviation ?? ""}
                    logoUrl={resolved?.team.logo_url ?? undefined}
                    color={resolved?.team.primary_color ?? undefined}
                    size="sm"
                    className="shrink-0"
                  />
                  <span className="truncate">{t.team_name}</span>
                </span>
                {removable ? (
                  <button
                    type="button"
                    aria-label={`Remove ${t.team_name} from selection`}
                    onClick={() => removeTeam(t.season_team_id)}
                    className="touch-target inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : (
                  <span className="shrink-0 text-[10px] font-bold uppercase text-muted">
                    {isInitial ? "Initial" : "Required"}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Connected teams */}
      {hasConnected && (
        <section className="rounded-md border border-warning/40 bg-warning/10 p-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-warning">
            <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Additional teams required</span>
          </div>
          <p className="mb-3 text-xs text-muted">
            Connected trade history requires these teams to be reset together.
            One side of a trade can never be deleted independently.
          </p>
          <ul className="mb-3 space-y-2">
            {preview.connected_teams.map((t) => {
              const resolved = resolveTeam(allSeasonTeams, t.season_team_id);
              return (
                <li
                  key={t.season_team_id}
                  className="rounded border border-border bg-card-2 px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <TeamLogo
                      name={resolved?.team.name ?? t.team_name}
                      abbreviation={resolved?.team.abbreviation ?? ""}
                      logoUrl={resolved?.team.logo_url ?? undefined}
                      color={resolved?.team.primary_color ?? undefined}
                      size="sm"
                      className="shrink-0"
                    />
                    <span className="text-sm font-semibold text-foreground">
                      {t.team_name}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-muted">{t.reason}</div>
                  <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted">
                    <span>
                      Affected memberships: {t.affected_player_ids.length}
                    </span>
                    <span>
                      Affected batches: {t.affected_transaction_batches.length}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          {!allRequiredSelected ? (
            <Button
              variant="outline"
              size="sm"
              onClick={includeRequiredTeams}
              disabled={phase === "previewing" || phase === "deleting"}
              className="touch-target"
            >
              <Link2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Include Required Teams
            </Button>
          ) : (
            <p className="text-xs font-semibold text-success">
              All required teams are included in this preview.
            </p>
          )}
        </section>
      )}

      {/* Counts */}
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <CountCard
          label="Active memberships"
          value={preview.active_memberships}
        />
        <CountCard
          label="Former memberships"
          value={preview.former_memberships}
        />
        <CountCard
          label="Players affected"
          value={preview.affected_players.length}
        />
        <CountCard
          label="Signing transactions"
          value={preview.signing_transactions}
        />
        <CountCard
          label="Release transactions"
          value={preview.release_transactions}
        />
        <CountCard
          label="Trade transactions"
          value={preview.trade_transactions}
        />
      </section>

      {/* Affected players (expandable) */}
      {preview.affected_players.length > 0 && (
        <section className="rounded-md border border-border bg-card-2">
          <button
            type="button"
            onClick={() => setShowPlayers((s) => !s)}
            className="flex w-full items-center justify-between px-3 py-2 text-sm font-semibold text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={showPlayers}
          >
            <span>Affected players ({preview.affected_players.length})</span>
            {showPlayers ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          {showPlayers && (
            <ul className="space-y-1 border-t border-border/60 px-3 py-2 text-xs text-muted">
              {preview.affected_players.map((p) => (
                <li key={p.player_id} className="flex justify-between gap-2">
                  <span className="text-foreground">{p.display_name}</span>
                  {p.team_name && (
                    <span className="truncate text-muted">{p.team_name}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Transaction batches (expandable) */}
      {(preview.transaction_batches.length > 0 ||
        preview.connected_teams.some(
          (t) => t.affected_transaction_batches.length > 0,
        )) && (
        <section className="rounded-md border border-border bg-card-2">
          <button
            type="button"
            onClick={() => setShowBatches((s) => !s)}
            className="flex w-full items-center justify-between px-3 py-2 text-sm font-semibold text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={showBatches}
          >
            <span>Transaction batches</span>
            {showBatches ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          {showBatches && (
            <ul className="space-y-1 border-t border-border/60 px-3 py-2 text-xs text-muted">
              {preview.transaction_batches.map((b) => (
                <li
                  key={b.transaction_batch_id}
                  className="flex justify-between gap-2"
                >
                  <span className="text-foreground">
                    {b.summary ?? "Transaction batch"}
                  </span>
                  <span>{b.player_count} players</span>
                </li>
              ))}
              {preview.connected_teams.flatMap((t) =>
                t.affected_transaction_batches.map((b) => (
                  <li
                    key={`${t.season_team_id}-${b.transaction_batch_id}`}
                    className="flex justify-between gap-2"
                  >
                    <span className="text-foreground">
                      {b.summary ?? "Transaction batch"}
                    </span>
                    <span>{b.player_count} players</span>
                  </li>
                )),
              )}
            </ul>
          )}
        </section>
      )}

      {/* Competitive blockers */}
      {preview.competitive_reference_blockers.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription>
            <div className="font-semibold">Competitive-reference blockers</div>
            <ul className="mt-1 list-disc pl-4">
              {preview.competitive_reference_blockers.map((b) => (
                <li key={b.code}>{b.message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {/* Previously published warning */}
      {preview.previously_published_warning && (
        <Alert>
          <AlertDescription>
            {preview.previously_published_warning}
          </AlertDescription>
        </Alert>
      )}

      {/* Preserved / deleted records */}
      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-md border border-success/30 bg-success/5 p-3">
          <h4 className="mb-2 text-xs font-semibold text-success">
            Records preserved
          </h4>
          {preview.preserved_records.length > 0 ? (
            <ul className="space-y-1 text-xs text-muted">
              {preview.preserved_records.map((r) => (
                <li key={r.label}>
                  {r.label}
                  {r.count > 0 ? ` (${r.count})` : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">
              Player profiles, platform accounts, player MMR, teams and
              franchises, season, season-team assignments, team logos, colors,
              abbreviations, group settings, and audit history are preserved.
            </p>
          )}
        </section>
        <section className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
          <h4 className="mb-2 text-xs font-semibold text-destructive">
            Records permanently deleted
          </h4>
          {preview.deleted_records.length > 0 ? (
            <ul className="space-y-1 text-xs text-muted">
              {preview.deleted_records.map((r) => (
                <li key={r.label}>
                  {r.label}
                  {r.count > 0 ? ` (${r.count})` : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">
              Selected active and former roster memberships, contained signing,
              release, and trade transaction rows, and empty contained
              transaction batches will be permanently deleted.
            </p>
          )}
        </section>
      </div>

      {/* Blockers */}
      {preview.blockers.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription>
            <div className="font-semibold">Blockers</div>
            <ul className="mt-1 list-disc pl-4">
              {preview.blockers.map((b) => (
                <li key={b.code}>{b.message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {/* Warnings */}
      {preview.warnings.length > 0 && (
        <Alert>
          <AlertDescription>
            <div className="font-semibold">Warnings</div>
            <ul className="mt-1 list-disc pl-4">
              {preview.warnings.map((w) => (
                <li key={w.code}>{w.message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {/* Confirmation controls */}
      {preview.can_execute && allRequiredSelected && (
        <section className="space-y-3 border-t border-border/60 pt-3">
          <div className="flex items-start gap-2">
            <input
              id="reset-ack"
              type="checkbox"
              checked={ack}
              onChange={(e) => onAckChange(e.target.checked)}
              disabled={phase === "deleting"}
              className="mt-0.5 h-4 w-4 rounded border-border"
            />
            <label
              htmlFor="reset-ack"
              className="text-xs font-normal text-muted"
            >
              I understand this permanently deletes the selected roster
              memberships and contained transaction rows.
            </label>
          </div>

          <div className="space-y-1">
            <Label htmlFor="reset-confirm" className="text-xs text-muted">
              Type the exact confirmation text
            </Label>
            <div className="rounded border border-border bg-card-2 px-3 py-2 text-sm font-mono text-foreground">
              {preview.required_confirmation}
            </div>
            <Input
              id="reset-confirm"
              value={confirmation}
              onChange={(e) => onConfirmationChange(e.target.value)}
              disabled={phase === "deleting"}
              autoComplete="off"
              placeholder={preview.required_confirmation}
              className="font-mono"
              aria-label="Confirmation text"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="reset-reason" className="text-xs text-muted">
              Reason ({REASON_MIN}–{REASON_MAX} characters)
            </Label>
            <Textarea
              id="reset-reason"
              value={reason}
              onChange={(e) => onReasonChange(e.target.value)}
              disabled={phase === "deleting"}
              rows={3}
              maxLength={REASON_MAX}
              placeholder="Explain why this test roster is being reset…"
              aria-label="Reason for reset"
            />
          </div>
        </section>
      )}

      {/* Not all required teams selected warning */}
      {preview.can_execute && !allRequiredSelected && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>
            All required connected teams must be included before this roster can
            be reset. Use “Include Required Teams” above.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function CountCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-border bg-card-2 px-3 py-2">
      <div className="text-lg font-bold text-foreground">{value}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  );
}

export { REASON_MIN, REASON_MAX };
