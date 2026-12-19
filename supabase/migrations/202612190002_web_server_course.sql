begin;

create function public.web_practice_course_version()
returns integer language sql immutable set search_path = '' as $$ select 2 $$;
revoke all on function public.web_practice_course_version() from public,anon,authenticated;
grant execute on function public.web_practice_course_version() to service_role;

create function private.web_practice_question(action text)
returns integer language sql immutable set search_path = '' as $$
  select case action
    when 'apt.update' then 1 when 'nginx.install' then 2 when 'nginx.version' then 3
    when 'nginx.start' then 4 when 'nginx.enable' then 4 when 'nginx.enable-now' then 4
    when 'nginx.check-enabled' then 5 when 'page.save' then 6 when 'page.publish' then 7
    when 'page.read' then 8 when 'page.headers' then 9 when 'network.address' then 10
    when 'page.preview' then 11
  end
$$;

create or replace function public.enqueue_practice_command(
  p_user_id uuid,p_session_id uuid,p_step_id text,p_action_id text,p_input text,p_request_id uuid
) returns public.command_jobs
language plpgsql security invoker set search_path = '' as $$
declare
  session_row public.learning_sessions;
  job_row public.command_jobs;
  preparation boolean := p_action_id in ('nginx.lesson-prepare','course.prepare');
begin
  select * into session_row from public.learning_sessions
    where id=p_session_id and user_id=p_user_id and lesson_id='intro-web-server' for update;
  if not found then raise exception 'SESSION_NOT_FOUND' using errcode='P0001'; end if;
  if preparation then
    if p_step_id <> 'prepare-nginx' or p_request_id <> p_session_id then
      raise exception 'INVALID_PREPARATION' using errcode='P0001';
    end if;
    -- All questions in this session share the same preparation, including after a reload.
    select * into job_row from public.command_jobs
      where learning_session_id=p_session_id and request_id=p_session_id
        and action_id in ('nginx.lesson-prepare','course.prepare');
    if found then return job_row; end if;
  elsif private.web_practice_question(p_action_id) is null then
    raise exception 'COMMAND_NOT_ALLOWED' using errcode='P0001';
  elsif not exists (
    select 1 from public.command_jobs j join public.command_results r on r.job_id=j.id
    where j.learning_session_id=p_session_id and j.status='succeeded' and r.exit_code=0
      and j.action_id in ('nginx.lesson-prepare','course.prepare')
  ) then
    raise exception 'PREPARATION_REQUIRED' using errcode='P0001';
  end if;

  select * into job_row from public.enqueue_lesson_command(p_user_id,p_session_id,'intro-web-server',
    p_step_id,p_action_id,p_input,p_request_id);
  if (preparation or p_action_id in ('apt.update','nginx.install')) and job_row.status='queued' then
    update public.command_jobs set timeout_at=created_at+interval '6 minutes'
      where id=job_row.id returning * into job_row;
  end if;
  return job_row;
end;
$$;

create function public.claim_web_practice_job()
returns table(job_id uuid,action_id text,timeout_at timestamptz,ssh_host text,ssh_port integer,
  ssh_username text,credential_ref text,ssh_host_fingerprint text,practice_input text)
