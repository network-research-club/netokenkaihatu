-- Learner-side session and command submission. The worker owns VM readiness.
alter table public.command_jobs add column request_id uuid;

create unique index command_jobs_session_request
  on public.command_jobs (learning_session_id, request_id)
  where request_id is not null;

create function public.start_learning_session(p_user_id uuid, p_lesson_id text)
returns public.learning_sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  session_row public.learning_sessions%rowtype;
begin
  -- Serialize starts for the same member, including when no session exists yet.
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0001';
  end if;

  select * into session_row
  from public.learning_sessions
  where user_id = p_user_id and status in ('starting', 'active', 'ending')
  for update;

  if found then
    if session_row.lesson_id = p_lesson_id and session_row.status in ('starting', 'active') then
      return session_row;
    end if;
    raise exception 'SESSION_ALREADY_OPEN' using errcode = 'P0001';
  end if;

  insert into public.learning_sessions (user_id, lesson_id)
  values (p_user_id, p_lesson_id)
  returning * into session_row;

  -- Allocation and insertion are rolled back together if capacity is exhausted.
  perform public.claim_vm_for_session(session_row.id);
  return session_row;
end;
$$;

create function public.enqueue_lesson_command(
  p_user_id uuid, p_session_id uuid, p_expected_lesson_id text, p_step_id text,
  p_action_id text, p_submitted_input text, p_request_id uuid
)
returns public.command_jobs
language plpgsql
security invoker
set search_path = ''
as $$
declare
  session_row public.learning_sessions%rowtype;
  job_row public.command_jobs%rowtype;
  allocation_id uuid;
begin
  -- Session end and any future worker lifecycle transitions must coordinate on this row.
  select * into session_row
  from public.learning_sessions
  where id = p_session_id and user_id = p_user_id
  for update;
  if not found then
    raise exception 'SESSION_NOT_FOUND' using errcode = 'P0001';
  end if;

  select * into job_row
  from public.command_jobs
  where learning_session_id = p_session_id and request_id = p_request_id;

  if found then
    if job_row.step_id is distinct from p_step_id
      or job_row.action_id is distinct from p_action_id
      or job_row.submitted_input is distinct from p_submitted_input then
      raise exception 'REQUEST_ID_REUSED' using errcode = 'P0001';
    end if;
    return job_row;
  end if;

  if session_row.status <> 'active' or session_row.lesson_id <> p_expected_lesson_id then
    raise exception 'SESSION_NOT_READY' using errcode = 'P0001';
  end if;

  select a.id into allocation_id
  from public.vm_allocations as a
  join public.vm_instances as vm on vm.id = a.vm_instance_id
  where a.learning_session_id = p_session_id and a.user_id = p_user_id
    and a.status = 'active' and vm.status in ('ready', 'in_use')
  for update of a, vm;

  if not found then
    raise exception 'SESSION_NOT_READY' using errcode = 'P0001';
  end if;

  -- A queued job has not been sent to the VM. Running jobs require worker reconciliation.
  update public.command_jobs
  set status = 'timed_out', completed_at = now(), worker_error_code = 'QUEUE_TIMEOUT'
  where learning_session_id = p_session_id and status = 'queued' and timeout_at <= now();

  if exists (
    select 1 from public.command_jobs
    where learning_session_id = p_session_id and status in ('queued', 'running')
  ) then
    raise exception 'JOB_IN_PROGRESS' using errcode = 'P0001';
  end if;

  insert into public.command_jobs (
    user_id, learning_session_id, vm_allocation_id, lesson_id, step_id,
    action_id, submitted_input, request_id
  )
  values (
    p_user_id, p_session_id, allocation_id, session_row.lesson_id, p_step_id,
    p_action_id, p_submitted_input, p_request_id
  )
  returning * into job_row;

  update public.learning_sessions set last_activity_at = now() where id = p_session_id;
  return job_row;
end;
$$;

revoke all on function public.start_learning_session(uuid, text) from public, anon, authenticated;
grant execute on function public.start_learning_session(uuid, text) to service_role;

revoke all on function public.enqueue_lesson_command(uuid, uuid, text, text, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.enqueue_lesson_command(uuid, uuid, text, text, text, text, uuid)
  to service_role;
