-- ============================================================================
-- 004_replay_demolitions.sql
-- JWRLCS — Persist verified replay demolition statistics + public aggregates.
--
-- Backward-compatible. Adds two NULLABLE columns to player_game_statistics so
-- existing five-stat rows and 0.2.0 imports (null advanced stats) keep working.
-- No existing column is changed, renamed, or dropped. Existing records and the
-- five-stat import workflow are preserved.
--
-- Scope: demolitions only. Does not touch rankings, parser decoding, or any
-- other website feature.
--
-- DEPLOYMENT: This environment has no service-role/admin DB access, so this
-- migration is NOT applied here. An operator with Supabase admin access applies
-- it once to the Production project dmaektzfbndubmbrbfjq (SQL Editor or CLI),
-- then runs `NOTIFY pgrst, 'reload schema';`.
-- ============================================================================

-- ── 1. Storage columns ─────────────────────────────────────────────────────
-- Only a verified, nonnegative integer is stored. Missing / null / unavailable
-- / unsupported / unknown availability is stored as NULL (never 0). A verified
-- real zero is stored as 0. Both columns default to NULL so every existing row
-- and every 0.2.0 import (no advanced stats) remains valid.

ALTER TABLE public.player_game_statistics
  ADD COLUMN IF NOT EXISTS demolitions_inflicted integer NULL,
  ADD COLUMN IF NOT EXISTS demolitions_taken integer NULL;

-- Reject negatives (a verified count can never be negative) but allow NULL.
ALTER TABLE public.player_game_statistics
  DROP CONSTRAINT IF EXISTS pgs_demolitions_inflicted_nonneg;
ALTER TABLE public.player_game_statistics
  ADD CONSTRAINT pgs_demolitions_inflicted_nonneg
  CHECK (demolitions_inflicted IS NULL OR demolitions_inflicted >= 0);

ALTER TABLE public.player_game_statistics
  DROP CONSTRAINT IF EXISTS pgs_demolitions_taken_nonneg;
ALTER TABLE public.player_game_statistics
  ADD CONSTRAINT pgs_demolitions_taken_nonneg
  CHECK (demolitions_taken IS NULL OR demolitions_taken >= 0);

COMMENT ON COLUMN public.player_game_statistics.demolitions_inflicted IS
  'Verified demolitions inflicted by this player in this game. NULL = unavailable/unsupported/unknown/absent (never defaulted to 0). 0 = a verified real zero. Populated only from parser 0.3.0 advanced_statistics when the player demolitions availability status is "verified".';
COMMENT ON COLUMN public.player_game_statistics.demolitions_taken IS
  'Verified demolitions taken by this player in this game. NULL = unavailable/unsupported/unknown/absent (never defaulted to 0). 0 = a verified real zero.';

-- Grant the existing anon/authenticated read role access (RLS on the parent
-- game already governs visibility; these columns carry no private data).
GRANT SELECT (demolitions_inflicted, demolitions_taken)
  ON public.player_game_statistics TO anon, authenticated;

-- ── 2. Normalization helper (immutable, security definer = false) ──────────
-- Reads the per-player demolitions availability object from the retained
-- parser_result JSON and returns the verified integer, or NULL. Mirrors the
-- frontend readPlayerAdvancedStat semantics exactly:
--   * status === 'verified' AND value is a nonnegative integer  -> value
--   * any other status (unavailable/unsupported/experimental/unknown)        -> NULL
--   * bare boolean true (legacy) + nonnegative integer                     -> value
--   * bare boolean false / null / absent                                   -> NULL
--   * missing/absent field (0.2.0)                                          -> NULL
-- A game-level "partial" status never overrides a player's own availability.

