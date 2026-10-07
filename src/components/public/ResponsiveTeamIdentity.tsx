/**
 * ResponsiveTeamIdentity — team logo + name that adapts to available width.
 *
 * Uses the deterministic 24-character display rule (not CSS media queries) so
 * that long franchise names always render their stored abbreviation at every
 * breakpoint — including wide desktop. This prevents long names from forcing
 * horizontal overflow in standings and stats tables.
 *
 * The full team name is always preserved accessibly via title + sr-only text.
 * On very small widths only the logo renders (CSS-driven), with the visible
 * name hidden but still announced to assistive technology.
 *
 * Long team names (e.g. the QA franchise name) never wrap into many lines,
 * never overlap adjacent columns, and never display a raw UUID. The stored
 * abbreviation is preferred; if absent, a one-line truncation is used.
 */
import { Link } from "react-router-dom";
import TeamLogo from "@/components/common/TeamLogo";
import {
  displayTeamName,
  safeTeamIdentity,
} from "@/lib/league/standingsDisplay";
import { cn } from "@/lib/utils";

interface Props {
  name: string;
  abbreviation?: string | null;
  logoUrl?: string;
  color?: string;
  to?: string;
  className?: string;
}

export default function ResponsiveTeamIdentity({
  name,
  abbreviation,
  logoUrl,
  color,
  to = "#",
  className,
}: Props) {
  const { name: safeName, abbreviation: safeAbbrev } = safeTeamIdentity(
    name,
    abbreviation,
  );
  // Deterministic visible name: abbreviation for names > 24 chars, else full.
  const visible = displayTeamName(safeName, safeAbbrev);
  const usingAbbrev = safeAbbrev !== null && visible === safeAbbrev;

  const content = (
    <span
      className={cn("flex min-w-0 items-center gap-2", className)}
      title={safeName}
    >
      <TeamLogo
        name={safeName}
        abbreviation={safeAbbrev ?? safeName}
        logoUrl={logoUrl}
        color={color}
        size="sm"
      />
      {/* Visible name — abbreviation for long names, full name otherwise.
          On very small widths the visible text is hidden (logo-only) via
          the rti-name class, but the sr-only full name always remains. */}
      <span className="truncate text-sm font-semibold text-foreground rti-name">
        {visible}
      </span>
      {/* Screen-reader-only full name — always available regardless of the
          visible abbreviation or logo-only state. */}
      {usingAbbrev && <span className="sr-only">{safeName}</span>}
      {/* When logo-only (no visible text), still announce the full name. */}
      <span className="sr-only rti-sr-always">{safeName}</span>
    </span>
  );

  if (to && to !== "#") {
    return (
      <Link
        to={to}
        className="rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {content}
      </Link>
    );
  }
  return content;
}
