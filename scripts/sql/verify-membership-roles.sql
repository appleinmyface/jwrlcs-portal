-- Read-only staff check. Set the season ID below. Only published membership
-- IDs, role and version leave this query; never copy raw audit rows to the site.
with candidates as (
  select r.* from public.roster_memberships r
  where r.season_id = '282c14ee-9b11-4287-b324-11670122157c'
    and r.publication_state = 'published' and r.published_at is not null
    and exists (
      select 1 from public.player_game_statistics s
      join public.games g on g.id = s.game_id join public.matches m on m.id = g.match_id
      where (s.player_id,s.season_team_id,m.season_id) = (r.player_id,r.season_team_id,r.season_id)
        and m.phase = 'group' and m.status <> 'cancelled' and m.publication_state = 'published'
        and g.status = 'completed' and g.publication_state = 'published'
        and g.played_at >= r.joined_at and (r.ended_at is null or g.played_at < r.ended_at)
        and g.played_at < r.updated_at
    )
), versions as (
  select r.id,r.season_id,r.updated_at,r.membership_role
  from candidates r join public.audit_log a
    on a.table_schema = 'public' and a.table_name = 'roster_memberships' and a.record_id = r.id
  group by r.id,r.season_id,r.created_at,r.updated_at,r.season_team_id,r.player_id,r.membership_role
  having count(*) filter (where a.action = 'insert') = 1
    and min((a.new_values->>'updated_at')::timestamptz) = r.created_at
    and max((a.new_values->>'updated_at')::timestamptz) = r.updated_at
    and bool_and(a.action in ('insert','update')
      and (a.new_values->>'season_id',a.new_values->>'season_team_id',a.new_values->>'player_id',a.new_values->>'membership_role')
        is not distinct from (r.season_id::text,r.season_team_id::text,r.player_id::text,r.membership_role)
      and (a.action = 'insert' or
        (a.old_values->>'season_id',a.old_values->>'season_team_id',a.old_values->>'player_id',a.old_values->>'membership_role')
        is not distinct from (r.season_id::text,r.season_team_id::text,r.player_id::text,r.membership_role)))
)
select coalesce(jsonb_agg(to_jsonb(v) order by v.id),'[]'::jsonb) as verified_versions from versions v;
