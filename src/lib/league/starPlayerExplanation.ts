/**
 * Star Player explanation generator — focused module.
 *
 * Produces complete, concise, data-backed sentences from the selected Star
 * Player's actual metrics. Natural metric names (not internal keys or raw
 * display labels inserted into fragments), the games sampled, clean omission
 * of unavailable metrics, and a "leads the team" claim only when the roster
 * comparison supports it (shared leads are disclosed as ties).
 *
 * Pure presentation over the normalized Star Player result — no network
 * requests.
 */
import type { SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type { StarPlayerResult, StarPlayerScored } from "./starPlayer";

/**
 * Natural strength phrase for a Star Player weighted component, keyed by the
 * display label the scoring step produces. Used for the no-lead fallback so the
 * sentence uses natural terms rather than internal keys or raw labels.
 */
function naturalStrength(label: string | undefined): string {
  switch (label) {
    case "Goals / Game":
      return "strong goal scoring";
    case "Assists / Game":
      return "strong playmaking";
    case "Saves / Game":
      return "strong defensive saves";
    case "Score / Game":
      return "strong per-game score production";
    case "Shooting %":
      return "strong shooting efficiency";
    case "Goal Participation":
      return "strong goal involvement";
    default:
      return "a balanced contribution";
  }
}

/**
 * Classify a metric as a strict lead, a shared (tied) lead, or neither, against
 * the other ranked candidates. Unavailable (null) values on other candidates
 * are excluded; the player "leads" only when at least one other candidate has a
 * measured value and this player's value is greater than or equal to all of
 * them. A tie is disclosed only when another candidate shares the exact value.
 */
function classifyLead(
  value: number,
  otherValues: (number | null)[],
): "strict" | "tied" | "none" {
  const present = otherValues.filter(
    (v): v is number => v != null && Number.isFinite(v),
  );
  if (present.length === 0) return "none";
  if (!present.every((v) => v <= value + 1e-9)) return "none";
  return present.some((v) => Math.abs(v - value) <= 1e-9) ? "tied" : "strict";
}

/**
 * Generate a complete, concise, data-backed explanation from the selected
 * player's actual metrics. Uses natural metric names, includes the games
 * sampled, omits unavailable metrics, and claims a "lead" only when the roster
 * comparison supports it (shared leads are disclosed as ties, not claimed as
 * solo leads). Score is reported in the contribution clause rather than as a
 * lead to avoid redundancy.
 */
export function starPlayerExplanation(
  result: StarPlayerResult,
  indexes: SnapshotIndexes,
): string {
  if (!result.player) return "";
  const p = result.player;
  const m = p.metrics;
  const name =
    indexes.playersById.get(p.playerId)?.display_name ?? "This player";
  const games = m.games;
  const others: StarPlayerScored[] = result.ranked.filter(
    (r) => r.playerId !== p.playerId,
  );

  const fmt1 = (v: number) => v.toFixed(1);

  // Per-metric lead detection, ordered by weight (heaviest first) so the most
  // impactful lead is named first. Unavailable (null) metrics are omitted.
  const specs: {
    label: string;
    value: number | null;
    pick: (r: StarPlayerScored) => number | null;
  }[] = [
    {
      label: "goal participation",
      value: m.rawGoalParticipation,
      pick: (r) => r.metrics.rawGoalParticipation,
    },
    {
      label: "goals",
      value: m.rawGoalsPerGame,
      pick: (r) => r.metrics.rawGoalsPerGame,
    },
    {
      label: "assists",
      value: m.rawAssistsPerGame,
      pick: (r) => r.metrics.rawAssistsPerGame,
    },
    {
      label: "saves",
      value: m.rawSavesPerGame,
      pick: (r) => r.metrics.rawSavesPerGame,
    },
    {
      label: "shooting percentage",
      value: m.rawShootingPct,
      pick: (r) => r.metrics.rawShootingPct,
    },
  ];

  const leads: string[] = [];
  for (const s of specs) {
    if (s.value == null || !Number.isFinite(s.value)) continue;
    const kind = classifyLead(
      s.value,
      others.map((r) => s.pick(r)),
    );
    if (kind === "strict") {
      leads.push(`leads the team in ${s.label} (${fmt1(s.value)})`);
    } else if (kind === "tied") {
      leads.push(`ties for the team lead in ${s.label} (${fmt1(s.value)})`);
    }
  }

  const strength = naturalStrength(p.topComponents[0]?.label);
  const leadPhrase =
    leads.length > 0 ? leads.slice(0, 2).join(", ") : `provides ${strength}`;
  const contribution = `contributing ${fmt1(m.rawScorePerGame)} score per game across ${games} game${games === 1 ? "" : "s"}`;

  return `${name} ${leadPhrase}, ${contribution}.`;
}
