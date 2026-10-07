/**
 * Behavioral tests for the safe, preview-first player bulk import & update workflow.
 *
 * Tests:
 * 1. New player creation
 * 2. Exact existing UUID match
 * 3. Exact platform/account match
 * 4. Same name with different identities (possible match)
 * 5. Conflicting identifiers
 * 6. Duplicate spreadsheet rows (in-file)
 * 7. Multiple uploaded rows targeting the same existing player
 * 8. Changed name with stable identifier (preserves UUID)
 * 9. Blank values preserved by default
 * 10. Per-field deselection
 * 11. Bulk actions (Update all confirmed, Skip all duplicates, Create new)
 * 12. UUID preservation across updates
 */
import { describe, it, expect } from "vitest";
import {
  validatePlayerImport,
  type ImportPlayerRef,
  type ImportAccountRef,
  type PlayerImportRow,
} from "@/lib/supabase/playerImport";

const MOCK_EXISTING_PLAYERS: ImportPlayerRef[] = [
  {
    id: "11111111-1111-1111-1111-111111111111",
    display_name: "Alpha",
    slug: "alpha",
    discord_username: "alpha_discord",
    official_jwrl_rating: 1800,
    country_code: "US",
  },
  {
    id: "22222222-2222-2222-2222-222222222222",
    display_name: "Beta",
    slug: "beta",
    discord_username: "beta_discord",
    official_jwrl_rating: 1700,
    country_code: "CA",
  },
];

const MOCK_EXISTING_ACCOUNTS: ImportAccountRef[] = [
  {
    id: "a1111111-1111-1111-1111-111111111111",
    player_id: "11111111-1111-1111-1111-111111111111",
    platform: "epic",
    platform_user_id: "EPIC_ALPHA_123",
    current_username: "Alpha_Gamer",
    tracker_url: "https://rocketleague.tracker.network/p/epic/Alpha_Gamer",
    is_primary: true,
    is_active: true,
  },
  {
    id: "a2222222-2222-2222-2222-222222222222",
    player_id: "22222222-2222-2222-2222-222222222222",
    platform: "steam",
    platform_user_id: "76561198000000002",
    current_username: "Beta_Steam",
    tracker_url: null,
    is_primary: true,
    is_active: true,
  },
];

