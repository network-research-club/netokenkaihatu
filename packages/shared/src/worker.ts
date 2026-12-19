import type { CommandJobStatus } from './index.js';

export interface NginxObservedState {
  active: boolean | null;
  enabled: boolean | null;
}

export interface PracticeFileState {
  nginxConfig: boolean | null;
  draftPage: boolean | null;
  publishedPage: boolean | null;
}

export interface PracticeObservedState {
  nginx: NginxObservedState;
  files?: PracticeFileState;
}

export interface WorkerClaimRequest {
  claimId: string;
}

export interface WorkerClaimResponse extends WorkerClaimRequest {
  jobId: string;
  vmInstanceId: string;
  allocationId: string;
  actionId: 'nginx.start' | 'nginx.enable' | 'nginx.enable-now';
  timeoutSeconds: number;
}

export interface WorkerJobResult extends WorkerClaimRequest {
  status: Exclude<CommandJobStatus, 'queued' | 'running'>;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  outputTruncated: boolean;
  workerErrorCode: string | null;
  observedState: { nginx: NginxObservedState };
}

export interface VmCheckResult {
  vmInstanceId: string;
  allocationId: string;
  status: 'succeeded' | 'failed';
  checks: {
    sshReachable: boolean;
    nginxInstalled: boolean;
    nginxActive: boolean;
    nginxEnabled: boolean;
  };
}
