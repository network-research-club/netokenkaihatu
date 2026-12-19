import { PRACTICE_PAGE_MAX_BYTES, WEB_PRACTICE_STEPS, matchesWebPracticeCommand, type CommandJob, type LearningSession } from '@server-assistant/shared';
import { db } from '../lib/admin.js';
import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/require-auth.js';
import { getAllowedStep, getLesson } from './lessons.js';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type SessionRow = {
  id: string;
  user_id: string;
  lesson_id: string;
  status: LearningSession['status'];
  started_at: string;
  last_activity_at: string;
  ended_at: string | null;
};

type JobRow = {
  id: string;
  user_id: string;
  lesson_id: string;
  step_id: string;
  action_id: string;
  status: CommandJob['status'];
  created_at: string;
  timeout_at: string;
  started_at: string | null;
  completed_at: string | null;
  worker_error_code: string | null;
};

function sessionView(row: SessionRow): LearningSession {
  return {
    id: row.id,
    userId: row.user_id,
    lessonId: row.lesson_id,
    status: row.status,
    startedAt: row.started_at,
    lastActivityAt: row.last_activity_at,
    ...(row.ended_at && { endedAt: row.ended_at }),
  };
}

function jobView(row: JobRow): CommandJob & { errorCode?: string } {
  const expired = row.status === 'queued' && Date.parse(row.timeout_at) <= Date.now();
  return {
    id: row.id,
    userId: row.user_id,
    lessonId: row.lesson_id,
    stepId: row.step_id,
    actionId: row.action_id,
    status: expired ? 'timed_out' : row.status,
    createdAt: row.created_at,
    ...(row.started_at && { startedAt: row.started_at }),
    ...(row.completed_at && { completedAt: row.completed_at }),
    ...(row.worker_error_code && { errorCode: row.worker_error_code }),
    ...(expired && { errorCode: 'QUEUE_TIMEOUT' }),
  };
}

function fail(response: Response, status: number, error: string) {
  return response.status(status).json({ error });
}

function databaseError(response: Response, error: { code?: string; message: string }) {
  if (error.code === 'P0001') {
    switch (error.message) {
      case 'SESSION_NOT_FOUND':
      case 'JOB_NOT_FOUND':
        return fail(response, 404, error.message);
      case 'NO_VM_AVAILABLE':
      case 'SESSION_ALREADY_OPEN':
      case 'SESSION_NOT_READY':
      case 'JOB_IN_PROGRESS':
      case 'REQUEST_ID_REUSED':
      case 'PREPARATION_REQUIRED':
      case 'SESSION_PROVISIONING':
      case 'SESSION_HAS_RUNNING_JOB':
      case 'PRACTICE_RESET_PENDING':
      case 'HOST_CAPACITY_REACHED':
      case 'NO_PROVISION_HOST_AVAILABLE':
        return fail(response, 409, error.message);
    }
  }
  return fail(response, 500, 'DATABASE_ERROR');
}

export const learnerRoutes = Router();

learnerRoutes.get('/practice/config', requireAuth, async (request: AuthenticatedRequest, response) => {
  if (!request.authenticatedUser) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db || process.env.LEARNER_VM_ENABLED !== 'true') return response.json({ enabled: false });
  const { data, error } = await db.rpc('web_practice_course_version');
  if (error && error.code !== 'PGRST202') return databaseError(response, error);
  return response.json({ enabled: true, courseReady: data === 2 });
});

learnerRoutes.post('/practice/reset', requireAuth, async (request: AuthenticatedRequest, response) => {
  const userId = request.authenticatedUser?.id;
  if (!userId) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db || process.env.LEARNER_VM_ENABLED !== 'true') return fail(response, 503, 'PRACTICE_VM_NOT_ENABLED');
  const { sessionId, confirmed } = request.body ?? {};
  if (confirmed !== true || typeof sessionId !== 'string' || !uuid.test(sessionId)) {
    return fail(response, 400, 'INVALID_RESET_REQUEST');
  }
  const { data, error } = await db.rpc('begin_web_practice_reset', { p_user_id: userId, p_session_id: sessionId });
  if (error?.code === 'PGRST202') return fail(response, 503, 'PRACTICE_RESET_NOT_CONFIGURED');
  if (error) return databaseError(response, error);
  const reset = Array.isArray(data) ? data[0] : data;
  return response.status(202).json({ id: reset.id, status: reset.status });
});

