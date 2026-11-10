/**
 * Admin Power Rankings — read-only view of automated editions + recalculation.
 *
 * The administrator cannot edit rank, Power Score, weights, previous rank, or
 * statistical components — rankings are statistics-only. The only write action
 * is "Recalculate Current Edition", which calls the deployed
 * `recalculate_team_power_rankings` RPC exactly once via the authenticated
 * browser client (no service-role key). Includes confirmation dialog, loading
 * state, double-submit guard, error translation, and query invalidation.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import TeamLogo from "@/components/common/TeamLogo";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import PreseasonWorkflow from "@/components/admin/PreseasonWorkflow";
import {
  Loader2,
  RefreshCw,
  BarChart3,
  Info,
  Clock,
  Calendar,
  Hash,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import { usePowerRankings, POWER_RANKINGS_KEY } from "@/lib/usePowerRankings";
import { fetchSeasons, type AdminSeason } from "@/lib/supabase/rosters";
import {
  recalculatePowerRankings,
  translateRecalcError,
  interpretRecalcResult,
  rankingTypeOf,
} from "@/lib/supabase/powerRankings";
import {
  resolveRankingEdition,
  pickLatestEdition,
  fmtPowerScore,
  fmtPerGame,
  fmtRankPct,
} from "@/lib/league/powerRankingSelectors";
import { PUBLIC_SNAPSHOT_KEY } from "@/lib/usePublicSnapshot";
import { cn } from "@/lib/utils";

function MetaRow({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between border-b border-border/40 py-2 last:border-0">
      <span className="flex items-center gap-2 text-xs text-muted">
        <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        {label}
      </span>
      <span className="text-xs font-semibold tnum text-foreground">
        {value}
      </span>
    </div>
  );
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

export default function AdminPowerRankings() {
  const queryClient = useQueryClient();
  const { snapshot, indexes, isLoading: snapLoading } = usePublicSnapshot();
  const { editions, isLoading, isError, error, isEmpty } = usePowerRankings(
    snapshot?.selectedSeasonId ?? undefined,
  );
  const [selectedEditionId, setSelectedEditionId] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [recalcError, setRecalcError] = useState<string | null>(null);
  const [recalcResult, setRecalcResult] = useState<string | null>(null);
  const [seasons, setSeasons] = useState<AdminSeason[]>([]);

  // Load admin seasons for the preseason workflow's cap/starter config.
  useEffect(() => {
    fetchSeasons().then(({ seasons }) => setSeasons(seasons));
  }, []);

  const resolved = useMemo(() => {
    if (!indexes || editions.length === 0) return null;
    const edition =
      (selectedEditionId
        ? editions.find((e) => e.id === selectedEditionId)
        : null) ?? pickLatestEdition(editions);
    if (!edition) return null;
    return resolveRankingEdition(edition, indexes, snapshot ?? undefined);
  }, [editions, selectedEditionId, indexes, snapshot]);

  const seasonId = snapshot?.selectedSeasonId ?? "";

  // Whether a published regular-season edition exists for the selected
  // season. When none exists, the recalc button generates the first edition;
  // otherwise it recalculates the current one.
  const hasRegularSeasonEdition = editions.some(
    (e) => rankingTypeOf(e) === "regular_season",
  );
  const recalcLabel = hasRegularSeasonEdition
    ? "Recalculate Rankings"
    : "Generate Regular-Season Rankings";

  const invalidateAll = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: [POWER_RANKINGS_KEY] });
    queryClient.invalidateQueries({ queryKey: [PUBLIC_SNAPSHOT_KEY] });
    // Home / teams / dashboard / public snapshot all derive from the snapshot.
  }, [queryClient]);

  const doRecalculate = useCallback(async () => {
    if (recalculating || !seasonId) return;
    setRecalculating(true);
    setRecalcError(null);
    setRecalcResult(null);
    // Manual recalculation omits ranking_date so the server uses the current
    // cutoff and includes newly eligible published results. The edition's
    // stored ranking_date (a Monday) is a week label, not the calculation
    // timestamp — sending it would recalculate the wrong/old edition and
    // trigger the backend's "ranking_date must be a Monday" guard when the
    // server applies its own current date. The automatic Monday cron is
    // unaffected (it runs server-side on Mondays).
    const { data, error: err } = await recalculatePowerRankings({
      seasonId,
    });
    setRecalculating(false);
    setConfirmOpen(false);
    if (err) {
      // Surface the actual backend error; do not classify every error as
      // missing results.
      setRecalcError(translateRecalcError({ message: err }));
      return;
    }
    const outcome = interpretRecalcResult(data);
    // Do not report successful creation when no edition was created.
    if (!outcome.created) {
      setRecalcResult(outcome.message);
      return;
    }
    setRecalcResult(outcome.message);
    invalidateAll();
  }, [recalculating, seasonId, invalidateAll]);

  // Clear transient result when edition changes.
  useEffect(() => {
    setRecalcResult(null);
    setRecalcError(null);
  }, [selectedEditionId]);

  if (snapLoading || isLoading) return <LoadingSkeleton rows={6} />;
  if (isError)
    return (
      <AdminLayout title="Power Rankings">
        <ErrorState message={error ?? "Unable to load power rankings."} />
      </AdminLayout>
    );
  if (isEmpty || !resolved)
    return (
      <AdminLayout title="Power Rankings">
        <div className="space-y-6">
          <Header />
          <EmptyState
            title="No power ranking editions yet"
            message="Generate a preseason draft (below) before the season starts, or run the weekly calculation to generate the first regular-season edition."
          />
          <RecalcButton
            disabled={!seasonId}
            loading={recalculating}
            onClick={() => setConfirmOpen(true)}
            label={recalcLabel}
          />
          <PreseasonWorkflow
            seasonId={snapshot?.selectedSeasonId}
            seasons={seasons}
          />
        </div>
      </AdminLayout>
    );

  const { ranked, notRanked, methodology, calculationVersion, edition } =
    resolved;
  const incompleteCount = ranked.filter((e) => e.hasIncompleteCoverage).length;

  return (
    <AdminLayout title="Power Rankings">
      <div className="space-y-6">
        <Header />

        {/* Edition selector */}
        {editions.length > 1 && (
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted">
                Edition
              </label>
              <Select value={edition.id} onValueChange={setSelectedEditionId}>
                <SelectTrigger className="h-9 w-full sm:w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {editions.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.edition_number
                        ? `Week ${e.edition_number}`
                        : "Edition"}{" "}
                      — {formatDate(e.ranking_date)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        {/* Edition metadata */}
        <Card className="border-border bg-card-grad card-edge">
          <CardContent className="p-4">
            <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2">
              <MetaRow
                icon={Calendar}
                label="Ranking date"
                value={formatDate(edition.ranking_date)}
              />
              <MetaRow
                icon={Hash}
                label="Calculation version"
                value={calculationVersion}
              />
              <MetaRow
                icon={BarChart3}
                label="Source matches"
                value={String(edition.source_match_count ?? "—")}
              />
              <MetaRow
                icon={BarChart3}
                label="Source games"
                value={String(edition.source_game_count ?? "—")}
              />
              <MetaRow
                icon={ShieldCheck}
                label="Ranked teams"
                value={String(ranked.length)}
              />
              <MetaRow
                icon={AlertTriangle}
                label="Incomplete data"
                value={String(incompleteCount)}
              />
              <MetaRow
                icon={Clock}
                label="Next scheduled run"
                value={formatDate(edition.next_run_at)}
              />
              <MetaRow
                icon={Clock}
                label="Cron schedule"
                value={edition.cron_schedule ?? "—"}
              />
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-md border border-success/20 bg-success/10 px-3 py-2">
              <ShieldCheck
                className="h-4 w-4 text-success"
                aria-hidden="true"
              />
              <span className="text-xs text-secondary">
                Generated automatically. Ranks, Power Scores, and weights cannot
                be manually edited.
              </span>
            </div>
            <p className="mt-2 text-xs text-muted">
              The weekly cron recomputes every edition from published match and
              game statistics. Use Recalculate to regenerate the current edition
              on demand after new results are imported.
            </p>
          </CardContent>
        </Card>

        {recalcError && (
          <Alert variant="destructive">
            <AlertDescription>{recalcError}</AlertDescription>
          </Alert>
        )}
        {recalcResult && (
          <Alert>
            <AlertDescription>{recalcResult}</AlertDescription>
          </Alert>
        )}

        <RecalcButton
          disabled={!seasonId || recalculating}
          loading={recalculating}
          onClick={() => setConfirmOpen(true)}
          label={recalcLabel}
        />

        {/* Methodology */}
        <Card className="border-border bg-card-grad card-edge">
          <CardContent className="p-4">
            <div className="mb-2 flex items-center gap-2">
              <Info className="h-4 w-4 text-primary" aria-hidden="true" />
              <h3 className="text-sm font-bold text-foreground">
                Methodology ({calculationVersion})
              </h3>
            </div>
            <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {methodology.map((m) => (
                <li
                  key={m.key}
                  className="flex items-center justify-between border-b border-border/40 py-1 text-xs"
                >
                  <span className="text-secondary">{m.label}</span>
                  <span className="font-semibold tnum text-foreground">
                    {m.weight}%
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        {/* Ranked table */}
        {ranked.length === 0 ? (
          <EmptyState
            title="No eligible teams"
            message="Teams will be ranked once they complete eligible matches."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card-grad">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted">
                  <th className="px-3 py-2.5">Rank</th>
                  <th className="px-3 py-2.5">Team</th>
                  <th className="px-3 py-2.5 text-right">Power Score</th>
                  <th className="px-3 py-2.5 text-center">Series</th>
                  <th className="px-3 py-2.5 text-center">Games</th>
                  <th className="px-3 py-2.5 text-right">Score/Game</th>
                  <th className="px-3 py-2.5 text-right">Goal Diff/Game</th>
                  <th className="px-3 py-2.5 text-right">Coverage</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((e) => (
                  <tr
                    key={e.entry.id}
                    className="border-b border-border/40 last:border-0"
                  >
                    <td className="px-3 py-2.5 font-bold tnum text-foreground">
                      {e.rank}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <TeamLogo
                          name={e.teamName}
                          abbreviation={e.abbrev}
                          logoUrl={e.logoUrl}
                          color={e.color}
                          size="sm"
                          className="h-6 w-6"
                        />
                        <span className="font-medium text-foreground">
                          {e.teamName}
                        </span>
                        {e.hasIncompleteCoverage && (
                          <span className="rounded border border-warning/30 bg-warning/10 px-1 py-0.5 text-[10px] text-warning">
                            partial
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold tnum text-primary">
                      {fmtPowerScore(e.powerScore)}
                    </td>
                    <td className="px-3 py-2.5 text-center tnum text-secondary">
                      {e.entry.series_wins ?? 0}–{e.entry.series_losses ?? 0}
                    </td>
                    <td className="px-3 py-2.5 text-center tnum text-secondary">
                      {e.entry.games_wins ?? 0}–{e.entry.games_losses ?? 0}
                    </td>
                    <td className="px-3 py-2.5 text-right tnum text-secondary">
                      {fmtPerGame(e.entry.team_score_per_game)}
                    </td>
                    <td className="px-3 py-2.5 text-right tnum text-secondary">
                      {fmtPerGame(e.entry.goal_differential_per_game)}
                    </td>
                    <td className="px-3 py-2.5 text-right tnum text-secondary">
                      {e.entry.stat_coverage != null
                        ? `${Math.round(e.entry.stat_coverage * 100)}%`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {notRanked.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-bold text-foreground">
              Not Yet Ranked
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {notRanked.map((e) => (
                <div
                  key={e.entry.id}
                  className="flex items-center gap-2 rounded-md border border-border bg-card-2 px-3 py-2"
                >
                  <TeamLogo
                    name={e.teamName}
                    abbreviation={e.abbrev}
                    logoUrl={e.logoUrl}
                    color={e.color}
                    size="sm"
                    className="h-5 w-5"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm text-secondary">
                    {e.teamName}
                  </span>
                  <span className="text-[10px] text-muted">
                    No eligible games
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Preseason generate/review/publish workflow */}
        <PreseasonWorkflow
          seasonId={snapshot?.selectedSeasonId}
          seasons={seasons}
        />
      </div>

      {/* Recalculation confirmation */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {hasRegularSeasonEdition
                ? "Recalculate Power Rankings?"
                : "Generate Regular-Season Rankings?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {hasRegularSeasonEdition
                ? `This regenerates the current edition (${edition.ranking_date ?? "latest"}) from published match and game statistics via the database RPC.`
                : "This generates the first regular-season edition from published match and game statistics via the database RPC."}{" "}
              The calculation is authoritative and includes newly eligible
              published results through the current cutoff. It cannot be undone
              from this page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={recalculating}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void doRecalculate();
              }}
              disabled={recalculating}
              className={cn(recalculating && "opacity-70")}
            >
              {recalculating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />{" "}
                  Recalculating…
                </>
              ) : (
                "Recalculate"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
}

function Header() {
  return (
    <div>
      <h2 className="text-display text-2xl font-bold text-foreground">
        Power Rankings
      </h2>
      <p className="text-sm text-muted">
        Automated, statistics-only team rankings. Ranks and Power Scores are
        calculated by the database — they cannot be manually edited. Generate
        and publish a preseason draft (combined starter MMR) below before the
        season starts.
      </p>
    </div>
  );
}

function RecalcButton({
  disabled,
  loading,
  onClick,
  label,
}: {
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <Button onClick={onClick} disabled={disabled} className="touch-target">
      {loading ? (
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
      ) : (
        <RefreshCw className="mr-2 h-4 w-4" />
      )}
      {loading ? "Working…" : label}
    </Button>
  );
}
