/**
 * ReplayMatchSelector — searchable scheduled-match selector.
 *
 * Shown when no match is supplied (or to switch). Loads matches from Supabase
 * only. Selecting a match calls onChoose, which routes the parent into the
 * upload phase. No public navigation is involved.
 */
import { useMemo, useState } from "react";
import { Loader2, Search, ChevronRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { ReplayMatchOption } from "@/lib/supabase/replay";

export interface ReplayMatchSelectorProps {
  matches: ReplayMatchOption[];
  loading: boolean;
  onChoose: (m: ReplayMatchOption) => void;
}

export function ReplayMatchSelector({
  matches,
  loading,
  onChoose,
}: ReplayMatchSelectorProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return matches;
    return matches.filter((m) => {
      const hay =
        `${m.match_code} ${m.home_team_name ?? ""} ${m.away_team_name ?? ""} ${m.phase} ${m.round_name ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [matches, query]);

  return (
    <section className="space-y-3">
      <h3 className="text-display text-sm font-semibold text-foreground">
        Select a scheduled match
      </h3>
      {loading ? (
        <div className="flex items-center justify-center py-10 text-muted">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading matches…
        </div>
      ) : (
        <>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by code, team, or round…"
              className="pl-8"
              aria-label="Search matches"
            />
          </div>
          {filtered.length === 0 && (
            <div role="status" className="rounded-md border border-border p-4 text-sm">
              {matches.length ? "No matches for this search." : "No scheduled matches found."}
              {query && <button type="button" className="ml-3 text-primary underline"
                onClick={() => setQuery("")}>Clear search</button>}
            </div>
          )}
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {filtered.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => onChoose(m)}
                  className="flex w-full items-center justify-between gap-3 rounded-md border border-border bg-card-grad card-edge px-4 py-3 text-left transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {m.home_team_name ?? "—"} vs {m.away_team_name ?? "—"}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {m.match_code} · {m.phase}
                      {m.round_name ? ` · ${m.round_name}` : ""} · Best-of-
                      {m.best_of} · {m.status}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
