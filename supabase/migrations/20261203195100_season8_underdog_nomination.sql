do $$
declare
  sid uuid; tid uuid; standing jsonb; standings jsonb;
begin
 select s.id,st.id into sid,tid from public.seasons s join public.season_teams st on st.season_id=s.id
 join public.teams t on t.id=st.team_id where s.season_number=8 and lower(t.name)='catalyst';
 if tid is null then return; end if;
 standings:=public.get_group_standings(jsonb_build_object('season_id',sid));
 select r into standing from jsonb_array_elements(standings->'group_a') r where (r->>'season_team_id')::uuid=tid;
 if standing is null or (standing->>'series_played')::int<>5 or (standing->>'qualified_for_playoffs')::boolean is not true then return; end if;
 insert into public.season_award_decisions(season_id,award,recipients,explanation,state,snapshot)
 values(sid,'underdogTeam',array[tid],format(
 'Catalyst was widely expected to miss the playoffs. They finished #%s in Group A with a %s–%s series record, a %s–%s game record and a goal differential of %s.',
 standing->>'group_rank',standing->>'series_wins',standing->>'series_losses',standing->>'game_wins',standing->>'game_losses',standing->>'goal_differential'),
 'draft',jsonb_build_object('version','additional-v1','standing',standing))
 on conflict(season_id,award) do nothing;
end $$;
