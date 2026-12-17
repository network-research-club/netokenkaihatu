-- One trusted worker. Serialize control operations, but never hold a lock across SSH.
alter table public.command_jobs
  add column claim_id uuid unique,
  add column worker_id text,
  add column report_until timestamptz;
alter table public.command_results
  add column observed_state jsonb,
  add column result_digest text;
alter table public.vm_allocations
  add column prepare_claim uuid unique,
  add column prepare_result jsonb,
  add column reset_claim uuid unique,
  add column reset_result jsonb;

create function public.end_learning_session(p_user uuid, p_session uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  s public.learning_sessions;
  a public.vm_allocations;
begin
  perform pg_advisory_xact_lock(170002);
  select * into s from public.learning_sessions where id=p_session and user_id=p_user for update;
  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
  if s.status in ('ended','ending','failed','expired') then return; end if;
  select * into strict a from public.vm_allocations
    where learning_session_id=s.id and status='active' for update;
  update public.command_jobs set status='cancelled', completed_at=now()
    where learning_session_id=s.id and status='queued';
  update public.learning_sessions set status='ending' where id=s.id;
  update public.vm_allocations set status='releasing', release_requested_at=now() where id=a.id;
  update public.vm_instances set status='releasing' where id=a.vm_instance_id;
end;
$$;

-- A lost worker reply must never cause automatic re-execution.
create function public.claim_lab_job(p_worker text, p_claim uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  j public.command_jobs;
  vm uuid;
begin
  perform pg_advisory_xact_lock(170002);
  update public.command_jobs set status='timed_out', completed_at=now(), worker_error_code='QUEUE_TIMEOUT'
    where status='queued' and timeout_at<=now();
  for j in select * from public.command_jobs where status='running' and report_until<=now() for update loop
    update public.command_jobs set status='timed_out', completed_at=now(), worker_error_code='REPORT_LOST' where id=j.id;
    update public.learning_sessions set status='failed', ended_at=now() where id=j.learning_session_id;
    update public.vm_instances set status='error' where id=(
      select vm_instance_id from public.vm_allocations where id=j.vm_allocation_id
    );
    update public.vm_allocations set status='failed' where id=j.vm_allocation_id;
  end loop;

  select * into j from public.command_jobs where claim_id=p_claim;
  if found then
    if j.worker_id is distinct from p_worker or j.status<>'running' or j.timeout_at<=now() then
      raise exception 'CLAIM_CLOSED';
    end if;
  else
    if exists(select 1 from public.command_jobs where status='running') then return null; end if;
    select q.* into j from public.command_jobs q
      join public.learning_sessions s on s.id=q.learning_session_id and s.user_id=q.user_id
      join public.vm_allocations a on a.id=q.vm_allocation_id and a.learning_session_id=s.id and a.user_id=s.user_id
      join public.vm_instances v on v.id=a.vm_instance_id
      where q.status='queued' and q.timeout_at>now() and s.status='active'
        and a.status='active' and v.status in ('ready','in_use')
        and q.action_id in ('nginx.start','nginx.enable','nginx.enable-now')
      order by q.created_at,q.id limit 1 for update of q skip locked;
    if not found then return null; end if;
    update public.command_jobs set status='running', claimed_at=now(), started_at=now(),
      claim_id=p_claim,worker_id=p_worker,timeout_at=now()+interval '30 seconds',
      report_until=now()+interval '150 seconds'
      where id=j.id returning * into j;
  end if;

  select a.vm_instance_id into vm from public.vm_allocations a
    join public.learning_sessions s on s.id=a.learning_session_id
    join public.vm_instances v on v.id=a.vm_instance_id
    where a.id=j.vm_allocation_id and a.status='active' and s.status='active'
      and v.status in ('ready','in_use');
  if not found then raise exception 'CLAIM_CLOSED'; end if;
  return jsonb_build_object('jobId',j.id,'claimId',j.claim_id,'vmInstanceId',vm,
    'allocationId',j.vm_allocation_id,'actionId',j.action_id,
    'timeoutSeconds',ceil(extract(epoch from j.timeout_at-now())));
end;
$$;

create function public.record_lab_result(p_worker text,p_job uuid,p_result jsonb,p_digest text)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  j public.command_jobs;
  a public.vm_allocations;
  outcome public.command_job_status := (p_result->>'status')::public.command_job_status;
  observed jsonb := p_result->'observedState';
begin
  perform pg_advisory_xact_lock(170002);
  select * into j from public.command_jobs where id=p_job for update;
  if not found or j.worker_id is distinct from p_worker
    or j.claim_id is distinct from (p_result->>'claimId')::uuid then raise exception 'CLAIM_MISMATCH'; end if;
  if j.status<>'running' then
    if exists(select 1 from public.command_results where job_id=j.id and result_digest=p_digest)
      then return; end if;
    raise exception 'RESULT_CONFLICT';
  end if;
  if j.report_until<=now() then raise exception 'REPORT_EXPIRED'; end if;
  select * into strict a from public.vm_allocations where id=j.vm_allocation_id and status in ('active','releasing');
  insert into public.command_results(job_id,exit_code,stdout,stderr,duration_ms,output_truncated,observed_state,result_digest)
    values(j.id,(p_result->>'exitCode')::int,p_result->>'stdout',p_result->>'stderr',
      (p_result->>'durationMs')::int,(p_result->>'outputTruncated')::boolean,observed,p_digest);
  update public.command_jobs set status=outcome, completed_at=now(),
    worker_error_code=p_result->>'workerErrorCode' where id=j.id;

  if outcome='timed_out' or outcome='cancelled' or
     (outcome='failed' and p_result->>'exitCode' is null) then
    update public.learning_sessions set status='failed', ended_at=now() where id=j.learning_session_id;
    update public.vm_instances set status='error' where id=a.vm_instance_id;
    update public.vm_allocations set status='failed' where id=a.id;
  end if;
  if observed @> '{"nginx":{"active":true,"enabled":true}}'::jsonb then
    -- One question, not the entire course. Do not guess an XP award.
    insert into public.lesson_progress(user_id,lesson_id,status,completed_step_ids,started_at)
      values(j.user_id,'web-server','in_progress',array['question-4'],now())
      on conflict(user_id,lesson_id) do update set
        completed_step_ids=array_append(public.lesson_progress.completed_step_ids,'question-4')
      where not ('question-4'=any(public.lesson_progress.completed_step_ids));
  end if;
end;
$$;

create function public.lab_lifecycle(p_kind text,p_claim uuid,p_result jsonb default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  a public.vm_allocations;
  preparing boolean := p_kind='prepare';
  ok boolean;
  receipt jsonb;
begin
  perform pg_advisory_xact_lock(170002);
  if p_kind not in ('prepare','reset') then raise exception 'INVALID_KIND'; end if;
  select * into a from public.vm_allocations
    where (case when preparing then prepare_claim else reset_claim end)=p_claim for update;
  if p_result is null then
    if not found then
      select va.* into a from public.vm_allocations va
        join public.learning_sessions s on s.id=va.learning_session_id
        join public.vm_instances vm on vm.id=va.vm_instance_id
        where (preparing and va.status='active' and s.status='starting' and vm.status='allocating' and va.prepare_claim is null)
        or (not preparing and va.status='releasing' and s.status='ending' and vm.status='releasing'
          and va.reset_claim is null and (va.prepare_claim is null or va.prepare_result is not null)
          and not exists(select 1 from public.command_jobs where vm_allocation_id=va.id and status='running'))
        order by va.allocated_at limit 1 for update of va skip locked;
      if not found then return null; end if;
      if preparing then
        update public.vm_allocations set prepare_claim=p_claim where id=a.id;
      else
        update public.vm_allocations set reset_claim=p_claim where id=a.id;
        update public.vm_instances set status='resetting' where id=a.vm_instance_id;
      end if;
    elsif (case when preparing then a.prepare_result else a.reset_result end) is not null then
      raise exception 'CLAIM_CLOSED';
    end if;
    return jsonb_build_object('id',p_claim,'allocationId',a.id,'vmInstanceId',a.vm_instance_id);
  end if;

  if not found or a.id is distinct from (p_result->>'allocationId')::uuid
    or a.vm_instance_id is distinct from (p_result->>'vmInstanceId')::uuid then
    raise exception 'CLAIM_MISMATCH';
  end if;
  receipt := case when preparing then a.prepare_result else a.reset_result end;
  if receipt is not null then
    if receipt=p_result then return receipt; end if;
    raise exception 'RESULT_CONFLICT';
  end if;
  ok := p_result @> '{"status":"succeeded","checks":{"sshReachable":true,"nginxInstalled":true,"nginxActive":false,"nginxEnabled":false}}'::jsonb;
  if preparing then
    update public.vm_allocations set prepare_result=p_result where id=a.id;
    if a.status='releasing' then return p_result; end if;
    if a.status<>'active' then raise exception 'CLAIM_CLOSED'; end if;
    if ok then
      update public.vm_instances set status='in_use' where id=a.vm_instance_id;
      update public.learning_sessions set status='active' where id=a.learning_session_id;
      return p_result;
    end if;
  else
    if a.status<>'releasing' then raise exception 'CLAIM_CLOSED'; end if;
    update public.vm_allocations set reset_result=p_result where id=a.id;
  end if;
  update public.vm_allocations set status=case when ok then 'released' else 'failed' end::public.vm_allocation_status,
    released_at=now() where id=a.id;
  update public.vm_instances set status=case when ok then 'available' else 'error' end::public.vm_status
    where id=a.vm_instance_id;
  update public.learning_sessions set status=case when ok then 'ended' else 'failed' end::public.learning_session_status,
    ended_at=now() where id=a.learning_session_id;
  return p_result;
end;
$$;

revoke all on function public.end_learning_session(uuid,uuid), public.claim_lab_job(text,uuid),
  public.record_lab_result(text,uuid,jsonb,text), public.lab_lifecycle(text,uuid,jsonb)
  from public,anon,authenticated;
grant execute on function public.end_learning_session(uuid,uuid), public.claim_lab_job(text,uuid),
  public.record_lab_result(text,uuid,jsonb,text), public.lab_lifecycle(text,uuid,jsonb)
  to service_role;
