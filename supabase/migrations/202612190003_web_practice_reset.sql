begin;

create table public.web_practice_resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null unique references public.learning_sessions(id) on delete cascade,
  vm_id uuid not null references public.vm_instances(id),
  status public.vm_provision_request_status not null default 'queued',
  error_code text,
  fresh_vm_required boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.web_practice_resets enable row level security;
revoke all on public.web_practice_resets from public, anon, authenticated;
grant all on public.web_practice_resets to service_role;

create function public.begin_web_practice_reset(p_user_id uuid, p_session_id uuid)
returns public.web_practice_resets
language plpgsql security invoker set search_path = '' as $$
declare
  s public.learning_sessions;
  v public.vm_instances;
  r public.web_practice_resets;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  select * into s from public.learning_sessions where id = p_session_id
    and user_id = p_user_id and lesson_id = 'intro-web-server' for update;
  if not found then raise exception 'SESSION_NOT_FOUND' using errcode = 'P0001'; end if;

  select * into r from public.web_practice_resets where session_id = s.id for update;
  if found and r.status <> 'failed' then return r; end if;
  if s.status not in ('active', 'ending') then
    raise exception 'SESSION_NOT_READY' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.command_jobs where learning_session_id = s.id and status = 'running') then
    raise exception 'SESSION_HAS_RUNNING_JOB' using errcode = 'P0001';
  end if;

  select vm.* into v from public.vm_instances vm
    join public.vm_allocations a on a.vm_instance_id = vm.id
    where a.learning_session_id = s.id and a.user_id = p_user_id and a.status = 'active'
      and vm.provider = 'proxmox' and vm.provider_instance_id is not null and vm.private_ip is not null
      and ((s.status = 'active' and vm.status = 'in_use')
        or (r.id is not null and r.vm_id = vm.id and vm.status = 'resetting'))
    for update of vm;
  if not found then raise exception 'SESSION_NOT_READY' using errcode = 'P0001'; end if;

  update public.command_jobs set status = 'cancelled', completed_at = now(), worker_error_code = 'PRACTICE_RESET'
    where learning_session_id = s.id and status = 'queued';
  update public.learning_sessions set status = 'ending', end_reason = 'PRACTICE_RESET_PENDING' where id = s.id;
  update public.vm_instances set status = 'resetting' where id = v.id;
  insert into public.web_practice_resets(user_id, session_id, vm_id) values (p_user_id, s.id, v.id)
    on conflict (session_id) do update set status = 'queued', error_code = null
    returning * into r;
  return r;
end;
$$;

-- Only provisioners that advertise reset support call this separate claim RPC.
create function public.claim_web_practice_reset()
returns table(request_id uuid, session_id uuid, user_id uuid, lab_host_id uuid,
  proxmox_vmid integer, vm_name text, guest_ip text)
language sql security invoker set search_path = '' as $$
  with next_reset as (
    select r.id from public.web_practice_resets r
    join public.vm_instances vm on vm.id = r.vm_id and vm.status = 'resetting'
    join public.lab_hosts host on host.id = vm.lab_host_id and host.status = 'online'
    where r.status = 'queued' order by r.created_at for update of r skip locked limit 1
  ), claimed as (
    update public.web_practice_resets r set status = 'running'
    from next_reset where r.id = next_reset.id returning r.*
  )
  select r.id, r.session_id, r.user_id, vm.lab_host_id, vm.provider_instance_id::integer,
    vm.name, host(vm.private_ip)
  from claimed r join public.vm_instances vm on vm.id = r.vm_id;
$$;

create function public.finish_web_practice_reset(p_request_id uuid, p_error_code text default null)
returns void language plpgsql security invoker set search_path = '' as $$
declare r public.web_practice_resets;
begin
  select * into r from public.web_practice_resets where id = p_request_id;
  if not found then raise exception 'RESET_REQUEST_NOT_FOUND' using errcode = 'P0001'; end if;
  perform 1 from public.profiles where id = r.user_id for update;
  select * into r from public.web_practice_resets where id = p_request_id for update;
  if r.status = 'succeeded' or (r.status = 'failed' and r.error_code = p_error_code) then return; end if;
  if r.status <> 'running' then raise exception 'RESET_REQUEST_NOT_RUNNING' using errcode = 'P0001'; end if;
  if p_error_code is not null then
    update public.web_practice_resets set status = 'failed', error_code = p_error_code where id = r.id;
    return;
  end if;

  update public.vm_instances set status = 'disabled', power_state = 'stopped',
    name = 'retired-' || id::text, provider_instance_id = null, private_ip = null, ssh_host_fingerprint = null
    where id = r.vm_id and provider = 'proxmox' and status = 'resetting';
  if not found then raise exception 'VM_NOT_RESETTABLE' using errcode = 'P0001'; end if;
  update public.vm_allocations set status = 'released', release_requested_at = now(), released_at = now()
    where vm_instance_id = r.vm_id and learning_session_id = r.session_id and user_id = r.user_id and status = 'active';
  if not found then raise exception 'SESSION_NOT_READY' using errcode = 'P0001'; end if;
  update public.learning_sessions set status = 'ended', end_reason = 'PRACTICE_RESET', ended_at = now(), last_activity_at = now()
    where id = r.session_id and user_id = r.user_id and status = 'ending' and end_reason = 'PRACTICE_RESET_PENDING';
  if not found then raise exception 'SESSION_NOT_READY' using errcode = 'P0001'; end if;

  -- Results and saved draft inputs are children of these jobs. Keep other lessons and accounts.
  delete from public.command_jobs where user_id = r.user_id and lesson_id = 'intro-web-server';
  delete from public.lesson_progress where user_id = r.user_id and lesson_id = 'web-server';
  update public.web_practice_resets set status = 'succeeded', fresh_vm_required = true where id = r.id;
