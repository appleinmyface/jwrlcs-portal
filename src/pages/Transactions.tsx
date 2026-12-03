/**
 * Transactions — public transaction history.
 *
 * Reads the normalized Supabase snapshot. Trades are grouped by
 * transaction_batch_id so a multi-player trade renders as one card. Signings
 * (from_season_team_id = null) render as "Free Agent → Team". No UUID is ever
 * displayed — unresolvable entities become "Unknown player" / "Unknown team".
 * Dates use the site's localized formatter. No Published badge or raw type.
 */
import { usePageFilters } from "@/hooks/usePageFilters";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { usePublicSnapshot } from "@/lib/usePublicSnapshot";
import PageHeader from "@/components/common/PageHeader";
import EmptyState from "@/components/common/EmptyState";
import LoadingSkeleton from "@/components/common/LoadingSkeleton";
import ErrorState from "@/components/common/ErrorState";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Search, X, ArrowRightLeft, Calendar } from "lucide-react";
import TeamLogo from "@/components/common/TeamLogo";
import {
  groupTransactionsByBatch,
  resolveTransactionBatch,
  friendlyTransactionType,
  isTradeType,
  type TransactionBatchDisplay,
} from "@/lib/league/transactionDisplay";

const TX_TYPE_OPTIONS = [
  { value: "trade", label: "Trade" },
  { value: "signing", label: "Signing" },
  { value: "release", label: "Release" },
  { value: "substitution", label: "Substitution" },
  { value: "coach_add", label: "Coach Added" },
  { value: "coach_remove", label: "Coach Removed" },
  { value: "rename", label: "Team Rename" },
  { value: "other", label: "Other" },
];

function FilterField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

