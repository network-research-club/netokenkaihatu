import type {
  AuthenticatedUserResponse,
  HealthResponse,
  ProvisionerClaimResponse,
  ProvisionerCompletionRequest,
  ProvisionerFailureRequest,
  SshTestConfigResponse,
  WorkerClaimResponse,
  WorkerCompletionRequest,
} from '@server-assistant/shared';
import cors from 'cors';
import { timingSafeEqual } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ApiError } from './api-error.js';
import {
  type AuthenticatedRequest,
  requireAuth,
} from './middleware/require-auth.js';
import {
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
import { assertSshTestUserAllowed } from './ssh-test-access.js';
import {
  claimNextVmProvisionRequest,
  completeVmStartRequest,
  completeVmStopRequest,
  finishPracticeReset,
  completeVmProvisionRequest,
  failVmProvisionRequest,
  getSshTestSessionStatus,
} from './vm-provisioning.js';

import { workerRoutes } from './worker.js';
import { learnerRoutes } from './learner/routes.js';

export const app = express();

const webOrigins = (process.env.WEB_ORIGIN ?? 'http://localhost:5173,http://localhost:5174')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable('x-powered-by');
app.use(cors({ origin: webOrigins, credentials: true }));
// Authenticate worker-specific payloads before the ordinary 16 KiB JSON parser.
app.use('/api/worker', (request, response, next) => {
  if (!request.header('x-worker-token') && request.header('authorization')) {
    return workerRoutes(request, response, next);
  }
  next();
});
app.use('/api/worker/jobs/:jobId/complete', requireWorker, express.json({ limit: '256kb' }));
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

app.get('/api/ssh-test/session/status', requireAuth, async (request: AuthenticatedRequest, response) => {
  const user = request.authenticatedUser;
  if (!user) throw new ApiError(401, 'Authentication required');
  response.json(await getSshTestSessionStatus(user.id));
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

app.post('/api/provisioner/requests/claim', requireProvisioner, async (request, response) => {
  const result: ProvisionerClaimResponse = { request: await claimNextVmProvisionRequest(request.body?.supportsPracticeReset === true) };
  response.json(result);
});

app.post('/api/provisioner/practice-resets/:id/finish', requireProvisioner, async (request, response) => {
  const id = singleParam(request.params.id);
  if (!id || !isUuid(id)) throw new ApiError(400, 'Invalid practice reset ID');
  const errorCode = request.body?.errorCode;
  if (errorCode !== null && (typeof errorCode !== 'string' || !/^[A-Z0-9_]{1,80}$/.test(errorCode))) {
    throw new ApiError(400, 'Invalid errorCode');
  }
  await finishPracticeReset(id, errorCode);
  response.status(204).end();
});

app.post('/api/provisioner/requests/:requestId/complete', requireProvisioner, async (request, response) => {
  const requestId = singleParam(request.params.requestId);
  if (!requestId || !isUuid(requestId)) throw new ApiError(400, 'Invalid provisioning request ID');
  await completeVmProvisionRequest(requestId, parseProvisionerCompletion(request.body));
  response.status(204).end();
});

app.post('/api/provisioner/requests/:requestId/fail', requireProvisioner, async (request, response) => {
  const requestId = singleParam(request.params.requestId);
  if (!requestId || !isUuid(requestId)) throw new ApiError(400, 'Invalid provisioning request ID');
  await failVmProvisionRequest(requestId, parseProvisionerFailure(request.body));
  response.status(204).end();
});

app.post('/api/provisioner/requests/:requestId/start-complete', requireProvisioner, async (request, response) => {
  const requestId = singleParam(request.params.requestId);
  if (!requestId || !isUuid(requestId)) throw new ApiError(400, 'Invalid provisioning request ID');
  await completeVmStartRequest(requestId);
  response.status(204).end();
});

app.post('/api/provisioner/requests/:requestId/stop-complete', requireProvisioner, async (request, response) => {
  const requestId = singleParam(request.params.requestId);
  if (!requestId || !isUuid(requestId)) throw new ApiError(400, 'Invalid provisioning request ID');
  await completeVmStopRequest(requestId);
  response.status(204).end();
});

// Keep the legacy lab worker routes after the SSH test worker routes because
// both expose /api/worker/jobs/claim with different authentication contracts.
app.use('/api/worker', workerRoutes);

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
  // The legacy worker authenticates with Authorization; keep both contracts reachable.
  if (!request.header('x-worker-token') && request.header('authorization')) return next('route');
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

function requireProvisioner(request: Request, response: Response, next: NextFunction) {
  const expectedToken = process.env.VM_PROVISIONER_TOKEN?.trim();
  if (!expectedToken) {
    response.status(503).json({ error: 'VM provisioner authentication is not configured' });
    return;
  }
  if (!tokensMatch(expectedToken, request.header('x-provisioner-token') ?? '')) {
    response.status(401).json({ error: 'VM provisioner authentication failed' });
    return;
  }
  next();
}

function tokensMatch(expectedToken: string, suppliedToken: string) {
  const expected = Buffer.from(expectedToken);
  const supplied = Buffer.from(suppliedToken);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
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

  const { nginx, files } = (input.observedState as WorkerCompletionRequest['observedState']) ?? {};
  const observationValues = [true, false, null];
  if (input.observedState !== undefined && (!nginx
    || !observationValues.includes(nginx.active) || !observationValues.includes(nginx.enabled))) {
    throw new ApiError(400, 'Invalid observed state');
  }
  if (files !== undefined && (!files || ![
    files.nginxConfig, files.draftPage, files.publishedPage,
  ].every(value => observationValues.includes(value)))) {
    throw new ApiError(400, 'Invalid practice file state');
  }

  return {
    status: input.status as WorkerCompletionRequest['status'],
    exitCode: input.exitCode as number | null,
    stdout: input.stdout,
    stderr: input.stderr,
    outputTruncated: input.outputTruncated,
    durationMs: input.durationMs as number,
    ...(typeof input.errorCode === 'string' ? { errorCode: input.errorCode } : {}),
    ...(nginx ? { observedState: {
      nginx: { active: nginx.active, enabled: nginx.enabled },
      ...(files && { files: {
        nginxConfig: files.nginxConfig, draftPage: files.draftPage, publishedPage: files.publishedPage,
      } }),
    } } : {}),
  };
}

function parseProvisionerCompletion(value: unknown): ProvisionerCompletionRequest {
  if (!value || typeof value !== 'object') throw new ApiError(400, 'Invalid provisioning completion payload');
  const input = value as Record<string, unknown>;
  const integer = (field: string, minimum: number, maximum: number) => {
    const result = Number(input[field]);
    if (!Number.isInteger(result) || result < minimum || result > maximum) {
      throw new ApiError(400, `Invalid ${field}`);
    }
    return result;
  };
  const text = (field: string, maximum: number) => {
    const result = typeof input[field] === 'string' ? input[field].trim() : '';
    if (!result || result.length > maximum) throw new ApiError(400, `Invalid ${field}`);
    return result;
  };

  const vmName = text('vmName', 80);
  const guestIp = text('guestIp', 45);
  const hostFingerprint = text('hostFingerprint', 120);
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(vmName)) throw new ApiError(400, 'Invalid vmName');
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(guestIp)) throw new ApiError(400, 'Invalid guestIp');
  if (!/^SHA256:[A-Za-z0-9+/=]+$/.test(hostFingerprint)) throw new ApiError(400, 'Invalid hostFingerprint');

  return {
    proxmoxVmid: integer('proxmoxVmid', 100, 999_999_999),
    vmName,
    guestIp,
    sshHost: text('sshHost', 255),
    sshPort: integer('sshPort', 1, 65_535),
    sshUsername: text('sshUsername', 64),
    credentialRef: text('credentialRef', 200),
    hostFingerprint,
    templateVersion: text('templateVersion', 50),
  };
}

function parseProvisionerFailure(value: unknown): ProvisionerFailureRequest {
  if (!value || typeof value !== 'object') throw new ApiError(400, 'Invalid provisioning failure payload');
  const input = value as Record<string, unknown>;
  const errorCode = typeof input.errorCode === 'string' ? input.errorCode.trim() : '';
  if (!/^[A-Z0-9_]{1,80}$/.test(errorCode)) throw new ApiError(400, 'Invalid errorCode');
  const result: ProvisionerFailureRequest = { errorCode };
  if (input.proxmoxVmid !== undefined) {
    const vmid = Number(input.proxmoxVmid);
    if (!Number.isInteger(vmid) || vmid < 100 || vmid > 999_999_999) throw new ApiError(400, 'Invalid proxmoxVmid');
    result.proxmoxVmid = vmid;
  }
  if (input.vmName !== undefined) {
    if (typeof input.vmName !== 'string' || !/^[a-z0-9][a-z0-9-]{0,79}$/i.test(input.vmName)) {
      throw new ApiError(400, 'Invalid vmName');
    }
    result.vmName = input.vmName;
  }
  if (input.guestIp !== undefined) {
    if (typeof input.guestIp !== 'string' || !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(input.guestIp)) {
      throw new ApiError(400, 'Invalid guestIp');
    }
    result.guestIp = input.guestIp;
  }
  return result;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function singleParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default app;
