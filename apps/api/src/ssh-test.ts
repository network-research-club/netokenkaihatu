import {
  SSH_TEST_ACTIONS,
  type CommandJobStatus,
  type SshTestActionId,
  type SshTestJobResponse,
  type SshTestSessionEndResponse,
  type WorkerCompletionRequest,
} from '@server-assistant/shared';
import { supabaseAdmin } from './lib/supabase.js';

const liveSessionStatuses = ['starting', 'active', 'ending'] as const;
const actionIds = new Set<string>(SSH_TEST_ACTIONS.map((action) => action.id));
const nginxActionIds = new Set<SshTestActionId>(['nginx.install-and-start', 'nginx.verify-running']);

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function isSshTestActionId(value: unknown): value is SshTestActionId {
  return typeof value === 'string' && actionIds.has(value);
}

export function getSshTestTargetName() {
  const targetName = process.env.SSH_TEST_VM_NAME?.trim();
  if (!targetName) {
    throw new ApiError(503, 'SSH test target is not configured');
  }
  return targetName;
}

export function getSshTestTargetLabel() {
  return process.env.SSH_TEST_VM_LABEL?.trim() || 'Ubuntu VM 101';
}

export function getEnabledSshTestActions() {
  const targetName = getSshTestTargetName();
  const nginxTargetName = process.env.SSH_NGINX_ALLOWED_VM_NAME?.trim();
  return SSH_TEST_ACTIONS.filter(
    (action) => !nginxActionIds.has(action.id) || (nginxTargetName && nginxTargetName === targetName),
  );
}

export function assertSshTestUserAllowed(userId: string) {
  const configured = process.env.SSH_TEST_ALLOWED_USER_IDS?.trim();
  if (!configured) {
    throw new ApiError(503, 'SSH test user allow-list is not configured');
  }
  const allowedUserIds = new Set(configured.split(',').map((value) => value.trim()).filter(Boolean));
  if (!allowedUserIds.has(userId)) {
    throw new ApiError(403, 'This account is not allowed to use the SSH test');
  }
}

function requireAdminClient() {
  if (!supabaseAdmin) {
    throw new ApiError(503, 'Command service is not configured');
  }
  return supabaseAdmin;
}

async function ensureTestAllocation(userId: string, targetName: string) {
  const admin = requireAdminClient();
  const { data: liveSession, error: sessionLookupError } = await admin
    .from('learning_sessions')
    .select('id, lesson_id, status')
    .eq('user_id', userId)
    .in('status', [...liveSessionStatuses])
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (sessionLookupError) throw sessionLookupError;

  if (liveSession && liveSession.lesson_id !== 'ssh-test') {
    throw new ApiError(409, 'Another learning session is currently using this account');
  }

  if (liveSession?.status === 'ending') {
    throw new ApiError(409, 'The current learning session is ending');
  }

  if (liveSession?.status === 'active') {
    const { data: allocation, error: allocationError } = await admin
      .from('vm_allocations')
      .select('id, vm_instance_id')
      .eq('learning_session_id', liveSession.id)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();

    if (allocationError) throw allocationError;
    if (!allocation) throw new ApiError(409, 'The test session has no active VM allocation');

    const { data: vm, error: vmError } = await admin
      .from('vm_instances')
      .select('name')
      .eq('id', allocation.vm_instance_id)
      .single();

    if (vmError) throw vmError;
    if (vm.name !== targetName) {
      throw new ApiError(409, 'The current test session is allocated to a different VM');
    }

    return { sessionId: liveSession.id, allocationId: allocation.id };
  }

  let sessionId = liveSession?.id;
  let createdSession = false;

  if (!sessionId) {
    const { data: created, error: createError } = await admin
      .from('learning_sessions')
      .insert({
        user_id: userId,
        lesson_id: 'ssh-test',
        status: 'starting',
      })
      .select('id')
      .single();

    if (createError) {
      if (createError.code === '23505') {
        throw new ApiError(409, 'Another learning session started at the same time');
      }
      throw createError;
    }

    sessionId = created.id;
    createdSession = true;
  }

  const { data: allocation, error: claimError } = await admin.rpc('claim_named_vm_for_session', {
    p_session_id: sessionId,
    p_vm_name: targetName,
  });

  if (claimError || !allocation) {
    if (createdSession) {
      await admin
        .from('learning_sessions')
        .update({ status: 'failed', ended_at: new Date().toISOString(), end_reason: 'SSH_TEST_VM_UNAVAILABLE' })
        .eq('id', sessionId);
    }

    if (claimError?.message.includes('NO_VM_AVAILABLE')) {
      throw new ApiError(409, `${targetName} is not available`);
    }
    throw claimError ?? new Error('VM allocation failed');
  }

  return { sessionId, allocationId: allocation.id as string };
}