function TransactionBatchCard({ batch }: { batch: TransactionBatchDisplay }) {
  if (batch.isRoleSwap) {
    const team = batch.teams[0];
    return (
      <div className="card-edge space-y-2 rounded-lg border border-border bg-card-grad p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-semibold text-foreground">
            {team?.name ?? "Team"} · Roster role swap
          </span>
          <span className="text-sm text-muted">{batch.formattedDate}</span>
        </div>
        {batch.movements.map((m) => (
          <p key={m.player.playerId} className="text-sm">
            {m.player.slug ? (
              <Link
                className="font-semibold hover:underline"
                to={`/players/${m.player.slug}`}
              >
                {m.player.name}
              </Link>
            ) : (
              m.player.name
            )}
            {" moved to "}
            {m.role ?? "an updated role"}.
          </p>
        ))}
      </div>
    );
  }
  if (batch.isTrade) {
    return (
      <div className="card-edge rounded-lg border border-border bg-card-grad p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-display text-xs font-bold uppercase tracking-wide text-primary">
            {batch.typeLabel}
          </span>
          <span className="flex items-center gap-1 text-xs text-muted">
            <Calendar className="h-3 w-3" aria-hidden="true" />
            {batch.formattedDate}
          </span>
        </div>
        {/* Team header row */}
        <div className="mt-3 flex items-center justify-center gap-3">
          {batch.teams.slice(0, 2).map((t, i) => (
            <div key={t.seasonTeamId} className="flex items-center gap-2">
              {i === 1 && (
                <ArrowRightLeft
                  className="h-4 w-4 text-muted"
                  aria-hidden="true"
                />
              )}
              {t.slug ? (
                <Link
                  to={`/teams/${t.slug}`}
                  className="flex items-center gap-2 hover:text-primary"
                >
                  <TeamLogo
                    name={t.name}
                    abbreviation={t.abbrev}
                    logoUrl={t.logoUrl}
                    color={t.color}
                    size="sm"
                    className="h-7 w-7"
                  />
                  <span className="text-sm font-semibold text-foreground">
                    {t.name}
                  </span>
                </Link>
              ) : (
                <div className="flex items-center gap-2">
                  <TeamLogo
                    name={t.name}
                    abbreviation={t.abbrev}
                    logoUrl={t.logoUrl}
                    color={t.color}
                    size="sm"
                    className="h-7 w-7"
                  />
                  <span className="text-sm font-semibold text-foreground">
                    {t.name}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
        {/* Received groups */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {batch.receivedByTeam.map((g) => (
            <div
              key={g.team.seasonTeamId}
              className="rounded-md border border-border/60 bg-card-2 p-3"
            >
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
                {g.team.name} receives
              </p>
              <ul className="space-y-1.5">
                {g.players.map((p) => (
                  <li key={p.playerId} className="flex items-center gap-2">
                    {p.slug ? (
                      <Link
                        to={`/players/${p.slug}`}
                        className="text-sm font-medium text-foreground hover:text-primary"
                      >
                        {p.name}
                      </Link>
                    ) : (
                      <span className="text-sm font-medium text-foreground">
                        {p.name}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {batch.summary && (
          <p className="mt-3 text-xs text-muted">{batch.summary}</p>
        )}
      </div>
    );
  }

  // Non-trade: one card per batch (signing/release/etc.)
  const m = batch.movements[0];
  if (!m) return null;
  const toName = m.toTeam?.name ?? "Unknown team";
  const toSlug = m.toTeam?.slug ?? null;
  const role = m.role;
  return (
    <div className="card-edge rounded-lg border border-border bg-card-grad p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-display text-xs font-bold uppercase tracking-wide text-primary">
          {batch.typeLabel}
        </span>
        <span className="flex items-center gap-1 text-xs text-muted">
          <Calendar className="h-3 w-3" aria-hidden="true" />
          {batch.formattedDate}
        </span>
      </div>
      <div className="mt-3 flex items-center gap-2">
        {m.player.slug ? (
          <Link
            to={`/players/${m.player.slug}`}
            className="text-sm font-bold text-foreground hover:text-primary"
          >
            {m.player.name}
          </Link>
        ) : (
          <span className="text-sm font-bold text-foreground">
            {m.player.name}
          </span>
        )}
        <span className="text-sm text-muted">signed by</span>
        {toSlug ? (
          <Link
            to={`/teams/${toSlug}`}
            className="flex items-center gap-1.5 hover:text-primary"
          >
            <TeamLogo
              name={toName}
              abbreviation={m.toTeam?.abbrev ?? ""}
              logoUrl={m.toTeam?.logoUrl}
              color={m.toTeam?.color}
              size="sm"
              className="h-5 w-5"
            />
            <span className="text-sm font-semibold text-foreground">
              {toName}
            </span>
          </Link>
        ) : (
          <span className="text-sm font-semibold text-foreground">
            {toName}
          </span>
        )}
      </div>
      {role && <p className="mt-1 text-xs capitalize text-muted">{role}</p>}
      {batch.summary && (
        <p className="mt-2 text-xs text-muted">{batch.summary}</p>
      )}
    </div>
  );
}

export default function Transactions() {
  const { snapshot, indexes, isLoading, isError, error, usingCsv } =
    usePublicSnapshot();
  const { params, choice, update } = usePageFilters();
  const query = params.get("q") ?? "";

  const transactions = snapshot?.transactions;

  // Resolve batches once.
  const batches = useMemo<TransactionBatchDisplay[]>(() => {
    if (!indexes || !transactions?.length) return [];
    const published = transactions.filter(
      (t) =>
        (t.publication_state ?? "").toLowerCase() === "published" &&
        t.published_at != null,
    );
    const groups = groupTransactionsByBatch(published);
    return groups.map((rows) => resolveTransactionBatch(rows, indexes));
  }, [transactions, indexes]);

  // Team + player filter options derived from resolved batches.
  const teamOptions = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; slug: string | null }
    >();
    for (const b of batches) {
      for (const t of b.teams) {
        if (!map.has(t.seasonTeamId))
          map.set(t.seasonTeamId, {
            id: t.seasonTeamId,
            name: t.name,
            slug: t.slug,
          });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [batches]);

  const playerOptions = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; slug: string | null }
    >();
    for (const b of batches) {
      for (const m of b.movements) {
        if (m.player.playerId && !map.has(m.player.playerId))
          map.set(m.player.playerId, {
            id: m.player.playerId,
            name: m.player.name,
            slug: m.player.slug,
          });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [batches]);

  const typeFilter = choice("type", batches.map(batch => batch.rawType), "all");
  const teamFilter = choice("team", teamOptions.map(team => team.id), "all");
  const playerFilter = choice("player", playerOptions.map(player => player.id), "all");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return batches.filter((b) => {
      if (typeFilter !== "all" && b.rawType !== typeFilter) return false;
      if (
        teamFilter !== "all" &&
        !b.teams.some((t) => t.seasonTeamId === teamFilter)
      )
        return false;
      if (
        playerFilter !== "all" &&
        !b.movements.some((m) => m.player.playerId === playerFilter)
      )
        return false;
      if (q) {
        const haystack = [
          b.summary ?? "",
          b.typeLabel,
          ...b.movements.map((m) => m.player.name),
          ...b.teams.map((t) => t.name),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [batches, query, typeFilter, teamFilter, playerFilter]);

  const hasFilters =
    query ||
    typeFilter !== "all" ||
    teamFilter !== "all" ||
    playerFilter !== "all";

  const clearFilters = () => {
    update({ q: null, type: null, team: null, player: null });
  };

  if (usingCsv) {
    return (
      <div>
        <PageHeader
          title="Transactions"
          description="Official roster moves, signings and trades."
        />
        <EmptyState
          title="Transactions are unavailable"
          message="Live transaction data will appear here once the database is connected."
        />
      </div>
    );
  }
  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (isError)
    return <ErrorState message={error ?? "Unable to load transaction data."} />;

  return (
    <div>
      <PageHeader
        title="Transactions"
        description="Official roster moves, signings and trades."
      />

      {/* Filter panel */}
      <div className="mb-5 rounded-lg border border-border bg-card-2 px-4 py-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="section-label">Filters</span>
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              className="h-8 text-xs"
            >
              <X className="h-3.5 w-3.5" /> Clear All Filters
            </Button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={e => update({ q: e.target.value })}
              placeholder="Search player, team…"
              className="w-full pl-8"
              aria-label="Search transactions"
            />
          </div>
          <FilterField label="Type">
            <Select value={typeFilter} onValueChange={value => update({ type: value === "all" ? null : value })}>
              <SelectTrigger
                className="h-9 w-full sm:w-40"
                aria-label="Filter by transaction type"
              >
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                {TX_TYPE_OPTIONS.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
          <FilterField label="Team">
            <Select value={teamFilter} onValueChange={value => update({ team: value === "all" ? null : value })}>
              <SelectTrigger
                className="h-9 w-full sm:w-40"
                aria-label="Filter by team"
              >
                <SelectValue placeholder="Team" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Teams</SelectItem>
                {teamOptions.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
          <FilterField label="Player">
            <Select value={playerFilter} onValueChange={value => update({ player: value === "all" ? null : value })}>
              <SelectTrigger
                className="h-9 w-full sm:w-40"
                aria-label="Filter by player"
              >
                <SelectValue placeholder="Player" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Players</SelectItem>
                {playerOptions.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
        </div>
      </div>

      <p className="mb-3 text-sm text-muted">
        {filtered.length} transaction{filtered.length === 1 ? "" : "s"} visible
      </p>

      {filtered.length === 0 ? (
        <EmptyState
          title="No transactions recorded yet"
          message="Roster moves, signings and trades will appear here once they are officially recorded."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((b) => (
            <TransactionBatchCard key={b.batchId} batch={b} />
          ))}
        </div>
      )}
    </div>
  );
}