language plpgsql security invoker set search_path = '' as $$
declare selected_id uuid;
begin
  select j.id into selected_id from public.command_jobs j
    join public.learning_sessions s on s.id=j.learning_session_id and s.user_id=j.user_id and s.status='active'
    join public.vm_allocations a on a.id=j.vm_allocation_id and a.learning_session_id=s.id
      and a.user_id=s.user_id and a.status='active'
    join public.vm_instances v on v.id=a.vm_instance_id and v.provider='proxmox'
      and v.status in ('ready','in_use') and v.power_state='running'
    join public.lab_hosts h on h.id=v.lab_host_id and h.status='online'
    where j.lesson_id='intro-web-server' and j.status='queued' and j.timeout_at>now()
      and (j.action_id in ('nginx.lesson-prepare','course.prepare') or private.web_practice_question(j.action_id) is not null)
      and not exists(select 1 from public.command_jobs running
        where running.vm_allocation_id=a.id and running.status='running')
    order by j.created_at for update of j,s skip locked limit 1;
  if selected_id is null then return; end if;
  update public.command_jobs j set status='running',claimed_at=now(),started_at=now(),
    timeout_at=now()+case
      when j.action_id in ('nginx.lesson-prepare','course.prepare','apt.update','nginx.install') then interval '6 minutes'
      else interval '1 minute' end
    where j.id=selected_id;
  return query select j.id,j.action_id,j.timeout_at,v.ssh_host,v.ssh_port,v.ssh_username,v.credential_ref,
    v.ssh_host_fingerprint,case when j.action_id in ('course.prepare','page.save') then j.submitted_input end
    from public.command_jobs j join public.vm_allocations a on a.id=j.vm_allocation_id
    join public.vm_instances v on v.id=a.vm_instance_id where j.id=selected_id;
end;
$$;

create function private.save_web_practice_progress(learner_id uuid, question_number integer)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  step_key text := 'question-' || question_number;
  done text[];
begin
  insert into public.lesson_progress(user_id,lesson_id,status,completed_step_ids,started_at)
    values(learner_id,'web-server','in_progress',array[step_key],now())
  on conflict(user_id,lesson_id) do update set completed_step_ids =
    case when step_key=any(public.lesson_progress.completed_step_ids) then public.lesson_progress.completed_step_ids
         else array_append(public.lesson_progress.completed_step_ids,step_key) end
  returning completed_step_ids into done;
  if done @> array(select 'question-' || n from generate_series(1,11) n) then
    update public.lesson_progress set status='completed',completed_at=coalesce(completed_at,now())
      where user_id=learner_id and lesson_id='web-server';
  end if;
end;
$$;

create or replace function public.complete_practice_command_job(
  p_job_id uuid,p_status public.command_job_status,p_exit_code integer,p_stdout text,p_stderr text,
  p_output_truncated boolean,p_duration_ms integer,p_error_code text,p_observed_state jsonb
) returns void language plpgsql security invoker set search_path = '' as $$
declare job_row public.command_jobs; question_number integer;
begin
  select * into job_row from public.command_jobs where id=p_job_id and lesson_id='intro-web-server' for update;
  if not found then raise exception 'JOB_NOT_FOUND' using errcode='P0001'; end if;
  perform public.complete_command_job(p_job_id,p_status,p_exit_code,p_stdout,p_stderr,p_output_truncated,p_duration_ms,p_error_code);
  update public.command_results set observed_state=p_observed_state where job_id=job_row.id;
  question_number := private.web_practice_question(job_row.action_id);
  if question_number between 1 and 10 and p_status='succeeded' and p_exit_code=0
    and (question_number<>4 or p_observed_state @> '{"nginx":{"active":true,"enabled":true}}'::jsonb) then
    perform private.save_web_practice_progress(job_row.user_id,question_number);
  end if;
end;
$$;

create function public.confirm_web_practice_preview(p_user_id uuid,p_job_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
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

revoke all on function private.web_practice_question(text) from public,anon,authenticated;
revoke all on function private.save_web_practice_progress(uuid,integer) from public,anon,authenticated;
revoke all on function public.claim_web_practice_job() from public,anon,authenticated;
revoke all on function public.confirm_web_practice_preview(uuid,uuid) from public,anon,authenticated;
grant execute on function private.web_practice_question(text) to service_role;
grant execute on function private.save_web_practice_progress(uuid,integer) to service_role;
grant usage on schema private to service_role;
grant execute on function public.claim_web_practice_job() to service_role;
grant execute on function public.confirm_web_practice_preview(uuid,uuid) to service_role;

commit;
