import { cn } from "@/lib/utils";
import { useState } from "react";

interface TeamLogoProps {
  name: string;
  abbreviation: string;
  logoUrl?: string;
  color?: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZES = {
  sm: "h-7 w-7 text-[10px]",
  md: "h-10 w-10 text-xs",
  lg: "h-14 w-14 text-sm",
  xl: "h-20 w-20 text-base",
};

/**
 * Team logo with styled initials fallback when logo is missing or fails.
 * Stable dimensions prevent layout shift. Resets on URL change so one failed
 * image does not permanently affect another team.
 */
export default function TeamLogo({
  name,
  abbreviation,
  logoUrl,
  color = "#365B9C",
  size = "md",
  className,
}: TeamLogoProps) {
  const [errored, setErrored] = useState(false);
  const showImage = logoUrl && !errored;
  const initials = (abbreviation || name).slice(0, 3).toUpperCase();

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border",
        SIZES[size],
        className,
      )}
      style={
        !showImage
          ? { backgroundColor: `${color}26`, color }
          : { backgroundColor: "#0B111C" }
      }
    >
      {showImage ? (
        <img
          key={logoUrl}
          src={logoUrl}
          alt={`${name} logo`}
          className="h-full w-full object-contain p-0.5"
          loading="lazy"
          onError={() => setErrored(true)}
        />
      ) : (
        <span className="font-display font-bold tracking-tight">
          {initials}
        </span>
      )}
    </span>
  );
}