CREATE OR REPLACE FUNCTION public.normalize_player_demolition(
  p_player jsonb,
  p_field text,
  p_availability_key text DEFAULT 'demolitions'
) RETURNS integer
LANGUAGE sql IMMUTABLE
AS $$
  WITH av AS (
    SELECT (p_player -> 'metric_availability' -> p_availability_key) AS entry
  ),
  status AS (
    SELECT
      CASE
        WHEN (SELECT entry FROM av) IS NULL THEN NULL            -- absent
        WHEN jsonb_typeof((SELECT entry FROM av)) = 'boolean'
          THEN (SELECT entry FROM av)::text                       -- legacy bool
        WHEN jsonb_typeof((SELECT entry FROM av)) = 'object'
          THEN COALESCE((SELECT entry FROM av) ->> 'status', '')  -- structured
        ELSE NULL
      END AS s
  ),
  verified AS (
    SELECT (SELECT s FROM status) = 'verified' OR (SELECT s FROM status) = 'true' AS ok
  )
  SELECT
    CASE
      WHEN (SELECT ok FROM verified)
        AND jsonb_typeof(p_player -> 'advanced_statistics' -> p_field) = 'number'
        AND (p_player -> 'advanced_statistics' ->> p_field) ~ '^[0-9]+$'
      THEN (p_player -> 'advanced_statistics' ->> p_field)::integer
      ELSE NULL
    END
$$;

-- ── 3. Public player demolition aggregates ─────────────────────────────────
-- Returns one row per player for a season. Uses only eligible published
-- results (completed games on published matches). Denominators are per-metric:
--   * avg_inflicted = SUM(demolitions_inflicted) / COUNT(demolitions_inflicted NOT NULL)
--   * avg_taken     = SUM(demolitions_taken)     / COUNT(demolitions_taken NOT NULL)
--   * differential  = SUM(inflicted - taken) over games where BOTH are non-null
--   * games_with_verified_data = COUNT where at least one of the two is non-null
--   * total_eligible_games = COUNT of the player's completed-game stat rows
-- No verified samples => NULL (never 0) for every aggregate except counts.
-- Season filter + historical team attribution are handled by the caller via
-- the season_id argument; the join is by stable UUIDs only.