learnerRoutes.get('/practice/reset/:id', requireAuth, async (request: AuthenticatedRequest, response) => {
  const userId = request.authenticatedUser?.id;
  if (!userId) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db) return fail(response, 503, 'DATABASE_NOT_CONFIGURED');
  const id = request.params.id;
  if (typeof id !== 'string' || !uuid.test(id)) return fail(response, 400, 'INVALID_RESET_REQUEST');
  const { data, error } = await db.from('web_practice_resets').select('id,status')
    .eq('id', id).eq('user_id', userId).maybeSingle();
  if (error) return databaseError(response, error);
  if (!data) return fail(response, 404, 'RESET_REQUEST_NOT_FOUND');
  return response.json(data);
});

learnerRoutes.get('/sessions/current', requireAuth, async (request: AuthenticatedRequest, response) => {
  const userId = request.authenticatedUser?.id;
  if (!userId) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db) return fail(response, 503, 'DATABASE_NOT_CONFIGURED');
  const { data, error } = await db.from('learning_sessions')
    .select('id,user_id,lesson_id,status,started_at,last_activity_at,ended_at')
    .eq('user_id', userId).eq('lesson_id', 'intro-web-server').in('status', ['starting', 'active', 'ending'])
    .order('started_at', { ascending: false }).limit(1).maybeSingle();
  if (error) return databaseError(response, error);
  return response.json({ session: data ? sessionView(data) : null });
});

learnerRoutes.post('/sessions', requireAuth, async (request: AuthenticatedRequest, response) => {
  const userId = request.authenticatedUser?.id;
  if (!userId) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db) return fail(response, 503, 'DATABASE_NOT_CONFIGURED');
  const lessonId: unknown = request.body?.lessonId;
  if (lessonId !== 'intro-web-server' || !getLesson(lessonId)) {
    return fail(response, 400, 'UNKNOWN_LESSON');
  }
  const auto = process.env.LEARNER_VM_ENABLED === 'true';
  const hostName = process.env.VM_PROVISION_LAB_HOST_NAME?.trim();
  if (auto && !hostName) return fail(response, 503, 'PROVISIONING_NOT_CONFIGURED');
  const { data, error } = await db.rpc(auto ? 'start_practice_session' : 'start_learning_session', auto
    ? { p_user_id: userId, p_host_name: hostName }
    : { p_user_id: userId, p_lesson_id: lessonId });
  if (error) return databaseError(response, error);
  return response.json({ session: sessionView((Array.isArray(data) ? data[0] : data) as SessionRow) });
});

learnerRoutes.post('/sessions/:id/prepare', requireAuth, async (request: AuthenticatedRequest, response) => {
  const userId = request.authenticatedUser?.id;
  if (!userId) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db || process.env.LEARNER_VM_ENABLED !== 'true') return fail(response, 503, 'PRACTICE_VM_NOT_ENABLED');
  const id = request.params.id;
  if (typeof id !== 'string' || !uuid.test(id)) return fail(response, 400, 'INVALID_SESSION_ID');
  const question: unknown = request.body?.question;
  if (question !== undefined && (typeof question !== 'number' || !Number.isInteger(question) || question < 1 || question > 11)) {
    return fail(response, 400, 'INVALID_QUESTION');
  }
  let draft: string | undefined;
  if (typeof question === 'number' && question >= 7) {
    const { data, error } = await db.from('command_jobs').select('submitted_input')
      .eq('user_id', userId).eq('lesson_id', 'intro-web-server').eq('action_id', 'page.save').eq('status', 'succeeded')
      .order('completed_at', { ascending: false }).limit(1).maybeSingle();
    if (error) return databaseError(response, error);
    draft = data?.submitted_input;
  }
  const { data, error } = await db.rpc('enqueue_practice_command', {
    p_user_id: userId, p_session_id: id, p_step_id: 'prepare-nginx',
    p_action_id: question === undefined ? 'nginx.lesson-prepare' : 'course.prepare',
    p_input: question === undefined ? 'prepare nginx lesson' : JSON.stringify({ question, ...(draft ? { draft } : {}) }),
    p_request_id: id,
  });
  if (error) return databaseError(response, error);
  return response.json({ job: jobView((Array.isArray(data) ? data[0] : data) as JobRow) });
});

