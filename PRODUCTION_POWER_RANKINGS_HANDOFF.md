# Production Power Rankings Backend Rollout — Supabase Handoff

> Status: **NOT EXECUTED.** This environment has no database/service-role
> access (see "Access restriction" below). This document is the precise
> handoff for an operator with Supabase admin access to complete the rollout.
> It was written from direct anon-key probes of both projects on 2026-09-15.

## 1. Verified current state (anon-key probes)

### QA staging — `cftqktyaceupqxwjtngi` (reference deployment)
- `power_ranking_editions.ranking_type` column: **EXISTS**
  (sample row: `ranking_type = "regular_season"`, `status = "published"`).
- `generate_preseason_power_rankings(payload jsonb)`: **EXISTS** (auth-gated → 42501).
- `get_preseason_power_ranking_draft(payload jsonb)`: **EXISTS** (auth-gated → 42501).
- `publish_preseason_power_rankings(payload jsonb)`: **EXISTS** (auth-gated → 42501).
- `recalculate_team_power_rankings(payload jsonb)`: **EXISTS**, accepts
  `{ payload: { season_id, ranking_date? } }` (auth-gated → 42501).

### Production — `dmaektzfbndubmbrbfjq` (target)
- `power_ranking_editions.ranking_type` column: **ABSENT**
  (Postgres 42703: `column power_ranking_editions.ranking_type does not exist`).
- `generate_preseason_power_rankings`: **NOT FOUND** (PGRST202).
- `get_preseason_power_ranking_draft`: **NOT FOUND** (PGRST202).
- `publish_preseason_power_rankings`: **NOT FOUND** (PGRST202).
- `recalculate_team_power_rankings(payload jsonb)`: **EXISTS**, accepts
  `{ payload: { season_id, ranking_date? } }` (auth-gated → 42501).
- `power_ranking_editions` table: **EXISTS** (0 rows visible to anon — RLS).

## 2. What must be deployed to Production

Apply the **same reviewed preseason migration already applied to QA**. That
migration source is **not committed in this repository** (the only migration
here is `003_players_discord_username.sql`). The operator must reuse the QA
migration artifact directly — do not rewrite it from this frontend repo.

Deploy:
1. `ALTER TABLE power_ranking_editions ADD COLUMN ranking_type text` with a
   default/check constraining values to `regular_season` / `preseason`.
2. `generate_preseason_power_rankings(payload jsonb)`
3. `get_preseason_power_ranking_draft(payload jsonb)`
4. `publish_preseason_power_rankings(payload jsonb)`
5. Grants + RLS so:
   - Verified administrators can call all three RPCs.
   - `get_preseason_power_ranking_draft` returns draft/preview editions only
     (never published), private to admins.
   - Published editions remain publicly readable via the existing
     `status = 'published'` query.
6. Backfill existing `power_ranking_editions` rows to
   `ranking_type = 'regular_season'` (do not change scores/ordering).

After applying, reload the PostgREST schema cache (Supabase does this
automatically on migration; otherwise `NOTIFY pgrst, 'reload schema'`).

## 3. Frontend contract to preserve (already implemented — do not change)

Generation:
```jsonc
{ "payload": { "season_id": "<uuid>", "request_id": "<uuid>", "ranking_date": "<optional YYYY-MM-DD>" } }
```
Draft retrieval (exactly one identifier):
```jsonc
{ "payload": { "season_id": "<uuid>" } }   // or { "payload": { "edition_id": "<uuid>" } }
```
Publication:
```jsonc
{ "payload": { "edition_id": "<uuid>", "input_fingerprint": "<server fingerprint>", "confirmation": "<exact server required_confirmation>", "request_id": "<uuid>" } }
```
Required response fields: `publication_state`, `can_publish`, `blockers`
(objects with `message`/`code`/`team_name`/`player_name`), `required_confirmation`,
`input_fingerprint`, `edition_id`, `ranking_type`, `ranking_date`, `entries`
(each with `rank`, `tie_position`, `is_tied`, `combined_starter_mmr`, `score`,
`season_team_id`, team identity, starter details). Return `null` when no saved
draft exists; preserve genuine authorization/retrieval errors.

