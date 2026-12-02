/**
 * Pure transaction display helpers.
 *
 * Resolve transaction entities through stable UUIDs (never names), group
 * trades by transaction_batch_id, and format dates. No UUID is ever used as a
 * display fallback — unresolvable entities become "Unknown player"/"Unknown
 * team".
 *
 * Transaction teams reference season_teams.id (NOT global teams.id), resolved
 * through season_teams → teams. A signing has from_season_team_id = null and
 * must NOT be discarded.
 */
import { isRosterSwap } from "./rosterSwapHistory";
import type {
  PubTransaction,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  teamNameForSeasonTeam,
  teamAbbrevForSeasonTeam,
  teamColorForSeasonTeam,
  teamLogoForSeasonTeam,
  teamSlugForSeasonTeam,
  playerDisplayName,
  playerSlug,
} from "./matchAndDisplay";

export interface ResolvedTeam {
  seasonTeamId: string;
  name: string;
  abbrev: string;
  logoUrl: string | null;
  color: string | null;
  slug: string | null;
}

export interface ResolvedPlayer {
  playerId: string;
  name: string;
  slug: string | null;
}

export interface ResolvedMovement {
  player: ResolvedPlayer;
  fromTeam: ResolvedTeam | null;
  toTeam: ResolvedTeam | null;
  role: string | null;
}

export interface ReceivedGroup {
  team: ResolvedTeam;
  players: ResolvedPlayer[];
}

export interface TransactionBatchDisplay {
  batchId: string;
  rawType: string;
  typeLabel: string;
  isTrade: boolean;
  isRoleSwap: boolean;
  summary: string | null;
  formattedDate: string;
  movements: ResolvedMovement[];
  teams: ResolvedTeam[];
  receivedByTeam: ReceivedGroup[];
}

const FRIENDLY_TYPES: Record<string, string> = {
  trade: "Trade",
  signing: "Signing",
  release: "Release",
  substitution: "Substitution",
  coach_add: "Coach Added",
  coach_remove: "Coach Removed",
  rename: "Team Rename",
  other: "Other",
};

export function friendlyTransactionType(raw: string): string {
  return FRIENDLY_TYPES[(raw ?? "").toLowerCase()] ?? "Other";
}

export function isTradeType(raw: string): boolean {
  return (raw ?? "").toLowerCase() === "trade";
}

function resolveTeam(
  seasonTeamId: string | null,
  indexes: SnapshotIndexes,
): ResolvedTeam | null {
  if (!seasonTeamId) return null;
  const st = indexes.seasonTeamsById.get(seasonTeamId);
  const team = st ? indexes.teamsById.get(st.team_id) : undefined;
  // Unresolved → null so the caller shows "Unknown team" (never a UUID).
  if (!team) return null;
  return {
    seasonTeamId,
    name: team.name,
    abbrev: team.abbreviation,
    logoUrl: team.logo_url,
    color: team.primary_color,
    slug: team.slug,
  };
}

function resolvePlayer(
  playerId: string | null,
  indexes: SnapshotIndexes,
): ResolvedPlayer {
  if (!playerId) return { playerId: "", name: "Unknown player", slug: null };
  const player = indexes.playersById.get(playerId);
  if (!player) return { playerId, name: "Unknown player", slug: null };
  return {
    playerId,
    name: player.display_name,
    slug: player.slug,
  };
}

function readRole(t: PubTransaction): string | null {
  const details = t.details as Record<string, unknown> | null;
  const role = details?.destination_role;
  if (typeof role === "string" && role) return role;
  return null;
}

/** Group transactions by transaction_batch_id. */
export function groupTransactionsByBatch(
  transactions: PubTransaction[],
): PubTransaction[][] {
  const map = new Map<string, PubTransaction[]>();
  for (const t of transactions) {
    const key = t.transaction_batch_id ?? t.id;
    const list = map.get(key) ?? [];
    list.push(t);
    map.set(key, list);
  }
  // Preserve insertion order (already effective_at desc from query).
  return Array.from(map.values());
}

/** Format an ISO timestamp using the site's localized date formatter. */
export function formatTransactionDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * Resolve a batch of transaction rows into a display model. Trades are
 * grouped; signings (null from_season_team_id) render as Free Agent → Team.
 */
export function resolveTransactionBatch(
  rows: PubTransaction[],
  indexes: SnapshotIndexes,
): TransactionBatchDisplay {
  const first = rows[0];
  const rawType = first?.transaction_type ?? "other";
  const isTrade = isTradeType(rawType);
  const isRoleSwap = rows.length > 0 && rows.every(isRosterSwap);
  const typeLabel = isRoleSwap
    ? "Roster role swap"
    : friendlyTransactionType(rawType);
  const summary = first?.summary ?? null;
  const batchId = first?.transaction_batch_id ?? first?.id ?? "";
  const effectiveAt = first?.effective_at ?? null;
  const formattedDate = formatTransactionDate(effectiveAt);

  const movements: ResolvedMovement[] = rows.map((t) => ({
    player: resolvePlayer(t.player_id, indexes),
    fromTeam: resolveTeam(t.from_season_team_id, indexes),
    toTeam: resolveTeam(t.to_season_team_id, indexes),
    role: readRole(t),
  }));

  // Unique teams participating.
  const teamMap = new Map<string, ResolvedTeam>();
  for (const m of movements) {
    if (m.fromTeam && !teamMap.has(m.fromTeam.seasonTeamId))
      teamMap.set(m.fromTeam.seasonTeamId, m.fromTeam);
    if (m.toTeam && !teamMap.has(m.toTeam.seasonTeamId))
      teamMap.set(m.toTeam.seasonTeamId, m.toTeam);
  }
  const teams = Array.from(teamMap.values());

  // For trades: group received players by destination team.
  const receivedByTeam: ReceivedGroup[] = [];
  if (isTrade) {
    const byTeam = new Map<string, ResolvedPlayer[]>();
    for (const m of movements) {
      if (!m.toTeam) continue;
      const list = byTeam.get(m.toTeam.seasonTeamId) ?? [];
      list.push(m.player);
      byTeam.set(m.toTeam.seasonTeamId, list);
    }
    for (const [stId, players] of byTeam) {
      const team = teamMap.get(stId);
      if (team) receivedByTeam.push({ team, players });
    }
  }

  return {
    batchId,
    rawType,
    typeLabel,
    isTrade,
    isRoleSwap,
    summary,
    formattedDate,
    movements,
    teams,
    receivedByTeam,
  };
}
