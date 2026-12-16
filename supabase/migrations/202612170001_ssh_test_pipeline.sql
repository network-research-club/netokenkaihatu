-- Minimal real SSH execution pipeline for the authenticated /ssh-test screen.
-- These RPCs are server-only. Browser roles keep read-only access to their own rows.

create or replace function public.claim_named_vm_for_session(
  p_session_id uuid,
  p_vm_name text
)
returns public.vm_allocations
language plpgsql
security invoker
set search_path = ''
as $$
declare
  selected_session public.learning_sessions%rowtype;
  selected_vm public.vm_instances%rowtype;
  new_allocation public.vm_allocations%rowtype;
begin
  select *
  into selected_session
  from public.learning_sessions
  where id = p_session_id
    and status = 'starting'
  for update;

  if not found then
    raise exception 'SESSION_NOT_ALLOCATABLE' using errcode = 'P0001';
  end if;

  select vm.*
  into selected_vm
  from public.vm_instances as vm
  join public.lab_hosts as host on host.id = vm.lab_host_id
  where vm.name = p_vm_name
    and vm.status = 'available'
    and host.status = 'online'
    and (
      host.host_type = 'shared'
      or host.owner_user_id = selected_session.user_id
    )
  for update of vm skip locked
  limit 1;

  if not found then
    raise exception 'NO_VM_AVAILABLE' using errcode = 'P0001';
  end if;

  update public.vm_instances
  set status = 'in_use'
  where id = selected_vm.id;

  insert into public.vm_allocations (
    vm_instance_id,
    learning_session_id,
    user_id,
    status
  ) values (
    selected_vm.id,
    selected_session.id,
    selected_session.user_id,
    'active'
  )
  returning * into new_allocation;

  update public.learning_sessions
  set status = 'active', last_activity_at = now()
  where id = selected_session.id;

  return new_allocation;
end;
$$;

revoke all on function public.claim_named_vm_for_session(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_named_vm_for_session(uuid, text) to service_role;

create or replace function public.claim_next_command_job()
returns table (
  job_id uuid,
  action_id text,
  timeout_at timestamptz,
  ssh_host text,
  ssh_port integer,
  ssh_username text,
  credential_ref text
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  selected_job_id uuid;
begin
  update public.command_jobs as stale_job
  set
    status = 'timed_out',
    completed_at = now(),
    worker_error_code = case
      when stale_job.status = 'queued' then 'QUEUE_TIMEOUT'
      else 'WORKER_TIMEOUT'
    end
  where stale_job.status in ('queued', 'running')
    and stale_job.timeout_at <= now();

  select job.id
  into selected_job_id
  from public.command_jobs as job
  join public.vm_allocations as allocation
    on allocation.id = job.vm_allocation_id
   and allocation.status = 'active'
  join public.learning_sessions as session
    on session.id = job.learning_session_id
   and session.status = 'active'
  join public.vm_instances as vm
    on vm.id = allocation.vm_instance_id
   and vm.status in ('ready', 'in_use')
  join public.lab_hosts as host
    on host.id = vm.lab_host_id
   and host.status = 'online'
  where job.status = 'queued'
    and job.timeout_at > now()
    and job.action_id in (
      'identity.check-user',
      'identity.check-hostname',
      'filesystem.print-working-directory',
      'nginx.install-and-start',
      'nginx.verify-running'
    )
  order by job.created_at
  for update of job skip locked
  limit 1;

  if selected_job_id is null then
    return;
  end if;

  update public.command_jobs
  set status = 'running', claimed_at = now(), started_at = now()
  where id = selected_job_id;

  return query
  select
    job.id,
    job.action_id,
    job.timeout_at,
    vm.ssh_host,
    vm.ssh_port,
    vm.ssh_username,
    vm.credential_ref
  from public.command_jobs as job
  join public.vm_allocations as allocation on allocation.id = job.vm_allocation_id
  join public.vm_instances as vm on vm.id = allocation.vm_instance_id
  where job.id = selected_job_id;
end;
$$;

revoke all on function public.claim_next_command_job() from public, anon, authenticated;
grant execute on function public.claim_next_command_job() to service_role;

create or replace function public.complete_command_job(
  p_job_id uuid,
  p_status public.command_job_status,
  p_exit_code integer,
  p_stdout text,
  p_stderr text,
  p_output_truncated boolean,
  p_duration_ms integer,
  p_error_code text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_status not in ('succeeded', 'failed', 'timed_out') then
    raise exception 'INVALID_COMPLETION_STATUS' using errcode = 'P0001';
  end if;

  perform 1
  from public.command_jobs
  where id = p_job_id
    and status = 'running'
  for update;

  if not found then
    raise exception 'JOB_NOT_RUNNING' using errcode = 'P0001';
  end if;

  insert into public.command_results (
    job_id,
    exit_code,
    stdout,
    stderr,
    output_truncated,
    duration_ms
  ) values (
    p_job_id,
    p_exit_code,
    p_stdout,
    p_stderr,
    p_output_truncated,
    p_duration_ms
  );

  update public.command_jobs
  set
    status = p_status,
    completed_at = now(),
    worker_error_code = p_error_code
  where id = p_job_id;
end;
$$;

revoke all on function public.complete_command_job(
  uuid,
  public.command_job_status,
  integer,
  text,
  text,
  boolean,
  integer,
  text
) from public, anon, authenticated;
grant execute on function public.complete_command_job(
  uuid,
  public.command_job_status,
  integer,
  text,
  text,
  boolean,
  integer,
  text
) to service_role;
