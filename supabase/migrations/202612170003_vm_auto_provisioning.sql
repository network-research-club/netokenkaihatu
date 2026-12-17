-- Server-side VM provisioning queue. Browser roles never receive Proxmox
-- credentials and cannot claim or complete provisioning work.

create type public.vm_provision_request_status as enum (
  'queued',
  'running',
  'succeeded',
  'failed',
  'cancelled'
);

alter table public.vm_instances
  add column provider text not null default 'manual'
    check (provider in ('manual', 'proxmox')),
  add column provider_instance_id text
    check (provider_instance_id is null or char_length(provider_instance_id) <= 80),
  add column private_ip inet,
  add column ssh_host_fingerprint text
    check (ssh_host_fingerprint is null or char_length(ssh_host_fingerprint) <= 120);

create unique index vm_instances_provider_identity
  on public.vm_instances (lab_host_id, provider, provider_instance_id)
  where provider_instance_id is not null;

create table public.vm_provision_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  learning_session_id uuid not null references public.learning_sessions (id) on delete cascade,
  lab_host_id uuid not null references public.lab_hosts (id) on delete restrict,
  status public.vm_provision_request_status not null default 'queued',
  claimed_at timestamptz,
  completed_at timestamptz,
  error_code text check (error_code is null or char_length(error_code) <= 80),
  proxmox_vmid integer check (proxmox_vmid is null or proxmox_vmid between 100 and 999999999),
  vm_name text check (vm_name is null or char_length(vm_name) between 1 and 80),
  guest_ip inet,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index vm_provision_requests_one_live_per_session
  on public.vm_provision_requests (learning_session_id)
  where status in ('queued', 'running');

create index vm_provision_requests_queue
  on public.vm_provision_requests (created_at)
  where status = 'queued';

create trigger vm_provision_requests_set_updated_at
before update on public.vm_provision_requests
for each row execute function private.set_updated_at();

alter table public.vm_provision_requests enable row level security;
revoke all on table public.vm_provision_requests from anon, authenticated;
grant all on table public.vm_provision_requests to service_role;

create policy vm_provision_requests_select_own
on public.vm_provision_requests for select
to authenticated
using ((select auth.uid()) = user_id);

create or replace function public.request_vm_provisioning(
  p_session_id uuid,
  p_host_name text default null
)
returns public.vm_provision_requests
language plpgsql
security invoker
set search_path = ''
as $$
declare
  selected_session public.learning_sessions%rowtype;
  selected_host public.lab_hosts%rowtype;
  existing_request public.vm_provision_requests%rowtype;
  new_request public.vm_provision_requests%rowtype;
  active_vm_count integer;
begin
  select *
  into selected_session
  from public.learning_sessions
  where id = p_session_id
    and status = 'starting'
  for update;

  if not found then
    raise exception 'SESSION_NOT_PROVISIONABLE' using errcode = 'P0001';
  end if;

  select *
  into existing_request
  from public.vm_provision_requests
  where learning_session_id = selected_session.id
    and status in ('queued', 'running')
  for update;

  if found then
    return existing_request;
  end if;

  select host.*
  into selected_host
  from public.lab_hosts as host
  where host.status = 'online'
    and (p_host_name is null or host.name = p_host_name)
    and (
      host.host_type = 'shared'
      or host.owner_user_id = selected_session.user_id
    )
  order by
    case when host.host_type = 'personal' then 0 else 1 end,
    host.created_at
  for update of host skip locked
  limit 1;

  if not found then
    raise exception 'NO_PROVISION_HOST_AVAILABLE' using errcode = 'P0001';
  end if;

  select count(*)::integer
  into active_vm_count
  from public.vm_instances
  where lab_host_id = selected_host.id
    and status in ('allocating', 'ready', 'in_use', 'releasing', 'resetting');

  if active_vm_count >= selected_host.capacity_vms then
    raise exception 'HOST_CAPACITY_REACHED' using errcode = 'P0001';
  end if;

  insert into public.vm_provision_requests (
    user_id,
    learning_session_id,
    lab_host_id
  ) values (
    selected_session.user_id,
    selected_session.id,
    selected_host.id
  )
  returning * into new_request;

  return new_request;
end;
$$;

revoke all on function public.request_vm_provisioning(uuid, text)
  from public, anon, authenticated;
grant execute on function public.request_vm_provisioning(uuid, text)
  to service_role;

