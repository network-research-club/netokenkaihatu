-- Atomically ends the authenticated user's SSH test session and returns its VM
-- to the available pool. Server-only; browsers cannot execute this RPC.

create or replace function public.release_ssh_test_session(
  p_user_id uuid,
  p_end_reason text default 'USER_ENDED'
)
returns table (
  session_id uuid,
  vm_instance_id uuid,
  released boolean
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  selected_session public.learning_sessions%rowtype;
  selected_allocation public.vm_allocations%rowtype;
begin
  if p_end_reason is null
    or char_length(p_end_reason) < 1
    or char_length(p_end_reason) > 200
  then
    raise exception 'INVALID_END_REASON' using errcode = 'P0001';
  end if;

  select session.*
  into selected_session
  from public.learning_sessions as session
  where session.user_id = p_user_id
    and session.lesson_id = 'ssh-test'
    and session.status in ('starting', 'active', 'ending')
  order by session.started_at desc
  for update
  limit 1;

  if not found then
    return;
  end if;

  select allocation.*
  into selected_allocation
  from public.vm_allocations as allocation
  where allocation.learning_session_id = selected_session.id
    and allocation.user_id = p_user_id
    and allocation.status in ('active', 'releasing')
  for update;

  if not found then
    update public.learning_sessions
    set
      status = 'ended',
      ended_at = now(),
      end_reason = p_end_reason,
      last_activity_at = now()
    where id = selected_session.id;

    return query
    select selected_session.id, null::uuid, false;
    return;
  end if;

  -- Lock every unfinished job so a worker cannot claim a queued job while the
  -- allocation is being released.
  perform 1
  from public.command_jobs as job
  where job.learning_session_id = selected_session.id
    and job.status in ('queued', 'running')
  for update;

  if exists (
    select 1
    from public.command_jobs as job
    where job.learning_session_id = selected_session.id
      and job.status = 'running'
  ) then
    raise exception 'SESSION_HAS_RUNNING_JOB' using errcode = 'P0001';
  end if;

  update public.command_jobs
  set
    status = 'cancelled',
    completed_at = now(),
    worker_error_code = 'SESSION_ENDED'
  where learning_session_id = selected_session.id
    and status = 'queued';

  update public.vm_allocations
  set
    status = 'released',
    release_requested_at = coalesce(release_requested_at, now()),
    released_at = now()
  where id = selected_allocation.id;

  update public.vm_instances
  set status = 'available'
  where id = selected_allocation.vm_instance_id
    and status in ('allocating', 'ready', 'in_use', 'releasing', 'resetting');

  update public.learning_sessions
  set
    status = 'ended',
    ended_at = now(),
    end_reason = p_end_reason,
    last_activity_at = now()
  where id = selected_session.id;

  return query
  select selected_session.id, selected_allocation.vm_instance_id, true;
end;
$$;

revoke all on function public.release_ssh_test_session(uuid, text)
  from public, anon, authenticated;
grant execute on function public.release_ssh_test_session(uuid, text)
  to service_role;
