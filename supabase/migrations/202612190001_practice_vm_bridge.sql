-- Learner API -> existing Proxmox queue -> existing SSH worker.
-- Only service_role may invoke mutations. Learner identity comes from the API token.
create function public.start_practice_session(p_user_id uuid, p_host_name text)
returns public.learning_sessions
language plpgsql security invoker set search_path = '' as $$
declare s public.learning_sessions; prepared record;
begin
  perform 1 from public.profiles where id=p_user_id for update;
  if not found then raise exception 'PROFILE_NOT_FOUND' using errcode='P0001'; end if;
  select * into s from public.learning_sessions
    where user_id=p_user_id and status in ('starting','active','ending') for update;
  if found then
    if s.lesson_id <> 'intro-web-server' or s.status='ending' then
      raise exception 'SESSION_ALREADY_OPEN' using errcode='P0001';
    end if;
    return s;
  end if;
  insert into public.learning_sessions(user_id,lesson_id,status)
    values(p_user_id,'intro-web-server','starting') returning * into s;
  select * into prepared from public.prepare_auto_vm_for_session(s.id,p_host_name);
  if prepared.state is null then perform public.request_vm_provisioning(s.id,p_host_name); end if;
  select * into s from public.learning_sessions where id=s.id;
  return s;
end;
$$;

create function public.enqueue_practice_command(
  p_user_id uuid,p_session_id uuid,p_step_id text,p_action_id text,p_input text,p_request_id uuid
)
returns public.command_jobs
language plpgsql security invoker set search_path = '' as $$
declare s public.learning_sessions; j public.command_jobs;
begin
  select * into s from public.learning_sessions where id=p_session_id and user_id=p_user_id for update;
  if not found or s.lesson_id <> 'intro-web-server' then
    raise exception 'SESSION_NOT_FOUND' using errcode='P0001';
  end if;
  if p_action_id not in ('nginx.lesson-prepare','nginx.start','nginx.enable','nginx.enable-now') then
    raise exception 'COMMAND_NOT_ALLOWED' using errcode='P0001';
  end if;
  if p_action_id='nginx.lesson-prepare' then
    -- Preparation is once per session, including when the HTTP response is lost.
    if p_step_id <> 'prepare-nginx' or p_request_id <> s.id then
      raise exception 'INVALID_PREPARATION' using errcode='P0001';
    end if;
  elsif not exists(select 1 from public.command_jobs q join public.command_results r on r.job_id=q.id
    where q.learning_session_id=s.id and q.action_id='nginx.lesson-prepare' and q.status='succeeded'
      and r.observed_state @> '{"nginx":{"active":false,"enabled":false}}'::jsonb) then
    raise exception 'PREPARATION_REQUIRED' using errcode='P0001';
  end if;
  select * into j from public.enqueue_lesson_command(p_user_id,p_session_id,'intro-web-server',
    p_step_id,p_action_id,p_input,p_request_id);
  if p_action_id='nginx.lesson-prepare' and j.status='queued' then
    update public.command_jobs set timeout_at=created_at+interval '6 minutes' where id=j.id returning * into j;
  end if;
  return j;
end;
$$;

create function public.claim_practice_command_job()
returns table(job_id uuid,action_id text,timeout_at timestamptz,ssh_host text,ssh_port integer,
  ssh_username text,credential_ref text,ssh_host_fingerprint text)
