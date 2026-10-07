/**
 * Small presentational helpers shared by TeamProfile. Extracted to keep the
 * page module within the per-file line limit. LeaderRow uses the real
 * TeamLeader shape (score/goals/assists/saves/shots/shootingPercentage/mvps),
 * not a narrowed subset.
 */
import type { PubMembership } from "@/lib/supabase/publicSnapshotTypes";
import type { TeamLeader } from "@/lib/league/teamStats";

export function groupRoster(mems: PubMembership[]) {
  const out: Record<
    "captain" | "starter" | "substitute" | "coach",
    PubMembership[]
  > = {
    captain: [],
    starter: [],
    substitute: [],
    coach: [],
  };
  for (const m of mems) {
    if (m.is_captain) out.captain.push(m);
    else {
      const r = (m.membership_role ?? "").toLowerCase();
      if (r === "starter") out.starter.push(m);
      else if (r === "substitute") out.substitute.push(m);
      else if (r === "coach") out.coach.push(m);
      else out.starter.push(m);
    }
  }
  return out;
}

export function SummaryItem({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-md border border-border/60 bg-card-2 px-2.5 py-1.5">
      <dt className="text-[10px] uppercase tracking-wide text-muted">
        {label}
      </dt>
      <dd className="text-display text-base font-bold tnum text-foreground">
        {value}
      </dd>
    </div>
  );
}

export function LeaderRow({
  label,
  icon: Icon,
  leaders,
  pick,
}: {
  label: string;
  icon: React.ElementType;
  leaders: TeamLeader[];
  pick: (l: TeamLeader) => string;
}) {
  const top = [...leaders].sort((a, b) => {
    const av = Number(pick(a).replace(/[^0-9.-]/g, ""));
    const bv = Number(pick(b).replace(/[^0-9.-]/g, ""));
    return bv - av;
  })[0];
  return (
    <li className="flex items-center justify-between rounded-md px-1 py-0.5">
      <span className="inline-flex items-center gap-1.5 text-muted">
        <Icon className="h-3.5 w-3.5" /> {label}
      </span>
      {top && (
        <span className="font-semibold text-foreground">{pick(top)}</span>
      )}
    </li>
  );
}

export function fmtSigned(n: number): string {
  if (n > 0) return `+${n}`;
  return String(n);
}