create or replace function public.claim_next_vm_provision_request()
returns table (
  request_id uuid,
  session_id uuid,
  user_id uuid,
  lab_host_id uuid
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  selected_request_id uuid;
begin
  select request.id
  into selected_request_id
  from public.vm_provision_requests as request
  join public.learning_sessions as session
    on session.id = request.learning_session_id
   and session.status = 'starting'
  join public.lab_hosts as host
    on host.id = request.lab_host_id
   and host.status = 'online'
  where request.status = 'queued'
  order by request.created_at
  for update of request skip locked
  limit 1;

  if selected_request_id is null then
    return;
  end if;

  update public.vm_provision_requests
  set status = 'running', claimed_at = now(), error_code = null
  where id = selected_request_id;

  return query
  select
    request.id,
    request.learning_session_id,
    request.user_id,
    request.lab_host_id
  from public.vm_provision_requests as request
  where request.id = selected_request_id;
end;
$$;

revoke all on function public.claim_next_vm_provision_request()
  from public, anon, authenticated;
grant execute on function public.claim_next_vm_provision_request()
  to service_role;

create or replace function public.complete_vm_provision_request(
  p_request_id uuid,
  p_proxmox_vmid integer,
  p_vm_name text,
  p_guest_ip inet,
  p_ssh_host text,
  p_ssh_port integer,
  p_ssh_username text,
  p_credential_ref text,
  p_host_fingerprint text,
  p_template_version text
)
returns table (
  vm_instance_id uuid,
  vm_allocation_id uuid
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  selected_request public.vm_provision_requests%rowtype;
  selected_session public.learning_sessions%rowtype;
  new_vm public.vm_instances%rowtype;
  new_allocation public.vm_allocations%rowtype;
begin
  if p_proxmox_vmid < 100
    or char_length(p_vm_name) not between 1 and 80
    or char_length(p_ssh_host) not between 1 and 255
    or p_ssh_port not between 1 and 65535
    or char_length(p_ssh_username) not between 1 and 64
    or char_length(p_credential_ref) not between 1 and 200
    or char_length(p_host_fingerprint) not between 1 and 120
    or char_length(p_template_version) not between 1 and 50
  then
    raise exception 'INVALID_PROVISION_RESULT' using errcode = 'P0001';
  end if;

  select *
  into selected_request
  from public.vm_provision_requests
  where id = p_request_id
    and status = 'running'
  for update;

  if not found then
    raise exception 'PROVISION_REQUEST_NOT_RUNNING' using errcode = 'P0001';
  end if;

  select *
  into selected_session
  from public.learning_sessions
  where id = selected_request.learning_session_id
    and user_id = selected_request.user_id
    and status = 'starting'
  for update;

  if not found then
    raise exception 'SESSION_NOT_PROVISIONABLE' using errcode = 'P0001';
  end if;

  insert into public.vm_instances (
    lab_host_id,
    name,
    status,
    ssh_host,
    ssh_port,
    ssh_username,
    credential_ref,
    template_version,
    last_health_check_at,
    provider,
    provider_instance_id,
    private_ip,
    ssh_host_fingerprint
  ) values (
    selected_request.lab_host_id,
    p_vm_name,
    'in_use',
    p_ssh_host,
    p_ssh_port,
    p_ssh_username,
    p_credential_ref,
    p_template_version,
    now(),
    'proxmox',
    p_proxmox_vmid::text,
    p_guest_ip,
    p_host_fingerprint
  )
  returning * into new_vm;

  insert into public.vm_allocations (
    vm_instance_id,
    learning_session_id,
    user_id,
    status
  ) values (
    new_vm.id,
    selected_session.id,
    selected_session.user_id,
    'active'
  )
  returning * into new_allocation;

  update public.learning_sessions
  set status = 'active', last_activity_at = now()
  where id = selected_session.id;

  update public.vm_provision_requests
  set
    status = 'succeeded',
    completed_at = now(),
    proxmox_vmid = p_proxmox_vmid,
    vm_name = p_vm_name,
    guest_ip = p_guest_ip,
    error_code = null
  where id = selected_request.id;

  return query select new_vm.id, new_allocation.id;
end;
$$;

revoke all on function public.complete_vm_provision_request(
  uuid, integer, text, inet, text, integer, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.complete_vm_provision_request(
  uuid, integer, text, inet, text, integer, text, text, text, text
) to service_role;

create or replace function public.fail_vm_provision_request(
  p_request_id uuid,
  p_error_code text,
  p_proxmox_vmid integer default null,
  p_vm_name text default null,
  p_guest_ip inet default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  selected_request public.vm_provision_requests%rowtype;
begin
  if p_error_code is null or char_length(p_error_code) not between 1 and 80 then
    raise exception 'INVALID_PROVISION_ERROR' using errcode = 'P0001';
  end if;

  select *
  into selected_request
  from public.vm_provision_requests
  where id = p_request_id
    and status = 'running'
  for update;

  if not found then
    raise exception 'PROVISION_REQUEST_NOT_RUNNING' using errcode = 'P0001';
  end if;

  update public.vm_provision_requests
  set
    status = 'failed',
    completed_at = now(),
    error_code = p_error_code,
    proxmox_vmid = p_proxmox_vmid,
    vm_name = p_vm_name,
    guest_ip = p_guest_ip
  where id = selected_request.id;

  update public.learning_sessions
  set
    status = 'failed',
    ended_at = now(),
    last_activity_at = now(),
    end_reason = 'VM_PROVISION_FAILED:' || p_error_code
  where id = selected_request.learning_session_id
    and status = 'starting';
end;
$$;

revoke all on function public.fail_vm_provision_request(uuid, text, integer, text, inet)
  from public, anon, authenticated;
grant execute on function public.fail_vm_provision_request(uuid, text, integer, text, inet)
  to service_role;

create or replace function public.claim_next_command_job_v2()
returns table (
  job_id uuid,
  action_id text,
  timeout_at timestamptz,
  ssh_host text,
  ssh_port integer,
  ssh_username text,
  credential_ref text,
  ssh_host_fingerprint text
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
    vm.credential_ref,
    vm.ssh_host_fingerprint
  from public.command_jobs as job
  join public.vm_allocations as allocation on allocation.id = job.vm_allocation_id
  join public.vm_instances as vm on vm.id = allocation.vm_instance_id
  where job.id = selected_job_id;
end;
$$;

revoke all on function public.claim_next_command_job_v2()
  from public, anon, authenticated;
grant execute on function public.claim_next_command_job_v2()
  to service_role;
