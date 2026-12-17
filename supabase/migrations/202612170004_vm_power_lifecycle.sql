-- Adds start/stop lifecycle work so automatically provisioned VMs release RAM
-- after a session and are reused before another clone is created.

create type public.vm_lifecycle_operation as enum ('create', 'start', 'stop');

alter table public.vm_instances
  add column power_state text not null default 'unknown'
    check (power_state in ('unknown', 'running', 'stopped'));

alter table public.vm_provision_requests
  add column operation public.vm_lifecycle_operation not null default 'create',
  add column vm_instance_id uuid references public.vm_instances (id) on delete restrict;

create unique index vm_provision_requests_one_live_per_vm
  on public.vm_provision_requests (vm_instance_id)
  where vm_instance_id is not null and status in ('queued', 'running');

create or replace function public.prepare_auto_vm_for_session(
  p_session_id uuid,
  p_host_name text default null
)
returns table (
  state text,
  allocation_id uuid,
  request_id uuid
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  selected_session public.learning_sessions%rowtype;
  selected_vm public.vm_instances%rowtype;
  new_allocation public.vm_allocations%rowtype;
  new_request public.vm_provision_requests%rowtype;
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
  where vm.provider = 'proxmox'
    and vm.status = 'available'
    and vm.power_state in ('running', 'stopped')
    and host.status = 'online'
    and (p_host_name is null or host.name = p_host_name)
    and (
      host.host_type = 'shared'
      or host.owner_user_id = selected_session.user_id
    )
  order by
    case when vm.power_state = 'running' then 0 else 1 end,
    vm.created_at
  for update of vm skip locked
  limit 1;

  if not found then
    return;
  end if;

  if selected_vm.power_state = 'running' then
    update public.vm_instances set status = 'in_use' where id = selected_vm.id;
    insert into public.vm_allocations (
      vm_instance_id, learning_session_id, user_id, status
    ) values (
      selected_vm.id, selected_session.id, selected_session.user_id, 'active'
    ) returning * into new_allocation;
    update public.learning_sessions
    set status = 'active', last_activity_at = now()
    where id = selected_session.id;
    return query select 'allocated'::text, new_allocation.id, null::uuid;
    return;
  end if;

  update public.vm_instances set status = 'allocating' where id = selected_vm.id;
  insert into public.vm_provision_requests (
    user_id, learning_session_id, lab_host_id, operation, vm_instance_id
  ) values (
    selected_session.user_id,
    selected_session.id,
    selected_vm.lab_host_id,
    'start',
    selected_vm.id
  ) returning * into new_request;

  return query select 'starting'::text, null::uuid, new_request.id;
end;
$$;

revoke all on function public.prepare_auto_vm_for_session(uuid, text)
  from public, anon, authenticated;
grant execute on function public.prepare_auto_vm_for_session(uuid, text)
  to service_role;

create or replace function public.claim_next_vm_lifecycle_request()
returns table (
  request_id uuid,
  session_id uuid,
  user_id uuid,
  lab_host_id uuid,
  operation public.vm_lifecycle_operation,
  proxmox_vmid integer,
  vm_name text,
  guest_ip inet,
  ssh_port integer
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
  join public.lab_hosts as host
    on host.id = request.lab_host_id
   and host.status = 'online'
  left join public.learning_sessions as session
    on session.id = request.learning_session_id
  where request.status = 'queued'
    and (
      (request.operation in ('create', 'start') and session.status = 'starting')
      or request.operation = 'stop'
    )
  order by
    case when request.operation = 'stop' then 0 else 1 end,
    request.created_at
  for update of request skip locked
  limit 1;

  if selected_request_id is null then return; end if;

  update public.vm_provision_requests
  set status = 'running', claimed_at = now(), error_code = null
  where id = selected_request_id;

  return query
  select
    request.id,
    request.learning_session_id,
    request.user_id,
    request.lab_host_id,
    request.operation,
    case when vm.provider_instance_id ~ '^[0-9]+$' then vm.provider_instance_id::integer else null end,
    vm.name,
    vm.private_ip,
    vm.ssh_port
  from public.vm_provision_requests as request
  left join public.vm_instances as vm on vm.id = request.vm_instance_id
  where request.id = selected_request_id;
end;
$$;

revoke all on function public.claim_next_vm_lifecycle_request()
  from public, anon, authenticated;
grant execute on function public.claim_next_vm_lifecycle_request()
  to service_role;

create or replace function public.complete_vm_start_request(p_request_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  selected_request public.vm_provision_requests%rowtype;
  selected_session public.learning_sessions%rowtype;
begin
  select * into selected_request
  from public.vm_provision_requests
  where id = p_request_id and operation = 'start' and status = 'running'
  for update;
  if not found then raise exception 'START_REQUEST_NOT_RUNNING' using errcode = 'P0001'; end if;

  select * into selected_session
  from public.learning_sessions
  where id = selected_request.learning_session_id and status = 'starting'
  for update;
  if not found then raise exception 'SESSION_NOT_ALLOCATABLE' using errcode = 'P0001'; end if;

  update public.vm_instances
  set status = 'in_use', power_state = 'running', last_health_check_at = now()
  where id = selected_request.vm_instance_id and status = 'allocating';
  if not found then raise exception 'VM_NOT_STARTABLE' using errcode = 'P0001'; end if;

  insert into public.vm_allocations (
    vm_instance_id, learning_session_id, user_id, status
  ) values (
    selected_request.vm_instance_id, selected_session.id, selected_session.user_id, 'active'
  );
  update public.learning_sessions
  set status = 'active', last_activity_at = now()
  where id = selected_session.id;
  update public.vm_provision_requests
  set status = 'succeeded', completed_at = now()
  where id = selected_request.id;
end;
$$;

revoke all on function public.complete_vm_start_request(uuid) from public, anon, authenticated;
grant execute on function public.complete_vm_start_request(uuid) to service_role;

create or replace function public.complete_vm_stop_request(p_request_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  selected_request public.vm_provision_requests%rowtype;
begin
  select * into selected_request
  from public.vm_provision_requests
  where id = p_request_id and operation = 'stop' and status = 'running'
  for update;
  if not found then raise exception 'STOP_REQUEST_NOT_RUNNING' using errcode = 'P0001'; end if;

  update public.vm_instances
  set status = 'available', power_state = 'stopped'
  where id = selected_request.vm_instance_id and status = 'releasing';
  if not found then raise exception 'VM_NOT_STOPPABLE' using errcode = 'P0001'; end if;

  update public.vm_provision_requests
  set status = 'succeeded', completed_at = now()
  where id = selected_request.id;
end;
$$;

revoke all on function public.complete_vm_stop_request(uuid) from public, anon, authenticated;
grant execute on function public.complete_vm_stop_request(uuid) to service_role;

-- Provisioned clones are known to be powered on when creation completes.
create or replace function public.mark_completed_provision_vm_running()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.provider = 'proxmox' and new.status = 'in_use' then new.power_state = 'running'; end if;
  return new;
end;
$$;

create trigger vm_instances_mark_provisioned_running
before insert on public.vm_instances
for each row execute function public.mark_completed_provision_vm_running();

revoke all on function public.mark_completed_provision_vm_running() from public, anon, authenticated;

-- Replace failure handling so start/stop failures leave the VM unavailable and
-- do not incorrectly revive an ended session.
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
  select * into selected_request
  from public.vm_provision_requests
  where id = p_request_id and status = 'running'
  for update;
  if not found then raise exception 'PROVISION_REQUEST_NOT_RUNNING' using errcode = 'P0001'; end if;

  update public.vm_provision_requests
  set status = 'failed', completed_at = now(), error_code = p_error_code,
      proxmox_vmid = coalesce(p_proxmox_vmid, proxmox_vmid),
      vm_name = coalesce(p_vm_name, vm_name), guest_ip = coalesce(p_guest_ip, guest_ip)
  where id = selected_request.id;

  if selected_request.vm_instance_id is not null then
    update public.vm_instances set status = 'error'
    where id = selected_request.vm_instance_id;
  end if;
  if selected_request.operation in ('create', 'start') then
    update public.learning_sessions
    set status = 'failed', ended_at = now(), last_activity_at = now(),
        end_reason = 'VM_PROVISION_FAILED:' || p_error_code
    where id = selected_request.learning_session_id and status = 'starting';
  end if;
end;
$$;

-- Session release queues a stop only for automatically provisioned VMs.
create or replace function public.release_ssh_test_session(
  p_user_id uuid,
  p_end_reason text default 'USER_ENDED'
)
returns table (session_id uuid, vm_instance_id uuid, released boolean)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  selected_session public.learning_sessions%rowtype;
  selected_allocation public.vm_allocations%rowtype;
  selected_vm public.vm_instances%rowtype;
  lifecycle_request public.vm_provision_requests%rowtype;
begin
  if p_end_reason is null or char_length(p_end_reason) not between 1 and 200 then
    raise exception 'INVALID_END_REASON' using errcode = 'P0001';
  end if;
  select session.* into selected_session
  from public.learning_sessions as session
  where session.user_id = p_user_id and session.lesson_id = 'ssh-test'
    and session.status in ('starting', 'active', 'ending')
  order by session.started_at desc for update limit 1;
  if not found then return; end if;

  select request.* into lifecycle_request
  from public.vm_provision_requests as request
  where request.learning_session_id = selected_session.id
    and request.status in ('queued', 'running')
  order by request.created_at desc for update limit 1;
  if found and lifecycle_request.status = 'running' then
    raise exception 'SESSION_PROVISIONING' using errcode = 'P0001';
  end if;
  if found then
    update public.vm_provision_requests
    set status = 'cancelled', completed_at = now(), error_code = 'SESSION_ENDED'
    where id = lifecycle_request.id;
  end if;

  select allocation.* into selected_allocation
  from public.vm_allocations as allocation
  where allocation.learning_session_id = selected_session.id
    and allocation.user_id = p_user_id and allocation.status in ('active', 'releasing')
  for update;
  if not found then
    update public.learning_sessions set status = 'ended', ended_at = now(),
      end_reason = p_end_reason, last_activity_at = now()
    where id = selected_session.id;
    return query select selected_session.id, null::uuid, false;
    return;
  end if;

  perform 1 from public.command_jobs as job
  where job.learning_session_id = selected_session.id and job.status in ('queued', 'running')
  for update;
  if exists (select 1 from public.command_jobs where learning_session_id = selected_session.id and status = 'running') then
    raise exception 'SESSION_HAS_RUNNING_JOB' using errcode = 'P0001';
  end if;
  update public.command_jobs set status = 'cancelled', completed_at = now(), worker_error_code = 'SESSION_ENDED'
  where learning_session_id = selected_session.id and status = 'queued';
  update public.vm_allocations set status = 'released',
    release_requested_at = coalesce(release_requested_at, now()), released_at = now()
  where id = selected_allocation.id;

  select * into selected_vm from public.vm_instances
  where id = selected_allocation.vm_instance_id for update;
  if selected_vm.provider = 'proxmox' then
    update public.vm_instances set status = 'releasing' where id = selected_vm.id;
    insert into public.vm_provision_requests (
      user_id, learning_session_id, lab_host_id, operation, vm_instance_id
    ) values (
      p_user_id, selected_session.id, selected_vm.lab_host_id, 'stop', selected_vm.id
    );
  else
    update public.vm_instances set status = 'available'
    where id = selected_vm.id and status in ('allocating', 'ready', 'in_use', 'releasing', 'resetting');
  end if;
  update public.learning_sessions set status = 'ended', ended_at = now(),
    end_reason = p_end_reason, last_activity_at = now()
  where id = selected_session.id;
  return query select selected_session.id, selected_allocation.vm_instance_id, true;
end;
$$;
