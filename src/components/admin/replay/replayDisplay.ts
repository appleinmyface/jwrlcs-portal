/**
 * Display-formatting helpers for the replay review workspace.
 *
 * Friendly map names, human-readable replay dates, and shooting percentage.
 * Extracted from reviewHelpers to keep each module focused and readable.
 */

const MAP_NAMES: Record<string, string> = {
  stadium_p: "Champions Field",
  stadium_d: "Champions Field (Day)",
  stadium: "Champions Field",
  eurostadium_p: "Mannfield",
  eurostadium_d: "Mannfield (Day)",
  eurostadium: "Mannfield",
  cs_p: "Champions Field",
  cs_h: "Champions Field",
  neostadium: "Neon Fields",
  park_p: "Beckwith Park",
  park_rainy: "Beckwith Park (Rainy)",
  trainstation: "Wasteland",
  trainstation_d: "Wasteland (Day)",
  utpark: "Utopia Coliseum",
  starbase: "Starbase Arc",
  throwback: "Throwback Stadium",
  haunted: "Haunted Hallows",
  chelsea: "Champions Field",
  arc: "Starbase Arc Aftermath",
};

/** Friendly map name when known; falls back to the raw code. */
export function friendlyMapName(code: string | null): string {
  if (!code) return "Unknown map";
  return MAP_NAMES[code.toLowerCase()] ?? code;
}

/** Human-readable replay date; falls back to "—" when absent. */
export function formatReplayDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Shooting percentage; 0% when no shots. Goals may exceed shots (valid). */
export function shootingPct(goals: number, shots: number): string {
  if (!shots || shots <= 0) return "0%";
  return `${((goals / shots) * 100).toFixed(1)}%`;
}
