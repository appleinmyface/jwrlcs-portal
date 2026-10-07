/**
 * Pure helpers for the player import dialog — the column reference and the
 * record-to-row mapper. Extracted from PlayerImportDialog to keep that file
 * within the per-file line limit and to keep data/logic separate from JSX.
 */
import type { PlayerImportRow } from "@/lib/supabase/playerImport";

export const FIELD_HELP: { field: string; required: boolean; note: string }[] =
  [
    {
      field: "player_id",
      required: false,
      note: "Exported player UUID. Matches existing player by exact UUID when valid.",
    },
    {
      field: "display_name",
      required: true,
      note: "1–80 chars. Exact capitalization preserved.",
    },
    {
      field: "slug",
      required: false,
      note: "Lowercase letters/numbers/hyphens. Auto-generated if blank.",
    },
    {
      field: "discord_username",
      required: false,
      note: "Discord username (without discriminator). 1–100 chars, or blank.",
    },
    {
      field: "official_jwrl_rating",
      required: false,
      note: "Whole number ≥ 0, or blank.",
    },
    {
      field: "country_code",
      required: false,
      note: "Two letters (e.g. US). Normalized uppercase.",
    },
    {
      field: "platform",
      required: true,
      note: "epic, steam, playstation, xbox, nintendo, or other.",
    },
    {
      field: "platform_user_id",
      required: true,
      note: "Stable platform account ID. Treated as text (leading zeroes preserved).",
    },
    {
      field: "current_username",
      required: true,
      note: "1–100 chars. Exact gamer tag preserved.",
    },
    {
      field: "tracker_url",
      required: false,
      note: "Valid http(s) URL, or blank.",
    },
  ];

export function rowFromRecord(rec: Record<string, string>): PlayerImportRow {
  const get = (...keys: string[]) => {
    for (const k of keys) {
      const v = rec[k] ?? rec[k.trim()] ?? "";
      if (v !== undefined && v !== "") return String(v);
    }
    return "";
  };
  return {
    player_id: get("player_id", "Player ID", "id", "UUID").trim(),
    display_name: get("display_name", "Display Name", "name").trim(),
    slug: get("slug", "Slug").trim(),
    discord_username: get(
      "discord_username",
      "Discord",
      "Discord Username",
    ).trim(),
    official_jwrl_rating: get("official_jwrl_rating", "Rating").trim(),
    country_code: get("country_code", "Country", "Country Code").trim(),
    platform: get("platform", "Platform").trim(),
    platform_user_id: get(
      "platform_user_id",
      "Platform User ID",
      "Platform ID",
    ).trim(),
    current_username: get(
      "current_username",
      "Current Username",
      "Username",
    ).trim(),
    tracker_url: get("tracker_url", "Tracker URL", "Tracker").trim(),
  };
}
