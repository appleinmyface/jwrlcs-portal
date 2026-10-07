import { useMemo, useState } from "react";
import {
  X,
  ExternalLink,
  Gamepad2,
  BarChart3,
  GitCompare,
  TrendingUp,
  TrendingDown,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { PlayerWithCaptain } from "@/lib/types";
import { initials, median, CaptainBadge } from "./playerUtils";

/* ── player pool insights ── */

export function PoolInsights({ players }: { players: PlayerWithCaptain[] }) {
  const stats = useMemo(() => {
    const mmrs = players.map((p) => p.mmr ?? 0).filter((m) => m > 0);
    const total = players.length;
    const avg = mmrs.length ? mmrs.reduce((a, b) => a + b, 0) / mmrs.length : 0;
    const med = median(mmrs);
    const highest = mmrs.length ? Math.max(...mmrs) : 0;
    const lowest = mmrs.length ? Math.min(...mmrs) : 0;
    // Normalize platform labels so both CSV ("Epic Games", "Steam") and
    // Supabase ("epic", "steam", "playstation", "xbox") values count.
    const norm = (p: string) => p.toLowerCase().replace(/[\s_-]/g, "");
    const platformCount = (...names: string[]) => {
      const set = new Set(names.map(norm));
      return players.filter((p) => p.platform && set.has(norm(p.platform)))
        .length;
    };
    return {
      total,
      avg,
      med,
      highest,
      lowest,
      epic: platformCount("Epic Games", "epic"),
      steam: platformCount("Steam", "steam"),
      playstation: platformCount("Play Station", "PlayStation", "playstation"),
      xbox: platformCount("Xbox", "xbox"),
    };
  }, [players]);

  const cards = [
    { icon: Users, label: "Total Players", value: String(stats.total) },
    {
      icon: BarChart3,
      label: "Average MMR",
      value: stats.avg > 0 ? stats.avg.toFixed(1) : "—",
    },
    {
      icon: BarChart3,
      label: "Median MMR",
      value: stats.med > 0 ? stats.med.toFixed(1) : "—",
    },
    {
      icon: TrendingUp,
      label: "Highest MMR",
      value: stats.highest > 0 ? String(stats.highest) : "—",
    },
    {
      icon: TrendingDown,
      label: "Lowest MMR",
      value: stats.lowest > 0 ? String(stats.lowest) : "—",
    },
    { icon: Gamepad2, label: "Epic Games", value: String(stats.epic) },
    { icon: Gamepad2, label: "Steam", value: String(stats.steam) },
    { icon: Gamepad2, label: "PlayStation", value: String(stats.playstation) },
    { icon: Gamepad2, label: "Xbox", value: String(stats.xbox) },
  ];

  return (
    <div className="mb-6">
      <div className="mb-3 flex items-center gap-2">
        <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
        <h2 className="section-label">Season 8 Player Pool</h2>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 min-w-0">
        {cards.map((c) => (
          <div
            key={c.label}
            className="card-edge rounded-lg border border-border bg-card-2 p-3"
          >
            <div className="flex items-center gap-1.5 text-muted">
              <c.icon className="h-3 w-3 text-primary" aria-hidden="true" />
              <span className="text-[10px] font-semibold uppercase tracking-wide">
                {c.label}
              </span>
            </div>
            <p className="mt-1 text-display text-lg font-bold tnum text-foreground">
              {c.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── comparison tool ── */

export function ComparisonPanel({
  selected,
  onClear,
  onRemove,
}: {
  selected: PlayerWithCaptain[];
  onClear: () => void;
  onRemove: (p: PlayerWithCaptain) => void;
}) {
  const [open, setOpen] = useState(false);

  const calcs = useMemo(() => {
    const mmrs = selected.map((p) => p.mmr ?? 0);
    const combined = mmrs.reduce((a, b) => a + b, 0);
    const avg = mmrs.length ? combined / mmrs.length : 0;
    const highest = mmrs.length ? Math.max(...mmrs) : 0;
    const lowest = mmrs.length ? Math.min(...mmrs) : 0;
    return { combined, avg, highest, lowest };
  }, [selected]);

  if (selected.length < 2) return null;

  return (
    <div className="card-edge rounded-lg border border-primary/30 bg-card-grad p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitCompare className="h-4 w-4 text-primary" aria-hidden="true" />
          <h3 className="text-display text-sm font-bold text-foreground">
            Compare Players ({selected.length})
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            className="h-8 text-xs"
            onClick={() => setOpen(true)}
          >
            <GitCompare className="h-3.5 w-3.5" /> Compare Players
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs"
            onClick={onClear}
          >
            <X className="h-3.5 w-3.5" /> Clear
          </Button>
        </div>
      </div>

      {/* Selected chips */}
      <div className="mt-3 flex flex-wrap gap-2">
        {selected.map((p) => (
          <span
            key={p.discord_tag}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card-2 px-2 py-1 text-xs text-foreground"
          >
            {initials(p.first_name)} {p.first_name}
            <button
              type="button"
              onClick={() => onRemove(p)}
              className="rounded-sm text-muted hover:text-destructive focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={`Remove ${p.first_name} from comparison`}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl border-border bg-card max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-display">
              <GitCompare className="h-5 w-5 text-primary" /> Player Comparison
            </DialogTitle>
          </DialogHeader>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-lg border border-border md:block">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted">
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Attribute
                  </th>
                  {selected.map((p) => (
                    <th
                      key={p.discord_tag}
                      scope="col"
                      className="px-3 py-2 font-semibold text-foreground"
                    >
                      {p.first_name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <CompareRow
                  label="First Name"
                  values={selected.map((p) => p.first_name)}
                />
                <CompareRow
                  label="Discord Tag"
                  values={selected.map((p) => p.discord_tag)}
                />
                <CompareRow
                  label="Gamer Tag"
                  values={selected.map((p) => p.gamer_tag)}
                />
                <CompareRow
                  label="Platform"
                  values={selected.map((p) => p.platform || "—")}
                />
                <CompareRow
                  label="MMR"
                  values={selected.map((p) => String(p.mmr ?? "—"))}
                  tnum
                />
                <CompareRow
                  label="Availability"
                  values={selected.map(
                    (p) => p.availability || "Availability not provided.",
                  )}
                />
                <CompareRow
                  label="Confirmed Captain"
                  values={selected.map((p) => (p.isCaptain ? "Yes" : "No"))}
                />
                <CompareRow
                  label="Confirmed Team"
                  values={selected.map((p) => p.captainTeamName ?? "—")}
                />
                <CompareRow
                  label="RL Tracker"
                  values={selected.map((p) =>
                    p.tracker_url ? (
                      <a
                        href={p.tracker_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary"
                      >
                        Open <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      "—"
                    ),
                  )}
                />
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <div className="space-y-3 md:hidden">
            {selected.map((p) => (
              <div
                key={p.discord_tag}
                className="rounded-lg border border-border bg-card-2 p-3"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/30 text-xs font-bold font-display text-secondary"
                    aria-hidden="true"
                  >
                    {initials(p.first_name)}
                  </span>
                  <p className="font-semibold text-foreground">
                    {p.first_name}
                  </p>
                  {p.isCaptain && <CaptainBadge teamName={p.captainTeamName} />}
                </div>
                <dl className="mt-2 space-y-1 text-xs">
                  <CompareField label="Discord Tag" value={p.discord_tag} />
                  <CompareField label="Gamer Tag" value={p.gamer_tag} />
                  <CompareField label="Platform" value={p.platform || "—"} />
                  <CompareField label="MMR" value={String(p.mmr ?? "—")} />
                  <CompareField
                    label="Availability"
                    value={p.availability || "Availability not provided."}
                  />
                  <CompareField
                    label="Confirmed Captain"
                    value={p.isCaptain ? "Yes" : "No"}
                  />
                  <CompareField
                    label="Confirmed Team"
                    value={p.captainTeamName ?? "—"}
                  />
                  {p.tracker_url && (
                    <a
                      href={p.tracker_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary"
                    >
                      Open RL Tracker <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </dl>
              </div>
            ))}
          </div>

          {/* Calculations */}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <CalcCard
              icon={BarChart3}
              label="Combined MMR"
              value={String(calcs.combined)}
            />
            <CalcCard
              icon={BarChart3}
              label="Average MMR"
              value={calcs.avg.toFixed(1)}
            />
            <CalcCard
              icon={TrendingUp}
              label="Highest MMR"
              value={String(calcs.highest)}
            />
            <CalcCard
              icon={TrendingDown}
              label="Lowest MMR"
              value={String(calcs.lowest)}
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CompareRow({
  label,
  values,
  tnum,
}: {
  label: string;
  values: React.ReactNode[];
  tnum?: boolean;
}) {
  return (
    <tr className="border-b border-border/60">
      <td className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">
        {label}
      </td>
      {values.map((v, i) => (
        <td
          key={i}
          className={cn(
            "px-3 py-2 text-foreground",
            tnum && "tnum font-display font-semibold",
          )}
        >
          {v}
        </td>
      ))}
    </tr>
  );
}

function CompareField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right text-foreground">{value}</dd>
    </div>
  );
}

function CalcCard({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-md border border-border bg-card-2 p-3">
      <div className="flex items-center gap-1.5 text-muted">
        <Icon className="h-3 w-3 text-primary" aria-hidden="true" />
        <span className="text-[10px] font-semibold uppercase tracking-wide">
          {label}
        </span>
      </div>
      <p className="mt-1 text-display text-lg font-bold tnum text-foreground">
        {value}
      </p>
    </div>
  );
}
