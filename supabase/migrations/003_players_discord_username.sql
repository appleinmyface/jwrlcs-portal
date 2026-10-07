-- ───────────────────────────────────────────────────────────────────────────
-- JWRLCS additive migration: add optional discord_username to public.players.
--
-- This migration ONLY adds one nullable column + a length check constraint +
-- a normalized unique index. It does NOT recreate any foundation tables, RLS
-- policies, administrator_profiles, triggers, or existing migrations.
--
-- ⚠️  This SQL must be executed in the official JWRLCS Supabase project before
--     the Discord field can be saved. It is not applied automatically by the
--     frontend preview.
-- ───────────────────────────────────────────────────────────────────────────

alter table public.players
  add column if not exists discord_username text;

-- Length check: 1–100 chars after trimming (nullable allowed).
alter table public.players
  drop constraint if exists players_discord_username_length;

alter table public.players
  add constraint players_discord_username_length
  check (
    discord_username is null
    or char_length(btrim(discord_username)) between 1 and 100
  );

-- Case-insensitive, normalized unique index so two players cannot share the
-- same Discord username. Partial index so NULL / blank values are excluded.
create unique index if not exists players_discord_username_normalized_uidx
  on public.players (lower(btrim(discord_username)))
  where discord_username is not null
    and btrim(discord_username) <> '';
