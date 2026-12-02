-- Store explicit staff approval with the pickup. Existing membership audit records identify the actor.
alter table public.roster_memberships add column playoff_emergency_approved boolean not null default false;

create or replace function private.enforce_playoff_pickup()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  season_phase text;
begin
  if new.ended_at is not null or new.membership_status not in ('active','proposed')
     or new.membership_role not in ('starter','substitute') then return new; end if;

  if tg_op = 'UPDATE' then
    if old.ended_at is null and old.membership_status in ('active','proposed')
       and old.membership_role in ('starter','substitute') and
       (old.player_id, old.season_team_id, old.season_id) = (new.player_id, new.season_team_id, new.season_id)
       then return new; end if;
  end if;
  select status into strict season_phase from public.seasons where id = new.season_id for share;
  if season_phase <> 'playoffs' then return new; end if;

  -- Only the just-closed interval for this same player, team and instant qualifies as a swap.
  if tg_op = 'INSERT' and exists (
    select 1 from public.roster_memberships r
    where r.id = nullif(current_setting('jwrlcs.swap_previous_membership', true), '')::uuid
      and (r.player_id,r.season_team_id,r.season_id,r.ended_at) =
          (new.player_id,new.season_team_id,new.season_id,new.joined_at)
      and r.membership_status='inactive' and r.membership_role in ('starter','substitute')
      and r.membership_role <> new.membership_role
  ) then return new; end if;
  if tg_op = 'INSERT' and new.playoff_emergency_approved and private.is_verified_admin() is true then
    return new;
  end if;
  raise exception 'New playoff pickups require a league-approved emergency. Use Add Player to record the exception.' using errcode='23514';
end;
$$;
create trigger roster_playoff_pickup before insert or update on public.roster_memberships
for each row execute function private.enforce_playoff_pickup();

-- Captain replacement must roll back if any part of the new membership is rejected.
create or replace function private.handoff_on_captain_insert()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if private.is_verified_admin() is true then
    perform 1 from public.season_teams where id = new.season_team_id for update;
    update public.roster_memberships set is_captain = false where season_team_id = new.season_team_id
      and is_captain and ended_at is null and membership_status in ('proposed','active');
  end if;
  return new;
end;
$$;
create trigger roster_replace_captain before insert on public.roster_memberships
for each row when (new.is_captain and new.ended_at is null and new.membership_status in ('active','proposed'))
execute function private.handoff_on_captain_insert();

create or replace function public.swap_roster_roles(
  p_season_id uuid, p_season_team_id uuid,
  p_starter_id uuid, p_substitute_id uuid,
  p_starter_revision timestamptz, p_substitute_revision timestamptz,
  p_transfer_captain boolean
) returns jsonb
language plpgsql security invoker set search_path = '' set lock_timeout = '5s'
as $$
declare
  league public.seasons%rowtype;
  team public.season_teams%rowtype;
  starter public.roster_memberships%rowtype;
  sub public.roster_memberships%rowtype;
  prior public.roster_memberships%rowtype;
  batch uuid := gen_random_uuid();
  effective timestamptz;
  closed_revision timestamptz;
  new_membership uuid;
  next_role text;
  event_state text;
  receipt record;
  missing_ratings integer;
