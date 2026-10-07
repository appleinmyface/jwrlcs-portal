/**
 * QaDiagnosticsPanel — QA/staging-only disclosure that surfaces the live
 * snapshot counts so missing staging data can be distinguished from frontend
 * filtering defects.
 *
 * Visible ONLY when the QA staging project is active (isQaStaging). Never
 * renders in production. Displays no secret keys and no private player
 * platform IDs — only aggregate counts, the project ref, and the selected
 * season.
 */
import { useState } from "react";
import { ChevronDown, FlaskConical } from "lucide-react";
import { isQaStaging, stagingProjectRef } from "@/lib/qaEnv";
import type { PublicSnapshot } from "@/lib/supabase/publicSnapshotTypes";
import { cn } from "@/lib/utils";

interface QaDiagnosticsPanelProps {
  snapshot: PublicSnapshot | null;
  selectedSeasonId: string | null;
  selectedSeasonName: string | null;
  coreError: string | null;
  supplementalError: string | null;
  /** Playoff matches loaded (from usePlayoffs). */
  playoffMatchCount?: number;
  /** Power-ranking editions loaded (from usePowerRankings). */
  powerRankingEditionCount?: number;
}

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1 text-xs">
      <span className="text-muted">{label}</span>
      <span className="tnum font-semibold text-foreground">{value}</span>
    </div>
  );
}

export default function QaDiagnosticsPanel({
  snapshot,
  selectedSeasonId,
  selectedSeasonName,
  coreError,
  supplementalError,
  playoffMatchCount = 0,
  powerRankingEditionCount = 0,
}: QaDiagnosticsPanelProps) {
  const [open, setOpen] = useState(false);
  if (!isQaStaging) return null;

  const s = snapshot;
  const counts = {
    teams: s?.teams.length ?? 0,
    players: s?.players.length ?? 0,
    seasonTeams: s?.seasonTeams.length ?? 0,
    memberships: s?.memberships.length ?? 0,
    matches: s?.matches.length ?? 0,
    games: s?.games.length ?? 0,
    stats: s?.stats.length ?? 0,
    transactions: s?.transactions.length ?? 0,
    accounts: s?.accounts.length ?? 0,
  };

  return (
    <div className="mb-4 overflow-hidden rounded-lg border border-warning/30 bg-warning/5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-warning focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="inline-flex items-center gap-2">
          <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
          QA Diagnostics
        </span>
        <ChevronDown
          className={cn("h-4 w-4 transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div className="border-t border-warning/20 px-4 py-3">
          <div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
            <Row label="Project ref" value={stagingProjectRef ?? "—"} />
            <Row label="Selected season" value={selectedSeasonName ?? "—"} />
            <Row label="Season UUID" value={selectedSeasonId ?? "—"} />
            <Row label="Teams loaded" value={counts.teams} />
            <Row label="Players loaded" value={counts.players} />
            <Row label="Season teams" value={counts.seasonTeams} />
            <Row label="Roster memberships" value={counts.memberships} />
            <Row label="Matches loaded" value={counts.matches} />
            <Row label="Games loaded" value={counts.games} />
            <Row label="Player statistics" value={counts.stats} />
            <Row label="Transactions" value={counts.transactions} />
            <Row label="Game accounts" value={counts.accounts} />
            <Row
              label="Power-ranking editions"
              value={powerRankingEditionCount}
            />
            <Row label="Playoff matches" value={playoffMatchCount} />
          </div>
          {coreError ? (
            <p className="mt-3 rounded border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
              Core snapshot error: {coreError}
            </p>
          ) : (
            <p className="mt-3 text-xs text-success">Core snapshot: OK</p>
          )}
          {supplementalError && (
            <p className="mt-2 rounded border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
              Supplemental error: {supplementalError}
            </p>
          )}
          <p className="mt-3 text-[10px] text-muted">
            No secret keys or private platform IDs are exposed in this panel.
          </p>
        </div>
      )}
    </div>
  );
}
