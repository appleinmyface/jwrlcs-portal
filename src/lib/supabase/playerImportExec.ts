/**
 * Player bulk-import execution data layer. Creates new draft players with a
 * compensating rollback if game accounts fail, and performs surgical updates
 * on existing players by their stable UUID (preserving all history).
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";
import type { Platform } from "./playerShared";
import {
  type ImportAccountRef,
  type ImportContext,
  type ImportPlayerRef,
  type PlayerImportPreviewRow,
  type PlayerImportResult,
  type RowResult,
  hasSelectedChanges,
} from "./playerImportTypes";

/**
 * Execute the confirmed import plan: bulk-create new players and surgically
 * update existing players by their stable UUID. Skipped and unchanged rows
 * perform no writes. All writes go through the authenticated client + RLS.
 */
export async function importPlayers(
  rows: PlayerImportPreviewRow[],
): Promise<PlayerImportResult> {
  if (!isSupabaseConfigured) return emptyResult("Database is not configured.");
  const supabase = getSupabaseClient();
  if (!supabase) return emptyResult("Database is not configured.");

  const creates = rows.filter(
    (r) => r.valid && r.classification === "new" && r.action === "create",
  );
  const updates = rows.filter(
    (r) =>
      r.valid &&
      r.classification === "confirmed" &&
      r.action === "update" &&
      r.resolvedPlayerId &&
      hasSelectedChanges(r),
  );
  const skips = rows.filter((r) => r.valid && r.action === "skip");
  const unchangedRows = rows.filter(
    (r) =>
      r.valid &&
      r.classification === "confirmed" &&
      r.action === "update" &&
      !hasSelectedChanges(r),
  );

  const rowResults: RowResult[] = [];
  let created = 0;
  let updated = 0;
  let failed = 0;
  const orphanedPlayerIds: string[] = [];

  // ── 1. Bulk create new players + primary accounts ──
  if (creates.length > 0) {
    const playerPayload = creates.map((r) => ({
      display_name: r.raw.display_name,
      slug: r.slug,
      discord_username: r.raw.discord_username?.trim() || null,
      official_jwrl_rating: r.raw.official_jwrl_rating.trim()
        ? Number(r.raw.official_jwrl_rating)
        : null,
      country_code: r.country_code || null,
      is_active: true,
      publication_state: "draft" as const,
      published_at: null,
    }));

    const { data: insertedPlayers, error: pErr } = await supabase
      .from("players")
      .insert(playerPayload)
      .select("id, slug");

    if (pErr) {
      for (const r of creates) {
        rowResults.push({
          rowNumber: r.rowNumber,
          display_name: r.raw.display_name,
          playerId: null,
          action: "create",
          outcome: "failed",
          changedFields: [],
          error: pErr.message,
        });
      }
      failed += creates.length;
    } else if (!insertedPlayers || insertedPlayers.length !== creates.length) {
      const insertedIds = (insertedPlayers ?? []).map((p) => p.id);
      if (insertedIds.length > 0) {
        await supabase.from("players").delete().in("id", insertedIds);
      }
      for (const r of creates) {
        rowResults.push({
          rowNumber: r.rowNumber,
          display_name: r.raw.display_name,
          playerId: null,
          action: "create",
          outcome: "failed",
          changedFields: [],
          error: "The player insert returned an unexpected number of records.",
        });
      }
      failed += creates.length;
    } else {
      const slugToId = new Map<string, string>();
      for (const p of insertedPlayers as { id: string; slug: string }[]) {
        slugToId.set(p.slug, p.id);
      }
      const accountPayload = creates
        .map((r) => {
          const player_id = slugToId.get(r.slug);
          if (!player_id) return null;
          return {
            player_id,
            platform: r.platform as Platform,
            platform_user_id: r.raw.platform_user_id,
            current_username: r.raw.current_username,
            tracker_url: r.raw.tracker_url.trim() || null,
            is_primary: true,
            is_active: true,
            is_public: true,
            verified_at: null,
          };
        })
        .filter((a): a is NonNullable<typeof a> => a !== null);

      const { error: aErr } = await supabase
        .from("player_game_accounts")
        .insert(accountPayload);

      if (aErr) {
        const newIds = (insertedPlayers as { id: string }[]).map((p) => p.id);
        const { error: delErr } = await supabase
          .from("players")
          .delete()
          .in("id", newIds);
        if (delErr) {
          orphanedPlayerIds.push(...newIds);
          for (const r of creates) {
            rowResults.push({
              rowNumber: r.rowNumber,
              display_name: r.raw.display_name,
              playerId: slugToId.get(r.slug) ?? null,
              action: "create",
              outcome: "failed",
              changedFields: [],
              error:
                "Game-account insert failed and rollback also failed — manual cleanup required.",
            });
          }
          failed += creates.length;
        } else {
          for (const r of creates) {
            rowResults.push({
              rowNumber: r.rowNumber,
              display_name: r.raw.display_name,
              playerId: null,
              action: "create",
              outcome: "failed",
              changedFields: [],
              error:
                "Game-account insert failed. All newly created players were rolled back.",
            });
          }
          failed += creates.length;
        }
      } else {
        for (const r of creates) {
          rowResults.push({
            rowNumber: r.rowNumber,
            display_name: r.raw.display_name,
            playerId: slugToId.get(r.slug) ?? null,
            action: "create",
            outcome: "created",
            changedFields: [],
            error: null,
          });
        }
        created += creates.length;
      }
    }
  }

  // ── 2. Surgical updates by stable UUID ──
  for (const r of updates) {
    const result = await applyUpdate(supabase, r);
    rowResults.push(result.rowResult);
    if (result.ok) updated++;
    else failed++;
  }

  // ── 3. Skips + unchanged ──
  for (const r of skips) {
    rowResults.push({
      rowNumber: r.rowNumber,
      display_name: r.raw.display_name,
      playerId: r.resolvedPlayerId,
      action: "skip",
      outcome: "skipped",
      changedFields: [],
      error: null,
    });
  }
  for (const r of unchangedRows) {
    rowResults.push({
      rowNumber: r.rowNumber,
      display_name: r.raw.display_name,
      playerId: r.resolvedPlayerId,
      action: "no-change",
      outcome: "unchanged",
      changedFields: [],
      error: null,
    });
  }

  const error =
    orphanedPlayerIds.length > 0
      ? `Some player profiles require manual cleanup: ${orphanedPlayerIds.join(", ")}`
      : null;

  return {
    error,
    created,
    updated,
    skipped: skips.length,
    unchanged: unchangedRows.length,
    failed,
    rowResults: rowResults.sort((a, b) => a.rowNumber - b.rowNumber),
    orphanedPlayerIds:
      orphanedPlayerIds.length > 0 ? orphanedPlayerIds : undefined,
  };
}