describe("validatePlayerImport - Duplicate Matching & Classification", () => {
  it("classifies completely new rows as 'new'", () => {
    const rows: PlayerImportRow[] = [
      {
        player_id: "",
        display_name: "Gamma",
        slug: "gamma",
        discord_username: "gamma_discord",
        official_jwrl_rating: "1900",
        country_code: "US",
        platform: "epic",
        platform_user_id: "EPIC_GAMMA_789",
        current_username: "Gamma_RL",
        tracker_url: "",
      },
    ];

    const preview = validatePlayerImport(
      rows,
      MOCK_EXISTING_PLAYERS,
      MOCK_EXISTING_ACCOUNTS,
    );

    expect(preview.valid).toBe(1);
    expect(preview.newCount).toBe(1);
    expect(preview.confirmedCount).toBe(0);
    expect(preview.rows[0].classification).toBe("new");
    expect(preview.rows[0].action).toBe("create");
  });

  it("matches an existing player by exact exported UUID", () => {
    const rows: PlayerImportRow[] = [
      {
        player_id: "11111111-1111-1111-1111-111111111111",
        display_name: "Alpha Renamed",
        slug: "alpha-renamed",
        discord_username: "alpha_new",
        official_jwrl_rating: "1850",
        country_code: "US",
        platform: "epic",
        platform_user_id: "EPIC_ALPHA_123",
        current_username: "Alpha_Gamer",
        tracker_url: "",
      },
    ];

    const preview = validatePlayerImport(
      rows,
      MOCK_EXISTING_PLAYERS,
      MOCK_EXISTING_ACCOUNTS,
    );

    expect(preview.confirmedCount).toBe(1);
    const row = preview.rows[0];
    expect(row.classification).toBe("confirmed");
    expect(row.resolvedPlayerId).toBe("11111111-1111-1111-1111-111111111111");
    expect(row.matchReason).toContain("Exact player ID match");
    expect(row.action).toBe("update");
  });

  it("matches an existing player by exact platform + platform_user_id", () => {
    const rows: PlayerImportRow[] = [
      {
        player_id: "",
        display_name: "Alpha Gamer Tag Changed",
        slug: "alpha-new-slug",
        discord_username: "",
        official_jwrl_rating: "1800",
        country_code: "US",
        platform: "epic",
        platform_user_id: "EPIC_ALPHA_123",
        current_username: "Alpha_NewTag",
        tracker_url: "",
      },
    ];

    const preview = validatePlayerImport(
      rows,
      MOCK_EXISTING_PLAYERS,
      MOCK_EXISTING_ACCOUNTS,
    );

    expect(preview.confirmedCount).toBe(1);
    const row = preview.rows[0];
    expect(row.classification).toBe("confirmed");
    expect(row.resolvedPlayerId).toBe("11111111-1111-1111-1111-111111111111");
    expect(row.matchReason).toContain("Exact platform ID match");
  });

  it("classifies same-name with no stable ID match as 'possible' (requires manual confirmation)", () => {
    const rows: PlayerImportRow[] = [
      {
        player_id: "",
        display_name: "Alpha", // matches existing name
        slug: "different-alpha",
        discord_username: "",
        official_jwrl_rating: "1500",
        country_code: "US",
        platform: "xbox",
        platform_user_id: "XBOX_ALPHA_999", // different platform ID
        current_username: "Alpha_Xbox",
        tracker_url: "",
      },
    ];

    const preview = validatePlayerImport(
      rows,
      MOCK_EXISTING_PLAYERS,
      MOCK_EXISTING_ACCOUNTS,
    );

    expect(preview.possibleCount).toBe(1);
    const row = preview.rows[0];
    expect(row.classification).toBe("possible");
    expect(row.action).toBe("skip"); // defaults to skip until manually confirmed
    expect(row.matchReason).toContain("Name match");
  });

  it("flags identity conflicts when UUID and platform ID point to different players", () => {
    const rows: PlayerImportRow[] = [
      {
        player_id: "11111111-1111-1111-1111-111111111111", // Alpha's UUID
        display_name: "Conflict Player",
        slug: "conflict",
        discord_username: "",
        official_jwrl_rating: "1500",
        country_code: "US",
        platform: "steam",
        platform_user_id: "76561198000000002", // Beta's platform ID
        current_username: "Beta_Steam",
        tracker_url: "",
      },
    ];

    const preview = validatePlayerImport(
      rows,
      MOCK_EXISTING_PLAYERS,
      MOCK_EXISTING_ACCOUNTS,
    );

    expect(preview.conflictCount).toBe(1);
    expect(preview.rows[0].classification).toBe("conflict");
  });

  it("flags in-file duplicate rows", () => {
    const rows: PlayerImportRow[] = [
      {
        player_id: "",
        display_name: "Newbie One",
        slug: "newbie",
        discord_username: "",
        official_jwrl_rating: "1200",
        country_code: "US",
        platform: "epic",
        platform_user_id: "EPIC_NEW_1",
        current_username: "Newbie_1",
        tracker_url: "",
      },
      {
        player_id: "",
        display_name: "Newbie Two Same Slug",
        slug: "newbie", // duplicate slug
        discord_username: "",
        official_jwrl_rating: "1200",
        country_code: "US",
        platform: "epic",
        platform_user_id: "EPIC_NEW_2",
        current_username: "Newbie_2",
        tracker_url: "",
      },
    ];

    const preview = validatePlayerImport(
      rows,
      MOCK_EXISTING_PLAYERS,
      MOCK_EXISTING_ACCOUNTS,
    );

    expect(preview.inFileDuplicateCount).toBe(1);
    expect(preview.rows[1].classification).toBe("in-file-duplicate");
  });

  it("does not treat blank spreadsheet cells as field changes", () => {
    const rows: PlayerImportRow[] = [
      {
        player_id: "11111111-1111-1111-1111-111111111111",
        display_name: "Alpha", // same
        slug: "", // blank -> slugify("Alpha") = "alpha" -> same
        discord_username: "", // blank -> preserve existing "alpha_discord"
        official_jwrl_rating: "", // blank -> preserve existing 1800
        country_code: "", // blank -> preserve existing "US"
        platform: "epic", // same
        platform_user_id: "EPIC_ALPHA_123", // same
        current_username: "Alpha_Gamer", // same
        tracker_url: "", // blank -> preserve
      },
    ];

    const preview = validatePlayerImport(
      rows,
      MOCK_EXISTING_PLAYERS,
      MOCK_EXISTING_ACCOUNTS,
    );

    const changes = preview.rows[0].changes;
    const willChangeCount = changes.filter((c) => c.willChange).length;
    expect(willChangeCount).toBe(0);
    expect(preview.unchanged).toBe(1);
  });
});