end;
$$;

create or replace function public.start_practice_session(p_user_id uuid, p_host_name text)
returns public.learning_sessions
language plpgsql security invoker set search_path = '' as $$
declare s public.learning_sessions; prepared record;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0001'; end if;
  select * into s from public.learning_sessions
    where user_id = p_user_id and status in ('starting','active','ending') for update;
  if found then
    if s.end_reason = 'PRACTICE_RESET_PENDING' then
      raise exception 'PRACTICE_RESET_PENDING' using errcode = 'P0001';
    end if;
    if s.lesson_id <> 'intro-web-server' or s.status = 'ending' then
      raise exception 'SESSION_ALREADY_OPEN' using errcode = 'P0001';
    end if;
    return s;
  end if;

  insert into public.learning_sessions(user_id,lesson_id,status)
    values(p_user_id,'intro-web-server','starting') returning * into s;
  if exists (select 1 from public.web_practice_resets where user_id = p_user_id and fresh_vm_required) then
    perform public.request_vm_provisioning(s.id,p_host_name);
  else
    select * into prepared from public.prepare_auto_vm_for_session(s.id,p_host_name);
    if prepared.state is null then perform public.request_vm_provisioning(s.id,p_host_name); end if;
  end if;
  select * into s from public.learning_sessions where id = s.id;
  return s;
end;
$$;

create function private.clear_fresh_practice_vm_requirement()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if exists (select 1 from public.learning_sessions where id = new.learning_session_id and lesson_id = 'intro-web-server') then
    update public.web_practice_resets set fresh_vm_required = false
      where user_id = new.user_id and fresh_vm_required;
  end if;
  return new;
end;
$$;

create trigger web_practice_fresh_vm_provisioned after update of status on public.vm_provision_requests
for each row when (new.operation = 'create' and old.status <> 'succeeded' and new.status = 'succeeded')
execute function private.clear_fresh_practice_vm_requirement();

create or replace function public.end_practice_session(p_user uuid,p_session uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare s public.learning_sessions; a public.vm_allocations; v public.vm_instances; r public.vm_provision_requests;
begin
  select * into s from public.learning_sessions where id=p_session and user_id=p_user and lesson_id='intro-web-server' for update;
  if not found then raise exception 'SESSION_NOT_FOUND' using errcode='P0001'; end if;
  if s.status in ('ended','expired') then return; end if;
  if s.end_reason = 'PRACTICE_RESET_PENDING' then
    raise exception 'PRACTICE_RESET_PENDING' using errcode = 'P0001';
  end if;
  select * into r from public.vm_provision_requests where learning_session_id=s.id and status in ('queued','running') for update;
  if found and r.status='running' then raise exception 'SESSION_PROVISIONING' using errcode='P0001'; end if;
  if found then update public.vm_provision_requests set status='cancelled',completed_at=now(),error_code='SESSION_ENDED' where id=r.id; end if;
  if exists(select 1 from public.command_jobs where learning_session_id=s.id and status='running') then
    raise exception 'SESSION_HAS_RUNNING_JOB' using errcode='P0001';
  end if;
  update public.command_jobs set status='cancelled',completed_at=now(),worker_error_code='SESSION_ENDED'
    where learning_session_id=s.id and status='queued';
  select * into a from public.vm_allocations where learning_session_id=s.id and user_id=p_user and status='active' for update;
  if found then
    select * into strict v from public.vm_instances where id=a.vm_instance_id for update;
    update public.vm_allocations set status='released',release_requested_at=now(),released_at=now() where id=a.id;
    update public.vm_instances set status='releasing' where id=v.id;
    insert into public.vm_provision_requests(user_id,learning_session_id,lab_host_id,operation,vm_instance_id)
      values(p_user,s.id,v.lab_host_id,'stop',v.id);
  end if;
  update public.learning_sessions set status='ended',ended_at=now(),end_reason='USER_ENDED',last_activity_at=now() where id=s.id;
end;
$$;

create or replace function public.confirm_web_practice_preview(p_user_id uuid,p_job_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.profiles where id = p_user_id for update;
  if not exists (
    select 1 from public.command_jobs j join public.command_results r on r.job_id=j.id
    where j.id=p_job_id and j.user_id=p_user_id and j.lesson_id='intro-web-server' and j.action_id='page.preview'
      and j.status='succeeded' and r.exit_code=0 and not r.output_truncated and r.stdout <> ''
  ) then raise exception 'JOB_NOT_FOUND' using errcode='P0001'; end if;
  update public.command_results set observed_state =
    coalesce(observed_state,'{}'::jsonb) || '{"previewOpened":true}'::jsonb where job_id=p_job_id;
  perform private.save_web_practice_progress(p_user_id,11);
end;
$$;

revoke all on function public.begin_web_practice_reset(uuid,uuid), public.claim_web_practice_reset(),
  public.finish_web_practice_reset(uuid,text), private.clear_fresh_practice_vm_requirement() from public, anon, authenticated;
grant execute on function public.begin_web_practice_reset(uuid,uuid), public.claim_web_practice_reset(),
  public.finish_web_practice_reset(uuid,text) to service_role;

commit;
