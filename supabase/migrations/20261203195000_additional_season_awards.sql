-- Staff decisions are private until explicitly published. Each published row is
-- the season's immutable record, independent of later team names or stats.
create table public.season_award_decisions (
  season_id uuid not null references public.seasons, award text not null
    check (award in ('underdogTeam','mostImproved','clutchPlayer','bestTeamCaptain','draftSteal','finalsMvp')),
  recipients uuid[] not null check (cardinality(recipients)>0),
  names text[] not null default '{}', explanation text not null check (length(trim(explanation))>0),
  state text not null check (state in ('draft','approved','published')), revision integer not null default 1,
  snapshot jsonb not null default '{}', primary key(season_id,award)
);
alter table public.season_award_decisions enable row level security;
revoke all on public.season_award_decisions from public,anon,authenticated;
grant select on public.season_award_decisions to anon,authenticated;
grant insert,update on public.season_award_decisions to authenticated;
create policy published_awards on public.season_award_decisions for select using
  (state='published' and exists(select from public.seasons s where s.id=season_id and s.publication_state='published'));
create policy administer_awards on public.season_award_decisions to authenticated
  using ((select private.is_verified_admin())) with check ((select private.is_verified_admin()));

create table private.season_award_history (
 id bigint generated always as identity primary key, at timestamptz default now(),
 actor uuid, relation text not null, record jsonb not null
);
revoke all on private.season_award_history from public,anon,authenticated;
create function private.log_award_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into private.season_award_history(actor,relation,record) values(auth.uid(),tg_table_name,to_jsonb(new));
 return new;
end $$;
create trigger log_decision after insert or update on public.season_award_decisions for each row execute function private.log_award_change();

