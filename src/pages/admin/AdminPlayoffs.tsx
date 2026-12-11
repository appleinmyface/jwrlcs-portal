import PageLoader from "@/components/common/PageLoader";
/**
 * AdminPlayoffs — protected admin playoff management page at /admin/playoffs.
 *
 * Shows the selected season, current season status, Group A/B standings,
 * published team counts per group, group-stage match counts, whether an
 * official bracket exists, a projected/official double-elimination bracket
 * preview, and a backend readiness checklist. The only write operation is the
 * single `generate_playoff_bracket` RPC (via useGenerateBracket), behind a
 * confirmation dialog with a double-submit guard. The RPC is authoritative;
 * the frontend checklist is informational. No direct table inserts.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { regularAwardsFinal } from "@/lib/league/seasonHonors";
import { TeamAwardsSection } from "@/components/public/TeamAwardsSection";
import { SeasonAwardEditor } from "@/components/admin/SeasonAwardEditor";
import { PlayoffSeriesTasks } from "@/components/admin/PlayoffSeriesTasks";
import AdminLayout from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Loader2,
  Swords,
  CheckCircle2,
  XCircle,
  ExternalLink,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import {
  fetchSeasonsForSchedule,
  type AdminSeason,
} from "@/lib/supabase/schedule";
import {
  loadGroupStandings,
  friendlyBracketError,
} from "@/lib/supabase/playoffs";
import { useQuery } from "@tanstack/react-query";
import {
  compareBracketSeeds,
  loadBracketPreflight,
} from "@/lib/supabase/bracketPreflight";
import { seasonReadiness } from "@/lib/league/seasonReadiness";
import { usePlayoffs, useGenerateBracket } from "@/lib/usePlayoffs";
import {
  resolveBracket,
  sortedGroup,
  computeBracketReadiness,
} from "@/lib/league/playoffSelectors";
import { GroupStandingsTable } from "@/components/public/GroupStandingsTable";
import { PlayoffBracket } from "@/components/public/playoffs/PlayoffBracket";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import type { BracketSlot } from "@/lib/supabase/playoffTypes";
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";

export default function AdminPlayoffs() {
  const [params] = useSearchParams();
  const requestedSeason = params.get("season");
  const [seasons, setSeasons] = useState<AdminSeason[]>([]);
  const [seasonId, setSeasonId] = useState("");
  const submitting = useRef(false);
  const [checking, setChecking] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [genFriendly, setGenFriendly] = useState<string | null>(null);
  const [genSuccess, setGenSuccess] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { seasons, error } = await fetchSeasonsForSchedule();
      if (error) setGenError(error);
      setSeasons(seasons);
      if (seasons.length > 0) {
        const current =
          [...seasons]
            .sort((a, b) => (b.season_number ?? 0) - (a.season_number ?? 0))
            .find((s) => ["active", "playoffs"].includes(s.status ?? "")) ??
          seasons[0];
        setSeasonId(seasons.find((s) => s.id === requestedSeason)?.id ?? current.id);
      }
    })();
  }, [requestedSeason]);

  const {
    standings,
    matches,
    isLoading,
    standingsError,
    matchesError,
    invalidate,
  } = usePlayoffs(seasonId || null, { watchBracket: true });
  const { snapshot, indexes } = usePublicSnapshot(seasonId || undefined);
  const { generate, isPending: generating } = useGenerateBracket();

  const preflightQuery = useQuery({
    queryKey: ["admin-bracket-preflight", seasonId],
    queryFn: () => loadBracketPreflight(seasonId),
    enabled: !!seasonId,
    retry: false,
  });
  const preflight =
    preflightQuery.data?.seasonId === seasonId && !preflightQuery.error
      ? preflightQuery.data
      : null;
  const incompleteCount = preflight?.blockers.length ?? -1;
  const incompleteError =
    preflightQuery.error?.message ?? standingsError ?? matchesError;
  const selectedSeason = seasons.find((s) => s.id === seasonId);
  const review = useMemo(
    () =>
      snapshot?.selectedSeasonId === seasonId && indexes
        ? seasonReadiness(snapshot, indexes, standings)
        : null,
    [snapshot, seasonId, indexes, standings],
  );
  const seeds = preflight
    ? compareBracketSeeds(preflight, standings, review?.lockedStandings ?? null)
    : null;
  const bracket = useMemo(
    () =>
      matchesError
        ? null
        : resolveBracket(matches, review?.lockedStandings ?? null),
    [matches, matchesError, review],
  );
  const readiness = computeBracketReadiness({
    seasonStatus: preflight?.status ?? null,
    standings,
    hasOfficialBracket: preflight?.hasBracket ?? true,
    incompleteGroupMatchCount: incompleteCount,
  });
  const ready = !!(
    preflight &&
    !preflightQuery.isFetching &&
    !isLoading &&
    !incompleteError &&
    seeds &&
    !matches.length &&
    readiness.ready &&
    !preflight.issues.length
  );
  const isPending = checking || generating;
  const groupA = standings ? sortedGroup(standings, "A") : [];
  const groupB = standings ? sortedGroup(standings, "B") : [];

  const handleGenerate = async () => {
    if (!ready || !confirmOpen || submitting.current) return;
    submitting.current = true;
    setChecking(true);
    setGenError(null);
    setGenFriendly(null);
    setGenSuccess(null);
    try {
      const [latest, refreshed] = await Promise.all([
        loadBracketPreflight(seasonId),
        loadGroupStandings(seasonId),
      ]);
      if (
        refreshed.error ||
        latest.issues.length ||
        !seeds ||
        seeds !==
          compareBracketSeeds(
            latest,
            refreshed.standings,
            review?.lockedStandings ?? null,
          )
      ) {
        throw Error(
          refreshed.error ??
            latest.issues[0] ??
            "Standings changed. Review the refreshed quarterfinals before generating.",
        );
      }
      const res = await generate(seasonId);
      if (res.error || !res.result)
        throw Error(
          res.error ??
            "No bracket confirmation was returned. Check the bracket before retrying.",
        );
      setGenSuccess(
        `Bracket generated: ${res.result.upper_quarterfinals.length} Upper Quarterfinals created. The format guarantees ${res.result.guaranteed_match_count} matches (up to ${res.result.maximum_match_count} with a reset).`,
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to verify or generate the bracket.";
      setGenError(message);
      setGenFriendly(friendlyBracketError(message));
    } finally {
      setConfirmOpen(false);
      submitting.current = false;
      setChecking(false);
      invalidate();
      void preflightQuery.refetch();
    }
  };

  return (
    <AdminLayout title="Playoffs">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-display text-2xl font-bold text-foreground">
              Playoff Management
            </h2>
            <p className="text-sm text-muted">
              Review group standings and generate the official
              double-elimination bracket. Only a verified administrator can
              generate it after all checks pass.
            </p>
          </div>
          {seasons.length > 0 && (
            <Select
              disabled={isPending || confirmOpen}
              value={seasonId}
              onValueChange={(id) => {
                setGenSuccess(null);
                setGenError(null);
                setGenFriendly(null);
                setConfirmOpen(false);
                setSeasonId(id);
              }}
            >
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
        </div>

        {/* Season status summary */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <SummaryStat
            label="Season Status"
            value={preflight?.status ?? selectedSeason?.status ?? "—"}
          />
          <SummaryStat label="Group A Teams" value={String(groupA.length)} />
          <SummaryStat label="Group B Teams" value={String(groupB.length)} />
          <SummaryStat
            label="Official Bracket"
            value={
              preflight
                ? preflight.hasBracket
                  ? "Exists"
                  : "None"
                : "Unverified"
            }
          />
        </div>

        {genError && (
          <Alert variant="destructive">
            <AlertDescription>
              <p className="font-semibold">
                {genFriendly ?? "Generation failed."}
              </p>
              {genFriendly && genFriendly !== genError && (
                <p className="mt-1 text-xs opacity-80">{genError}</p>
              )}
            </AlertDescription>
          </Alert>
        )}
        {genSuccess && (
          <Alert>
            <AlertDescription className="text-success">
              {genSuccess}
            </AlertDescription>
          </Alert>
        )}
        {incompleteError && (
          <Alert variant="destructive">
            <AlertDescription>{incompleteError}</AlertDescription>
          </Alert>
        )}

        {snapshot && seasonId && snapshot.selectedSeasonId === seasonId && indexes && <><SeasonAwardEditor key={seasonId} focusOnMount={params.get("panel") === "awards"} snapshot={snapshot} indexes={indexes} /><TeamAwardsSection admin final={regularAwardsFinal(snapshot)} snapshot={snapshot} indexes={indexes}/></>}
        {preflight && <PlayoffSeriesTasks key={seasonId} check={preflight} />}

        {/* Readiness checklist */}
        {readiness && !preflight?.hasBracket && (
          <Card className="border-border bg-card-grad card-edge">
            <CardContent className="space-y-3 p-4">
              <h3 className="text-display text-sm font-bold text-foreground">
                Bracket readiness
              </h3>
              <ul className="space-y-1.5 text-sm">
                <CheckItem
                  ok={readiness.seasonStatusIsPlayoffs}
                  label="Season status is Playoffs"
                />
                <CheckItem
                  ok={readiness.groupAHasFour}
                  label="Group A has at least four ranked published teams"
                />
                <CheckItem
                  ok={readiness.groupBHasFour}
                  label="Group B has at least four ranked published teams"
                />
                <CheckItem
                  ok={readiness.groupMatchesComplete}
                  label={`Every active group-stage match is completed and published (${preflight ? incompleteCount + " incomplete" : "not verified"})`}
                />
                <CheckItem
                  ok={readiness.noExistingBracket}
                  label="No official bracket already exists"
                />
                <CheckItem
                  ok={!!seeds}
                  label="Every published team has played and all eight qualifying seeds are verified"
                />
              </ul>
              {preflightQuery.isFetching && (
                <p role="status">Checking the selected season…</p>
              )}
              {preflight?.issues.map((issue) => (
                <p key={issue} className="text-sm text-warning">
                  {issue}
                </p>
              ))}
              {!!preflight?.blockers.length && (
                <ul className="list-disc pl-5">
                  {preflight.blockers.map((m) => (
                    <li key={m.id}>
                      {m.match_code ?? m.id} · {m.status} ·{" "}
                      {m.publication_state}
                    </li>
                  ))}
                </ul>
              )}
              {!!review?.coverage.length && (
                <p className="text-sm text-warning">
                  Award review: player scoreboards need attention for{" "}
                  {review.coverage.map((c) => c.match.match_code).join(", ")}.
                  This is separate from group result completion.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  type="button"
                  disabled={!ready || isPending}
                  onClick={() => {
                    setGenError(null);
                    setGenFriendly(null);
                    setGenSuccess(null);
                    setConfirmOpen(true);
                  }}
                  className="touch-target"
                >
                  {isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Swords className="h-4 w-4" />
                  )}
                  Generate Official Playoff Bracket
                </Button>
                <Link
                  to="/playoffs"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-primary"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> View Public Bracket
                </Link>
              </div>
              {!ready && (
                <p className="text-xs text-muted">
                  The button is disabled until all checks pass. The backend RPC
                  remains authoritative and will revalidate everything.
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {/* Group standings */}
        {isLoading ? (
          <PageLoader label="Loading standings…" />
        ) : standings && indexes ? (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <GroupStandingsTable
              groupCode="A"
              standings={groupA}
              indexes={indexes}
              hasOfficialBracket={matches.length > 0}
            />
            <GroupStandingsTable
              groupCode="B"
              standings={groupB}
              indexes={indexes}
              hasOfficialBracket={matches.length > 0}
            />
          </div>
        ) : (
          <p className="text-sm text-muted">No standings data available.</p>
        )}

        {/* Bracket preview */}
        {bracket && indexes && (
          <div>
            <h3 className="text-display text-base font-bold text-foreground">
              {bracket.isOfficial ? "Official Bracket" : "Projected Bracket"}
            </h3>
            <div className="mt-3">
              <PlayoffBracket bracket={bracket} indexes={indexes} />
            </div>
          </div>
        )}

        <p className="text-xs text-muted">
          This creates four Upper Quarterfinals immediately. Downstream Upper
          and Lower matches are generated automatically by the backend after
          their source matches complete. The format guarantees 14 matches; a
          bracket reset creates a maximum 15th match. There is no reseeding. The
          frontend never creates downstream matches.
        </p>
      </div>

      {/* Generation confirmation dialog */}
      {confirmOpen && bracket && indexes && (
        <Dialog open onOpenChange={(o) => !o && setConfirmOpen(false)}>
          <DialogContent className="max-w-lg border-border bg-card">
            <DialogHeader>
              <DialogTitle>Generate Official Playoff Bracket</DialogTitle>
              <DialogDescription>
                This creates the four Upper Quarterfinal matches for{" "}
                {selectedSeason?.name ?? "the selected season"}. The bracket has
                no reseeding — seeds are fixed once generated.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5 rounded-lg border border-border bg-card-2 p-3 text-sm">
              <MatchupLine
                label="UB-QF1"
                slot={bracket.upper.qf1}
                indexes={indexes}
              />
              <MatchupLine
                label="UB-QF2"
                slot={bracket.upper.qf2}
                indexes={indexes}
              />
              <MatchupLine
                label="UB-QF3"
                slot={bracket.upper.qf3}
                indexes={indexes}
              />
              <MatchupLine
                label="UB-QF4"
                slot={bracket.upper.qf4}
                indexes={indexes}
              />
            </div>
            <Alert
              variant="default"
              className="border-warning/30 bg-warning/10"
            >
              <AlertDescription className="text-warning">
                An official active bracket cannot be generated twice. The format
                guarantees 14 matches; a bracket reset may create a 15th. Review
                the matchups carefully before confirming.
              </AlertDescription>
            </Alert>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setConfirmOpen(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button
                onClick={handleGenerate}
                disabled={isPending || !ready}
                className="touch-target"
              >
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Swords className="h-4 w-4" />
                )}
                Generate Official Bracket
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </AdminLayout>
  );
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-card-grad card-edge p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
        {label}
      </p>
      <p className="mt-1 text-display text-lg font-bold capitalize text-foreground">
        {value}
      </p>
    </div>
  );
}

function CheckItem({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
      ) : (
        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
      )}
      <span className={ok ? "text-secondary" : "text-foreground"}>{label}</span>
    </li>
  );
}

function MatchupLine({
  label,
  slot,
  indexes,
}: {
  label: string;
  slot: BracketSlot;
  indexes: SnapshotIndexes;
}) {
  const home = participantLabel(slot.home, indexes);
  const away = participantLabel(slot.away, indexes);
  return (
    <p className="text-secondary">
      <span className="font-bold text-foreground">{label}:</span> {home} vs{" "}
      {away}
    </p>
  );
}

function participantLabel(
  p: import("@/lib/supabase/playoffTypes").BracketParticipant,
  indexes: SnapshotIndexes,
): string {
  if (p.kind === "team") {
    const st = indexes.seasonTeamsById.get(p.seasonTeamId);
    const team = st ? indexes.teamsById.get(st.team_id) : undefined;
    return team?.name ?? "TBD";
  }
  return p.label;
}