## 4. Manual regular-season recalculation — the Monday guard

**Existing function:** `recalculate_team_power_rankings(payload jsonb)`
(verified present on BOTH QA and Production; accepts
`{ payload: { season_id, ranking_date? } }`).

**Offending validation:** the function raises `ranking_date must be a Monday`
when `ranking_date` is supplied and is not a Monday.

**Frontend change already made (no further frontend work needed):** the admin
"Recalculate Current Edition" action now calls
`recalculate_team_power_rankings({ payload: { season_id } })` and **omits
`ranking_date`** for manual recalculation
(`src/pages/admin/AdminPowerRankings.tsx` → `recalculatePowerRankings({ seasonId })`;
`src/lib/supabase/powerRankings.ts` omits `ranking_date` from the payload when
not provided). The automatic Monday cron is server-side and unaffected.

**Required backend behavior to verify/confirm:** when `ranking_date` is
omitted/NULL, the function must use the server's current America/New_York date
as the data cutoff (so newly eligible published results after Monday are
included) and must NOT raise the Monday guard. The weekly edition label
(`ranking_date`, a Monday) must remain distinct from the calculation timestamp.

**IMPORTANT — not yet verified:** because `recalculate_team_power_rankings` is
auth-gated (returns 42501 to the anon key), this environment **cannot** confirm
whether omitting `ranking_date` actually bypasses the Monday guard. An
authenticated administrator must run a manual recalculation on a non-Monday
against QA (and after rollout, Production) and confirm success. If the guard
still fires when `ranking_date` is NULL, the function body must be updated so a
NULL `ranking_date` skips the Monday check and defaults to the current
America/New_York date.

## 5. Access restriction (why this was not executed)

This is a browser-only frontend environment. It contains:
- Only the publishable (anon) Supabase key — by design
  (`src/lib/supabase/client.ts`, `src/lib/supabase/config.ts`).
- No `SUPABASE_SERVICE_ROLE_KEY`, no `DATABASE_URL`/`SUPABASE_DB_URL`,
  no `SUPABASE_ACCESS_TOKEN`.
- No `supabase` CLI and no `psql` installed.

Applying schema migrations or deploying PL/pgSQL functions requires one of:
the Supabase CLI + access token, a postgres/service-role connection string, or
manual application in the Supabase Dashboard SQL editor. **None are available
here.** No database changes were made (and none could be).

## 6. Targeted verification to run after deployment (by an operator/admin)

Using an authenticated verified-administrator session (NOT the service role as
proof of RLS):
- [ ] `power_ranking_editions.ranking_type` column exists on Production.
- [ ] All three preseason RPCs callable by a verified admin; denied for anon
      (42501) and for non-admin sessions.
- [ ] `get_preseason_power_ranking_draft` returns `null` for a season with no
      draft; returns draft+entries for a generated draft; does NOT return
      published editions.
- [ ] Generation saves a blocked draft (blockers returned, draft persisted).
- [ ] Publication with the exact `required_confirmation` + `input_fingerprint`
      returns `publication_state: "published"`, `can_publish: false`.
- [ ] Repeat publication with the same `request_id` is safe (no duplicate
      edition).
- [ ] Stale fingerprint (changed roster/rating/cap) → 40001, requires
      regeneration.
- [ ] `combined_starter_mmr` uses the season's configured `starter_mmr_cap`;
      `score` is the percentage of that cap.
- [ ] Manual `recalculate_team_power_rankings({ payload: { season_id } })`
      succeeds on a **non-Monday** and includes results published after the
      most recent Monday.
- [ ] Existing regular-season published editions still read correctly on the
      public site.
- [ ] Use a transaction-rolled-back fixture; leave no test rankings/records in
      Production. Do not publish a real Season 8 edition during verification.
