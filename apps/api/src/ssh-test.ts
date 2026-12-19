import {
  SSH_TEST_ACTIONS,
  PRACTICE_ACTION_IDS,
  type SshWorkerActionId,
  type CommandJobStatus,
  type SshTestActionId,
  type SshTestJobResponse,
  type SshTestJobSubmissionResponse,
  type SshTestSessionEndResponse,
  type WorkerCompletionRequest,
} from '@server-assistant/shared';
import { ApiError } from './api-error.js';
import { supabaseAdmin } from './lib/supabase.js';
import { assertSshTestUserAllowed } from './ssh-test-access.js';
import { requestVmProvisioning } from './vm-provisioning.js';

const liveSessionStatuses = ['starting', 'active', 'ending'] as const;
const actionIds = new Set<string>(SSH_TEST_ACTIONS.map((action) => action.id));
const nginxActionIds = new Set<SshTestActionId>(['nginx.install-and-start', 'nginx.verify-running']);

export function isSshTestActionId(value: unknown): value is SshTestActionId {
  return typeof value === 'string' && actionIds.has(value);
}

export function getSshTestTargetName() {
  if (isAutoProvisioningEnabled()) return 'auto-provisioned';
  const targetName = process.env.SSH_TEST_VM_NAME?.trim();
  if (!targetName) {
    throw new ApiError(503, 'SSH test target is not configured');
  }
  return targetName;
}

export function getSshTestTargetLabel() {
  if (isAutoProvisioningEnabled()) return '自動作成 Ubuntu VM';
  return process.env.SSH_TEST_VM_LABEL?.trim() || 'Ubuntu VM 101';
}

export function getEnabledSshTestActions() {
  const targetName = getSshTestTargetName();
  const nginxTargetName = process.env.SSH_NGINX_ALLOWED_VM_NAME?.trim();
  const provisionedNginxAllowed = process.env.SSH_NGINX_ALLOW_PROVISIONED_VMS?.trim() === 'true';
  return SSH_TEST_ACTIONS.filter(
    (action) => !nginxActionIds.has(action.id)
      || (isAutoProvisioningEnabled() ? provisionedNginxAllowed : Boolean(nginxTargetName && nginxTargetName === targetName)),
  );
}

export function isAutoProvisioningEnabled() {
  return process.env.SSH_TEST_AUTO_PROVISION?.trim() === 'true';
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
    if (!isAutoProvisioningEnabled() && vm.name !== targetName) {
      throw new ApiError(409, 'The current test session is allocated to a different VM');
    }

    return { state: 'allocated' as const, sessionId: liveSession.id, allocationId: allocation.id };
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

  if (isAutoProvisioningEnabled()) {
    const hostName = process.env.VM_PROVISION_LAB_HOST_NAME?.trim();
    if (!hostName) throw new ApiError(503, 'VM provisioning host is not configured');
    const { data: preparedData, error: preparedError } = await admin.rpc('prepare_auto_vm_for_session', {
      p_session_id: sessionId,
      p_host_name: hostName,
    });
    if (preparedError) throw preparedError;
    const prepared = Array.isArray(preparedData) ? preparedData[0] : preparedData;
    if (prepared?.state === 'allocated' && prepared.allocation_id) {
      return {
        state: 'allocated' as const,
        sessionId,
        allocationId: prepared.allocation_id as string,
      };
    }
    if (prepared?.state === 'starting' && prepared.request_id) {
      return {
        state: 'provisioning' as const,
        sessionId,
        requestId: prepared.request_id as string,
        status: 'queued' as const,
      };
    }
    const request = await requestVmProvisioning(userId, sessionId);
    return {
      state: 'provisioning' as const,
      sessionId,
      requestId: request.id,
      status: request.status,
    };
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

  return { state: 'allocated' as const, sessionId, allocationId: allocation.id as string };
}

export async function createSshTestJob(
  userId: string,
  actionId: SshTestActionId,
): Promise<SshTestJobSubmissionResponse> {
  const admin = requireAdminClient();
  assertSshTestUserAllowed(userId);
  const targetName = getSshTestTargetName();
  if (nginxActionIds.has(actionId) && !getEnabledSshTestActions().some((action) => action.id === actionId)) {
    throw new ApiError(403, 'Nginx actions are not enabled for the configured VM');
  }
  const action = SSH_TEST_ACTIONS.find((candidate) => candidate.id === actionId);
  if (!action) throw new ApiError(400, 'Unsupported action');

  const allocation = await ensureTestAllocation(userId, targetName);
  if (allocation.state === 'provisioning') return allocation;
  const { sessionId, allocationId } = allocation;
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
  return { state: 'job', ...(await getSshTestJob(userId, job.id)) };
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
    if (error.message.includes('SESSION_PROVISIONING')) {
      throw new ApiError(409, 'The VM lifecycle operation is still running. Wait for it to finish before ending the session.');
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
  let { data, error } = await admin.rpc('claim_next_command_job_v2');
  if (error) throw error;
  let claimed = Array.isArray(data) ? data[0] : data;
  if (!claimed && process.env.LEARNER_VM_ENABLED === 'true') {
    ({ data, error } = await admin.rpc('claim_web_practice_job'));
    if (error?.code === 'PGRST202') ({ data, error } = await admin.rpc('claim_practice_command_job'));
    if (error) throw error;
    claimed = Array.isArray(data) ? data[0] : data;
  }
  if (!claimed) return null;
  if (!isSshTestActionId(claimed.action_id) && !PRACTICE_ACTION_IDS.includes(claimed.action_id)) {
    throw new Error('Claimed job has an unsupported action');
  }

  return {
    id: claimed.job_id as string,
    actionId: claimed.action_id as SshWorkerActionId,
    timeoutAt: claimed.timeout_at as string,
    ...(typeof claimed.practice_input === 'string' ? { practiceInput: claimed.practice_input } : {}),
    target: {
      host: claimed.ssh_host as string,
      port: claimed.ssh_port as number,
      username: claimed.ssh_username as string,
      credentialRef: (claimed.credential_ref as string | null) ?? null,
      hostFingerprint: (claimed.ssh_host_fingerprint as string | null) ?? null,
    },
  };
}

export async function completeJob(jobId: string, completion: WorkerCompletionRequest) {
  const admin = requireAdminClient();
  const { data: job, error: lookupError } = await admin.from('command_jobs').select('lesson_id').eq('id', jobId).single();
  if (lookupError) throw lookupError;
  const practice = job.lesson_id === 'intro-web-server';
  const { error } = await admin.rpc(practice ? 'complete_practice_command_job' : 'complete_command_job', {
    p_job_id: jobId,
    p_status: completion.status,
    p_exit_code: completion.exitCode,
    p_stdout: completion.stdout,
    p_stderr: completion.stderr,
    p_output_truncated: completion.outputTruncated,
    p_duration_ms: completion.durationMs,
    p_error_code: completion.errorCode ?? null,
    ...(practice ? { p_observed_state: completion.observedState ?? { nginx: { active: null, enabled: null } } } : {}),
  });
  if (error) throw error;
}
