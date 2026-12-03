create or replace function private.check_award_decision() returns trigger language plpgsql set search_path='' as $$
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
 elsif new.award='mostImproved' then
   if cardinality(new.recipients) <> 1 or new.snapshot->>'selection' is distinct from 'manual' then
     raise exception 'Select one Most Improved player and save a manual draft';
   end if;
   standings := public.get_group_standings(jsonb_build_object('season_id',sid));
   select exists(
     select from public.roster_memberships rm
     join jsonb_array_elements((standings->'group_a') || (standings->'group_b')) r
       on (r->>'season_team_id')::uuid=rm.season_team_id
     where rm.season_id=sid and rm.player_id=new.recipients[1]
       and rm.publication_state='published' and rm.membership_status='active' and rm.ended_at is null
       and (r->>'qualified_for_playoffs')::boolean
       and exists (
         select from public.player_game_statistics ps
         join public.games g on g.id=ps.game_id join public.matches m on m.id=g.match_id
         where ps.player_id=rm.player_id and ps.season_team_id=rm.season_team_id
           and m.season_id=sid and m.phase='group' and m.status='completed' and g.status='completed'
           and m.publication_state='published' and g.publication_state='published'
       )
   ) into eligible;
   if not eligible then raise exception 'Select a regular-season player on a playoff-qualified roster'; end if;
   if new.state <> 'draft' and exists(select from public.matches m where m.season_id=sid and m.phase='group'
       and m.status not in ('completed','cancelled','canceled','void','invalidated','overturned'))
     then raise exception 'Regular season is incomplete'; end if;
   select array[p.display_name] into names from public.players p where p.id=new.recipients[1];
 else
   if new.award='draftSteal' and exists(
     select from public.roster_memberships rm where rm.season_id=sid and rm.is_captain
       and rm.publication_state='published' and rm.player_id=any(new.recipients)
   ) then raise exception 'Season captains are ineligible for Draft Steal'; end if;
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
