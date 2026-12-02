import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PUBLIC_SNAPSHOT_KEY } from "@/lib/usePublicSnapshot";
import { activeProjectRef } from "@/lib/supabase/config";
import { RosterSwapDialog } from "./RosterSwapDialog";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  ArrowLeftRight,
  UserPlus,
  Eraser,
  Pencil,
  Send,
  EyeOff,
  Loader2,
} from "lucide-react";
import {
  ROSTER_LIMITS,
  setActiveRosterPublication,
  type AdminSeason,
  type AdminPlayerRef,
  type MembershipFormValues,
  type MembershipRole,
  type RosterMembership,
  type SeasonTeam,
} from "@/lib/supabase/rosters";
import { createMembership } from "@/lib/supabase/rosterMutations";
import {
  AddMemberDialog,
  type AddMemberResult,
} from "@/components/admin/RosterAddDialog";
import {
  RemovePlayerDialog,
  DeleteDraftMembershipDialog,
} from "@/components/admin/RosterRemovalDialogs";
import { EditMembershipDialog } from "@/components/admin/EditMembershipDialog";
import { EditTeamAssignmentDialog } from "@/components/admin/EditTeamAssignmentDialog";
import { SeasonTeamPublicationDialog } from "@/components/admin/SeasonTeamPublicationDialog";
import TestRosterResetDialog from "@/components/admin/TestRosterResetDialog";
import { RosterMmrCapPanel } from "@/components/admin/RosterMmrCapPanel";
import { MembershipRow, FormerMemberRow } from "@/components/admin/RosterRows";

const roleOrder: Record<MembershipRole, number> = {
  starter: 0,
  substitute: 1,
  coach: 2,
};

/** A membership counts as "active" for limit/captain purposes. */
function isActive(m: RosterMembership) {
  return (
    (m.membership_status === "active" || m.membership_status === "proposed") &&
    (m.ended_at === null || m.ended_at === undefined)
  );
}

