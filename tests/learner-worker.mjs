/* global URL, Buffer, process, fetch, console */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';

const me = 'b1ac0b06-56a6-414c-a8b3-caaa6ee3a5b2';
const id = '20f1a7a0-bc28-42fa-8e9e-01b37d20cffe';
const jobId = 'b1de2fcd-ecdc-4330-9db1-b38471dabd25';
const requestId = 'a80c9c15-c5e8-4b2f-bc27-a8293999c9cd';
const lesson = 'intro-web-server';
const row = { id, user_id: me, lesson_id: lesson, status: 'starting',
  started_at: '2026-12-17T00:00:00Z', last_activity_at: '2026-12-17T00:00:00Z' };
const job = { id: jobId, user_id: me, lesson_id: lesson, step_id: 'start-nginx',
  action_id: 'nginx.start', created_at: row.started_at, timeout_at: '2999-01-01T00:00:00Z', status: 'queued' };
const mapObservation = { nginx: { active: true, enabled: false },
  files: { nginxConfig: true, draftPage: null, publishedPage: false } };
let noCapacity = false;
let submissions = 0;
let fail = null;
const mock = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const json = (value, code = 200) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(value));
  };
  try {
    if (url.pathname === '/auth/v1/user') {
      assert.equal(req.headers.authorization, 'Bearer learner-token');
      return json({ id: me, aud: 'authenticated' });
    }
    assert.equal(req.headers.apikey, 'test-secret');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {};
    switch (url.pathname) {
      case '/rest/v1/rpc/end_learning_session':
        assert.deepEqual(body, { p_user: me, p_session: id });
        return json(null);
      case '/rest/v1/rpc/claim_lab_job':
        assert.deepEqual(body, { p_worker: 'mvp', p_claim: requestId });
        return json(null);
      case '/rest/v1/rpc/record_lab_result':
        assert.equal(body.p_job, jobId);
        assert.equal(body.p_result.stdout, 'あ'.repeat(21845));
        assert.equal(body.p_result.outputTruncated, true);
        assert.equal(body.p_result.observedState.nginx.enabled, null);
        return json(null);
      case '/rest/v1/rpc/complete_practice_command_job':
        assert.equal(body.p_job_id, jobId);
        assert.deepEqual(body.p_observed_state, mapObservation);
        return json(null);
      case '/rest/v1/rpc/begin_web_practice_reset':
        assert.deepEqual(body, { p_user_id: me, p_session_id: id });
        return json({ id: requestId, status: 'queued' });
      case '/rest/v1/web_practice_resets':
        assert.equal(url.searchParams.get('user_id'), 'eq.' + me);
        return json(url.searchParams.get('id') === 'eq.' + requestId ? [{ id: requestId, status: 'succeeded' }] : []);
      case '/rest/v1/rpc/start_learning_session':
        assert.deepEqual(body, { p_user_id: me, p_lesson_id: lesson });
        return noCapacity ? json({ code: 'P0001', message: 'NO_VM_AVAILABLE' }, 400) : json(row);
      case '/rest/v1/learning_sessions':
        assert.equal(url.searchParams.get('user_id'), 'eq.' + me);
        return json(url.searchParams.get('id') === 'eq.' + id ? [row] : []);
      case '/rest/v1/rpc/enqueue_lesson_command':
        submissions++;
        assert.deepEqual(body, { p_user_id: me, p_session_id: id, p_expected_lesson_id: lesson,
          p_step_id: 'start-nginx', p_action_id: 'nginx.start',
          p_submitted_input: 'sudo systemctl start nginx', p_request_id: requestId });
        return json(job);
      case '/rest/v1/command_jobs':
        if (url.searchParams.get('select') === 'lesson_id') {
          assert.equal(url.searchParams.get('id'), 'eq.' + jobId);
          return json({ lesson_id: lesson });
        }
        assert.equal(url.searchParams.get('user_id'), 'eq.' + me);
        if (url.searchParams.get('select') === 'command_results!inner(observed_state)') {
          assert.equal(url.searchParams.get('learning_session_id'), 'eq.' + id);
          assert.equal(url.searchParams.get('order'), 'completed_at.desc');
          assert.equal(url.searchParams.get('limit'), '1');
          return json([{ command_results: { observed_state: mapObservation } }]);
        }
        if (url.searchParams.get('id') !== 'eq.' + jobId) return json([]);
        return json([{ ...job, status: 'succeeded', command_results: {
          exit_code: 0, stdout: 'ok', stderr: '', output_truncated: false, duration_ms: 10,
        } }]);
      case '/rest/v1/lesson_progress':
        assert.equal(url.searchParams.get('user_id'), 'eq.' + me);
        return json([{ lesson_id: lesson, status: 'completed', xp_earned: 50 }]);
      default:
        throw new Error(url.pathname);
    }
  } catch (error) {
    fail = error;
    json({ message: 'test failure' }, 500);
  }
});
mock.listen(0, '127.0.0.1');
await once(mock, 'listening');
process.env.SUPABASE_URL = 'http://127.0.0.1:' + mock.address().port;
process.env.SUPABASE_SECRET_KEY = 'test-secret';
process.env.SUPABASE_PUBLISHABLE_KEY = 'test-publishable';
process.env.WORKER_TOKEN = 'test-worker';
process.env.WORKER_ID = 'mvp';
process.env.SSH_WORKER_TOKEN = 'test-ssh-worker';
const { app } = await import('../apps/api/dist/app.js');
const api = app.listen(0, '127.0.0.1');
await once(api, 'listening');
try {
  async function call(path, status, body, authenticated = true) {
    const response = await fetch('http://127.0.0.1:' + api.address().port + '/api' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json',
        ...(authenticated ? { authorization: 'Bearer learner-token' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await response.json();
    assert.equal(response.status, status, JSON.stringify(json));
    return json;
  }
  await call('/sessions/' + id, 401, undefined, false);
  await call('/sessions', 400, { lessonId: '../bad' });
  await call('/sessions', 200, { lessonId: lesson });
  noCapacity = true;
  assert.equal((await call('/sessions', 409, { lessonId: lesson })).error, 'NO_VM_AVAILABLE');
  await call('/sessions/' + id, 200);
  await call('/sessions/' + jobId, 404);
  assert.deepEqual((await call('/sessions/' + id + '?include=map', 200)).observedState, mapObservation);
  await call('/sessions/' + jobId + '?include=map', 404);
  const path = '/sessions/' + id + '/jobs';
  const body = { stepId: 'start-nginx', input: 'sudo systemctl start nginx', requestId };
  for (const input of ['sudo reboot', body.input + ' && whoami', body.input + '\nwhoami']) {
    await call(path, 400, { ...body, input });
  }
  assert.equal(submissions, 0);
  assert.equal((await call(path, 202, { ...body, actionId: 'client-selected', userId: 'other' })).job.id, jobId);
  assert.equal((await call('/jobs/' + jobId, 200)).result.exitCode, 0);
  await call('/jobs/' + id, 404);
  assert.equal((await call('/progress', 200)).lessons[0].xpEarned, 50);
  await call('/sessions/' + id + '/end', 200, {});
  const post = async (path, body, status, token = 'test-worker') => {
    const response = await fetch('http://127.0.0.1:' + api.address().port + '/api/worker/' + path, {
      method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, status);
    if (status === 204) assert.equal(await response.text(), '');
  };
  await post('jobs/claim', { claimId: requestId }, 401, 'learner-token');
  await post('jobs/claim', {}, 400);
  await post('jobs/claim', { claimId: requestId }, 204);
  const report = { claimId: requestId, status: 'succeeded', exitCode: 0, durationMs: 20,
    stdout: 'あ'.repeat(23000), stderr: '', workerErrorCode: null, outputTruncated: false,
    observedState: { nginx: { active: true, enabled: null } } };
  await post('jobs/' + jobId + '/result', { ...report, exitCode: 2 }, 400);
  await post('jobs/' + jobId + '/result', report, 200);
  async function completePractice(observedState) {
    return fetch('http://127.0.0.1:' + api.address().port + '/api/worker/jobs/' + jobId + '/complete', {
      method: 'POST', headers: { 'x-worker-token': 'test-ssh-worker', 'content-type': 'application/json' },
      body: JSON.stringify({ ...report, stdout: '', observedState }),
    });
  }
  assert.equal((await completePractice(mapObservation)).status, 204);
  assert.equal((await completePractice({ ...mapObservation, files: { ...mapObservation.files, draftPage: 'yes' } })).status, 400);
  process.env.LEARNER_VM_ENABLED = 'true';
  await call('/practice/reset', 401, { sessionId: id, confirmed: true }, false);
  await call('/practice/reset', 400, { sessionId: id });
  assert.deepEqual(await call('/practice/reset', 202, { sessionId: id, confirmed: true, userId: 'other' }),
    { id: requestId, status: 'queued' });
  assert.equal((await call('/practice/reset/' + requestId, 200)).status, 'succeeded');
  await call('/practice/reset/' + jobId, 404);
  assert.equal(fail, null);
  console.log('Learner API HTTP smoke checks passed');
} finally {
  api.close();
  mock.close();
}
