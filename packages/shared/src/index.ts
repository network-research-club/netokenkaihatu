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
