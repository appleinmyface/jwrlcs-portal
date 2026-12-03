-- The Discord worker installs its own multi-job snapshot function. Change only
-- the team-role season filter, preserving the installed worker's other jobs,
-- grants, and function identity. Portal-only databases do not have the worker.
do $migration$
declare
  snapshot_fn regprocedure;
  definition text;
  old_filter constant text := $old$and s.status='active' and s.publication_state='published' and st.publication_state='published'$old$;
  new_filter constant text := $new$and s.status in ('active','playoffs') and s.publication_state='published' and st.publication_state='published'$new$;
  role_start integer;
  next_job integer;
  role_block text;
begin
  if to_regtype('private.discord_outbox') is null then return; end if;
  snapshot_fn := to_regprocedure('private.discord_job_snapshot(private.discord_outbox)');
  if snapshot_fn is null then
    raise exception 'Discord outbox exists but its snapshot function is missing';
  end if;
  definition := pg_get_functiondef(snapshot_fn);
  role_start := strpos(definition, $branch$elsif p_job.kind='role' then$branch$);
  next_job := strpos(substr(definition,role_start+1), 'elsif p_job.kind');
  if role_start=0 or next_job=0 then raise exception 'Unrecognized Discord role branch'; end if;
  role_block := substr(definition,role_start,next_job);
  if strpos(role_block,new_filter)>0 and strpos(role_block,old_filter)=0 then return; end if;
  if (length(role_block)-length(replace(role_block,old_filter,''))) <> length(old_filter) then
    raise exception 'Unrecognized Discord role season filter';
  end if;
  execute overlay(definition placing replace(role_block,old_filter,new_filter) from role_start for next_job);
end;
$migration$;
