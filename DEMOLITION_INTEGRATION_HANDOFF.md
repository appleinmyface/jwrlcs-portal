# JWRLCS Demolition Integration — GHL Handoff

## Deployed migration

**Migration `20261009165731_persist_verified_replay_demolitions` is already deployed** on Production project `dmaektzfbndubmbrbfjq`. The proposed `supabase/migrations/004_replay_demolitions.sql` was NOT applied — it is a draft only. No database changes were made in this work.

## Tables/columns added

`public.player_game_statistics` gained two **nullable** integer columns (via the deployed migration):

- `demolitions_inflicted integer NULL` — verified count, 0 = real zero, NULL = unavailable/unsupported/unknown/absent.
- `demolitions_taken integer NULL` — same semantics.

Both default NULL; existing five-stat rows and 0.2.0 imports (null advanced stats) remain valid. CHECK constraints reject negatives; `GRANT SELECT` to `anon`/`authenticated` (RLS on the parent game governs visibility). No other table touched. No aggregate/coverage columns — aggregates are computed client-side.

## Import payload changes

`buildReplayImportPayload` (`src/lib/supabase/replayImport.ts`) now emits, **per advanced game only**, two new per-game arrays on `payload.games[i]`:

### `player_mappings: PlayerMappingEntry[]`
One entry per stable parser account (non-null `platform_user_id`). Account IDs copied as **exact strings** (never numeric-converted).
- **Included participant:** `excluded:false`, reviewed `player_id` + `season_team_id`, `team_color` ∈ {blue,orange}, `participation.status === "car_observed"`, team UUID matches the game's color→team mapping.
- **Excluded stable account:** `excluded:true`, `player_id`/`season_team_id` null, explicit `exclusion_reason` (1–2000 trimmed chars).

### `excluded_parser_players: ExcludedParserPlayer[]`
For entries **without a stable identity** (null `platform_user_id`): `{ parser_player: <complete raw object>, reason: <explicit> }`. No `player_statistics` row is created for these.

### Legacy guard
`player_mappings`/`excluded_parser_players` are present **only** when `isAdvancedGame` is true (contract `0.3.0+`, or any player carries `advanced_statistics`/`metric_availability`). A 0.2.0 game never gets these — adding an empty array would wrongly activate backend validation. A 0.3.0 game with all-null demolition values still emits mappings (advanced validation is not evaded).

### Hash validation
`buildReplayImportPayload` is now `async` and resolves each game's SHA-256 from the **independently computed uploaded-file hash**, never `parser_result.replay_hash_sha256` substituted to force a pass. `resolveUploadedHash` per game: (1) use a valid 64-char lowercase-hex hash already on the queue entry; (2) else recompute `await sha256Hex(file)` from the original uploaded `File` on the matching queue entry; (3) else (no file) throw "Re-upload this replay to verify its file hash." The resolved hash is validated as 64-char lowercase hex (malformed → throw "…is not a valid 64-character hexadecimal hash. Re-upload…"), then compared case-insensitively against `parser_result.replay_hash_sha256` (mismatch → throw "…does not match the parser-retained replay hash. Refusing import."). The uploaded-file hash is **never overwritten with the parser hash**; the parser hash is **no longer a fallback**. A mismatch/missing/malformed hash throws and is surfaced via the `await` + try/catch in `runImport` (`AdminReplayImport.tsx`), preserving the review. The full 64-char hash is sent.

### Verified demolitions on stat rows
Each included `player_statistics` row carries `demolitions_inflicted`/`demolitions_taken`, normalized via `normalizePlayerDemolitions`: only `metric_availability.demolitions.status === "verified"` + a nonnegative integer ≤ 2147483647 is sent; everything else is `null` (never 0). Verified zero stays 0. The complete raw `parser_result` (advanced_statistics, availability, warnings, timing) is retained verbatim.

Top-level `mappings.exclusions` audit metadata is unchanged and still records *why* an unassigned header was excluded.

## Public/admin query contract

**There is no dedicated demolition RPC.** The public snapshot already selects the two nullable columns (`src/lib/supabase/publicSnapshot.ts`), with a defensive fallback to the five-stat select if the columns are missing (42703). Aggregates are computed client-side by pure selectors in `src/lib/league/demolitionStats.ts`:

- `computePlayerDemolitionAggregates(playerId, playerStats, gamesById)` → `PlayerDemolitionAggregates`
- `computeTeamDemolitionAggregates(seasonTeamId, snap, indexes)` → `TeamDemolitionAggregates`
- `computeAllPlayerDemolitionAggregates` / `computeAllTeamDemolitionAggregates` — batch.

### Response fields (PlayerDemolitionAggregates / TeamDemolitionAggregates)
```
{ playerId|seasonTeamId, demolitionsInflicted: number|null, demolitionsTaken: number|null,
  avgInflicted: number|null, avgTaken: number|null,
  demolitionDifferential: number|null, gamesWithVerifiedData: number, totalEligibleGames: number }
```
Sample (player): `{ playerId: "p-1", demolitionsInflicted: 10, demolitionsTaken: 2, avgInflicted: 5, avgTaken: 2, demolitionDifferential: 2, gamesWithVerifiedData: 2, totalEligibleGames: 2 }`

### Null/zero and coverage semantics
- No verified samples → **null** (never 0) for totals/averages/differential.
- Verified zero → `0` (a real zero).
- Per-player averages: SUM / COUNT(non-null for **that** metric).
- Differential: SUM(inf−taken) over games where **both** are non-null.
- `gamesWithVerifiedData`: rows where ≥1 metric non-null. `totalEligibleGames`: completed-game stat rows.
- **Team totals require complete participant coverage** for the metric in that team/game; a partial game is skipped for that metric (never presented as a complete total).
- Only eligible **published** results used (completed games on published matches). Historical team attribution uses the stat row's `season_team_id` (not the player's current roster). Season filter via the snapshot's `selectedSeasonId`.

## UI

- `src/components/public/DemolitionStats.tsx` — `DemolitionStatsSection` renders player + team demolition tables (inflicted, taken, per-game averages, differential, coverage "N of M games"). Only players/teams with verified samples shown; null → "—", 0 → "0". Tables scroll inside their container; page retains ≥12px mobile gutters. No raw parser JSON / account IDs / exclusion audit exposed.
- Wired into `src/pages/Players.tsx` below the player grid.
- `src/pages/MatchDetails.tsx` — per-game scoreboard shows **DEM** / **TAKEN** columns (null → "—", 0 → "0") for each player and the team total. Headers carry `title` accessible descriptions ("Demolitions inflicted" / "Demolitions taken").

## Tests actually executed

`bunx vitest run src/test/replayMappings.test.ts src/test/demolitionStats.test.ts src/test/replayAdvancedStats.test.ts` — see "Tests" below for the actual count after the async-hash change.
- `demolitionStats.test.ts`: 18 (normalizePlayerDemolitions 6 shapes; player aggregates null/zero/coverage/per-metric denominators/non-completed exclusion; team complete-coverage/partial-skip/no-samples→null; batch). The three `buildReplayImportPayload` calls are now `await`ed.
- `replayMappings.test.ts`: 5 (per-game player_mappings: six included 3-per-team, account IDs as strings, excluded_parser_players retains raw object + reason, sha256 === parser_result hash, 0.2.0 legacy omits the arrays; **SHA-256 mismatch rejected without overwriting the file hash + case-insensitive match still submits the file hash (lowercased)**; **missing queue hash recomputed from the original File — never the parser hash**; **no file at all blocks with "Re-upload this replay to verify its file hash"**; **malformed hash blocks on the parser mismatch**).
- `replayAdvancedStats.test.ts`: 18.

These are pure unit tests over the selectors/payload builder — **no database, no live import**.

## Deployment status

- Frontend payload + selectors + UI: **complete and test-verified**.
- Authenticated end-to-end 0.3.0 import reaching the review screen: **not verified live** — no Production import was executed in this session (no test-result imports into Production, per instructions). The import path is unchanged from the existing single `supabase.rpc("import_replay_series", { payload })` call.
- Remaining: normalized demo storage / public display is implemented and unit-tested; live authenticated verification is subsequent integration work.