learnerRoutes.get('/sessions/:id', requireAuth, async (request: AuthenticatedRequest, response) => {
  const userId = request.authenticatedUser?.id;
  if (!userId) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db) return fail(response, 503, 'DATABASE_NOT_CONFIGURED');
  const id = request.params.id;
  if (typeof id !== 'string' || !uuid.test(id)) return fail(response, 400, 'INVALID_SESSION_ID');
  const { data, error } = await db.from('learning_sessions')
    .select('id,user_id,lesson_id,status,started_at,last_activity_at,ended_at')
    .eq('id', id).eq('user_id', userId).maybeSingle();
  if (error) return databaseError(response, error);
  if (!data) return fail(response, 404, 'SESSION_NOT_FOUND');
  const session = sessionView(data);
  if (request.query.include !== 'map' || session.lessonId !== 'intro-web-server') return response.json({ session });

  const latest = await db.from('command_jobs').select('command_results!inner(observed_state)')
    .eq('learning_session_id', id).eq('user_id', userId)
    .order('completed_at', { ascending: false }).limit(1).maybeSingle();
  if (latest.error) return databaseError(response, latest.error);
  const results = latest.data?.command_results;
  const result = Array.isArray(results) ? results[0] : results;
  return response.json({ session, observedState: result?.observed_state ?? null });
});

learnerRoutes.post('/sessions/:id/jobs', requireAuth, async (request: AuthenticatedRequest, response) => {
  const userId = request.authenticatedUser?.id;
  if (!userId) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db) return fail(response, 503, 'DATABASE_NOT_CONFIGURED');
  const id = request.params.id;
  if (typeof id !== 'string' || !uuid.test(id)) return fail(response, 400, 'INVALID_SESSION_ID');

  const { stepId, input, requestId, pageText } = request.body ?? {};
  if (typeof stepId !== 'string' || typeof input !== 'string' || typeof requestId !== 'string'
    || !uuid.test(requestId) || Buffer.byteLength(input) > 512 || /[\r\n]/.test(input)) {
    return fail(response, 400, 'INVALID_COMMAND_REQUEST');
  }

  const { data: session, error: sessionError } = await db.from('learning_sessions')
    .select('lesson_id').eq('id', id).eq('user_id', userId).maybeSingle();
  if (sessionError) return databaseError(response, sessionError);
  if (!session) return fail(response, 404, 'SESSION_NOT_FOUND');

  const submittedInput = input.trim();
  const auto = process.env.LEARNER_VM_ENABLED === 'true';
  const step = auto && session.lesson_id === 'intro-web-server'
    ? WEB_PRACTICE_STEPS.find(candidate => candidate.id === stepId && matchesWebPracticeCommand(candidate, input))
    : getAllowedStep(session.lesson_id, stepId, submittedInput);
  if (!step || (!auto && !['nginx.start', 'nginx.enable', 'nginx.enable-now'].includes(step.actionId))) {
    return fail(response, 400, 'COMMAND_NOT_ALLOWED');
  }
  if (step.actionId === 'page.save' && (typeof pageText !== 'string' || !pageText.trim()
    || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(pageText) || Buffer.byteLength(pageText) > PRACTICE_PAGE_MAX_BYTES)) {
    return fail(response, 400, 'INVALID_PAGE_TEXT');
  }
  const { data, error } = await db.rpc(auto ? 'enqueue_practice_command' : 'enqueue_lesson_command', {
    p_user_id: userId, p_session_id: id,
    p_step_id: step.id, p_action_id: step.actionId, p_request_id: requestId,
    ...(auto ? { p_input: step.actionId === 'page.save' ? pageText : submittedInput }
      : { p_expected_lesson_id: session.lesson_id, p_submitted_input: submittedInput }),
  });
  if (error) return databaseError(response, error);
  const job = jobView((Array.isArray(data) ? data[0] : data) as JobRow);
  return response.status(job.status === 'queued' ? 202 : 200).json({ job });
});

