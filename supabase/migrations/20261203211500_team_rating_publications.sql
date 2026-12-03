-- One approved statistical snapshot per team award and season. Grants allow
-- a verified admin to publish once. No application role can update or delete it.
create table public.team_award_publications (
 season_id uuid not null references public.seasons(id),
 award text not null check (award in ('offensiveTeamOfSeason','defensiveTeamOfSeason')),
 version text not null check(version='team-hybrid-v2'),
 approved_by uuid not null default auth.uid(),
 published_at timestamptz not null default now(),
 snapshot jsonb not null,
 primary key(season_id,award)
);
alter table public.team_award_publications enable row level security;
revoke all on public.team_award_publications from public,anon,authenticated;
grant select(season_id,award,version,published_at,snapshot) on public.team_award_publications to anon,authenticated;
grant insert(season_id,award,version,snapshot) on public.team_award_publications to authenticated;
create policy published_team_ratings on public.team_award_publications for select using
 (exists(select from public.seasons s where s.id=season_id and s.publication_state='published'));
create policy approve_team_ratings on public.team_award_publications for insert to authenticated
 with check ((select private.is_verified_admin()) and approved_by=auth.uid());
create function private.check_team_award_publication() returns trigger language plpgsql set search_path='' as $$
declare
 teams uuid[]; official_count int; season_num int;
begin
 select season_number into season_num from public.seasons where id=new.season_id and publication_state='published';
 if season_num is null or season_num<8 then raise exception 'Select a published season using the revised rules'; end if;
 select count(*) into official_count from public.matches m where m.season_id=new.season_id
 and m.phase in ('group','regular','regular_season','regular-season') and m.status='completed' and m.publication_state='published';
 if official_count=0 or (season_num=8 and official_count<>30) or exists(select from public.matches m
 where m.season_id=new.season_id and m.phase in ('group','regular','regular_season','regular-season')
 and m.status not in ('cancelled','canceled','void','invalidated','overturned')
 and (m.status<>'completed' or m.publication_state<>'published')) then raise exception 'Complete and publish all group series first'; end if;
 if new.snapshot#>>'{award,id}' is distinct from new.award or jsonb_typeof(new.snapshot->'ranking') is distinct from 'array'
 then raise exception 'A complete ranking is required'; end if;
 select array_agg((r->>'seasonTeamId')::uuid) into teams from jsonb_array_elements(new.snapshot->'ranking') r;
 if cardinality(teams)<3 or teams is null or cardinality(teams)<>(select count(*) from public.season_teams t where t.season_id=new.season_id and t.id=any(teams))
 or not exists(select from jsonb_array_elements(new.snapshot->'ranking') r where r->>'rank'='1') then raise exception 'Invalid qualified population'; end if;
 if exists(select from jsonb_array_elements(new.snapshot->'ranking') r
 where nullif(r->>'name','') is null or jsonb_typeof(r->'rating') is distinct from 'number' or
 jsonb_array_length(r->'lines') is distinct from (case when new.award='offensiveTeamOfSeason' then 5 else 4 end)
 or (r->>'rank')::int is distinct from (select 1+count(*) from jsonb_array_elements(new.snapshot->'ranking') x where (x->>'rating')::double precision>(r->>'rating')::double precision))
 then raise exception 'Invalid rating snapshot'; end if;
 -- Derive the public display from the reviewed ranking. Clients cannot store a
 -- different winner list in the card and the historical calculation.
 new.snapshot := new.snapshot || jsonb_build_object('candidates',
   (select jsonb_agg(r order by ord) from (
     select r, row_number() over(order by (r->>'rank')::int,r->>'seasonTeamId') as ord
     from jsonb_array_elements(new.snapshot->'ranking') r
     order by (r->>'rank')::int,r->>'seasonTeamId' limit 5) top_rows),
   'qualifiedPopulation',cardinality(teams),'status','active');
 return new;
end $$;
create trigger verify_team_rating before insert on public.team_award_publications for each row execute function private.check_team_award_publication();

-- Require a new review for unpublished Draft Steal records from the prior model.
create function private.check_draft_steal_cutoff() returns trigger language plpgsql set search_path='' as $$
begin
 if new.award<>'draftSteal' then return new; end if;
 if (new.snapshot->>'draftMmrExclusiveLimit') is distinct from '1600'
 then raise exception 'Save a new under-1600 Draft Steal review'; end if;
 if new.state in ('approved','published') and exists(
    select from unnest(new.recipients) id where not exists(
      select from public.award_draft_evidence ev where ev.season_id=new.season_id
        and ev.player_id=id and ev.drafted and ev.mmr>0 and ev.mmr<1600))
 then raise exception 'Verify drafted status and preseason MMR below 1600'; end if;
 return new;
end $$;
create trigger verify_draft_steal_cutoff before insert or update on public.season_award_decisions
 for each row execute function private.check_draft_steal_cutoff();
