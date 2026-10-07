/**
 * Trade builder subcomponents — extracted to keep the dialog module focused.
 *
 * TradeSide: team selector + searchable eligible-player picker + selected
 * asset cards with destination role. ProjectionCard: projected roster counts
 * + captain replacement. ReviewStep: final review + acknowledgment.
 */
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SearchablePlayerSelect,
  type PlayerOption,
} from "@/components/admin/SearchablePlayerSelect";
import TeamLogo from "@/components/common/TeamLogo";
import { Loader2, X, Star, AlertTriangle, ShieldCheck } from "lucide-react";
import type { SeasonTeam } from "@/lib/supabase/rosters";
import type { TradeEligiblePlayer } from "@/lib/supabase/tradeData";
import type { TradeAsset } from "@/lib/supabase/trade";
import type { ProjectedRoster } from "@/lib/league/tradeProjection";

export const MAX_PER_SIDE = 5;

export interface SelectedAsset {
  player: TradeEligiblePlayer;
  destinationRole: "starter" | "substitute";
}

export function toAsset(a: SelectedAsset): TradeAsset {
  return {
    player_id: a.player.player_id,
    membership_id: a.player.membership_id,
    destination_role: a.destinationRole,
  };
}

export function TradeSide({
  label,
  team,
  players,
  assets,
  selectedIds,
  loading,
  onAdd,
  onRemove,
  onRoleChange,
  onTeamChange,
  seasonTeams,
  currentTeamId,
  otherTeamId,
}: {
  label: string;
  team?: SeasonTeam;
  players: TradeEligiblePlayer[];
  assets: SelectedAsset[];
  selectedIds: Set<string>;
  loading: boolean;
  onAdd: (p: TradeEligiblePlayer) => void;
  onRemove: (id: string) => void;
  onRoleChange: (id: string, role: "starter" | "substitute") => void;
  onTeamChange: (id: string) => void;
  seasonTeams: SeasonTeam[];
  currentTeamId: string;
  otherTeamId: string;
}) {
  const options: PlayerOption[] = players
    .filter((p) => !selectedIds.has(p.player_id))
    .map((p) => ({
      id: p.player_id,
      label: p.display_name,
      secondary: `${p.membership_role}${p.is_captain ? " · captain" : ""}`,
      badge: p.is_captain ? "captain" : undefined,
    }));

  return (
    <div className="rounded-lg border border-border bg-card-2 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-display text-sm font-bold">{label}</h3>
        <span className="text-xs tnum text-muted">
          {assets.length}/{MAX_PER_SIDE} selected
        </span>
      </div>

      <Select value={currentTeamId} onValueChange={onTeamChange}>
        <SelectTrigger className="mb-3 h-9">
          <SelectValue placeholder="Select team" />
        </SelectTrigger>
        <SelectContent>
          {seasonTeams
            .filter((t) => t.id !== otherTeamId)
            .map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.team.name}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>

      {team && (
        <div className="mb-3 flex items-center gap-2">
          <TeamLogo
            name={team.team.name}
            abbreviation={team.team.abbreviation}
            logoUrl={team.team.logo_url ?? undefined}
            color={team.team.primary_color ?? "#365B9C"}
            size="sm"
            className="h-5 w-5"
          />
          <span className="text-sm font-semibold text-foreground">
            {team.team.name}
          </span>
        </div>
      )}

      {currentTeamId && (
        <SearchablePlayerSelect
          options={options}
          value=""
          onChange={(id) => {
            const p = players.find((pp) => pp.player_id === id);
            if (p) onAdd(p);
          }}
          labelId={`trade-add-${label}`}
          label="Add player"
          disabled={loading}
          placeholder={
            assets.length >= MAX_PER_SIDE
              ? "Maximum reached"
              : "Search eligible players…"
          }
        />
      )}

      <ul className="mt-3 space-y-2">
        {assets.map((a) => (
          <li
            key={a.player.player_id}
            className="rounded-md border border-border bg-card-grad p-2.5"
          >
            <div className="flex items-center gap-2">
              {a.player.is_captain && (
                <Star className="h-3.5 w-3.5 text-gold" />
              )}
              <span className="flex-1 truncate text-sm font-semibold text-foreground">
                {a.player.display_name}
              </span>
              {a.player.official_jwrl_rating != null && (
                <span className="text-xs tnum text-primary">
                  {a.player.official_jwrl_rating}
                </span>
              )}
              <button
                type="button"
                onClick={() => onRemove(a.player.player_id)}
                aria-label={`Remove ${a.player.display_name}`}
                className="touch-target rounded p-1 text-muted hover:text-destructive"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-wide text-muted">
                Dest. role
              </span>
              <Select
                value={a.destinationRole}
                onValueChange={(r) =>
                  onRoleChange(
                    a.player.player_id,
                    r as "starter" | "substitute",
                  )
                }
              >
                <SelectTrigger className="h-8 flex-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="starter">Starter</SelectItem>
                  <SelectItem value="substitute">Substitute</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProjectionCard({
  name,
  proj,
  captainOptions,
  captainValue,
  onCaptainChange,
}: {
  name: string;
  proj: ProjectedRoster;
  captainOptions: PlayerOption[];
  captainValue: string;
  onCaptainChange: (id: string) => void;
}) {
  return (
    <div className="rounded-lg border border-border bg-card-2 p-3">
      <h4 className="mb-2 text-display text-sm font-bold">{name} projection</h4>
      <dl className="grid grid-cols-2 gap-1.5 text-xs">
        <div>
          <dt className="text-muted">Starters</dt>
          <dd className="tnum font-semibold text-foreground">
            {proj.currentStarters} → {proj.startersAfter} / {proj.maxStarters}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Substitutes</dt>
          <dd className="tnum font-semibold text-foreground">
            {proj.currentSubs} → {proj.subsAfter} / {proj.maxSubs}
          </dd>
        </div>
      </dl>
      {proj.violatesLimit && (
        <p className="mt-2 flex items-center gap-1 text-xs text-destructive">
          <AlertTriangle className="h-3 w-3" /> {proj.violationMessage}
        </p>
      )}
      {proj.captainNeedsReplacement && (
        <div className="mt-2 space-y-1.5">
          <p className="flex items-center gap-1 text-xs text-warning">
            <Star className="h-3 w-3" /> Captain traded — select a replacement
            starter.
          </p>
          <SearchablePlayerSelect
            options={captainOptions}
            value={captainValue}
            onChange={onCaptainChange}
            labelId={`captain-${name}`}
            label="New captain"
            placeholder="Select retained or incoming starter"
          />
        </div>
      )}
    </div>
  );
}

export function ReviewStep({
  teamA,
  teamB,
  aAssets,
  bAssets,
  aProj,
  bProj,
  effectiveAt,
  summary,
  acknowledged,
  onAcknowledge,
  onCancel,
  onExecute,
  submitting,
}: {
  teamA?: SeasonTeam;
  teamB?: SeasonTeam;
  aAssets: SelectedAsset[];
  bAssets: SelectedAsset[];
  aProj: ProjectedRoster | null;
  bProj: ProjectedRoster | null;
  effectiveAt: string;
  summary: string;
  acknowledged: boolean;
  onAcknowledge: (v: boolean) => void;
  onCancel: () => void;
  onExecute: () => void;
  submitting: boolean;
}) {
  return (
    <div className="space-y-4 rounded-lg border border-border bg-card-2 p-4">
      <h3 className="text-display text-base font-bold">Trade Review</h3>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ReviewSide
          name={teamA?.team.name ?? "Team A"}
          outgoing={aAssets.map((a) => a.player.display_name)}
          incoming={bAssets.map((a) => a.player.display_name)}
          proj={aProj}
        />
        <ReviewSide
          name={teamB?.team.name ?? "Team B"}
          outgoing={bAssets.map((a) => a.player.display_name)}
          incoming={aAssets.map((a) => a.player.display_name)}
          proj={bProj}
        />
      </div>
      <div className="text-sm text-secondary">
        <p>
          <span className="text-muted">Effective:</span>{" "}
          {new Date(effectiveAt).toLocaleString()}
        </p>
        <p className="mt-1">
          <span className="text-muted">Summary:</span> {summary}
        </p>
        <p className="mt-2 text-xs text-muted">
          This changes roster history immediately for both teams.
        </p>
      </div>
      <label className="flex items-start gap-2 text-sm text-secondary">
        <input
          type="checkbox"
          checked={acknowledged}
          onChange={(e) => onAcknowledge(e.target.checked)}
          className="mt-0.5 h-4 w-4"
        />
        I reviewed both sides and understand this trade will immediately update
        both rosters.
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={submitting}>
          Back
        </Button>
        <Button onClick={onExecute} disabled={!acknowledged || submitting}>
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Executing Trade…
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4" /> Execute Trade
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

function ReviewSide({
  name,
  outgoing,
  incoming,
  proj,
}: {
  name: string;
  outgoing: string[];
  incoming: string[];
  proj: ProjectedRoster | null;
}) {
  return (
    <div className="rounded-md border border-border bg-card-grad p-3">
      <h4 className="text-display text-sm font-bold">{name}</h4>
      <p className="mt-1 text-xs text-muted">Outgoing</p>
      <p className="text-sm text-foreground">
        {outgoing.length ? outgoing.join(", ") : "—"}
      </p>
      <p className="mt-1 text-xs text-muted">Incoming</p>
      <p className="text-sm text-foreground">
        {incoming.length ? incoming.join(", ") : "—"}
      </p>
      {proj && (
        <p className="mt-1 text-xs text-muted">
          Starters {proj.startersAfter}/{proj.maxStarters} · Subs{" "}
          {proj.subsAfter}/{proj.maxSubs}
        </p>
      )}
    </div>
  );
}