create function private.check_award_decision() returns trigger language plpgsql set search_path='' as $$
declare standings jsonb; eligible boolean; names text[]; ranked_ids uuid[]; champion uuid; sid uuid := new.season_id;
begin
 if tg_op='INSERT' then
   if new.state<>'draft' then raise exception 'Save a draft first'; end if;
   new.revision:=1;
 else
   if (new.season_id,new.award)<>(old.season_id,old.award) or old.state='published' then raise exception 'Published awards and award identity are immutable'; end if;
   if new.state='approved' and old.state<>'draft' or new.state='published' and old.state<>'approved' then raise exception 'Review and approve the draft before publication'; end if;
   if new.state<>'draft' and (new.recipients,new.explanation,new.snapshot) is distinct from (old.recipients,old.explanation,old.snapshot) then raise exception 'Save changes as a draft first'; end if;
   new.revision:=old.revision+1;
 end if;
 if new.award='underdogTeam' then
   if cardinality(new.recipients)<>1 then raise exception 'Select one eligible team'; end if;
   standings:=public.get_group_standings(jsonb_build_object('season_id',sid));
   select exists(select from jsonb_array_elements((standings->'group_a')||(standings->'group_b')) r
     where (r->>'season_team_id')::uuid=new.recipients[1] and (r->>'qualified_for_playoffs')::boolean
     and (r->>'series_played')::int>0 and (r->>'series_played')::int >=
       (select count(*)-1 from public.season_teams st where st.season_id=sid and st.group_code=r->>'group_code' and st.publication_state='published')) into eligible;
   if not eligible or exists(select from public.matches m where m.season_id=sid and m.phase='group'
     and new.recipients[1] in (m.home_season_team_id,m.away_season_team_id) and m.status not in ('completed','cancelled','canceled','void','invalidated','overturned'))
     then raise exception 'The team must finish group play and qualify for playoffs'; end if;
   select array[t.name] into names from public.season_teams st join public.teams t on t.id=st.team_id where st.id=new.recipients[1] and st.season_id=sid;
 else
   if new.snapshot->>'version' is distinct from 'additional-v1' or jsonb_typeof(new.snapshot->'ranking') is distinct from 'array'
     then raise exception 'Calculated award requires its ranking snapshot'; end if;
   -- Reconstruct the eligible winning tie group from the full-precision review.
   with scored as (
     select (r->>'id')::uuid id,
       dense_rank() over(order by (r->>'score')::double precision desc,
        (r#>>'{lines,0,points}')::double precision desc,(r#>>'{lines,1,points}')::double precision desc,
        (r->>'games')::integer desc,(r->>'series')::integer desc) position
     from jsonb_array_elements(new.snapshot->'ranking') r where r->>'restriction' is null
   ) select array_agg(id order by id) into ranked_ids from scored where position=1;
   if ranked_ids is distinct from (select array_agg(id order by id) from unnest(new.recipients) id)
     then raise exception 'Recipients must match the calculated leaders'; end if;
   if new.award='finalsMvp' then
     select m.winner_season_team_id into champion from public.matches m where m.season_id=sid and m.bracket_side='grand_final'
       and m.status='completed' and m.publication_state='published' and
       (m.round_number=2 or (m.round_number=1 and m.winner_season_team_id=m.home_season_team_id))
       order by m.round_number desc limit 1;
     if champion is null or exists(select from jsonb_array_elements(new.snapshot->'ranking') r
       where (r->>'id')::uuid=any(new.recipients) and (r->>'team')::uuid is distinct from champion)
       then raise exception 'A champion and eligible Finals participants are required'; end if;
   elsif exists(select from public.matches m where m.season_id=sid and m.phase='group'
       and m.status not in ('completed','cancelled','canceled','void','invalidated','overturned'))
       then raise exception 'Regular season is incomplete'; end if;
   select array_agg(p.display_name order by u.n) into names from unnest(new.recipients) with ordinality u(id,n) join public.players p on p.id=u.id;
 end if;
 if names is null or cardinality(names)<>cardinality(new.recipients) then raise exception 'Unknown recipient'; end if;
 new.names:=names;
 return new;
end $$;
create trigger check_award before insert or update on public.season_award_decisions for each row execute function private.check_award_decision();

-- An owner verifies which player (if any) an administrator represents.
create table public.award_evaluator_identities (
 user_id uuid primary key references public.administrator_profiles(user_id),
 player_id uuid references public.players, source text not null check(length(trim(source))>0)
);
create table public.award_draft_evidence (
 season_id uuid not null references public.seasons, player_id uuid not null references public.players,
 drafted boolean not null, mmr integer, source text not null check(length(trim(source))>0),
 check ((drafted and mmr>0 and mmr is not null) or (not drafted and mmr is null)), primary key(season_id,player_id)
);
create table public.award_leadership_reviews (
 season_id uuid not null references public.seasons, player_id uuid not null references public.players,
 evaluator uuid not null default auth.uid(), rubric integer[] not null check(cardinality(rubric)=5 and array_position(rubric,null) is null and 0<=all(rubric) and 5>=all(rubric)),
 notes text not null check(length(trim(notes))>0), primary key(season_id,player_id,evaluator)
);
alter table public.award_evaluator_identities enable row level security;
alter table public.award_draft_evidence enable row level security;
alter table public.award_leadership_reviews enable row level security;
revoke all on public.award_evaluator_identities, public.award_draft_evidence,public.award_leadership_reviews from public,anon,authenticated;
grant select,insert,update on public.award_evaluator_identities,public.award_draft_evidence,public.award_leadership_reviews to authenticated;
create policy evaluator_read on public.award_evaluator_identities for select to authenticated using ((select private.is_verified_admin()));
create policy evaluator_owner on public.award_evaluator_identities to authenticated using
  ((select private.is_verified_admin()) and exists(select from public.administrator_profiles where user_id=auth.uid() and administrator_role='owner'))
  with check ((select private.is_verified_admin()) and exists(select from public.administrator_profiles where user_id=auth.uid() and administrator_role='owner'));
create policy staff_evidence on public.award_draft_evidence to authenticated using ((select private.is_verified_admin())) with check ((select private.is_verified_admin()));
create policy staff_reviews on public.award_leadership_reviews to authenticated using
  ((select private.is_verified_admin()) and evaluator=auth.uid()) with check ((select private.is_verified_admin()) and evaluator=auth.uid());
create function private.check_leadership_review() returns trigger language plpgsql set search_path='' as $$
declare reviewer uuid;
begin
 select player_id into strict reviewer from public.award_evaluator_identities where user_id=auth.uid();
 if new.evaluator<>auth.uid() or reviewer=new.player_id or exists(
   select from public.roster_memberships a join public.roster_memberships b using(season_id,season_team_id)
   where a.season_id=new.season_id and a.player_id=reviewer and b.player_id=new.player_id)
   then raise exception 'Independent evaluator required'; end if;
 if not exists(select from public.roster_memberships where season_id=new.season_id and player_id=new.player_id and is_captain) then raise exception 'Select a verified captain'; end if;
 return new;
end $$;
create trigger independent_review before insert or update on public.award_leadership_reviews for each row execute function private.check_leadership_review();
create trigger log_reviews after insert or update on public.award_leadership_reviews for each row execute function private.log_award_change();
create trigger log_ratings after insert or update on public.award_draft_evidence for each row execute function private.log_award_change();
create trigger log_identities after insert or update on public.award_evaluator_identities for each row execute function private.log_award_change();

-- Expose only verified ratings and averaged, completed rubrics for published seasons.
create function public.additional_award_inputs(sid uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('ratings',coalesce((select jsonb_agg(jsonb_build_object('player_id',player_id,'mmr',mmr,'drafted',drafted)) from public.award_draft_evidence where season_id=sid),'[]'::jsonb),
 'leadership',coalesce((select jsonb_agg(to_jsonb(v)) from (select player_id, avg((select sum(n) from unnest(rubric)n)) as points,count(*) as evaluations
 from public.award_leadership_reviews where season_id=sid group by player_id) v),'[]'::jsonb))
 where exists(select from public.seasons where id=sid and publication_state='published');
$$;
revoke all on function public.additional_award_inputs(uuid) from public;
grant execute on function public.additional_award_inputs(uuid) to anon,authenticated;