language plpgsql security invoker set search_path = '' as $$
declare selected_id uuid;
begin
  select j.id into selected_id from public.command_jobs j
    join public.learning_sessions s on s.id=j.learning_session_id and s.user_id=j.user_id and s.status='active'
    join public.vm_allocations a on a.id=j.vm_allocation_id and a.learning_session_id=s.id
      and a.user_id=s.user_id and a.status='active'
    join public.vm_instances v on v.id=a.vm_instance_id and v.status in ('ready','in_use') and v.power_state='running'
    join public.lab_hosts h on h.id=v.lab_host_id and h.status='online'
    where j.lesson_id='intro-web-server' and j.status='queued' and j.timeout_at>now()
      and j.action_id in ('nginx.lesson-prepare','nginx.start','nginx.enable','nginx.enable-now')
      and not exists(select 1 from public.command_jobs running where running.vm_allocation_id=a.id and running.status='running')
    order by j.created_at for update of j,s skip locked limit 1;
  if selected_id is null then return; end if;
  update public.command_jobs j set status='running',claimed_at=now(),started_at=now(),
    timeout_at=now()+case when j.action_id='nginx.lesson-prepare' then interval '6 minutes' else interval '1 minute' end
    where j.id=selected_id;
  return query select j.id,j.action_id,j.timeout_at,v.ssh_host,v.ssh_port,v.ssh_username,v.credential_ref,v.ssh_host_fingerprint
    from public.command_jobs j join public.vm_allocations a on a.id=j.vm_allocation_id
    join public.vm_instances v on v.id=a.vm_instance_id where j.id=selected_id;
end;
$$;

create function public.complete_practice_command_job(
  p_job_id uuid,p_status public.command_job_status,p_exit_code integer,p_stdout text,p_stderr text,
  p_output_truncated boolean,p_duration_ms integer,p_error_code text,p_observed_state jsonb
)
returns void language plpgsql security invoker set search_path = '' as $$
declare j public.command_jobs;
begin
  select * into j from public.command_jobs where id=p_job_id and lesson_id='intro-web-server' for update;
  if not found then raise exception 'JOB_NOT_FOUND' using errcode='P0001'; end if;
  perform public.complete_command_job(p_job_id,p_status,p_exit_code,p_stdout,p_stderr,p_output_truncated,p_duration_ms,p_error_code);
  update public.command_results set observed_state=p_observed_state where job_id=j.id;
  if j.action_id <> 'nginx.lesson-prepare' and p_status='succeeded' and p_exit_code=0
    and p_observed_state @> '{"nginx":{"active":true,"enabled":true}}'::jsonb then
    insert into public.lesson_progress(user_id,lesson_id,status,completed_step_ids,started_at)
      values(j.user_id,'web-server','in_progress',array['question-4'],now())
      on conflict(user_id,lesson_id) do update set
        completed_step_ids=array_append(public.lesson_progress.completed_step_ids,'question-4')
        where not ('question-4'=any(public.lesson_progress.completed_step_ids));
  end if;
end;
$$;

create function public.end_practice_session(p_user uuid,p_session uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare s public.learning_sessions; a public.vm_allocations; v public.vm_instances; r public.vm_provision_requests;
begin
  select * into s from public.learning_sessions where id=p_session and user_id=p_user and lesson_id='intro-web-server' for update;
  if not found then raise exception 'SESSION_NOT_FOUND' using errcode='P0001'; end if;
  if s.status in ('ended','expired') then return; end if;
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

revoke all on function public.start_practice_session(uuid,text) from public,anon,authenticated;
revoke all on function public.enqueue_practice_command(uuid,uuid,text,text,text,uuid) from public,anon,authenticated;
revoke all on function public.claim_practice_command_job() from public,anon,authenticated;
revoke all on function public.complete_practice_command_job(uuid,public.command_job_status,integer,text,text,boolean,integer,text,jsonb) from public,anon,authenticated;
revoke all on function public.end_practice_session(uuid,uuid) from public,anon,authenticated;
grant execute on function public.start_practice_session(uuid,text) to service_role;
grant execute on function public.enqueue_practice_command(uuid,uuid,text,text,text,uuid) to service_role;
grant execute on function public.claim_practice_command_job() to service_role;
grant execute on function public.complete_practice_command_job(uuid,public.command_job_status,integer,text,text,boolean,integer,text,jsonb) to service_role;
grant execute on function public.end_practice_session(uuid,uuid) to service_role;
