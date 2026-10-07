/**
 * FreeAgentPickupDialog — sign a free agent to a season team.
 *
 * Selects a destination team, a true free agent (determined from
 * roster_memberships), a destination role (Starter/Substitute), optional
 * captain (Starter only), effective date, summary, and optional contract
 * fields. Shows destination-team capacity and disables full roles. Calls the
 * deployed execute_free_agent_pickup RPC exactly once. No service-role key,
 * no direct inserts. Preserves form state on failure.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Loader2,
  UserPlus,
  AlertTriangle,
  CheckCircle2,
  Star,
} from "lucide-react";
import {
  SearchablePlayerSelect,
  type PlayerOption,
} from "@/components/admin/SearchablePlayerSelect";
import TeamLogo from "@/components/common/TeamLogo";
import type { AdminSeason, SeasonTeam } from "@/lib/supabase/rosters";
import {
  fetchFreeAgents,
  fetchTeamCapacity,
  type FreeAgentPlayer,
  type TeamCapacity,
} from "@/lib/supabase/freeAgentData";
import {
  executeFreeAgentPickup,
  buildPickupPayload,
  translatePickupError,
  type FreeAgentPickupResult,
} from "@/lib/supabase/freeAgentPickup";

export interface FreeAgentPickupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seasons: AdminSeason[];
  seasonTeams: SeasonTeam[];
  onSuccess: () => void;
}

export function FreeAgentPickupDialog({
  open,
  onOpenChange,
  seasons,
  seasonTeams,
  onSuccess,
}: FreeAgentPickupDialogProps) {
  const [seasonId, setSeasonId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [role, setRole] = useState<"starter" | "substitute">("starter");
  const [isCaptain, setIsCaptain] = useState(false);
  const [effectiveAt, setEffectiveAt] = useState(
    new Date().toISOString().slice(0, 16),
  );
  const [summary, setSummary] = useState("");
  const [contractMmr, setContractMmr] = useState("");
  const [contractLength, setContractLength] = useState("");
  const [breakoutThreshold, setBreakoutThreshold] = useState("");
  const [notes, setNotes] = useState("");
  const [freeAgents, setFreeAgents] = useState<FreeAgentPlayer[]>([]);
  const [capacity, setCapacity] = useState<TeamCapacity | null>(null);
  const [loadingAgents, setLoadingAgents] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FreeAgentPickupResult | null>(null);

  useEffect(() => {
    if (open) {
      const s8 = seasons.find((s) => s.season_number === 8) ?? seasons[0];
      if (s8) setSeasonId(s8.id);
      setError(null);
      setResult(null);
    }
  }, [open, seasons]);

  useEffect(() => {
    if (!seasonId) {
      setFreeAgents([]);
      return;
    }
    setLoadingAgents(true);
    fetchFreeAgents(seasonId).then(({ players, error }) => {
      if (error) setError(error);
      setFreeAgents(players);
      setLoadingAgents(false);
    });
  }, [seasonId]);

  useEffect(() => {
    if (!teamId) {
      setCapacity(null);
      return;
    }
    fetchTeamCapacity(teamId).then(({ capacity, error }) => {
      if (error) setError(error);
      setCapacity(capacity);
    });
  }, [teamId]);

  const team = seasonTeams.find((t) => t.id === teamId);
  const selectedPlayer = freeAgents.find((p) => p.player_id === playerId);

  // Auto-generate summary (only if not manually edited).
  const summaryEditedRef = useRef(false);
  useEffect(() => {
    if (summaryEditedRef.current) return;
    if (team && selectedPlayer) {
      setSummary(
        `${selectedPlayer.display_name} signed with ${team.team.name} as a ${role}.`,
      );
    }
  }, [team, selectedPlayer, role]);

  // Captain only allowed for Starter.
  useEffect(() => {
    if (role !== "starter") setIsCaptain(false);
  }, [role]);

  const playerOptions: PlayerOption[] = useMemo(
    () =>
      freeAgents.map((p) => ({
        id: p.player_id,
        label: p.display_name,
        secondary: p.official_jwrl_rating
          ? `MMR ${p.official_jwrl_rating}`
          : "Free agent",
      })),
    [freeAgents],
  );

  const starterDisabled = !!capacity?.startersFull;
  const subDisabled = !!capacity?.subsFull;
  const canSubmit =
    !!seasonId &&
    !!teamId &&
    !!playerId &&
    !submitting &&
    !(role === "starter" && starterDisabled) &&
    !(role === "substitute" && subDisabled);

  async function execute() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = buildPickupPayload({
        season_id: seasonId,
        to_season_team_id: teamId,
        player_id: playerId,
        destination_role: role,
        is_captain: isCaptain,
        effective_at: new Date(effectiveAt).toISOString(),
        summary,
        contract_mmr: contractMmr ? Number(contractMmr) : null,
        contract_length_seasons: contractLength ? Number(contractLength) : null,
        contract_expires_after_season_id: null,
        breakout_threshold_mmr: breakoutThreshold
          ? Number(breakoutThreshold)
          : null,
        notes: notes || null,
      });
      const res = await executeFreeAgentPickup(payload);
      setResult(res);
      onSuccess();
    } catch (e) {
      setError(translatePickupError(e as { code?: string; message: string }));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[min(640px,96vw)] overflow-y-auto p-0">
        <DialogHeader className="border-b border-border px-5 py-4">
          <DialogTitle className="text-display text-lg font-bold">
            {result ? "Player Signed" : "Add Free Agent"}
          </DialogTitle>
          <DialogDescription>
            Sign an unrostered published player to a season team. The database
            validates roster limits, captain rules, and the transaction window.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-4 p-5">
            <Alert>
              <CheckCircle2 className="h-4 w-4 text-success" />
              <AlertDescription>
                Player signed successfully. Batch ID:{" "}
                <span className="font-mono font-semibold">
                  {result.transaction_batch_id || "—"}
                </span>
                . Destination roster now has {result.team_roster_count} player
                {result.team_roster_count === 1 ? "" : "s"}.
              </AlertDescription>
            </Alert>
            <div className="flex justify-end">
              <Button onClick={() => onOpenChange(false)}>Close</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label className="mb-1 block text-[10px] uppercase tracking-wide text-muted">
                  Season
                </Label>
                <Select value={seasonId} onValueChange={setSeasonId}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Select season" />
                  </SelectTrigger>
                  <SelectContent>
                    {seasons.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="mb-1 block text-[10px] uppercase tracking-wide text-muted">
                  Destination Team
                </Label>
                <Select value={teamId} onValueChange={setTeamId}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Select team" />
                  </SelectTrigger>
                  <SelectContent>
                    {seasonTeams.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.team.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {team && (
              <div className="flex items-center gap-2">
                <TeamLogo
                  name={team.team.name}
                  abbreviation={team.team.abbreviation}
                  logoUrl={team.team.logo_url ?? undefined}
                  color={team.team.primary_color ?? "#365B9C"}
                  size="sm"
                  className="h-5 w-5"
                />
                <span className="text-sm font-semibold text-foreground">
                  {team.team.name}
                </span>
              </div>
            )}

            {capacity && (
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-card-2 p-3 text-xs">
                <div>
                  <span className="text-muted">Starters: </span>
                  <span className="tnum font-semibold text-foreground">
                    {capacity.currentStarters} / {capacity.maxStarters}
                  </span>
                  {capacity.startersFull && (
                    <span className="ml-1 text-destructive">(full)</span>
                  )}
                </div>
                <div>
                  <span className="text-muted">Substitutes: </span>
                  <span className="tnum font-semibold text-foreground">
                    {capacity.currentSubs} / {capacity.maxSubs}
                  </span>
                  {capacity.subsFull && (
                    <span className="ml-1 text-destructive">(full)</span>
                  )}
                </div>
              </div>
            )}

            <SearchablePlayerSelect
              options={playerOptions}
              value={playerId}
              onChange={setPlayerId}
              labelId="free-agent-player"
              label="Free Agent"
              disabled={loadingAgents || submitting}
              placeholder={
                loadingAgents
                  ? "Loading free agents…"
                  : "Search unrostered players…"
              }
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label className="mb-1 block text-[10px] uppercase tracking-wide text-muted">
                  Destination Role
                </Label>
                <Select
                  value={role}
                  onValueChange={(v) => setRole(v as "starter" | "substitute")}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="starter" disabled={starterDisabled}>
                      Starter
                    </SelectItem>
                    <SelectItem value="substitute" disabled={subDisabled}>
                      Substitute
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="mb-1 block text-[10px] uppercase tracking-wide text-muted">
                  Effective Date
                </Label>
                <Input
                  type="datetime-local"
                  value={effectiveAt}
                  onChange={(e) => setEffectiveAt(e.target.value)}
                  className="h-9"
                />
              </div>
            </div>

            {role === "starter" && (
              <label className="flex items-center gap-2 text-sm text-secondary">
                <input
                  type="checkbox"
                  checked={isCaptain}
                  onChange={(e) => setIsCaptain(e.target.checked)}
                  className="h-4 w-4"
                />
                <Star className="h-3.5 w-3.5 text-gold" /> Name this player
                captain
              </label>
            )}

            <div>
              <Label className="mb-1 block text-[10px] uppercase tracking-wide text-muted">
                Transaction Summary
              </Label>
              <Input
                value={summary}
                onChange={(e) => {
                  summaryEditedRef.current = true;
                  setSummary(e.target.value);
                }}
                placeholder="Auto-generated summary (editable)"
              />
            </div>

            <details className="rounded-lg border border-border bg-card-2 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-muted">
                Optional contract fields
              </summary>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <Label className="mb-1 block text-[10px] uppercase tracking-wide text-muted">
                    Contract MMR
                  </Label>
                  <Input
                    type="number"
                    value={contractMmr}
                    onChange={(e) => setContractMmr(e.target.value)}
                    className="h-9"
                    placeholder="—"
                  />
                </div>
                <div>
                  <Label className="mb-1 block text-[10px] uppercase tracking-wide text-muted">
                    Contract Length
                  </Label>
                  <Input
                    type="number"
                    value={contractLength}
                    onChange={(e) => setContractLength(e.target.value)}
                    className="h-9"
                    placeholder="seasons"
                  />
                </div>
                <div>
                  <Label className="mb-1 block text-[10px] uppercase tracking-wide text-muted">
                    Breakout Threshold
                  </Label>
                  <Input
                    type="number"
                    value={breakoutThreshold}
                    onChange={(e) => setBreakoutThreshold(e.target.value)}
                    className="h-9"
                    placeholder="MMR"
                  />
                </div>
              </div>
              <div className="mt-3">
                <Label className="mb-1 block text-[10px] uppercase tracking-wide text-muted">
                  Notes
                </Label>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  placeholder="Optional notes"
                />
              </div>
            </details>

            {error && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button onClick={execute} disabled={!canSubmit}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Signing Player…
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" /> Sign Player
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