async function applyUpdate(
  supabase: NonNullable<ReturnType<typeof getSupabaseClient>>,
  r: PlayerImportPreviewRow,
): Promise<{ ok: boolean; rowResult: RowResult }> {
  const changedFields: string[] = [];
  const playerPatch: Record<string, unknown> = {};
  const accountPatch: Record<string, unknown> = {};

  for (const c of r.changes) {
    if (!c.willChange || !c.selected) continue;
    changedFields.push(c.label);
    if (c.target === "player") {
      if (c.field === "display_name") playerPatch.display_name = c.imported;
      else if (c.field === "slug") playerPatch.slug = c.imported.toLowerCase();
      else if (c.field === "discord_username")
        playerPatch.discord_username = c.imported.trim() || null;
      else if (c.field === "official_jwrl_rating")
        playerPatch.official_jwrl_rating = Number(c.imported);
      else if (c.field === "country_code")
        playerPatch.country_code = c.imported.toUpperCase() || null;
    } else {
      if (c.field === "platform")
        accountPatch.platform = c.imported.toLowerCase();
      else if (c.field === "platform_user_id")
        accountPatch.platform_user_id = c.imported.trim();
      else if (c.field === "current_username")
        accountPatch.current_username = c.imported.trim();
      else if (c.field === "tracker_url")
        accountPatch.tracker_url = c.imported.trim() || null;
    }
  }

  const id = r.resolvedPlayerId!;
  const baseRow: RowResult = {
    rowNumber: r.rowNumber,
    display_name: r.raw.display_name,
    playerId: id,
    action: "update",
    outcome: "failed",
    changedFields,
    error: null,
  };

  if (Object.keys(playerPatch).length > 0) {
    const { error: pErr } = await supabase
      .from("players")
      .update(playerPatch)
      .eq("id", id);
    if (pErr) {
      return { ok: false, rowResult: { ...baseRow, error: pErr.message } };
    }
  }

  if (Object.keys(accountPatch).length > 0) {
    if (r.resolvedAccountId) {
      const { error: aErr } = await supabase
        .from("player_game_accounts")
        .update(accountPatch)
        .eq("id", r.resolvedAccountId);
      if (aErr) {
        return { ok: false, rowResult: { ...baseRow, error: aErr.message } };
      }
    } else {
      const { error: aErr } = await supabase
        .from("player_game_accounts")
        .insert({
          ...accountPatch,
          player_id: id,
          is_primary: true,
          is_active: true,
          is_public: true,
          verified_at: null,
          platform:
            (accountPatch.platform as string) ?? (r.platform as Platform),
          platform_user_id:
            (accountPatch.platform_user_id as string) ?? r.raw.platform_user_id,
          current_username:
            (accountPatch.current_username as string) ?? r.raw.current_username,
          tracker_url:
            (accountPatch.tracker_url as string) ??
            (r.raw.tracker_url.trim() || null),
        });
      if (aErr) {
        return { ok: false, rowResult: { ...baseRow, error: aErr.message } };
      }
    }
  }

  return { ok: true, rowResult: { ...baseRow, outcome: "updated" } };
}

function emptyResult(error: string): PlayerImportResult {
  return {
    error,
    created: 0,
    updated: 0,
    skipped: 0,
    unchanged: 0,
    failed: 0,
    rowResults: [],
  };
}

export async function fetchImportContext(): Promise<ImportContext> {
  if (!isSupabaseConfigured)
    return { players: [], accounts: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase)
    return { players: [], accounts: [], error: "Database is not configured." };

  const { data: players, error: pErr } = await supabase
    .from("players")
    .select(
      "id, display_name, slug, discord_username, official_jwrl_rating, country_code",
    );
  if (pErr) return { players: [], accounts: [], error: pErr.message };

  const { data: accounts, error: aErr } = await supabase
    .from("player_game_accounts")
    .select(
      "id, player_id, platform, platform_user_id, current_username, tracker_url, is_primary, is_active",
    );
  if (aErr) return { players: [], accounts: [], error: aErr.message };

  return {
    players: (players ?? []) as ImportPlayerRef[],
    accounts: (accounts ?? []) as ImportAccountRef[],
    error: null,
  };
}
