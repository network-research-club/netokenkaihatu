import type {
  AuthenticatedUserResponse,
  HealthResponse,
  SshTestConfigResponse,
  WorkerClaimResponse,
  WorkerCompletionRequest,
} from '@server-assistant/shared';
import cors from 'cors';
import { timingSafeEqual } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  type AuthenticatedRequest,
  requireAuth,
} from './middleware/require-auth.js';
import {
  ApiError,
  assertSshTestUserAllowed,
  claimNextJob,
  completeJob,
  createSshTestJob,
  endSshTestSession,
  getEnabledSshTestActions,
  getSshTestJob,
  getSshTestTargetLabel,
  getSshTestTargetName,
  isSshTestActionId,
} from './ssh-test.js';

import { workerRoutes } from './worker.js';
import { learnerRoutes } from './learner/routes.js';

export const app = express();

const webOrigins = (process.env.WEB_ORIGIN ?? 'http://localhost:5173,http://localhost:5174')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable('x-powered-by');
app.use(cors({ origin: webOrigins, credentials: true }));
app.use('/api/worker', workerRoutes);
app.use(express.json({ limit: '16kb' }));

app.get('/api/health', (_request, response) => {
  const result: HealthResponse = {
    service: 'server-assistant-api',
    status: 'ok',
    version: '0.1.0',
    timestamp: new Date().toISOString(),
  };

  response.json(result);
});

app.get('/api/me', requireAuth, (request: AuthenticatedRequest, response) => {
  const user = request.authenticatedUser;

  if (!user) {
    response.status(401).json({ error: 'Authentication required' });
    return;
  }

  const result: AuthenticatedUserResponse = { user };
  response.json(result);
});

app.use('/api', learnerRoutes);

app.get('/api/ssh-test/config', requireAuth, (request: AuthenticatedRequest, response) => {
  const user = request.authenticatedUser;
  if (!user) throw new ApiError(401, 'Authentication required');
  assertSshTestUserAllowed(user.id);
  getSshTestTargetName();
  const result: SshTestConfigResponse = {
    targetLabel: getSshTestTargetLabel(),
    actions: getEnabledSshTestActions(),
  };
  response.json(result);
});

app.post('/api/ssh-test/jobs', requireAuth, async (request: AuthenticatedRequest, response) => {
  const user = request.authenticatedUser;
  if (!user) throw new ApiError(401, 'Authentication required');

  const actionId = (request.body as { actionId?: unknown } | undefined)?.actionId;
  if (!isSshTestActionId(actionId)) {
    throw new ApiError(400, 'Unsupported action');
  }

  const result = await createSshTestJob(user.id, actionId);
  response.status(202).json(result);
});

app.get('/api/ssh-test/jobs/:jobId', requireAuth, async (request: AuthenticatedRequest, response) => {
  const user = request.authenticatedUser;
  if (!user) throw new ApiError(401, 'Authentication required');

  const jobId = singleParam(request.params.jobId);
  if (!jobId || !isUuid(jobId)) throw new ApiError(400, 'Invalid job ID');
  response.json(await getSshTestJob(user.id, jobId));
});

app.post('/api/ssh-test/session/end', requireAuth, async (request: AuthenticatedRequest, response) => {
  const user = request.authenticatedUser;
  if (!user) throw new ApiError(401, 'Authentication required');
  response.json(await endSshTestSession(user.id));
});

app.post('/api/worker/jobs/claim', requireWorker, async (_request, response) => {
  const job = await claimNextJob();
  const result: WorkerClaimResponse = { job };
  response.json(result);
});

app.post('/api/worker/jobs/:jobId/complete', requireWorker, async (request, response) => {
  const jobId = singleParam(request.params.jobId);
  if (!jobId || !isUuid(jobId)) throw new ApiError(400, 'Invalid job ID');

  const completion = parseCompletion(request.body);
  await completeJob(jobId, completion);
  response.status(204).end();
});

app.use((_request, response) => {
  response.status(404).json({ error: 'Not found' });
});

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  void _next;
  if (error instanceof ApiError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  const status = (error as { status?: number })?.status;
  if (status === 400 || status === 413) {
    response.status(status).json({ error: status === 413 ? 'BODY_TOO_LARGE' : 'INVALID_JSON' });
    return;
  }
  console.error(error);
  response.status(500).json({ error: 'Internal server error' });
});

function requireWorker(request: Request, response: Response, next: NextFunction) {
  const expectedToken = process.env.SSH_WORKER_TOKEN?.trim();
  if (!expectedToken) {
    response.status(503).json({ error: 'Worker authentication is not configured' });
    return;
  }

  const suppliedToken = request.header('x-worker-token') ?? '';
  const expected = Buffer.from(expectedToken);
  const supplied = Buffer.from(suppliedToken);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    response.status(401).json({ error: 'Worker authentication failed' });
    return;
  }
  next();
}

function parseCompletion(value: unknown): WorkerCompletionRequest {
  if (!value || typeof value !== 'object') throw new ApiError(400, 'Invalid completion payload');
  const input = value as Record<string, unknown>;
  const validStatuses = new Set(['succeeded', 'failed', 'timed_out']);

  if (!validStatuses.has(String(input.status))) throw new ApiError(400, 'Invalid completion status');
  if (input.exitCode !== null && (!Number.isInteger(input.exitCode) || Number(input.exitCode) < 0 || Number(input.exitCode) > 255)) {
    throw new ApiError(400, 'Invalid exit code');
  }
  if (typeof input.stdout !== 'string' || Buffer.byteLength(input.stdout) > 65_536) {
    throw new ApiError(400, 'Invalid stdout');
  }
  if (typeof input.stderr !== 'string' || Buffer.byteLength(input.stderr) > 65_536) {
    throw new ApiError(400, 'Invalid stderr');
  }
  if (typeof input.outputTruncated !== 'boolean') throw new ApiError(400, 'Invalid truncation flag');
  if (!Number.isInteger(input.durationMs) || Number(input.durationMs) < 0 || Number(input.durationMs) > 300_000) {
    throw new ApiError(400, 'Invalid duration');
  }
  if (input.errorCode !== undefined && (typeof input.errorCode !== 'string' || input.errorCode.length > 80)) {
    throw new ApiError(400, 'Invalid error code');
  }

  return {
    status: input.status as WorkerCompletionRequest['status'],
    exitCode: input.exitCode as number | null,
    stdout: input.stdout,
    stderr: input.stderr,
    outputTruncated: input.outputTruncated,
    durationMs: input.durationMs as number,
    ...(typeof input.errorCode === 'string' ? { errorCode: input.errorCode } : {}),
  };
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function singleParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default app;
