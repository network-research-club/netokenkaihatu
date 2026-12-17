import { createHash, timingSafeEqual } from 'node:crypto';
import { json, Router, type Response } from 'express';
import type { WorkerJobResult, VmCheckResult } from '@server-assistant/shared';
import { db } from './lib/admin.js';

const token = process.env.WORKER_TOKEN?.trim();
const worker = process.env.WORKER_ID?.trim() || 'mvp';
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
const digest = (value: string) => createHash('sha256').update(value).digest();
const state = (value: unknown) => value === null || typeof value === 'boolean';
const text = (value: unknown): value is string =>
  typeof value === 'string' && !value.includes('\0') && Buffer.from(value).toString() === value;

function validResult(r: WorkerJobResult) {
  const nginx = r?.observedState?.nginx;
  return uuid(r?.claimId) && ['succeeded', 'failed', 'timed_out', 'cancelled'].includes(r.status)
    && (r.exitCode === null || (Number.isInteger(r.exitCode) && r.exitCode >= 0 && r.exitCode <= 255))
    && (r.status !== 'succeeded' || r.exitCode === 0)
    && text(r.stdout) && text(r.stderr) && typeof r.outputTruncated === 'boolean'
    && Number.isInteger(r.durationMs) && r.durationMs >= 0 && r.durationMs <= 300000
    && (r.workerErrorCode === null || (text(r.workerErrorCode) && r.workerErrorCode.length <= 80))
    && state(nginx?.active) && state(nginx?.enabled);
}

function truncate(value: string) {
  const bytes = Buffer.from(value);
  if (bytes.length <= 65536) return value;
  let end = 65536;
  while ((bytes[end]! & 0xc0) === 0x80) end--;
  return bytes.toString('utf8', 0, end);
}

async function invoke(response: Response, name: string, args: Record<string, unknown>, claim = false) {
  if (!db) return response.sendStatus(503);
  const { data, error } = await db.rpc(name, args);
  if (error) {
    if (error.code === 'P0001') return response.status(409).json({ error: error.message });
    return response.status(500).json({ error: 'DATABASE_ERROR' });
  }
  if (!claim) return response.json({ accepted: true });
  return data === null ? response.status(204).end() : response.json(data);
}

export const workerRoutes = Router();
workerRoutes.use((req, res, next) => {
  if (!token) return res.sendStatus(503);
  if (!timingSafeEqual(digest(req.header('authorization') ?? ''), digest('Bearer ' + token))) {
    return res.sendStatus(401);
  }
  next();
});

workerRoutes.post('/jobs/claim', json({ limit: '16kb' }), (req, res) => {
  if (!uuid(req.body?.claimId)) return res.sendStatus(400);
  return invoke(res, 'claim_lab_job', { p_worker: worker, p_claim: req.body.claimId }, true);
});

workerRoutes.post('/jobs/:id/result', json({ limit: '1mb' }), (req, res) => {
  const raw: WorkerJobResult = req.body;
  if (!uuid(req.params.id) || !validResult(raw)) return res.sendStatus(400);
  const { active, enabled } = raw.observedState.nginx;
  const result: WorkerJobResult = {
    claimId: raw.claimId, status: raw.status, exitCode: raw.exitCode,
    stdout: raw.stdout, stderr: raw.stderr, durationMs: raw.durationMs,
    outputTruncated: raw.outputTruncated, workerErrorCode: raw.workerErrorCode,
    observedState: { nginx: { active, enabled } },
  };
  const fingerprint = digest(JSON.stringify(result)).toString('hex');
  result.stdout = truncate(raw.stdout);
  result.stderr = truncate(raw.stderr);
  result.outputTruncated ||= result.stdout !== raw.stdout || result.stderr !== raw.stderr;
  return invoke(res, 'record_lab_result', {
    p_worker: worker, p_job: req.params.id, p_result: result, p_digest: fingerprint,
  });
});

for (const kind of ['prepare', 'reset']) {
  const prefix = kind === 'prepare' ? '/preparations' : '/resets';
  workerRoutes.post(prefix + '/claim', json({ limit: '16kb' }), (req, res) => {
    if (!uuid(req.body?.claimId)) return res.sendStatus(400);
    return invoke(res, 'lab_lifecycle', { p_kind: kind, p_claim: req.body.claimId }, true);
  });
  workerRoutes.post(prefix + '/:id/result', json({ limit: '16kb' }), (req, res) => {
    const r: VmCheckResult = req.body;
    if (!uuid(req.params.id) || !uuid(r?.allocationId) || !uuid(r.vmInstanceId)
      || !['succeeded', 'failed'].includes(r.status)
      || typeof r.checks?.sshReachable !== 'boolean' || typeof r.checks.nginxInstalled !== 'boolean'
      || typeof r.checks.nginxActive !== 'boolean' || typeof r.checks.nginxEnabled !== 'boolean') {
      return res.sendStatus(400);
    }
    return invoke(res, 'lab_lifecycle', { p_kind: kind, p_claim: req.params.id, p_result: r });
  });
}