learnerRoutes.get('/practice/preview/:id', requireAuth, async (request: AuthenticatedRequest, response) => {
  const userId = request.authenticatedUser?.id;
  if (!userId) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db) return fail(response, 503, 'DATABASE_NOT_CONFIGURED');
  const id = request.params.id;
  if (typeof id !== 'string' || !uuid.test(id)) return fail(response, 400, 'INVALID_JOB_ID');
  const { data, error } = await db.from('command_jobs')
    .select('command_results(stdout,exit_code,output_truncated)')
    .eq('id', id).eq('user_id', userId).eq('lesson_id', 'intro-web-server').eq('action_id', 'page.preview')
    .eq('status', 'succeeded').maybeSingle();
  if (error) return databaseError(response, error);
  const result = Array.isArray(data?.command_results) ? data.command_results[0] : data?.command_results;
  if (!result?.stdout || result.exit_code !== 0 || result.output_truncated) return fail(response, 404, 'JOB_NOT_FOUND');
  return response.set('Cache-Control', 'no-store').json({ html: result.stdout });
});

learnerRoutes.post('/practice/preview/:id/confirm', requireAuth, async (request: AuthenticatedRequest, response) => {
  const userId = request.authenticatedUser?.id;
  if (!userId) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db) return fail(response, 503, 'DATABASE_NOT_CONFIGURED');
  const id = request.params.id;
  if (typeof id !== 'string' || !uuid.test(id)) return fail(response, 400, 'INVALID_JOB_ID');
  const { error } = await db.rpc('confirm_web_practice_preview', { p_user_id: userId, p_job_id: id });
  if (error) return databaseError(response, error);
  return response.json({ confirmed: true });
});

learnerRoutes.get('/jobs/:id', requireAuth, async (request: AuthenticatedRequest, response) => {
  const userId = request.authenticatedUser?.id;
  if (!userId) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db) return fail(response, 503, 'DATABASE_NOT_CONFIGURED');
  const id = request.params.id;
  if (typeof id !== 'string' || !uuid.test(id)) return fail(response, 400, 'INVALID_JOB_ID');
  const { data, error } = await db.from('command_jobs')
    .select('id,user_id,lesson_id,step_id,action_id,status,created_at,timeout_at,started_at,completed_at,worker_error_code,command_results(exit_code,stdout,stderr,output_truncated,duration_ms,observed_state)')
    .eq('id', id).eq('user_id', userId).maybeSingle();
  if (error) return databaseError(response, error);
  if (!data) return fail(response, 404, 'JOB_NOT_FOUND');

  const result = Array.isArray(data.command_results) ? data.command_results[0] : data.command_results;
  return response.json({
    job: jobView(data),
    result: result ? {
      observedState: result.observed_state,
      exitCode: result.exit_code,
      stdout: result.stdout,
      stderr: result.stderr,
      outputTruncated: result.output_truncated,
      durationMs: result.duration_ms,
    } : null,
  });
});

learnerRoutes.get('/progress', requireAuth, async (request: AuthenticatedRequest, response) => {
  const userId = request.authenticatedUser?.id;
  if (!userId) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db) return fail(response, 503, 'DATABASE_NOT_CONFIGURED');

  const { data, error } = await db.from('lesson_progress')
    .select('lesson_id,status,current_step_id,completed_step_ids,xp_earned,started_at,completed_at,updated_at')
    .eq('user_id', userId).order('updated_at', { ascending: false });
  if (error) return databaseError(response, error);
  return response.json({
    lessons: data.map((row) => ({
      lessonId: row.lesson_id,
      status: row.status,
      currentStepId: row.current_step_id,
      completedStepIds: row.completed_step_ids,
      xpEarned: row.xp_earned,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      updatedAt: row.updated_at,
    })),
  });
});

learnerRoutes.post('/sessions/:id/end', requireAuth, async (request: AuthenticatedRequest, response) => {
  const userId = request.authenticatedUser?.id;
  if (!userId) return fail(response, 401, 'AUTHENTICATION_REQUIRED');
  if (!db) return fail(response, 503, 'DATABASE_NOT_CONFIGURED');
  const id = request.params.id;
  if (typeof id !== 'string' || !uuid.test(id)) return fail(response, 400, 'INVALID_SESSION_ID');
  const auto = process.env.LEARNER_VM_ENABLED === 'true';
  const { error } = await db.rpc(auto ? 'end_practice_session' : 'end_learning_session', { p_user: userId, p_session: id });
  if (error) return databaseError(response, error);
  return response.json({ accepted: true });
});
