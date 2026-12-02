import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import {
  fetchSeasons,
  fetchSeasonTeams,
  fetchAllTeamsForRoster,
  fetchRosterMemberships,
  fetchPlayersForSelect,
  type AdminPlayerRef,
  type AdminSeason,
  type AdminTeamRef,
  type RosterMembership,
  type SeasonTeam,
} from "@/lib/supabase/rosters";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Plus, ClipboardList, AlertCircle } from "lucide-react";
import { AssignTeamDialog } from "@/components/admin/RosterAssignDialog";
import { TeamRosterCard } from "@/components/admin/TeamRosterCard";
import { RemoveTeamFromSeasonDialog } from "@/components/admin/SeasonTeamRemovalDialog";
import { useAuth } from "@/lib/supabase/auth";

export default function AdminRosters() {
  const { isOwner } = useAuth();
  const [seasons, setSeasons] = useState<AdminSeason[]>([]);
  const [seasonId, setSeasonId] = useState("");
  const [seasonTeams, setSeasonTeams] = useState<SeasonTeam[]>([]);
  const [memberships, setMemberships] = useState<RosterMembership[]>([]);
  const [allTeams, setAllTeams] = useState<AdminTeamRef[]>([]);
  const [players, setPlayers] = useState<AdminPlayerRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [confirm, setConfirm] = useState<{
    kind: "remove";
    st: SeasonTeam;
  } | null>(null);

  const loadSeasons = useCallback(async () => {
    const { seasons, error } = await fetchSeasons();
    if (error) {
      setError(error);
      return;
    }
    setSeasons(seasons);
    if (!seasonId && seasons.length > 0) {
      // Default to Season 8 when it exists, otherwise the most recent.
      const s8 = seasons.find((s) => s.season_number === 8) ?? seasons[0];
      setSeasonId(s8.id);
    }
  }, [seasonId]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    await loadSeasons();
    const { teams } = await fetchAllTeamsForRoster();
    setAllTeams(teams);
    const { players } = await fetchPlayersForSelect();
    setPlayers(players);
    setLoading(false);
  }, [loadSeasons]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!seasonId) return;
    let active = true;
    (async () => {
      setLoading(true);
      const { seasonTeams, error } = await fetchSeasonTeams(seasonId);
      if (!active) return;
      if (error) setError(error);
      setSeasonTeams(seasonTeams);
      const { memberships, error: mErr } =
        await fetchRosterMemberships(seasonId);
      if (!active) return;
      if (mErr) setError(mErr);
      setMemberships(memberships);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [seasonId]);

  const refresh = useCallback(async () => {
    if (!seasonId) return;
    // Preserve the existing roster display until a fetch succeeds. Never
    // replace the lists with an empty array on a fetch error — that would
    // hide a just-added membership and make the insert look like it failed.
    const stRes = await fetchSeasonTeams(seasonId);
    if (stRes.error) {
      setError(stRes.error);
      throw new Error(stRes.error);
    }
    setSeasonTeams(stRes.seasonTeams);
    const mRes = await fetchRosterMemberships(seasonId);
    if (mRes.error) {
      setError(mRes.error);
      throw new Error(mRes.error);
    }
    setMemberships(mRes.memberships);
    setError(null);
  }, [seasonId]);

  const assignedTeamIds = useMemo(
    () => new Set(seasonTeams.map((st) => st.team_id)),
    [seasonTeams],
  );
  const availableTeams = useMemo(
    () => allTeams.filter((t) => !assignedTeamIds.has(t.id)),
    [allTeams, assignedTeamIds],
  );

  const selectedSeason = useMemo(
    () => seasons.find((s) => s.id === seasonId) ?? null,
    [seasons, seasonId],
  );
  const starterMmrCap = selectedSeason?.starter_mmr_cap ?? null;
  const maxStarters = selectedSeason?.max_starters ?? 3;

  const noSeason = seasons.length === 0 && !loading;

  return (
    <AdminLayout title="Rosters">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-display text-2xl font-bold text-foreground">
              Roster Management
            </h2>
            <p className="text-sm text-muted">
              Assign teams to Season 8, add existing players to a roster, then
              assign a captain from the active starters.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {seasons.length > 0 && (
              <Select value={seasonId} onValueChange={setSeasonId}>
                <SelectTrigger
                  className="w-full sm:w-56"
                  aria-label="Select season"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {seasons.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {seasonId && !noSeason && (
              <Button
                onClick={() => setAssignOpen(true)}
                disabled={availableTeams.length === 0}
              >
                <Plus className="h-4 w-4" /> Assign Team
              </Button>
            )}
          </div>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-16 text-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading rosters…
          </div>
        ) : noSeason ? (
          <Card className="border-border bg-card-grad card-edge">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <AlertCircle
                className="mb-2 h-8 w-8 text-warning"
                aria-hidden="true"
              />
              <h3 className="text-sm font-bold text-foreground">
                Season Setup Required
              </h3>
              <p className="text-sm text-muted">
                Create the Season 8 database record before assigning teams or
                players.
              </p>
            </CardContent>
          </Card>
        ) : seasonTeams.length === 0 ? (
          <Card className="border-border bg-card-grad card-edge">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <ClipboardList
                className="mb-2 h-8 w-8 text-muted"
                aria-hidden="true"
              />
              <p className="text-sm text-muted">
                No teams are assigned to Season 8.
              </p>
              <p className="text-sm text-muted">
                Assign teams to the season before creating rosters or matches.
              </p>
            </CardContent>
          </Card>
        ) : players.length === 0 ? (
          <Card className="border-border bg-card-grad card-edge">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <AlertCircle
                className="mb-2 h-8 w-8 text-muted"
                aria-hidden="true"
              />
              <p className="text-sm text-muted">No players are available.</p>
              <p className="text-sm text-muted">
                Add players under{" "}
                <Link
                  to="/admin/players"
                  className="font-semibold text-primary underline-offset-2 hover:underline"
                >
                  Player Management
                </Link>{" "}
                before building rosters.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div
            className="grid w-full gap-6"
            style={{
              gridTemplateColumns:
                "repeat(auto-fit, minmax(min(100%, 380px), 1fr))",
            }}
          >
            {seasonTeams.map((st) => (
              <TeamRosterCard
                key={st.id}
                seasonTeam={st}
                season={selectedSeason}
                memberships={memberships}
                availablePlayers={players}
                onChanged={refresh}
                onRemoveSeasonTeam={() => setConfirm({ kind: "remove", st })}
                isOwner={isOwner}
                allSeasonTeams={seasonTeams}
                starterMmrCap={starterMmrCap}
                maxStarters={maxStarters}
              />
            ))}
          </div>
        )}
      </div>

      {assignOpen && seasonId && (
        <AssignTeamDialog
          seasonId={seasonId}
          availableTeams={availableTeams}
          onClose={() => setAssignOpen(false)}
          onAssigned={() => {
            setAssignOpen(false);
            refresh();
          }}
        />
      )}

      {confirm && confirm.kind === "remove" && (
        <RemoveTeamFromSeasonDialog
          seasonTeam={confirm.st}
          isOwner={isOwner}
          onClose={() => setConfirm(null)}
          onDone={() => {
            setConfirm(null);
            refresh();
          }}
        />
      )}
    </AdminLayout>
  );
}
