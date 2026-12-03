import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import {
  loadDashboardCounts,
  type DashboardCounts,
} from "@/lib/supabase/dashboard";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";

import {
  Trophy,
  Users,
  UserCheck,
  CalendarClock,
  CheckCircle2,
  History,
  Medal,
  FileUp,
  Plus,
  ListPlus,
  ArrowRight,
  ClipboardList,
} from "lucide-react";

const EMPTY: DashboardCounts = {
  activeSeason: null,
  totalTeams: 0,
  activeTeams: 0,
  totalPlayers: 0,
  activeRosterMemberships: 0,
  scheduledMatches: 0,
  completedMatches: 0,
  recentAudit: [],
  error: null,
};

export default function AdminDashboard() {
  const [counts, setCounts] = useState<DashboardCounts>(EMPTY);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const c = await loadDashboardCounts();
    setCounts(c);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const stats = [
    {
      icon: Users,
      label: "Total Teams",
      value: String(counts.totalTeams),
    },
    {
      icon: UserCheck,
      label: "Active Teams",
      value: String(counts.activeTeams),
    },
    {
      icon: Users,
      label: "Registered Players",
      value: String(counts.totalPlayers),
    },
    {
      icon: ClipboardList,
      label: "Active Roster Members",
      value: String(counts.activeRosterMemberships),
    },
    {
      icon: CalendarClock,
      label: "Scheduled Matches",
      value: String(counts.scheduledMatches),
    },
    {
      icon: CheckCircle2,
      label: "Completed Matches",
      value: String(counts.completedMatches),
    },
  ];

  const shortcuts = [
    {
      to: "/admin/seasons",
      label: "Manage Seasons",
      icon: Trophy,
      desc: "Season settings and publication",
    },
    {
      to: "/admin/teams",
      label: "Manage Teams",
      icon: Users,
      desc: "Create, edit, and publish teams",
    },
    {
      to: "/admin/players",
      label: "Manage Players",
      icon: UserCheck,
      desc: "Players, game accounts, and verification",
    },
    {
      to: "/admin/rosters",
      label: "Manage Rosters",
      icon: ClipboardList,
      desc: "Season teams, rosters, and captains",
    },
  ];

  return (
    <AdminLayout
      title="Dashboard"

      onRefresh={refresh}
    >
      <div className="space-y-6">
        {counts.error && (
          <div className="rounded-lg border border-warning/30 bg-warning/5 px-4 py-3 text-sm text-warning">
            Some database reads failed: {counts.error}. Counts shown are
            partial.
          </div>
        )}

        <section className="admin-season-banner" aria-label="Active Season">
          <div><p className="text-sm font-medium text-primary">Active season</p>
            <h2 className="text-display text-3xl font-bold">{loading ? "Loading…" : counts.activeSeason ?? "No active season configured"}</h2>
          </div>
          <Link to="/admin/playoffs" className="admin-bracket-link">Manage playoffs <ArrowRight size={16} /></Link>
        </section>
        {/* Stat grid */}
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
          {stats.map((s) => {
            const Icon = s.icon;
            return (
              <Card
                key={s.label}
                className="border-border bg-card-grad card-edge"
              >
                <CardContent className="flex h-full flex-col items-start gap-2 p-3 sm:p-4">
                  <div className="mb-1 flex items-center justify-center">
                    <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                      {s.label}
                    </p>
                    <p className="truncate text-display text-lg font-bold text-foreground">
                      {loading ? "—" : s.value}
                    </p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <section aria-label="Match day" className="space-y-3">
          <h2 className="text-display text-xl font-bold">Match day</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <DashboardShortcut to="/admin/schedule" icon={CalendarClock} label="Schedule matches" desc="Set or update match times" />
            <DashboardShortcut to="/admin/replay-import" icon={FileUp} label="Import replays" desc="Review and record games" />
            <DashboardShortcut to="/admin/results" icon={Trophy} label="Enter match result" desc="Record scores and finalize a series" />
            <DashboardShortcut to="/admin/playoffs?panel=awards" icon={Medal} label="Season awards" desc="Choose award recipients" />
          </div>
        </section>
        {/* Shortcuts */}
        <Card className="border-border bg-card-grad card-edge">
          <CardHeader>
            <CardTitle className="text-lg">League management</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {shortcuts.map((sc) => {
                const Icon = sc.icon;
                return (
                  <Link
                    key={sc.to}
                    to={sc.to}
                    className="group flex items-center gap-3 rounded-lg border border-border bg-card-2 p-4 transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground">
                        {sc.label}
                      </p>
                      <p className="text-xs text-muted">{sc.desc}</p>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <DashboardShortcut
                to="/admin/statistics"
                icon={ListPlus}
                label="Game Statistics"
                desc="Per-player stats for each game"
              />
              <DashboardShortcut
                to="/admin/account"
                icon={UserCheck}
                label="Account & Security"
                desc="Password and administrator invitations"
              />
              <DashboardShortcut
                to="/admin/audit"
                icon={History}
                label="Audit Log"
                desc="Read-only administrator activity"
              />
            </div>
          </CardContent>
        </Card>

        {/* Recent audit activity */}
        <Card className="border-border bg-card-grad card-edge">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-primary" /> Recent Activity
            </CardTitle>
            <CardDescription>
              Latest administrator actions recorded by database triggers.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {counts.recentAudit.length === 0 ? (
              <p className="text-sm text-muted">
                No recent administrator activity.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {counts.recentAudit.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium capitalize text-foreground">
                        {a.action}{" "}
                        <span className="text-muted">
                          {a.entity_type ? `· ${a.entity_type}` : ""}
                        </span>
                      </p>
                      <p className="text-xs text-muted">
                        {new Date(a.created_at).toLocaleString()}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}

function DashboardShortcut({
  to,
  icon: Icon,
  label,
  desc,
}: {
  to: string;
  icon: typeof Plus;
  label: string;
  desc: string;
}) {
  return (
    <Link
      to={to}
      className="group flex items-center gap-3 rounded-lg border border-border bg-card-2 p-4 transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">{label}</p>
        <p className="text-xs text-muted">{desc}</p>
      </div>
      <ArrowRight
        className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5"
        aria-hidden="true"
      />
    </Link>
  );
}
