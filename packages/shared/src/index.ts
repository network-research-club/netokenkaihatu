export interface HealthResponse {
  service: 'server-assistant-api';
  status: 'ok';
  version: string;
  timestamp: string;
}

export interface AuthenticatedUserResponse {
  user: {
    id: string;
    email?: string;
  };
}

export type CommandJobStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'timed_out'
  | 'cancelled';

export type ProgressStatus = 'not_started' | 'in_progress' | 'completed';

export type LearningSessionStatus =
  | 'starting'
  | 'active'
  | 'ending'
  | 'ended'
  | 'failed'
  | 'expired';

export type LabHostType = 'shared' | 'personal';
export type LabHostStatus = 'offline' | 'online' | 'maintenance' | 'disabled';

export type VmStatus =
  | 'available'
  | 'allocating'
  | 'ready'
  | 'in_use'
  | 'releasing'
  | 'resetting'
  | 'error'
  | 'disabled';

export type VmAllocationStatus = 'active' | 'releasing' | 'released' | 'failed';

export interface LearningSession {
  id: string;
  userId: string;
  lessonId: string;
  status: LearningSessionStatus;
  startedAt: string;
  lastActivityAt: string;
  endedAt?: string;
}

export interface VmAllocationSummary {
  id: string;
  learningSessionId: string;
  status: VmAllocationStatus;
  allocatedAt: string;
  releasedAt?: string;
}

export interface CommandJob {
  id: string;
  userId: string;
  lessonId: string;
  stepId: string;
  actionId: string;
  status: CommandJobStatus;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}

export const SSH_TEST_ACTIONS = [
  {
    id: 'identity.check-user',
    command: 'whoami',
    label: '実行ユーザーを確認',
  },
  {
    id: 'identity.check-hostname',
    command: 'hostname',
    label: 'ホスト名を確認',
  },
  {
    id: 'filesystem.print-working-directory',
    command: 'pwd',
    label: '現在のディレクトリを確認',
  },
  {
    id: 'nginx.install-and-start',
    command: 'sudo -n /usr/local/sbin/server-assistant-nginx-install',
    label: 'Nginxをインストールして自動起動',
  },
  {
    id: 'nginx.verify-running',
    command: 'systemctl is-active nginx && curl http://127.0.0.1/',
    label: 'NginxとローカルHTTP応答を確認',
  },
] as const;

export type SshTestActionId = (typeof SSH_TEST_ACTIONS)[number]['id'];

import type { PracticeActionId } from './practice.js';
export * from './practice.js';
export type SshWorkerActionId = SshTestActionId | PracticeActionId;

export interface SshTestConfigResponse {
  targetLabel: string;
  actions: ReadonlyArray<{
    id: SshTestActionId;
    command: string;
    label: string;
  }>;
}

export interface SshTestJobRequest {
  actionId: SshTestActionId;
}

export interface SshTestJobResponse {
  job: {
    id: string;
    actionId: SshTestActionId;
    status: CommandJobStatus;
    createdAt: string;
    startedAt?: string;
    completedAt?: string;
    workerErrorCode?: string;
    result?: {
      exitCode: number | null;
      stdout: string;
      stderr: string;
      outputTruncated: boolean;
      durationMs: number;
    };
  };
}

export type VmProvisionRequestStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export type SshTestJobSubmissionResponse =
  | ({ state: 'job' } & SshTestJobResponse)
  | {
      state: 'provisioning';
      sessionId: string;
      requestId: string;
      status: Extract<VmProvisionRequestStatus, 'queued' | 'running'>;
    };

export type SshTestSessionStatusResponse =
  | { state: 'idle' }
  | { state: 'starting'; sessionId: string }
  | {
      state: 'provisioning';
      sessionId: string;
      requestId: string;
      status: Extract<VmProvisionRequestStatus, 'queued' | 'running'>;
    }
  | { state: 'ready'; sessionId: string; vmInstanceId: string; targetLabel: string }
  | { state: 'failed'; sessionId: string; errorCode?: string };

export interface SshTestSessionEndResponse {
  released: boolean;
  sessionId?: string;
  vmInstanceId?: string;
}

export interface WorkerClaimResponse {
  job: null | {
    id: string;
    actionId: SshWorkerActionId;
    timeoutAt: string;
    practiceInput?: string;
    target: {
      host: string;
      port: number;
      username: string;
      credentialRef: string | null;
      hostFingerprint: string | null;
    };
  };
}

export interface WorkerCompletionRequest {
  status: Extract<CommandJobStatus, 'succeeded' | 'failed' | 'timed_out'>;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  outputTruncated: boolean;
  durationMs: number;
  errorCode?: string;
  observedState?: import('./worker.js').PracticeObservedState;
}

export interface ProvisionerClaimResponse {
  request: null | {
    id: string;
    sessionId: string;
    userId: string;
    labHostId: string;
    operation: 'create' | 'start' | 'stop' | 'practice-reset';
    proxmoxVmid?: number;
    vmName?: string;
    guestIp?: string;
    sshPort?: number;
  };
}

export interface PracticeResetState {
  id: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
}

export interface ProvisionerCompletionRequest {
  proxmoxVmid: number;
  vmName: string;
  guestIp: string;
  sshHost: string;
  sshPort: number;
  sshUsername: string;
  credentialRef: string;
  hostFingerprint: string;
  templateVersion: string;
}

export interface ProvisionerFailureRequest {
  errorCode: string;
  proxmoxVmid?: number;
  vmName?: string;
  guestIp?: string;
}

export interface LessonStep {
  id: string;
  title: string;
  description: string;
  expectedInput: string;
  actionId: string;
  hint: string;
}

export interface LessonDefinition {
  id: string;
  title: string;
  description: string;
  estimatedMinutes: number;
  xp: number;
  /**
   * VM state that must be prepared before the lesson starts (e.g. "nginx-installed").
   * Chapters can be taken in any order, so a lesson must not rely on earlier lessons.
   */
  requires: string[];
  steps: LessonStep[];
}

export interface ChapterDefinition {
  id: string;
  number: number;
  title: string;
  description: string;
  lessonIds: string[];
}

export interface CourseDefinition {
  /** Shown as the suggested starting point for learners who are unsure where to begin. */
  recommendedChapterId: string;
  chapters: ChapterDefinition[];
}

export type * from './worker.js';