export async function createSshTestJob(userId: string, actionId: SshTestActionId) {
  const admin = requireAdminClient();
  assertSshTestUserAllowed(userId);
  const targetName = getSshTestTargetName();
  if (nginxActionIds.has(actionId) && !getEnabledSshTestActions().some((action) => action.id === actionId)) {
    throw new ApiError(403, 'Nginx actions are not enabled for the configured VM');
  }
  const action = SSH_TEST_ACTIONS.find((candidate) => candidate.id === actionId);
  if (!action) throw new ApiError(400, 'Unsupported action');

  const { sessionId, allocationId } = await ensureTestAllocation(userId, targetName);
  const { data: job, error } = await admin
    .from('command_jobs')
    .insert({
      user_id: userId,
      learning_session_id: sessionId,
      vm_allocation_id: allocationId,
      lesson_id: 'ssh-test',
      step_id: actionId,
      action_id: actionId,
      submitted_input: action.command,
      timeout_at: new Date(Date.now() + (actionId === 'nginx.install-and-start' ? 300_000 : 30_000)).toISOString(),
    })
    .select('id')
    .single();

  if (error) throw error;
  return getSshTestJob(userId, job.id);
}

export async function getSshTestJob(userId: string, jobId: string): Promise<SshTestJobResponse> {
  const admin = requireAdminClient();
  const { data: job, error } = await admin
    .from('command_jobs')
    .select(
      'id, action_id, status, created_at, started_at, completed_at, worker_error_code, command_results(exit_code, stdout, stderr, output_truncated, duration_ms)',
    )
    .eq('id', jobId)
    .eq('user_id', userId)
    .eq('lesson_id', 'ssh-test')
    .maybeSingle();

  if (error) throw error;
  if (!job) throw new ApiError(404, 'Job not found');
  if (!isSshTestActionId(job.action_id)) throw new Error('Stored job has an unsupported action');

  const result = Array.isArray(job.command_results) ? job.command_results[0] : job.command_results;
  return {
    job: {
      id: job.id,
      actionId: job.action_id,
      status: job.status as CommandJobStatus,
      createdAt: job.created_at,
      ...(job.started_at ? { startedAt: job.started_at } : {}),
      ...(job.completed_at ? { completedAt: job.completed_at } : {}),
      ...(job.worker_error_code ? { workerErrorCode: job.worker_error_code } : {}),
      ...(result
        ? {
            result: {
              exitCode: result.exit_code,
              stdout: result.stdout,
              stderr: result.stderr,
              outputTruncated: result.output_truncated,
              durationMs: result.duration_ms,
            },
          }
        : {}),
    },
  };
}

export async function endSshTestSession(userId: string): Promise<SshTestSessionEndResponse> {
  const admin = requireAdminClient();
  assertSshTestUserAllowed(userId);

  const { data, error } = await admin.rpc('release_ssh_test_session', {
    p_user_id: userId,
    p_end_reason: 'USER_ENDED',
  });

  if (error) {
    if (error.message.includes('SESSION_HAS_RUNNING_JOB')) {
      throw new ApiError(409, 'A command is still running. Wait for it to finish before releasing the VM.');
    }
    throw error;
  }

  const released = Array.isArray(data) ? data[0] : data;
  if (!released) return { released: false };

  return {
    released: Boolean(released.released),
    sessionId: released.session_id as string,
    ...(released.vm_instance_id
      ? { vmInstanceId: released.vm_instance_id as string }
      : {}),
  };
}

export async function claimNextJob() {
  const admin = requireAdminClient();
  const { data, error } = await admin.rpc('claim_next_command_job');
  if (error) throw error;
  const claimed = Array.isArray(data) ? data[0] : data;
  if (!claimed) return null;
  if (!isSshTestActionId(claimed.action_id)) throw new Error('Claimed job has an unsupported action');

  return {
    id: claimed.job_id as string,
    actionId: claimed.action_id,
    timeoutAt: claimed.timeout_at as string,
    target: {
      host: claimed.ssh_host as string,
      port: claimed.ssh_port as number,
      username: claimed.ssh_username as string,
      credentialRef: (claimed.credential_ref as string | null) ?? null,
    },
  };
}

export async function completeJob(jobId: string, completion: WorkerCompletionRequest) {
  const admin = requireAdminClient();
  const { error } = await admin.rpc('complete_command_job', {
    p_job_id: jobId,
    p_status: completion.status,
    p_exit_code: completion.exitCode,
    p_stdout: completion.stdout,
    p_stderr: completion.stderr,
    p_output_truncated: completion.outputTruncated,
    p_duration_ms: completion.durationMs,
    p_error_code: completion.errorCode ?? null,
  });
  if (error) throw error;
}
