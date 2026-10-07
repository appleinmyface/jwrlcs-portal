import { LEAGUE_CONFIG } from "@/lib/leagueConfig";
import PageHeader from "@/components/common/PageHeader";
import {
  Info,
  CalendarDays,
  Users,
  Layers,
  Clock,
  Flag,
  Swords,
  Trophy,
  CheckCircle2,
  Circle,
  Loader2,
} from "lucide-react";

interface Stage {
  label: string;
  status: "active" | "in-progress" | "upcoming";
}

const STAGES: Stage[] = [
  { label: "Player Signups", status: "active" },
  { label: "Team Formation", status: "in-progress" },
  { label: "Group Assignment", status: "upcoming" },
  { label: "Group Stage", status: "upcoming" },
  { label: "Playoffs", status: "upcoming" },
  { label: "Championship", status: "upcoming" },
];

function StageIcon({ status }: { status: Stage["status"] }) {
  if (status === "active")
    return <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />;
  if (status === "in-progress")
    return <Loader2 className="h-4 w-4 text-primary" aria-hidden="true" />;
  return <Circle className="h-4 w-4 text-muted" aria-hidden="true" />;
}

function statusLabel(s: Stage["status"]): string {
  if (s === "active") return "Active";
  if (s === "in-progress") return "In Progress";
  return "Upcoming";
}

function statusColor(s: Stage["status"]): string {
  if (s === "active") return "text-success";
  if (s === "in-progress") return "text-primary";
  return "text-muted";
}

function FactRow({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between border-b border-border/50 py-2.5 last:border-0">
      <span className="flex items-center gap-2 text-sm text-muted">
        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
        {label}
      </span>
      <span className="text-sm font-semibold text-foreground">{value}</span>
    </div>
  );
}

export default function LeagueInfo() {
  return (
    <div>
      <PageHeader
        title="JWRLCS Season 8"
        description={`${LEAGUE_CONFIG.leagueName} · Official Season 8 Information`}
      />

      <div className="space-y-6">
        {/* Season overview */}
        <section className="card-edge rounded-xl border border-border bg-card-grad p-5 lg:p-6">
          <div className="mb-4 flex items-center gap-2">
            <Info className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="section-label">Season Overview</h2>
          </div>
          <div className="rounded-lg border border-border bg-card-2 px-4 py-2">
            <FactRow
              icon={CalendarDays}
              label="Draft day"
              value={LEAGUE_CONFIG.draftDate}
            />
            <FactRow
              icon={CalendarDays}
              label="Season begins"
              value={LEAGUE_CONFIG.seasonStartDate}
            />
            <FactRow
              icon={Users}
              label="Total teams"
              value={String(LEAGUE_CONFIG.totalTeams)}
            />
            <FactRow
              icon={Layers}
              label="Group structure"
              value={`Two groups of ${LEAGUE_CONFIG.totalTeams / LEAGUE_CONFIG.groupCount}`}
            />
            <FactRow
              icon={Clock}
              label="Round window"
              value="Two weeks per scheduled round"
            />
            <FactRow icon={Flag} label="Week 1 status" value="Not started" />
            <FactRow icon={Users} label="Team formation" value="In progress" />
            <FactRow
              icon={Layers}
              label="Group assignments"
              value="Not announced"
            />
            <FactRow
              icon={CalendarDays}
              label="Schedule"
              value="Not released"
            />
            <FactRow
              icon={Swords}
              label="Playoff qualification rules"
              value="To be announced"
            />
          </div>
        </section>

        {/* Season stage indicator */}
        <section className="card-edge rounded-xl border border-border bg-card-grad p-5 lg:p-6">
          <div className="mb-4 flex items-center gap-2">
            <Trophy className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="section-label">Season Stages</h2>
          </div>
          <ol className="space-y-1">
            {STAGES.map((stage, i) => (
              <li
                key={stage.label}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border bg-card-2 px-4 py-3"
              >
                <span className="text-display text-sm font-bold tnum text-muted">
                  {i + 1}
                </span>
                <StageIcon status={stage.status} />
                <span className="flex-1 text-sm font-medium text-foreground">
                  {stage.label}
                </span>
                <span
                  className={`text-xs font-semibold uppercase tracking-wide ${statusColor(stage.status)}`}
                >
                  {statusLabel(stage.status)}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-muted">
            Dates apply only to the October 18 season start. All other stage
            dates are to be announced.
          </p>
        </section>

        {/* Unsupplied rules */}
        <section className="card-edge rounded-xl border border-border bg-card-grad p-5 lg:p-6">
          <div className="mb-4 flex items-center gap-2">
            <Info className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="section-label">Rules &amp; Format</h2>
          </div>
          <div className="rounded-lg border border-border bg-card-2 px-4 py-2">
            <FactRow
              icon={Swords}
              label="Series format"
              value="To be announced"
            />
            <FactRow
              icon={Layers}
              label="Group-stage rounds"
              value="To be announced"
            />
            <FactRow
              icon={Swords}
              label="Playoff qualification count"
              value="To be announced"
            />
            <FactRow
              icon={Trophy}
              label="Tiebreakers"
              value="To be announced"
            />
            <FactRow icon={Users} label="MMR cap" value="To be announced" />
            <FactRow icon={Users} label="Roster size" value="To be announced" />
            <FactRow icon={Users} label="Trade rules" value="To be announced" />
            <FactRow
              icon={Users}
              label="Substitute rules"
              value="To be announced"
            />
            <FactRow
              icon={Flag}
              label="Match-reporting rules"
              value="To be announced"
            />
            <FactRow
              icon={Trophy}
              label="Championship date"
              value="To be announced"
            />
          </div>
        </section>
      </div>
    </div>
  );
}
