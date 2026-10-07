import { ExternalLink, Gamepad2, Hash, User, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { PlayerWithCaptain } from "@/lib/types";
import { initials, CaptainBadge } from "./playerUtils";

/* ── filter field wrapper ── */

export function FilterField({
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

/* ── player row (desktop table) ── */

export function PlayerRow({
  player,
  onClick,
  compareSelected,
  onToggleCompare,
}: {
  player: PlayerWithCaptain;
  onClick: () => void;
  compareSelected: boolean;
  onToggleCompare: () => void;
}) {
  return (
    <tr
      className="cursor-pointer border-b border-border/60 transition-colors hover:bg-muted/20"
      onClick={onClick}
    >
      <td className="px-3 py-3 text-center">
        <input
          type="checkbox"
          checked={compareSelected}
          onChange={onToggleCompare}
          onClick={(e) => e.stopPropagation()}
          className="h-4 w-4 cursor-pointer rounded border-border accent-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Select ${player.first_name} for comparison`}
        />
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <span
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-muted/30 text-[10px] font-bold font-display text-secondary"
            aria-hidden="true"
          >
            {initials(player.first_name)}
          </span>
          <span className="font-medium text-foreground">
            {player.first_name}
          </span>
        </div>
      </td>
      <td className="px-3 py-3 text-muted">{player.discord_tag || "—"}</td>
      <td className="px-3 py-3 text-foreground">{player.gamer_tag || "—"}</td>
      <td className="px-3 py-3 text-muted">{player.platform || "—"}</td>
      <td className="px-3 py-3 text-center tnum font-semibold font-display text-foreground">
        {player.mmr ?? "—"}
      </td>
      <td className="px-3 py-3">
        {player.isCaptain ? (
          <CaptainBadge teamName={player.captainTeamName} />
        ) : (
          <span className="text-muted">—</span>
        )}
      </td>
      <td className="px-3 py-3 text-center">
        <Button
          variant="ghost"
          size="sm"
          className="h-8 text-xs text-primary hover:text-primary"
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
        >
          View Profile
        </Button>
      </td>
    </tr>
  );
}

/* ── player card (mobile) ── */

export function PlayerCard({
  player,
  onClick,
  compareSelected,
  onToggleCompare,
}: {
  player: PlayerWithCaptain;
  onClick: () => void;
  compareSelected: boolean;
  onToggleCompare: () => void;
}) {
  return (
    <div className="relative rounded-lg border border-border bg-card-grad card-edge p-4">
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`View profile for ${player.first_name}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted/30 text-xs font-bold font-display text-secondary"
              aria-hidden="true"
            >
              {initials(player.first_name)}
            </span>
            <div>
              <p className="font-semibold text-foreground">
                {player.first_name}
              </p>
              <p className="text-xs text-muted">
                {player.discord_tag || player.gamer_tag || "—"}
              </p>
            </div>
          </div>
          <span className="text-lg font-bold tnum font-display text-foreground">
            {player.mmr ?? "—"}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>{player.gamer_tag || "—"}</span>
          <span className="text-border">·</span>
          <span>{player.platform || "—"}</span>
        </div>
        {player.isCaptain && (
          <div className="mt-2">
            <CaptainBadge teamName={player.captainTeamName} />
          </div>
        )}
        <div className="mt-3">
          <span className="text-xs font-medium text-primary">
            View Profile →
          </span>
        </div>
      </button>
      <button
        type="button"
        onClick={onToggleCompare}
        className={cn(
          "absolute right-2 top-2 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          compareSelected
            ? "border-primary/40 bg-primary/15 text-primary"
            : "border-border bg-card-2 text-muted hover:text-foreground",
        )}
        aria-label={
          compareSelected
            ? `Remove ${player.first_name} from comparison`
            : `Add ${player.first_name} to comparison`
        }
      >
        <CheckCircle2 className="h-3 w-3" />
        {compareSelected ? "Selected" : "Compare"}
      </button>
    </div>
  );
}

/* ── profile dialog ── */

export function PlayerProfileDialog({
  player,
  onClose,
}: {
  player: PlayerWithCaptain | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!player} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md border-border bg-card max-h-[90vh] overflow-y-auto">
        {player && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-3">
                <span
                  className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/30 text-base font-bold font-display text-secondary"
                  aria-hidden="true"
                >
                  {initials(player.first_name)}
                </span>
                <span className="text-display">{player.first_name}</span>
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-3">
              {player.isCaptain && (
                <div className="rounded-md border border-gold/30 bg-gold/10 px-4 py-2.5">
                  <CaptainBadge teamName={player.captainTeamName} />
                </div>
              )}
              <ProfileField
                icon={Hash}
                label="Discord Tag"
                value={player.discord_tag}
              />
              <ProfileField
                icon={Gamepad2}
                label="Rocket League Gamer Tag"
                value={player.gamer_tag}
              />
              <ProfileField
                icon={User}
                label="Platform"
                value={player.platform || "—"}
              />

              <div className="rounded-md border border-border bg-card-2 px-4 py-3">
                <p className="text-[10px] uppercase tracking-wide text-muted">
                  JWRLCS MMR
                </p>
                <p className="text-display text-xl font-bold tnum text-foreground">
                  {player.mmr ?? "—"}
                </p>
              </div>

              <ProfileField
                icon={User}
                label="Availability"
                value={player.availability || "Availability not provided."}
              />

              {player.tracker_url && (
                <a
                  href={player.tracker_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-primary/30 bg-primary/15 px-4 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/20"
                >
                  <ExternalLink className="h-4 w-4" />
                  Open RL Tracker
                </a>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ProfileField({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-md border border-border bg-card-2 px-4 py-3">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted">
        <Icon className="h-3 w-3" aria-hidden="true" />
        {label}
      </div>
      <p className="mt-0.5 text-sm text-foreground">{value}</p>
    </div>
  );
}
