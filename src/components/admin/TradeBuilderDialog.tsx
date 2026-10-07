/**
 * TradeBuilderDialog — wide, responsive player-only trade builder.
 *
 * Two-sided (Team A sends / Team B sends), 1–5 players per side, searchable
 * player selection scoped to each team's eligible roster, destination role
 * per moved player, captain resolution, roster projection, trade-window
 * timing, review step, and a single execute_player_trade RPC call.
 *
 * Uses stable player + membership UUIDs. Never names as identifiers. No
 * service-role key. Prevents double submission; preserves form on failure.
 * Subcomponents live in TradeBuilderBits.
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ArrowRightLeft, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { PlayerOption } from "@/components/admin/SearchablePlayerSelect";
import type { AdminSeason, SeasonTeam } from "@/lib/supabase/rosters";
import {
  fetchEligiblePlayersForTeam,
  type TradeEligiblePlayer,
} from "@/lib/supabase/tradeData";
import {
  executePlayerTrade,
  buildTradePayload,
  translateTradeError,
  type TradeResult,
} from "@/lib/supabase/trade";
import { projectRoster, buildTradeSummary } from "@/lib/league/tradeProjection";
import {
  TradeSide,
  ProjectionCard,
  ReviewStep,
  toAsset,
  MAX_PER_SIDE,
  type SelectedAsset,
} from "@/components/admin/TradeBuilderBits";

export interface TradeBuilderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seasons: AdminSeason[];
  seasonTeams: SeasonTeam[];
  onSuccess: () => void;
}

export function TradeBuilderDialog({
  open,
  onOpenChange,
  seasons,
  seasonTeams,
  onSuccess,
}: TradeBuilderDialogProps) {
  const [seasonId, setSeasonId] = useState("");
  const [teamAId, setTeamAId] = useState("");
  const [teamBId, setTeamBId] = useState("");
  const [aAssets, setAAssets] = useState<SelectedAsset[]>([]);
  const [bAssets, setBAssets] = useState<SelectedAsset[]>([]);
  const [aPlayers, setAPlayers] = useState<TradeEligiblePlayer[]>([]);
  const [bPlayers, setBPlayers] = useState<TradeEligiblePlayer[]>([]);
  const [loadingPlayers, setLoadingPlayers] = useState(false);
  const [effectiveAt, setEffectiveAt] = useState(
    new Date().toISOString().slice(0, 16),
  );
  const [summary, setSummary] = useState("");
  const [aNewCaptain, setANewCaptain] = useState("");
  const [bNewCaptain, setBNewCaptain] = useState("");
  const [step, setStep] = useState<"build" | "review">("build");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TradeResult | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [pendingTeamSwap, setPendingTeamSwap] = useState<null | "A" | "B">(
    null,
  );
  const pendingChangeRef = useRef<null | { side: "A" | "B"; newId: string }>(
    null,
  );

  useEffect(() => {
    if (open) {
      const s8 = seasons.find((s) => s.season_number === 8) ?? seasons[0];
      if (s8) setSeasonId(s8.id);
      setStep("build");
      setError(null);
      setResult(null);
      setAcknowledged(false);
    }
  }, [open, seasons]);

  const teamA = seasonTeams.find((t) => t.id === teamAId);
  const teamB = seasonTeams.find((t) => t.id === teamBId);
  const sameTeam = teamAId && teamBId && teamAId === teamBId;

  // Auto-generate summary when assets change (only if not manually edited).
  const summaryEditedRef = useRef(false);
  useEffect(() => {
    if (summaryEditedRef.current) return;
    if (teamA && teamB) {
      const auto = buildTradeSummary(
        teamA.team.name,
        teamB.team.name,
        aAssets.map((a) => a.player),
        bAssets.map((a) => a.player),
      );
      if (auto) setSummary(auto);
    }
  }, [aAssets, bAssets, teamA, teamB]);

  useEffect(() => {
    if (!teamAId) {
      setAPlayers([]);
      return;
    }
    setLoadingPlayers(true);
    fetchEligiblePlayersForTeam(teamAId).then(({ players, error }) => {
      if (error) setError(error);
      setAPlayers(players);
      setLoadingPlayers(false);
    });
  }, [teamAId]);

  useEffect(() => {
    if (!teamBId) {
      setBPlayers([]);
      return;
    }
    setLoadingPlayers(true);
    fetchEligiblePlayersForTeam(teamBId).then(({ players, error }) => {
      if (error) setError(error);
      setBPlayers(players);
      setLoadingPlayers(false);
    });
  }, [teamBId]);

  const selectedPlayerIds = useMemo(() => {
    const s = new Set<string>();
    aAssets.forEach((a) => s.add(a.player.player_id));
    bAssets.forEach((a) => s.add(a.player.player_id));
    return s;
  }, [aAssets, bAssets]);

  const aProj = useMemo(() => {
    if (!teamAId) return null;
    return projectRoster(
      aPlayers,
      aAssets.map(toAsset),
      bAssets.map((a) => a.player),
      bAssets.map(toAsset),
      aNewCaptain || null,
    );
  }, [aPlayers, aAssets, bAssets, aNewCaptain, teamAId]);

  const bProj = useMemo(() => {
    if (!teamBId) return null;
    return projectRoster(
      bPlayers,
      bAssets.map(toAsset),
      aAssets.map((a) => a.player),
      aAssets.map(toAsset),
      bNewCaptain || null,
    );
  }, [bPlayers, bAssets, aAssets, bNewCaptain, teamBId]);

  const canReview =
    !!seasonId &&
    !!teamAId &&
    !!teamBId &&
    !sameTeam &&
    aAssets.length >= 1 &&
    aAssets.length <= MAX_PER_SIDE &&
    bAssets.length >= 1 &&
    bAssets.length <= MAX_PER_SIDE &&
    !aProj?.violatesLimit &&
    !bProj?.violatesLimit &&
    !aProj?.captainNeedsReplacement &&
    !bProj?.captainNeedsReplacement;

  function addAsset(side: "A" | "B", player: TradeEligiblePlayer) {
    const list = side === "A" ? aAssets : bAssets;
    if (list.length >= MAX_PER_SIDE) return;
    if (selectedPlayerIds.has(player.player_id)) return;
    const next = [...list, { player, destinationRole: "starter" as const }];
    if (side === "A") setAAssets(next);
    else setBAssets(next);
  }

  function removeAsset(side: "A" | "B", playerId: string) {
    if (side === "A")
      setAAssets(aAssets.filter((a) => a.player.player_id !== playerId));
    else setBAssets(bAssets.filter((a) => a.player.player_id !== playerId));
  }

  function setDestRole(
    side: "A" | "B",
    playerId: string,
    role: "starter" | "substitute",
  ) {
    const set = (list: SelectedAsset[]) =>
      list.map((a) =>
        a.player.player_id === playerId ? { ...a, destinationRole: role } : a,
      );
    if (side === "A") setAAssets(set(aAssets));
    else setBAssets(set(bAssets));
  }

  function changeTeam(side: "A" | "B", newId: string) {
    const hasAssets = (side === "A" ? aAssets : bAssets).length > 0;
    if (hasAssets) {
      pendingChangeRef.current = { side, newId };
      setPendingTeamSwap(side);
      return;
    }
    applyTeamChange(side, newId);
  }

  function applyTeamChange(side: "A" | "B", newId: string) {
    if (side === "A") {
      setTeamAId(newId);
      setAAssets([]);
      setANewCaptain("");
    } else {
      setTeamBId(newId);
      setBAssets([]);
      setBNewCaptain("");
    }
  }

  function confirmTeamChange() {
    const p = pendingChangeRef.current;
    if (p) applyTeamChange(p.side, p.newId);
    setPendingTeamSwap(null);
    pendingChangeRef.current = null;
  }

  function swapTeams() {
    setTeamAId(teamBId);
    setTeamBId(teamAId);
    setAAssets(bAssets);
    setBAssets(aAssets);
    setANewCaptain(bNewCaptain);
    setBNewCaptain(aNewCaptain);
  }

  const aCaptainOptions = useMemo<PlayerOption[]>(() => {
    if (!aProj) return [];
    const retained = aPlayers.filter(
      (p) =>
        !aAssets.some((a) => a.player.player_id === p.player_id) &&
        p.membership_role === "starter",
    );
    const incoming = bAssets
      .filter((a) => a.destinationRole === "starter")
      .map((a) => a.player);
    return [...retained, ...incoming].map((p) => ({
      id: p.player_id,
      label: p.display_name,
      secondary: p.membership_role,
      badge: p.is_captain ? "captain" : undefined,
    }));
  }, [aProj, aPlayers, aAssets, bAssets]);

  const bCaptainOptions = useMemo<PlayerOption[]>(() => {
    if (!bProj) return [];
    const retained = bPlayers.filter(
      (p) =>
        !bAssets.some((a) => a.player.player_id === p.player_id) &&
        p.membership_role === "starter",
    );
    const incoming = aAssets
      .filter((a) => a.destinationRole === "starter")
      .map((a) => a.player);
    return [...retained, ...incoming].map((p) => ({
      id: p.player_id,
      label: p.display_name,
      secondary: p.membership_role,
      badge: p.is_captain ? "captain" : undefined,
    }));
  }, [bProj, bPlayers, bAssets, aAssets]);

  async function execute() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = buildTradePayload({
        season_id: seasonId,
        team_a_season_team_id: teamAId,
        team_b_season_team_id: teamBId,
        team_a_sends: aAssets.map(toAsset),
        team_b_sends: bAssets.map(toAsset),
        team_a_new_captain_player_id: aNewCaptain || null,
        team_b_new_captain_player_id: bNewCaptain || null,
        effective_at: new Date(effectiveAt).toISOString(),
        summary,
      });
      const res = await executePlayerTrade(payload);
      setResult(res);
      onSuccess();
    } catch (e) {
      setError(translateTradeError(e as { code?: string; message: string }));
    } finally {
      setSubmitting(false);
    }
  }

  const season = seasons.find((s) => s.id === seasonId);
  const rosterLocked = !!teamA?.roster_locked_at || !!teamB?.roster_locked_at;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[min(1100px,96vw)] overflow-y-auto p-0">
        <DialogHeader className="border-b border-border px-5 py-4">
          <DialogTitle className="text-display text-lg font-bold">
            {result ? "Trade Complete" : "Create Trade"}
          </DialogTitle>
          <DialogDescription>
            Player-only trade between two season teams. The database validates
            roster limits, captain rules, and trade-window timing.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-4 p-5">
            <Alert>
              <CheckCircle2 className="h-4 w-4 text-success" />
              <AlertDescription>
                Trade executed successfully. Batch ID:{" "}
                <span className="font-mono font-semibold">
                  {result.transaction_batch_id || "—"}
                </span>
                . {result.players_moved} player
                {result.players_moved === 1 ? "" : "s"} moved.
              </AlertDescription>
            </Alert>
            <div className="flex justify-end gap-2">
              <Button onClick={() => onOpenChange(false)}>Close</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5 p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                  Effective Date
                </Label>
                <Input
                  type="datetime-local"
                  value={effectiveAt}
                  onChange={(e) => setEffectiveAt(e.target.value)}
                  className="h-9"
                />
              </div>
              <div className="flex items-end">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={swapTeams}
                  disabled={!teamAId || !teamBId}
                  className="h-9"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" /> Swap Teams
                </Button>
              </div>
            </div>

            {season && (
              <p className="text-xs text-muted">
                Season status: {season.status ?? "—"}
                {rosterLocked && (
                  <span className="ml-2 inline-flex items-center gap-1 text-warning">
                    <AlertTriangle className="h-3 w-3" /> Roster lock active —
                    the database will revalidate timing.
                  </span>
                )}
              </p>
            )}

            {sameTeam && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  Team A and Team B must be different.
                </AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <TradeSide
                label="Team A sends"
                team={teamA}
                players={aPlayers}
                assets={aAssets}
                selectedIds={selectedPlayerIds}
                loading={loadingPlayers}
                onAdd={(p) => addAsset("A", p)}
                onRemove={(id) => removeAsset("A", id)}
                onRoleChange={(id, r) => setDestRole("A", id, r)}
                onTeamChange={(id) => changeTeam("A", id)}
                seasonTeams={seasonTeams}
                currentTeamId={teamAId}
                otherTeamId={teamBId}
              />
              <TradeSide
                label="Team B sends"
                team={teamB}
                players={bPlayers}
                assets={bAssets}
                selectedIds={selectedPlayerIds}
                loading={loadingPlayers}
                onAdd={(p) => addAsset("B", p)}
                onRemove={(id) => removeAsset("B", id)}
                onRoleChange={(id, r) => setDestRole("B", id, r)}
                onTeamChange={(id) => changeTeam("B", id)}
                seasonTeams={seasonTeams}
                currentTeamId={teamBId}
                otherTeamId={teamAId}
              />
            </div>

            {(aProj || bProj) && (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {aProj && (
                  <ProjectionCard
                    name={teamA?.team.name ?? "Team A"}
                    proj={aProj}
                    captainOptions={aCaptainOptions}
                    captainValue={aNewCaptain}
                    onCaptainChange={setANewCaptain}
                  />
                )}
                {bProj && (
                  <ProjectionCard
                    name={teamB?.team.name ?? "Team B"}
                    proj={bProj}
                    captainOptions={bCaptainOptions}
                    captainValue={bNewCaptain}
                    onCaptainChange={setBNewCaptain}
                  />
                )}
              </div>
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

            {error && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {step === "review" ? (
              <ReviewStep
                teamA={teamA}
                teamB={teamB}
                aAssets={aAssets}
                bAssets={bAssets}
                aProj={aProj}
                bProj={bProj}
                effectiveAt={effectiveAt}
                summary={summary}
                acknowledged={acknowledged}
                onAcknowledge={setAcknowledged}
                onCancel={() => setStep("build")}
                onExecute={execute}
                submitting={submitting}
              />
            ) : (
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button
                  onClick={() => setStep("review")}
                  disabled={!canReview || submitting}
                >
                  Review Trade
                </Button>
              </div>
            )}
          </div>
        )}
      </DialogContent>

      {pendingTeamSwap && (
        <Dialog open onOpenChange={(o) => !o && setPendingTeamSwap(null)}>
          <DialogContent className="w-[min(440px,92vw)]">
            <DialogHeader>
              <DialogTitle>Clear selected players?</DialogTitle>
              <DialogDescription>
                Changing Team {pendingTeamSwap} will clear the players currently
                selected for that side. This cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setPendingTeamSwap(null)}
              >
                Cancel
              </Button>
              <Button onClick={confirmTeamChange}>Clear & Change Team</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Dialog>
  );
}
