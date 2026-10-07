/**
 * PlayerAvatarOrTeamLogo — standardized player identity avatar.
 *
 * 1. If the player has a current published team with a usable logo, display
 *    the team logo.
 * 2. If the player is a free agent (no team), display the player's initials.
 * 3. If the team logo URL is empty, invalid, or fails to load, fall back to
 *    initials. Never renders a broken-image icon.
 *
 * Resets the logo-failure flag when the team or logo URL changes so one
 * failed image does not permanently affect another player.
 */
import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";

export interface PlayerAvatarOrTeamLogoProps {
  /** Player display name — used for initials fallback and alt text. */
  playerName: string;
  /** Team logo URL when rostered; null/undefined for free agents. */
  teamLogoUrl?: string | null;
  /** Team name for alt text when a logo is shown. */
  teamName?: string | null;
  /** Pixel size of the square avatar. */
  size?: number;
  className?: string;
}

export function PlayerAvatarOrTeamLogo({
  playerName,
  teamLogoUrl,
  teamName,
  size = 80,
  className,
}: PlayerAvatarOrTeamLogoProps) {
  const [logoFailed, setLogoFailed] = useState(false);

  // Reset the failure flag whenever the logo URL or player changes.
  useEffect(() => {
    setLogoFailed(false);
  }, [teamLogoUrl, playerName]);

  const showTeamLogo = Boolean(teamLogoUrl) && !logoFailed;
  const initials = playerName.slice(0, 2).toUpperCase();
  const dim = { width: size, height: size };

  if (showTeamLogo) {
    return (
      <img
        key={teamLogoUrl ?? undefined}
        src={teamLogoUrl ?? undefined}
        alt={teamName ? `${teamName} logo` : `${playerName} team logo`}
        onError={() => setLogoFailed(true)}
        style={dim}
        className={cn(
          "shrink-0 rounded-full border border-border bg-muted/20 object-contain p-1.5",
          className,
        )}
      />
    );
  }

  return (
    <div
      style={dim}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full border border-border bg-muted/20 font-display text-xl font-bold uppercase text-foreground",
        className,
      )}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

export default PlayerAvatarOrTeamLogo;