export function TeamRosterCard({
  seasonTeam,
  season,
  memberships,
  availablePlayers,
  onChanged,
  onRemoveSeasonTeam,
  isOwner,
  allSeasonTeams,
  starterMmrCap,
  maxStarters,
}: {
  seasonTeam: SeasonTeam;
  season: AdminSeason | null;
  memberships: RosterMembership[];
  availablePlayers: AdminPlayerRef[];
  onChanged: () => void;
  onRemoveSeasonTeam: () => void;
  isOwner: boolean;
  allSeasonTeams?: SeasonTeam[];
  starterMmrCap: number | null;
  maxStarters: number;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [showSwap, setShowSwap] = useState(false);
  const queryClient = useQueryClient();
  const [toast, setToast] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<RosterMembership | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<RosterMembership | null>(
    null,
  );
  const [editTarget, setEditTarget] = useState<RosterMembership | null>(null);
  const [editAssignment, setEditAssignment] = useState(false);
  const [pubAction, setPubAction] = useState<
    "publish" | "unpublish" | "republish" | null
  >(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [clearOpen, setClearOpen] = useState(false);

  const teamMembers = memberships.filter(
    (m) => m.season_team_id === seasonTeam.id,
  );
  const activeMembers = teamMembers.filter(isActive);
  const formerMembers = teamMembers.filter((m) => !isActive(m));

  const roleCounts: Record<MembershipRole, number> = {
    starter: 0,
    substitute: 0,
    coach: 0,
  };
  for (const m of activeMembers) roleCounts[m.membership_role]++;

  const captain = activeMembers.find((m) => m.is_captain);
  const activeCount = activeMembers.length;

  const eligibleForCaptain = (m: RosterMembership) =>
    m.membership_role === "starter" &&
    m.membership_status === "active" &&
    (m.ended_at === null || m.ended_at === undefined);
  const hasEligibleStarter = activeMembers.some(eligibleForCaptain);

  const sortedActive = [...activeMembers].sort(
    (a, b) => roleOrder[a.membership_role] - roleOrder[b.membership_role],
  );
  const sortedFormer = [...formerMembers].sort((a, b) =>
    (b.ended_at ?? b.joined_at ?? "").localeCompare(
      a.ended_at ?? a.joined_at ?? "",
    ),
  );

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  };

  const doBulkPublication = async (
    state: "published" | "unpublished",
  ): Promise<void> => {
    setBulkBusy(true);
    setBulkError(null);
    const res = await setActiveRosterPublication(seasonTeam.id, state);
    setBulkBusy(false);
    if (res.error) {
      setBulkError(res.error);
      return;
    }
    flash(
      state === "published"
        ? `Published ${res.updatedCount} active member(s).`
        : `Unpublished ${res.updatedCount} active member(s).`,
    );
    onChanged();
  };

  const pubLabel =
    seasonTeam.publication_state === "published"
      ? "Unpublish"
      : seasonTeam.publication_state === "unpublished"
        ? "Republish"
        : "Publish";
  const pubActionType: "publish" | "unpublish" | "republish" =
    seasonTeam.publication_state === "published"
      ? "unpublish"
      : seasonTeam.publication_state === "unpublished"
        ? "republish"
        : "publish";

  return (
    <Card className="flex h-full flex-col border-border bg-card-grad card-edge">
      <CardContent className="flex h-full flex-col space-y-4 p-4">
        {/* 1. Team identity & publication state */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border text-xs font-bold text-white"
              style={{
                backgroundColor: seasonTeam.team.primary_color ?? "#365B9C",
              }}
              aria-hidden="true"
            >
              {seasonTeam.team.logo_url ? (
                <img
                  src={seasonTeam.team.logo_url}
                  alt=""
                  className="h-full w-full object-contain"
                />
              ) : (
                seasonTeam.team.abbreviation.slice(0, 3).toUpperCase()
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate font-semibold text-foreground">
                {seasonTeam.team.name}
              </p>
              <p className="text-xs text-muted">
                {activeCount} active member{activeCount === 1 ? "" : "s"}
                {seasonTeam.roster_locked_at ? " · locked" : ""}
              </p>
            </div>
          </div>
          <span
            className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${seasonTeam.publication_state === "published" ? "border-success/30 bg-success/10 text-success" : seasonTeam.publication_state === "unpublished" ? "border-warning/30 bg-warning/10 text-warning" : "border-border bg-muted/30 text-muted"}`}
          >
            {seasonTeam.publication_state}
          </span>
        </div>

        {/* 3. Roster-limit summary */}
        <div className="flex flex-wrap gap-3 text-xs text-muted">
          <span>
            Starters {roleCounts.starter}/{ROSTER_LIMITS.starters}
          </span>
          <span>
            Substitutes {roleCounts.substitute}/{ROSTER_LIMITS.substitutes}
          </span>
          <span>
            Coach {roleCounts.coach}/{ROSTER_LIMITS.coach}
          </span>
          <span>Captain {captain ? "1" : "0"}/1</span>
        </div>

        {/* 3b. Starter MMR cap panel */}
        <RosterMmrCapPanel
          seasonTeam={seasonTeam}
          memberships={memberships}
          cap={starterMmrCap}
          maxStarters={maxStarters}
        />

        {/* 2. Primary actions */}
        <div className="flex flex-wrap items-center gap-2">
          {season && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowSwap(true)}
            >
              <ArrowLeftRight className="h-4 w-4" /> Swap starter and sub
            </Button>
          )}
          <Button size="sm" onClick={() => setShowAdd(true)}>
            <UserPlus className="h-4 w-4" /> Add Member
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setEditAssignment(true)}
          >
            <Pencil className="h-4 w-4" /> Edit Assignment
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPubAction(pubActionType)}
          >
            {pubActionType === "unpublish" ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Send className="h-4 w-4" />
            )}{" "}
            {pubLabel}
          </Button>
          {activeCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              onClick={() => doBulkPublication("published")}
            >
              {bulkBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}{" "}
              Publish Active Roster
            </Button>
          )}
        </div>

        {/* 6. Destructive test-cleanup actions */}
        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
          {isOwner && teamMembers.length > 0 && (
            <button
              type="button"
              aria-label="Clear test roster"
              onClick={() => setClearOpen(true)}
              className="touch-target inline-flex h-8 items-center rounded border border-border bg-card-2 px-2.5 text-xs text-warning hover:border-warning/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Eraser className="mr-1 h-3 w-3" /> Clear Test Roster
            </button>
          )}
          <button
            type="button"
            aria-label="Remove from season"
            onClick={onRemoveSeasonTeam}
            className="touch-target inline-flex h-8 items-center rounded border border-border bg-card-2 px-2.5 text-xs text-destructive hover:border-destructive/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Remove Team
          </button>
        </div>

        {activeCount > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              onClick={() => doBulkPublication("unpublished")}
            >
              {bulkBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <EyeOff className="h-4 w-4" />
              )}{" "}
              Unpublish Active Roster
            </Button>
          </div>
        )}

        {toast && (
          <Alert className="border-success/30 bg-success/10">
            <AlertDescription className="text-success">
              {toast}
            </AlertDescription>
          </Alert>
        )}
        {bulkError && (
          <Alert variant="destructive">
            <AlertDescription>{bulkError}</AlertDescription>
          </Alert>
        )}

        {!captain && !hasEligibleStarter && sortedActive.length > 0 && (
          <p className="rounded-lg border border-dashed border-border bg-card-2 px-3 py-2 text-xs text-muted">
            Add an active starter before assigning a captain.
          </p>
        )}

        <div className="flex-1 space-y-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wide text-muted">
            Active Roster
          </h4>
          {sortedActive.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border bg-card-2 p-4 text-center text-sm text-muted">
              No roster members yet. Use <strong>Add Member</strong> to add an
              existing player, then assign a captain from the active starters.
            </p>
          ) : (
            <div className="space-y-2">
              {sortedActive.map((m) => (
                <MembershipRow
                  key={m.id}
                  membership={m}
                  seasonTeam={seasonTeam}
                  isOnlyCaptain={!!captain && m.is_captain}
                  canAssignCaptain={!m.is_captain && eligibleForCaptain(m)}
                  isOwner={isOwner}
                  onChanged={onChanged}
                  onRemoveFromRoster={() => setRemoveTarget(m)}
                  onDeleteDraft={() => setDeleteTarget(m)}
                  onEdit={() => setEditTarget(m)}
                />
              ))}
            </div>
          )}
        </div>

        {sortedFormer.length > 0 && (
          <div className="space-y-1.5">
            <h4 className="text-xs font-bold uppercase tracking-wide text-muted">
              Past roster roles
            </h4>
            <div className="space-y-2">
              {sortedFormer.map((m) => (
                <FormerMemberRow
                  key={m.id}
                  membership={m}
                  seasonTeam={seasonTeam}
                  isOwner={isOwner}
                  onDeleteTest={() => setDeleteTarget(m)}
                  onEdit={() => setEditTarget(m)}
                />
              ))}
            </div>
          </div>
        )}
      </CardContent>

      {showSwap && season && (
        <RosterSwapDialog
          season={season}
          team={seasonTeam}
          members={teamMembers}
          onClose={() => setShowSwap(false)}
          onSaved={(message) => {
            setShowSwap(false);
            flash(message);
            void queryClient.invalidateQueries({
              queryKey: [PUBLIC_SNAPSHOT_KEY, activeProjectRef],
            });
            void Promise.resolve(onChanged()).catch(() =>
              setBulkError(
                "The swap was saved. Refresh the page to see the latest roster.",
              ),
            );
          }}
        />
      )}
      {showAdd && (
        <AddMemberDialog
          playoffs={season?.status === "playoffs"}
          availablePlayers={availablePlayers}
          existingRoleCounts={roleCounts}
          onClose={() => setShowAdd(false)}
          onAdd={async (
            values: MembershipFormValues,
          ): Promise<AddMemberResult> => {
            const { error } = await createMembership(
              seasonTeam.season_id,
              seasonTeam.id,
              values,
            );
            if (error) return { error };
            let refreshError: string | null = null;
            try {
              await onChanged();
            } catch (e) {
              refreshError = (e as Error)?.message ?? "Roster refresh failed.";
            }
            return { error: null, refreshError };
          }}
        />
      )}

      {removeTarget && (
        <RemovePlayerDialog
          membership={removeTarget}
          seasonTeam={seasonTeam}
          onClose={() => setRemoveTarget(null)}
          onDone={(msg) => {
            setRemoveTarget(null);
            flash(msg);
            onChanged();
          }}
        />
      )}

      {deleteTarget && (
        <DeleteDraftMembershipDialog
          membership={deleteTarget}
          isOwner={isOwner}
          onClose={() => setDeleteTarget(null)}
          onDone={(msg) => {
            setDeleteTarget(null);
            flash(msg);
            onChanged();
          }}
        />
      )}

      {editTarget && (
        <EditMembershipDialog
          membership={editTarget}
          seasonTeam={seasonTeam}
          existingRoleCounts={(() => {
            const counts: Record<MembershipRole, number> = {
              starter: 0,
              substitute: 0,
              coach: 0,
            };
            for (const m of activeMembers) {
              if (m.id === editTarget.id) continue;
              counts[m.membership_role]++;
            }
            return counts;
          })()}
          onClose={() => setEditTarget(null)}
          onSaved={(msg) => {
            flash(msg);
            onChanged();
          }}
        />
      )}

      {editAssignment && (
        <EditTeamAssignmentDialog
          seasonTeam={seasonTeam}
          onClose={() => setEditAssignment(false)}
          onSaved={(msg) => {
            flash(msg);
            onChanged();
          }}
        />
      )}

      {pubAction && (
        <SeasonTeamPublicationDialog
          seasonTeam={seasonTeam}
          action={pubAction}
          onClose={() => setPubAction(null)}
          onDone={(msg) => {
            setPubAction(null);
            flash(msg);
            onChanged();
          }}
        />
      )}

      {clearOpen && (
        <TestRosterResetDialog
          seasonId={seasonTeam.season_id}
          seasonName={seasonTeam.team.name}
          initialTeam={seasonTeam}
          allSeasonTeams={allSeasonTeams ?? [seasonTeam]}
          onClose={() => setClearOpen(false)}
          onDone={(msg) => {
            setClearOpen(false);
            flash(msg);
            onChanged();
          }}
        />
      )}
    </Card>
  );
}