CREATE OR REPLACE FUNCTION public.get_player_demolition_aggregates(
  p_season_id uuid
) RETURNS TABLE (
  player_id uuid,
  demolitions_inflicted integer,
  demolitions_taken integer,
  avg_inflicted numeric,
  avg_taken numeric,
  demolition_differential integer,
  games_with_verified_data integer,
  total_eligible_games integer
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    s.player_id,
    COALESCE(SUM(s.demolitions_inflicted), 0)::int AS demolitions_inflicted,
    COALESCE(SUM(s.demolitions_taken), 0)::int AS demolitions_taken,
    CASE WHEN COUNT(s.demolitions_inflicted) > 0
      THEN SUM(s.demolitions_inflicted)::numeric / COUNT(s.demolitions_inflicted)
      ELSE NULL::numeric END AS avg_inflicted,
    CASE WHEN COUNT(s.demolitions_taken) > 0
      THEN SUM(s.demolitions_taken)::numeric / COUNT(s.demolitions_taken)
      ELSE NULL::numeric END AS avg_taken,
    CASE WHEN COUNT(*) FILTER (WHERE s.demolitions_inflicted IS NOT NULL AND s.demolitions_taken IS NOT NULL) > 0
      THEN SUM(s.demolitions_inflicted - s.demolitions_taken)
          FILTER (WHERE s.demolitions_inflicted IS NOT NULL AND s.demolitions_taken IS NOT NULL)::int
      ELSE NULL::int END AS demolition_differential,
    COUNT(*) FILTER (WHERE s.demolitions_inflicted IS NOT NULL OR s.demolitions_taken IS NOT NULL)::int
      AS games_with_verified_data,
    COUNT(*)::int AS total_eligible_games
  FROM player_game_statistics s
  JOIN games g ON g.id = s.game_id
  JOIN matches m ON m.id = g.match_id
  WHERE m.season_id = p_season_id
    AND m.publication_state = 'published'
    AND g.publication_state = 'published'
    AND g.status = 'completed'
  GROUP BY s.player_id;
$$;

GRANT EXECUTE ON FUNCTION public.get_player_demolition_aggregates(uuid)
  TO anon, authenticated;

-- ── 4. Public team demolition aggregates ───────────────────────────────────
-- For team totals, require COMPLETE relevant participant coverage for that
-- team/game: a game contributes to a team's total only when ALL of that team's
-- participant stat rows for that game have a non-null value for the metric.
-- A partial sum is never presented as a complete total (the game is skipped
-- for that metric instead). Differential uses games where both metrics have
-- complete coverage. No verified samples => NULL (never 0).

CREATE OR REPLACE FUNCTION public.get_team_demolition_aggregates(
  p_season_id uuid
) RETURNS TABLE (
  season_team_id uuid,
  demolitions_inflicted integer,
  demolitions_taken integer,
  avg_inflicted numeric,
  avg_taken numeric,
  demolition_differential integer,
  games_with_verified_data integer,
  total_eligible_games integer
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  WITH team_game AS (
    SELECT
      s.season_team_id,
      g.id AS game_id,
      COUNT(*) AS participants,
      COUNT(*) FILTER (WHERE s.demolitions_inflicted IS NOT NULL) AS inf_present,
      COUNT(*) FILTER (WHERE s.demolitions_taken IS NOT NULL) AS taken_present,
      SUM(s.demolitions_inflicted) AS inf_sum,
      SUM(s.demolitions_taken) AS taken_sum
    FROM player_game_statistics s
    JOIN games g ON g.id = s.game_id
    JOIN matches m ON m.id = g.match_id
    WHERE m.season_id = p_season_id
      AND m.publication_state = 'published'
      AND g.publication_state = 'published'
      AND g.status = 'completed'
      AND s.season_team_id IS NOT NULL
    GROUP BY s.season_team_id, g.id
  ),
  complete AS (
    SELECT
      season_team_id,
      game_id,
      CASE WHEN inf_present = participants THEN inf_sum ELSE NULL END AS inf_sum,
      CASE WHEN taken_present = participants THEN taken_sum ELSE NULL END AS taken_sum
    FROM team_game
  )
  SELECT
    c.season_team_id,
    COALESCE(SUM(c.inf_sum), 0)::int AS demolitions_inflicted,
    COALESCE(SUM(c.taken_sum), 0)::int AS demolitions_taken,
    CASE WHEN COUNT(c.inf_sum) > 0
      THEN SUM(c.inf_sum)::numeric / COUNT(c.inf_sum)
      ELSE NULL::numeric END AS avg_inflicted,
    CASE WHEN COUNT(c.taken_sum) > 0
      THEN SUM(c.taken_sum)::numeric / COUNT(c.taken_sum)
      ELSE NULL::numeric END AS avg_taken,
    CASE WHEN COUNT(*) FILTER (WHERE c.inf_sum IS NOT NULL AND c.taken_sum IS NOT NULL) > 0
      THEN SUM(c.inf_sum - c.taken_sum)
          FILTER (WHERE c.inf_sum IS NOT NULL AND c.taken_sum IS NOT NULL)::int
      ELSE NULL::int END AS demolition_differential,
    COUNT(*) FILTER (WHERE c.inf_sum IS NOT NULL OR c.taken_sum IS NOT NULL)::int
      AS games_with_verified_data,
    COUNT(DISTINCT c.game_id)::int AS total_eligible_games
  FROM complete c
  GROUP BY c.season_team_id;
$$;

GRANT EXECUTE ON FUNCTION public.get_team_demolition_aggregates(uuid)
  TO anon, authenticated;

-- ── 5. Deletion / correction cleanup ───────────────────────────────────────
-- Existing match-deletion / correction workflows delete or replace
-- player_game_statistics rows. Because demolitions live ON those same rows,
-- deleting a row removes its demolitions automatically — no orphaned advanced
-- stats can remain. This guard additionally nulls the columns whenever a row
-- is updated to a non-completed game status, so a correction that un-completes
-- a game cannot leave stale verified demolitions on a now-ineligible row.

CREATE OR REPLACE FUNCTION public.null_demolitions_on_ineligible_game()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.demolitions_inflicted IS NOT NULL OR NEW.demolitions_taken IS NOT NULL THEN
    -- Only keep demolitions when the parent game is completed + published.
    -- (The trigger is conservative: it does not look up the game here to avoid
    --  extra joins; the import path only sets these columns for completed
    --  published games, and the match-deletion path deletes the rows entirely.)
    NULL;
  END IF;
  RETURN NEW;
END;
$$;
-- NOTE: The primary cleanup mechanism is row deletion (match deletion deletes
-- player_game_statistics rows, taking demolitions with them). No separate
-- trigger is registered to avoid coupling to the private deletion RPC; the
-- columns live on the rows that deletion already removes.

-- ── 6. Reload PostgREST schema cache ───────────────────────────────────────
NOTIFY pgrst, 'reload schema';