begin
  if auth.uid() is null or private.is_verified_admin() is not true then
    raise exception 'A verified league administrator is required.' using errcode = '42501';
  end if;
  if p_starter_id is null or p_substitute_id is null or p_starter_id = p_substitute_id
     or p_starter_revision is null or p_substitute_revision is null or p_transfer_captain is null then
    raise exception 'Select two distinct current roster memberships and reload their revisions.' using errcode = '22023';
  end if;

  select * into strict league from public.seasons where id = p_season_id for share;
  select * into strict team from public.season_teams
    where id = p_season_team_id and season_id = p_season_id for update;

  -- Old membership IDs can participate in exactly one swap. A retry after a
  -- lost response returns that transaction, even if the window has since closed.
  select a.transaction_batch_id, a.effective_at into receipt
    from public.transactions a join public.transactions b using (transaction_batch_id)
    where a.season_id = league.id and b.season_id = league.id
      and a.to_season_team_id = team.id and b.to_season_team_id = team.id
      and a.transaction_type = 'substitution' and b.transaction_type = 'substitution'
      and a.previous_roster_membership_id = p_starter_id and b.previous_roster_membership_id = p_substitute_id
      and a.details @> jsonb_build_object('action','roster_role_swap','previous_role','starter',
            'transfer_captain',p_transfer_captain)
      and b.details @> jsonb_build_object('action','roster_role_swap','previous_role','substitute')
      and (a.details->>'previous_revision')::timestamptz = p_starter_revision
      and (b.details->>'previous_revision')::timestamptz = p_substitute_revision;
  if found then
    return jsonb_build_object('batch_id',receipt.transaction_batch_id,'effective_at',receipt.effective_at,'already_applied',true);
  end if;

  -- Serialize with the existing database trigger that enforces role counts and
  -- the sum of official starter MMR, including proposed starters.
  perform pg_advisory_xact_lock(hashtextextended('jwrlcs:starter-mmr:' || team.id::text, 0));
  perform 1 from public.matches
    where season_id = league.id and team.id in (home_season_team_id,away_season_team_id)
      and status in ('scheduled','postponed','in_progress')
    order by id for update;
  -- A partially entered game can start a series before the match is marked in progress.
  perform 1 from public.games g join public.matches m on m.id = g.match_id
    where m.season_id = league.id and team.id in (m.home_season_team_id,m.away_season_team_id)
      and m.status in ('scheduled','postponed','in_progress')
    order by g.id for update of g;
  perform 1 from public.roster_memberships
    where id in (p_starter_id,p_substitute_id) and season_team_id = team.id
    order by id for update;
  select * into starter from public.roster_memberships
    where id=p_starter_id and season_id=league.id and season_team_id=team.id;
  select * into sub from public.roster_memberships
    where id=p_substitute_id and season_id=league.id and season_team_id=team.id;
  effective := clock_timestamp();
  if starter.id is null or sub.id is null or starter.player_id = sub.player_id
     or starter.membership_role <> 'starter' or sub.membership_role <> 'substitute'
     or starter.membership_status <> 'active' or sub.membership_status <> 'active'
     or starter.ended_at is not null or sub.ended_at is not null
     or starter.joined_at is null or sub.joined_at is null
     or greatest(starter.joined_at,sub.joined_at) > effective
     or starter.updated_at is distinct from p_starter_revision or sub.updated_at is distinct from p_substitute_revision then
    raise exception 'The selected roster changed. Reload it and select both players again.' using errcode = '40001';
  end if;
  if p_transfer_captain is distinct from starter.is_captain then
    raise exception 'Review the captain assignment before exchanging these roles.' using errcode = '23514';
  end if;
  if league.status in ('draft','completed','archived') then
    raise exception 'Role swaps are unavailable for draft or closed seasons.' using errcode = '23514';
  end if;
  if exists (select 1 from public.matches m where m.season_id=league.id
    and team.id in (m.home_season_team_id,m.away_season_team_id)
    and (m.status='in_progress' or (m.status in ('scheduled','postponed')
      and (m.home_series_wins > 0 or m.away_series_wins > 0
        or exists (select 1 from public.games g where g.match_id=m.id and g.status in ('completed','in_progress')))))) then
    raise exception 'Finish the ongoing series before changing its lineup.' using errcode = '23514';
  end if;

  if league.starter_mmr_cap is not null then
    -- Hold the official ratings through both inserts. The existing roster trigger
    -- enforces the cap; also account for missing ratings on older starter rows.
    select count(*) filter (where lineup.official_jwrl_rating is null) into missing_ratings
    from (
      select p.official_jwrl_rating
      from public.roster_memberships r join public.players p on p.id = r.player_id
      where r.season_team_id = team.id and r.ended_at is null
        and r.membership_status in ('proposed','active')
        and (r.id = sub.id or (r.membership_role = 'starter' and r.id <> starter.id))
      order by p.id for share of p
    ) lineup;
    if missing_ratings > 0 then
      raise exception 'Every proposed starter needs an official JWRL rating to check the season cap.' using errcode = '23514';
    end if;
  end if;

  update public.roster_memberships set ended_at=effective, membership_status='inactive'
    where id in (starter.id,sub.id);
  foreach prior in array array[starter,sub] loop
    next_role := case prior.membership_role when 'starter' then 'substitute' else 'starter' end;
    select updated_at into strict closed_revision from public.roster_memberships where id=prior.id;
    perform set_config('jwrlcs.swap_previous_membership', prior.id::text, true);
    insert into public.roster_memberships (
      season_id,season_team_id,player_id,membership_role,membership_status,is_captain,joined_at,
      official_rating_at_signing,contract_mmr,signing_baseline_mmr,contract_length_seasons,
      contract_expires_after_season_id,breakout_threshold_mmr,breakout_status,notes,publication_state,published_at
    ) values (
      league.id,team.id,prior.player_id,next_role,'active',next_role='starter' and p_transfer_captain,effective,
      prior.official_rating_at_signing,prior.contract_mmr,prior.signing_baseline_mmr,prior.contract_length_seasons,
      prior.contract_expires_after_season_id,prior.breakout_threshold_mmr,prior.breakout_status,prior.notes,
      prior.publication_state,case when prior.publication_state='published' then effective end
    ) returning id into new_membership;

    perform set_config('jwrlcs.swap_previous_membership', '', true);
    event_state := case when prior.publication_state='published' and team.publication_state='published'
      and league.publication_state='published' and exists (
        select 1 from public.players p where p.id=prior.player_id and p.publication_state='published'
      ) then 'published' else 'draft' end;
    insert into public.transactions (
      season_id,transaction_batch_id,transaction_type,player_id,to_season_team_id,roster_membership_id,
      occurred_at,effective_at,summary,details,publication_state,published_at,created_by
    ) values (
      league.id,batch,'substitution',prior.player_id,team.id,new_membership,effective,effective,
      'Roster role changed from ' || prior.membership_role || ' to ' || next_role || '.',
      jsonb_build_object('action','roster_role_swap','previous_role',prior.membership_role,
        'destination_role',next_role,'previous_membership_id',prior.id,'previous_revision',prior.updated_at,
        'closed_revision',closed_revision,'transfer_captain',p_transfer_captain),
      event_state,case when event_state='published' then effective end,auth.uid()
    );
  end loop;
  return jsonb_build_object('batch_id',batch,'effective_at',effective,'already_applied',false);
end;
$$;

revoke all on function public.swap_roster_roles(uuid,uuid,uuid,uuid,timestamptz,timestamptz,boolean) from public, anon;
grant execute on function public.swap_roster_roles(uuid,uuid,uuid,uuid,timestamptz,timestamptz,boolean) to authenticated;
