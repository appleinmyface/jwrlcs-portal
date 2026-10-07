/**
 * Player bulk-import matching + validation. Pure logic (no Supabase) so it is
 * fully unit-testable. Matching priority uses stable identifiers first and
 * never fuzzy-merges players. Blank imported cells never produce changes.
 */
import { slugify, PLATFORMS } from "./playerShared";
import {
  type FieldChange,
  type ImportAccountRef,
  type ImportPlayerRef,
  type PlayerImportPreview,
  type PlayerImportPreviewRow,
  type PlayerImportRow,
  type RowAction,
  type RowClassification,
  hasSelectedChanges,
} from "./playerImportTypes";

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const COUNTRY_RE = /^[A-Z]{2}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLATFORM_SET = new Set<string>(PLATFORMS);

function normalizePlatform(input: string): string {
  return input.trim().toLowerCase();
}

function normalizeCountry(input: string): string {
  return input.trim().toUpperCase();
}

function isHttpUrl(input: string): boolean {
  try {
    const u = new URL(input.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeForCompare(field: string, value: string): string {
  const v = value.trim();
  if (field === "slug" || field === "platform") return v.toLowerCase();
  if (field === "country_code") return v.toUpperCase();
  return v;
}

/**
 * Validate, match, and compute change previews for a batch of player import
 * rows against existing database records.
 *
 * Matching priority (stable identifiers first, never fuzzy-merge):
 *   1. Exported player UUID (`player_id` column), if valid in this project.
 *   2. Exact normalized platform + platform_user_id.
 *   3. Exact slug.
 *   4. Name similarity — only a *suggested* match requiring manual confirmation.
 *
 * Identity conflicts (stable identifiers pointing to different players) and
 * in-file duplicates block execution. Blank imported cells never produce
 * change candidates.
 */
export function validatePlayerImport(
  rows: PlayerImportRow[],
  existingPlayers: ImportPlayerRef[],
  existingAccounts: ImportAccountRef[],
): PlayerImportPreview {
  const playersById = new Map<string, ImportPlayerRef>();
  const playersBySlug = new Map<string, ImportPlayerRef>();
  const playersByName = new Map<string, ImportPlayerRef[]>();
  for (const p of existingPlayers) {
    playersById.set(p.id, p);
    if (p.slug) playersBySlug.set(p.slug.toLowerCase(), p);
    const key = p.display_name.toLowerCase();
    const arr = playersByName.get(key);
    if (arr) arr.push(p);
    else playersByName.set(key, [p]);
  }

  // platform + platform_user_id → account (globally unique).
  const accountByPlatformId = new Map<string, ImportAccountRef>();
  // player_id → primary account (best candidate for account diffing).
  const primaryAccountByPlayer = new Map<string, ImportAccountRef>();
  for (const a of existingAccounts) {
    accountByPlatformId.set(`${a.platform}|${a.platform_user_id}`, a);
    if (a.is_primary) {
      const prev = primaryAccountByPlayer.get(a.player_id);
      if (!prev || (!prev.is_active && a.is_active)) {
        primaryAccountByPlayer.set(a.player_id, a);
      }
    } else if (!primaryAccountByPlayer.has(a.player_id)) {
      primaryAccountByPlayer.set(a.player_id, a);
    }
  }

  // Within-file duplicate trackers.
  const seenNewSlug = new Set<string>();
  const seenNewPlatformId = new Set<string>();
  const resolvedToExisting = new Map<string, number>();

  const previewRows: PlayerImportPreviewRow[] = rows.map((raw, i) => {
    const rowNumber = i + 2; // header is row 1
    const errors: string[] = [];

    const display_name = raw.display_name?.trim() ?? "";
    const platform = normalizePlatform(raw.platform ?? "");
    const platform_user_id = (raw.platform_user_id ?? "").trim();
    const current_username = (raw.current_username ?? "").trim();
    const tracker_url = (raw.tracker_url ?? "").trim();
    const ratingRaw = (raw.official_jwrl_rating ?? "").trim();
    const country = normalizeCountry(raw.country_code ?? "");
    const playerIdCol = (raw.player_id ?? "").trim();

    let slug = (raw.slug ?? "").trim().toLowerCase();
    if (!slug) slug = slugify(display_name);
    if (!slug) {
      errors.push("A valid slug could not be generated — enter one manually.");
    } else if (!SLUG_RE.test(slug)) {
      errors.push(
        "Slug must be lowercase letters, numbers, and hyphens (e.g. the-1st-program).",
      );
    }

    if (!display_name) errors.push("Display name is required.");
    else if (display_name.length > 80)
      errors.push("Display name must be 80 characters or fewer.");

    if (!platform) {
      errors.push("Platform is required.");
    } else if (!PLATFORM_SET.has(platform)) {
      errors.push(`Platform must be one of: ${PLATFORMS.join(", ")}.`);
    }

    if (!platform_user_id) {
      errors.push("Platform user ID is required.");
    } else if (platform_user_id.length > 200) {
      errors.push("Platform user ID must be 200 characters or fewer.");
    }

    if (!current_username) {
      errors.push("Current username is required.");
    } else if (current_username.length > 100) {
      errors.push("Current username must be 100 characters or fewer.");
    }

    if (ratingRaw && !/^\d+$/.test(ratingRaw)) {
      errors.push(
        "Official JWRL rating must be a whole number (0 or greater).",
      );
    }
    if (raw.country_code?.trim() && !COUNTRY_RE.test(country)) {
      errors.push("Country code must be exactly two letters (e.g. US).");
    }
    if (tracker_url && !isHttpUrl(tracker_url)) {
      errors.push("Tracker URL must be a valid http(s) URL.");
    }
    if (playerIdCol && !UUID_RE.test(playerIdCol)) {
      errors.push("player_id must be a valid UUID or blank.");
    }

    const valid = errors.length === 0;

    // ── Matching (only when structurally valid) ──
    let classification: RowClassification = "new";
    let resolvedPlayerId: string | null = null;
    let resolvedAccountId: string | null = null;
    let matchReason: string | null = null;

    if (valid) {
      const idMatch = playerIdCol ? playersById.get(playerIdCol) : undefined;
      const platformIdKey = `${platform}|${platform_user_id}`;
      const acctMatch = accountByPlatformId.get(platformIdKey);
      const platformMatchPlayer = acctMatch
        ? playersById.get(acctMatch.player_id)
        : undefined;
      const slugMatch = slug ? playersBySlug.get(slug) : undefined;
      const nameMatches = playersByName.get(display_name.toLowerCase()) ?? [];

      const refIds = [
        idMatch?.id,
        platformMatchPlayer?.id,
        slugMatch?.id,
      ].filter(Boolean) as string[];
      const distinctIds = new Set(refIds);
      if (distinctIds.size > 1) {
        classification = "conflict";
        matchReason =
          "Identity conflict: the provided identifiers point to different existing players.";
      } else if (idMatch) {
        classification = "confirmed";
        resolvedPlayerId = idMatch.id;
        resolvedAccountId =
          primaryAccountByPlayer.get(idMatch.id)?.id ?? acctMatch?.id ?? null;
        matchReason = "Exact player ID match";
      } else if (platformMatchPlayer) {
        classification = "confirmed";
        resolvedPlayerId = platformMatchPlayer.id;
        resolvedAccountId = acctMatch?.id ?? null;
        matchReason = "Exact platform ID match";
      } else if (slugMatch) {
        classification = "confirmed";
        resolvedPlayerId = slugMatch.id;
        resolvedAccountId =
          primaryAccountByPlayer.get(slugMatch.id)?.id ?? null;
        matchReason = "Exact slug match";
      } else if (nameMatches.length > 0) {
        classification = "possible";
        resolvedPlayerId = nameMatches[0].id;
        resolvedAccountId =
          primaryAccountByPlayer.get(nameMatches[0].id)?.id ?? null;
        matchReason = "Name match — confirm this is the same player";
      } else {
        classification = "new";
      }
    }

    // ── In-file duplicate detection ──
    if (valid) {
      if (classification === "new") {
        if (slug && seenNewSlug.has(slug)) {
          classification = "in-file-duplicate";
          matchReason = "Duplicate slug within uploaded file.";
        } else if (
          platform &&
          platform_user_id &&
          seenNewPlatformId.has(`${platform}|${platform_user_id}`)
        ) {
          classification = "in-file-duplicate";
          matchReason = "Duplicate platform ID within uploaded file.";
        } else {
          if (slug) seenNewSlug.add(slug);
          if (platform && platform_user_id)
            seenNewPlatformId.add(`${platform}|${platform_user_id}`);
        }
      } else if (classification === "confirmed" && resolvedPlayerId) {
        if (resolvedToExisting.has(resolvedPlayerId)) {
          classification = "in-file-duplicate";
          matchReason =
            "Multiple uploaded rows target the same existing player.";
        } else {
          resolvedToExisting.set(resolvedPlayerId, i);
        }
      }
    }

    // ── Default action ──
    let action: RowAction;
    if (classification === "new") action = "create";
    else if (classification === "confirmed") action = "update";
    else action = "skip";

    // ── Change preview (confirmed/possible only) ──
    let changes: FieldChange[] = [];
    if (
      resolvedPlayerId &&
      (classification === "confirmed" || classification === "possible")
    ) {
      const player = playersById.get(resolvedPlayerId);
      const account = resolvedAccountId
        ? (existingAccounts.find((a) => a.id === resolvedAccountId) ??
          primaryAccountByPlayer.get(resolvedPlayerId))
        : primaryAccountByPlayer.get(resolvedPlayerId);
      changes = computeChanges(player, account, {
        display_name,
        slug,
        discord_username: raw.discord_username?.trim() ?? "",
        official_jwrl_rating: ratingRaw,
        country_code: country,
        platform,
        platform_user_id,
        current_username,
        tracker_url,
      });
    }

    return {
      rowNumber,
      raw: {
        ...raw,
        display_name,
        platform_user_id,
        current_username,
        tracker_url,
        official_jwrl_rating: ratingRaw,
        country_code: raw.country_code?.trim() ?? "",
        platform: raw.platform?.trim() ?? "",
        slug: raw.slug?.trim() ?? "",
        player_id: playerIdCol,
      },
      slug,
      platform,
      country_code: country,
      valid,
      errors,
      classification,
      action,
      resolvedPlayerId,
      resolvedAccountId,
      matchReason,
      matchConfirmed: false,
      changes,
    };
  });

  const validRows = previewRows.filter((r) => r.valid);
  const invalidCount = previewRows.filter((r) => !r.valid).length;
  const newCount = validRows.filter((r) => r.classification === "new").length;
  const confirmedCount = validRows.filter(
    (r) => r.classification === "confirmed",
  ).length;
  const possibleCount = validRows.filter(
    (r) => r.classification === "possible",
  ).length;
  const conflictCount = validRows.filter(
    (r) => r.classification === "conflict",
  ).length;
  const inFileDupCount = validRows.filter(
    (r) => r.classification === "in-file-duplicate",
  ).length;

  const toCreate = validRows.filter(
    (r) => r.classification === "new" && r.action === "create",
  ).length;
  const toUpdate = validRows.filter(
    (r) =>
      r.classification === "confirmed" &&
      r.action === "update" &&
      hasSelectedChanges(r),
  ).length;
  const unchanged = validRows.filter(
    (r) =>
      r.classification === "confirmed" &&
      r.action === "update" &&
      !hasSelectedChanges(r),
  ).length;
  const toSkip =
    validRows.filter((r) => r.action === "skip").length + unchanged;
  const unresolved = possibleCount + conflictCount + inFileDupCount;

  return {
    rows: previewRows,
    total: previewRows.length,
    valid: validRows.length,
    invalid: invalidCount,
    newCount,
    confirmedCount,
    possibleCount,
    conflictCount,
    inFileDuplicateCount: inFileDupCount,
    toCreate,
    toUpdate,
    toSkip,
    unchanged,
    unresolved,
    readyToImport: toCreate + toUpdate,
  };
}

/** Build the field-level change list. Blank imported cells are never changes. */
function computeChanges(
  player: ImportPlayerRef | undefined,
  account: ImportAccountRef | undefined,
  imported: {
    display_name: string;
    slug: string;
    discord_username: string;
    official_jwrl_rating: string;
    country_code: string;
    platform: string;
    platform_user_id: string;
    current_username: string;
    tracker_url: string;
  },
): FieldChange[] {
  const changes: FieldChange[] = [];
  const add = (
    target: "player" | "account",
    field: string,
    label: string,
    current: string,
    imp: string,
  ) => {
    const cur = (current ?? "").toString();
    const val = (imp ?? "").toString();
    // Blank imported cell → leave unchanged (not a selectable change).
    if (val.trim() === "") {
      changes.push({
        target,
        field,
        label,
        current: cur,
        imported: "",
        willChange: false,
        selected: false,
      });
      return;
    }
    const willChange =
      normalizeForCompare(field, cur) !== normalizeForCompare(field, val);
    changes.push({
      target,
      field,
      label,
      current: cur,
      imported: val,
      willChange,
      selected: willChange,
    });
  };

  if (player) {
    add(
      "player",
      "display_name",
      "Display name",
      player.display_name,
      imported.display_name,
    );
    add("player", "slug", "Slug", player.slug, imported.slug);
    add(
      "player",
      "discord_username",
      "Discord",
      player.discord_username ?? "",
      imported.discord_username,
    );
    add(
      "player",
      "official_jwrl_rating",
      "Rating",
      player.official_jwrl_rating?.toString() ?? "",
      imported.official_jwrl_rating,
    );
    add(
      "player",
      "country_code",
      "Country",
      player.country_code ?? "",
      imported.country_code,
    );
  }
  if (account) {
    add("account", "platform", "Platform", account.platform, imported.platform);
    add(
      "account",
      "platform_user_id",
      "Platform ID",
      account.platform_user_id,
      imported.platform_user_id,
    );
    add(
      "account",
      "current_username",
      "Username",
      account.current_username,
      imported.current_username,
    );
    add(
      "account",
      "tracker_url",
      "Tracker URL",
      account.tracker_url ?? "",
      imported.tracker_url,
    );
  }
  return changes;
}
