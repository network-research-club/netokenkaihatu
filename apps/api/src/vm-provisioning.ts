import type {
  ProvisionerClaimResponse,
  ProvisionerCompletionRequest,
  ProvisionerFailureRequest,
  SshTestSessionStatusResponse,
  VmProvisionRequestStatus,
} from '@server-assistant/shared';
import { supabaseAdmin } from './lib/supabase.js';
import { ApiError } from './api-error.js';
import { assertSshTestUserAllowed } from './ssh-test-access.js';

function requireAdminClient() {
  if (!supabaseAdmin) throw new ApiError(503, 'VM provisioning service is not configured');
  return supabaseAdmin;
}

export async function requestVmProvisioning(userId: string, sessionId: string) {
  const admin = requireAdminClient();
  assertSshTestUserAllowed(userId);
  const hostName = process.env.VM_PROVISION_LAB_HOST_NAME?.trim();
  if (!hostName) throw new ApiError(503, 'VM provisioning host is not configured');

  const { data, error } = await admin.rpc('request_vm_provisioning', {
    p_session_id: sessionId,
    p_host_name: hostName,
  });
  if (error) {
    if (error.message.includes('HOST_CAPACITY_REACHED')) {
      throw new ApiError(503, 'The VM host has reached its configured capacity');
    }
    if (error.message.includes('NO_PROVISION_HOST_AVAILABLE')) {
      throw new ApiError(503, 'No VM provisioning host is available');
    }
    throw error;
  }

  const request = Array.isArray(data) ? data[0] : data;
  if (!request) throw new Error('VM provisioning request was not created');
  return {
    id: request.id as string,
    status: request.status as Extract<VmProvisionRequestStatus, 'queued' | 'running'>,
  };
}

export async function getSshTestSessionStatus(userId: string): Promise<SshTestSessionStatusResponse> {
  const admin = requireAdminClient();
  assertSshTestUserAllowed(userId);

  const { data: session, error: sessionError } = await admin
    .from('learning_sessions')
    .select('id, status, end_reason')
    .eq('user_id', userId)
    .eq('lesson_id', 'ssh-test')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (sessionError) throw sessionError;
  if (!session || session.status === 'ended' || session.status === 'expired') return { state: 'idle' };
  if (session.status === 'failed') {
    return {
      state: 'failed',
      sessionId: session.id,
      ...(session.end_reason ? { errorCode: session.end_reason } : {}),
    };
  }

  if (session.status === 'active') {
    const { data: allocation, error: allocationError } = await admin
      .from('vm_allocations')
      .select('vm_instance_id, vm_instances(name)')
      .eq('learning_session_id', session.id)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();
    if (allocationError) throw allocationError;
    if (!allocation) return { state: 'starting', sessionId: session.id };
    const vm = Array.isArray(allocation.vm_instances)
      ? allocation.vm_instances[0]
      : allocation.vm_instances;
    return {
      state: 'ready',
      sessionId: session.id,
      vmInstanceId: allocation.vm_instance_id,
      targetLabel: vm?.name ?? 'Provisioned Ubuntu VM',
    };
  }

  const { data: request, error: requestError } = await admin
    .from('vm_provision_requests')
    .select('id, status, error_code')
    .eq('learning_session_id', session.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (requestError) throw requestError;
  if (!request) return { state: 'starting', sessionId: session.id };
  if (request.status === 'failed') {
    return {
      state: 'failed',
      sessionId: session.id,
      ...(request.error_code ? { errorCode: request.error_code } : {}),
    };
  }
  if (request.status === 'queued' || request.status === 'running') {
    return {
      state: 'provisioning',
      sessionId: session.id,
      requestId: request.id,
      status: request.status,
    };
  }
  return { state: 'starting', sessionId: session.id };
}

export async function claimNextVmProvisionRequest(supportsPracticeReset = false): Promise<ProvisionerClaimResponse['request']> {
  const admin = requireAdminClient();
  if (supportsPracticeReset) {
    const reset = await admin.rpc('claim_web_practice_reset');
    if (reset.error && reset.error.code !== 'PGRST202') throw reset.error;
    const request = Array.isArray(reset.data) ? reset.data[0] : reset.data;
    if (request) return {
      id: request.request_id,
      sessionId: request.session_id,
      userId: request.user_id,
      labHostId: request.lab_host_id,
      operation: 'practice-reset',
      proxmoxVmid: request.proxmox_vmid,
      vmName: request.vm_name,
      guestIp: request.guest_ip,
    };
  }
  const { data, error } = await admin.rpc('claim_next_vm_lifecycle_request');
  if (error) throw error;
  const request = Array.isArray(data) ? data[0] : data;
  if (!request) return null;
  return {
    id: request.request_id as string,
    sessionId: request.session_id as string,
    userId: request.user_id as string,
    labHostId: request.lab_host_id as string,
    operation: request.operation as 'create' | 'start' | 'stop',
    ...(request.proxmox_vmid ? { proxmoxVmid: request.proxmox_vmid as number } : {}),
    ...(request.vm_name ? { vmName: request.vm_name as string } : {}),
    ...(request.guest_ip ? { guestIp: request.guest_ip as string } : {}),
    ...(request.ssh_port ? { sshPort: request.ssh_port as number } : {}),
  };
}

export async function finishPracticeReset(requestId: string, errorCode: string | null) {
  const admin = requireAdminClient();
  const { error } = await admin.rpc('finish_web_practice_reset', { p_request_id: requestId, p_error_code: errorCode });
  if (error) throw error;
}

export async function completeVmProvisionRequest(
  requestId: string,
  completion: ProvisionerCompletionRequest,
) {
  const admin = requireAdminClient();
  const { error } = await admin.rpc('complete_vm_provision_request', {
    p_request_id: requestId,
    p_proxmox_vmid: completion.proxmoxVmid,
    p_vm_name: completion.vmName,
    p_guest_ip: completion.guestIp,
    p_ssh_host: completion.sshHost,
    p_ssh_port: completion.sshPort,
    p_ssh_username: completion.sshUsername,
    p_credential_ref: completion.credentialRef,
    p_host_fingerprint: completion.hostFingerprint,
    p_template_version: completion.templateVersion,
  });
  if (error) throw error;
}

export async function failVmProvisionRequest(requestId: string, failure: ProvisionerFailureRequest) {
  const admin = requireAdminClient();
  const { error } = await admin.rpc('fail_vm_provision_request', {
    p_request_id: requestId,
    p_error_code: failure.errorCode,
    p_proxmox_vmid: failure.proxmoxVmid ?? null,
    p_vm_name: failure.vmName ?? null,
    p_guest_ip: failure.guestIp ?? null,
  });
  if (error) throw error;
}

export async function completeVmStartRequest(requestId: string) {
  const admin = requireAdminClient();
  const { error } = await admin.rpc('complete_vm_start_request', { p_request_id: requestId });
  if (error) throw error;
}

export async function completeVmStopRequest(requestId: string) {
  const admin = requireAdminClient();
  const { error } = await admin.rpc('complete_vm_stop_request', { p_request_id: requestId });
  if (error) throw error;
}
