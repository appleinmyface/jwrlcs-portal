/**
 * AdminTransactions — roster transaction management.
 *
 * Hosts the multi-player Trade Builder (Create Trade) and displays published
 * transaction history grouped by transaction_batch_id so a multi-player trade
 * appears as one card, not N unrelated rows. Uses the authenticated Supabase
 * client via the trade RPC; no service-role key. After a successful trade,
 * refreshes the public snapshot plus rosters/teams/players admin data.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowRightLeft,
  Loader2,
  ChevronDown,
  ChevronRight,
  UserPlus,
} from "lucide-react";
import { fetchSeasons, fetchSeasonTeams } from "@/lib/supabase/rosters";
import type { AdminSeason, SeasonTeam } from "@/lib/supabase/rosters";
import { TradeBuilderDialog } from "@/components/admin/TradeBuilderDialog";
import { FreeAgentPickupDialog } from "@/components/admin/FreeAgentPickupDialog";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import { useQueryClient } from "@tanstack/react-query";
import { PUBLIC_SNAPSHOT_KEY } from "@/lib/usePublicSnapshot";
import {
  teamNameForSeasonTeam,
  teamLogoForSeasonTeam,
  teamColorForSeasonTeam,
  playerDisplayName,
} from "@/lib/league/publicStats";
import TeamLogo from "@/components/common/TeamLogo";
import { cn } from "@/lib/utils";

interface BatchGroup {
  batchId: string;
  effectiveAt: string | null;
  summary: string | null;
  status: string | null;
  rows: import("@/lib/supabase/publicSnapshotTypes").PubTransaction[];
}

export default function AdminTransactions() {
  const { snapshot, indexes, isLoading, isError, error, invalidate } =
    usePublicSnapshot();
  const queryClient = useQueryClient();

  const [seasons, setSeasons] = useState<AdminSeason[]>([]);
  const [seasonId, setSeasonId] = useState("");
  const [seasonTeams, setSeasonTeams] = useState<SeasonTeam[]>([]);
  const [showTrade, setShowTrade] = useState(false);
  const [showPickup, setShowPickup] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchSeasons().then(({ seasons, error }) => {
      if (error || seasons.length === 0) return;
      setSeasons(seasons);
      const s8 = seasons.find((s) => s.season_number === 8) ?? seasons[0];
      if (s8) setSeasonId(s8.id);
    });
  }, []);

  useEffect(() => {
    if (!seasonId) return;
    fetchSeasonTeams(seasonId).then(({ seasonTeams, error }) => {
      if (!error) setSeasonTeams(seasonTeams);
    });
  }, [seasonId]);

  const refreshAll = useCallback(() => {
    invalidate();
    queryClient.invalidateQueries({ queryKey: [PUBLIC_SNAPSHOT_KEY] });
  }, [invalidate, queryClient]);

  // Group published transactions by batch id. The live column is
  // publication_state (not status); summary (not public_description). A
  // signing has from_season_team_id = null and must still render.
  const batches = useMemo<BatchGroup[]>(() => {
    if (!snapshot) return [];
    const txs = snapshot.transactions.filter(
      (t) =>
        (t.publication_state ?? "").toLowerCase() === "published" &&
        t.published_at != null,
    );
    const map = new Map<string, BatchGroup>();
    for (const t of txs) {
      const key = t.transaction_batch_id ?? t.id;
      let g = map.get(key);
      if (!g) {
        g = {
          batchId: key,
          effectiveAt: t.effective_at,
          summary: t.summary,
          status: t.publication_state,
          rows: [],
        };
        map.set(key, g);
      }
      g.rows.push(t);
      // Keep the most recent effective_at and a non-null summary.
      if (t.effective_at && (!g.effectiveAt || t.effective_at > g.effectiveAt))
        g.effectiveAt = t.effective_at;
      if (!g.summary && t.summary) g.summary = t.summary;
    }
    return Array.from(map.values()).sort((a, b) =>
      (b.effectiveAt ?? "").localeCompare(a.effectiveAt ?? ""),
    );
  }, [snapshot]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <AdminLayout title="Transactions">
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-display text-xl font-bold text-foreground">
              Roster Transactions
            </h1>
            <p className="text-sm text-muted">
              Execute player-only trades and review published transaction
              history.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => setShowPickup(true)}
              disabled={seasonTeams.length < 1}
            >
              <UserPlus className="h-4 w-4" /> Add Free Agent
            </Button>
            <Button
              onClick={() => setShowTrade(true)}
              disabled={seasonTeams.length < 2}
            >
              <ArrowRightLeft className="h-4 w-4" /> Create Trade
            </Button>
          </div>
        </div>

        {seasonTeams.length < 2 && (
          <p className="text-xs text-muted">
            At least two published season teams are required to create a trade.
          </p>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…
          </div>
        ) : isError ? (
          <p className="text-sm text-destructive">
            {error ?? "Unable to load transaction data."}
          </p>
        ) : batches.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">
            No published transactions yet. Executed trades will appear here
            grouped by batch.
          </p>
        ) : (
          <ul className="space-y-3">
            {batches.map((b) => {
              const isOpen = expanded.has(b.batchId);
              const teamIds = new Set<string>();
              for (const r of b.rows) {
                if (r.from_season_team_id) teamIds.add(r.from_season_team_id);
                if (r.to_season_team_id) teamIds.add(r.to_season_team_id);
              }
              return (
                <li
                  key={b.batchId}
                  className="rounded-lg border border-border bg-card-2 p-3"
                >
                  <button
                    type="button"
                    onClick={() => toggle(b.batchId)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center gap-3 text-left"
                  >
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-muted" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                    )}
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      {Array.from(teamIds)
                        .slice(0, 4)
                        .map((tid) => (
                          <TeamLogo
                            key={tid}
                            name={
                              indexes ? teamNameForSeasonTeam(tid, indexes) : ""
                            }
                            abbreviation=""
                            logoUrl={
                              indexes
                                ? teamLogoForSeasonTeam(tid, indexes)
                                : undefined
                            }
                            color={
                              indexes
                                ? teamColorForSeasonTeam(tid, indexes)
                                : undefined
                            }
                            size="sm"
                            className="h-5 w-5"
                          />
                        ))}
                      <span className="truncate text-sm font-semibold text-foreground">
                        {b.summary ?? `${b.rows.length} transaction(s)`}
                      </span>
                    </div>
                    <Badge variant="outline" className="capitalize">
                      {b.status ?? "published"}
                    </Badge>
                    <span className="text-xs text-muted">
                      {b.effectiveAt
                        ? new Date(b.effectiveAt).toLocaleDateString()
                        : "—"}
                    </span>
                  </button>
                  {isOpen && (
                    <ul className="mt-3 space-y-1.5 border-t border-border/50 pt-3">
                      {b.rows.map((r) => {
                        const isSigning =
                          (r.transaction_type ?? "").toLowerCase() ===
                          "signing";
                        const fromName =
                          r.from_season_team_id && indexes
                            ? teamNameForSeasonTeam(
                                r.from_season_team_id,
                                indexes,
                              )
                            : isSigning
                              ? "Free Agent"
                              : "—";
                        const toName =
                          r.to_season_team_id && indexes
                            ? teamNameForSeasonTeam(
                                r.to_season_team_id,
                                indexes,
                              )
                            : "—";
                        // destination_role lives in the details jsonb.
                        const details = (r.details ?? {}) as Record<
                          string,
                          unknown
                        >;
                        const role =
                          typeof details.destination_role === "string"
                            ? details.destination_role
                            : null;
                        return (
                          <li
                            key={r.id}
                            className="flex items-center gap-2 text-xs text-secondary"
                          >
                            <span className="font-medium text-foreground">
                              {r.player_id && indexes
                                ? playerDisplayName(r.player_id, indexes)
                                : "—"}
                            </span>
                            <span className="text-muted">{fromName}</span>
                            <ArrowRightLeft className="h-3 w-3 text-muted" />
                            <span className="text-muted">{toName}</span>
                            {role && (
                              <span className="text-muted">· {role}</span>
                            )}
                            {r.transaction_type && (
                              <Badge variant="secondary" className="ml-auto">
                                {r.transaction_type}
                              </Badge>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {showTrade && (
        <TradeBuilderDialog
          open={showTrade}
          onOpenChange={setShowTrade}
          seasons={seasons}
          seasonTeams={seasonTeams}
          onSuccess={() => {
            setShowTrade(false);
            refreshAll();
          }}
        />
      )}

      {showPickup && (
        <FreeAgentPickupDialog
          open={showPickup}
          onOpenChange={setShowPickup}
          seasons={seasons}
          seasonTeams={seasonTeams}
          onSuccess={() => {
            setShowPickup(false);
            refreshAll();
          }}
        />
      )}
    </AdminLayout>
  );
}
