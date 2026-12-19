import {
  PRACTICE_ACTION_IDS,
  PRACTICE_PAGE_MAX_BYTES,
  type SshWorkerActionId,
  type WorkerClaimResponse,
  type WorkerCompletionRequest,
} from '@server-assistant/shared';
import dotenv from 'dotenv';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Client, type ConnectConfig } from 'ssh2';

const rootEnvPath = fileURLToPath(new URL('../../../.env', import.meta.url));
dotenv.config({ path: rootEnvPath, quiet: true });

const apiBaseUrl = requiredEnv('SSH_WORKER_API_BASE_URL').replace(/\/$/, '');
const workerToken = requiredEnv('SSH_WORKER_TOKEN');
const privateKeyPath = requiredEnv('SSH_PRIVATE_KEY_PATH');
const credentialRef = requiredEnv('SSH_CREDENTIAL_REF');
const fallbackFingerprint = requiredEnv('SSH_KNOWN_HOST_FINGERPRINT');
const pollInterval = positiveNumber(process.env.SSH_WORKER_POLL_INTERVAL_MS, 2000);
const connectTimeout = positiveNumber(process.env.SSH_CONNECT_TIMEOUT_MS, 10_000);
const commandTimeout = Math.min(positiveNumber(process.env.SSH_COMMAND_TIMEOUT_MS, 20_000), 30_000);
const installCommandTimeout = Math.min(positiveNumber(process.env.SSH_INSTALL_TIMEOUT_MS, 300_000), 300_000);
const maxOutputBytes = 65_536;

const lessonHelper = 'sudo -n /usr/local/sbin/server-assistant-nginx-lesson';
const draftPath = '"$HOME/.server-assistant-index.html"';
const publish = lessonHelper + ' publish < ' + draftPath;
const saveDraft = 'umask 077; temp=$(mktemp "$HOME/.server-assistant-page.XXXXXX") && '
  + "trap 'rm -f -- \"$temp\"' EXIT && cat > \"$temp\" && mv -fT -- \"$temp\" " + draftPath;
const requirePublishedPage = "grep -qFx '<!-- server-assistant-lesson -->' /var/www/html/index.html";
const curl = "curl --noproxy '*' --fail --silent --show-error --max-time 5";
const observePractice = [
  'printf "%s\\n" "$(systemctl is-active nginx 2>/dev/null)"',
  'printf "%s\\n" "$(systemctl is-enabled nginx 2>/dev/null)"',
  'if test -f /etc/nginx/nginx.conf; then echo present; else echo absent; fi',
  'if test -f ' + draftPath + '; then echo present; else echo absent; fi',
  'if test -f /var/www/html/index.html; then ' + requirePublishedPage
    + '; case $? in 0) echo present;; 1) echo absent;; *) echo unknown;; esac; else echo absent; fi',
].join('\n');

function filePresence(value: string | undefined): boolean | null {
  if (value === 'present') return true;
  if (value === 'absent') return false;
  return null;
}

const commandByAction: Partial<Record<SshWorkerActionId, string>> = {
  'nginx.lesson-prepare': 'sudo -n /usr/local/sbin/server-assistant-nginx-lesson prepare',
  'apt.update': lessonHelper + ' apt-update',
  'nginx.install': lessonHelper + ' install',
  'nginx.version': 'nginx -v',
  'nginx.check-enabled': 'systemctl is-enabled nginx',
  'page.publish': publish,
  'page.read': requirePublishedPage + ' && ' + curl + ' http://127.0.0.1/',
  'page.headers': requirePublishedPage + ' && ' + curl + ' -I http://127.0.0.1/',
  'page.preview': requirePublishedPage + ' && ' + curl + ' http://127.0.0.1/',
  'network.address': 'ip a',
  'nginx.start': 'sudo -n /usr/local/sbin/server-assistant-nginx-lesson start',
  'nginx.enable': 'sudo -n /usr/local/sbin/server-assistant-nginx-lesson enable',
  'nginx.enable-now': 'sudo -n /usr/local/sbin/server-assistant-nginx-lesson enable-now',
  'identity.check-user': 'whoami',
  'identity.check-hostname': 'hostname',
  'filesystem.print-working-directory': 'pwd',
  'nginx.install-and-start': 'sudo -n /usr/local/sbin/server-assistant-nginx-install',
  'nginx.verify-running':
    "systemctl is-enabled nginx && systemctl is-active nginx && nginx -v && curl --fail --silent --show-error --max-time 5 http://127.0.0.1/ >/dev/null && printf 'HTTP check: ok\\n'",
};

const privateKey = await readFile(privateKeyPath);

function pageHtml(input: string) {
  if (!input.trim() || Buffer.byteLength(input, 'utf8') > PRACTICE_PAGE_MAX_BYTES || input.includes('\0')) {
    throw new Error('Invalid lesson page text');
  }
  const escaped = input.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]!);
  return '<!doctype html>\n<!-- server-assistant-lesson -->\n'
    + '<html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>はじめてのWebページ</title><main><h1>はじめてのWebページ</h1><pre>'
    + escaped + '</pre></main></html>\n';
}

function commandForJob(action: SshWorkerActionId, input: string | undefined): { command?: string; stdin?: string } {
  if (action === 'page.save') return { command: saveDraft, stdin: pageHtml(input ?? '') };
  if (action === 'course.prepare') {
    const setup: { question?: number; draft?: string } = JSON.parse(input ?? '{}');
    const question = setup.question;
    if (typeof question !== 'number' || !Number.isInteger(question) || question < 1 || question > 11) {
      throw new Error('Invalid course checkpoint');
    }
    const steps = [lessonHelper + ' reset', 'rm -f -- ' + draftPath];
    if (question >= 3) steps.push(lessonHelper + ' prepare');
    if (question >= 5) steps.push(lessonHelper + ' enable-now');
    const hasDraft = question >= 7 && Boolean(setup.draft);
    if (hasDraft) steps.push('(' + saveDraft + ')');
    if (hasDraft && question >= 8) steps.push(publish);
    return { command: steps.join(' && '), ...(hasDraft ? { stdin: pageHtml(setup.draft!) } : {}) };
  }
  return { command: commandByAction[action] };
}

console.log('server-assistant SSH worker is ready');
void pollForever();

async function pollForever() {
  for (;;) {
    try {
      const claimed = await apiRequest<WorkerClaimResponse>('/api/worker/jobs/claim', { method: 'POST' });
      if (claimed.job) {
        console.log(`claimed SSH job ${claimed.job.id}`);
        const completion = await executeJob(claimed.job);
        await apiRequest(`/api/worker/jobs/${claimed.job.id}/complete`, {
          method: 'POST',
          body: JSON.stringify(completion),
        });
        console.log(`completed SSH job ${claimed.job.id} with ${completion.status}`);
        continue;
      }
    } catch (error) {
      console.error('worker poll failed', error instanceof Error ? error.message : error);
    }
    await delay(pollInterval);
  }
}

async function executeJob(job: NonNullable<WorkerClaimResponse['job']>): Promise<WorkerCompletionRequest> {
  const startedAt = Date.now();
  if (job.target.credentialRef !== credentialRef) {
    return failedCompletion(startedAt, 'CREDENTIAL_REF_MISMATCH');
  }

  const expectedFingerprint = job.target.hostFingerprint ?? fallbackFingerprint;
  const sshConfig: ConnectConfig = {
    host: job.target.host, port: job.target.port, username: job.target.username,
    privateKey, readyTimeout: connectTimeout,
    hostVerifier: (key: Buffer) => fingerprint(key) === expectedFingerprint.replace(/=+$/, ''),
  };
  let execution;
  try { execution = commandForJob(job.actionId, job.practiceInput); } catch {
    return failedCompletion(startedAt, 'INVALID_PRACTICE_INPUT');
  }
  if (!execution.command) return failedCompletion(startedAt, 'ACTION_NOT_ALLOWED');
  try {
    const result = await runSshCommand(
      sshConfig,
      execution.command,
      ['nginx.install-and-start', 'nginx.lesson-prepare', 'course.prepare', 'apt.update', 'nginx.install'].includes(job.actionId)
        ? installCommandTimeout : commandTimeout,
      execution.stdin,
    );

    let observedState: WorkerCompletionRequest['observedState'];
    if (PRACTICE_ACTION_IDS.some(action => action === job.actionId) && !result.timedOut) {
      // Observe separately from stdout/stderr, so command output is never used as a fabricated status.
      observedState = { nginx: { active: null, enabled: null } };
      try {
        const observed = await runSshCommand(sshConfig, observePractice, commandTimeout);
        if (!observed.timedOut && !observed.outputTruncated) {
          const [active, enabled, nginxConfig, draftPage, publishedPage] = observed.stdout.split(/\r?\n/);
          observedState.nginx = {
            active: active === 'active' ? true : ['inactive', 'failed'].includes(active ?? '') ? false : null,
            enabled: enabled === 'enabled' ? true : enabled === 'disabled' ? false : null,
          };
          observedState.files = {
            nginxConfig: filePresence(nginxConfig),
            draftPage: filePresence(draftPage),
            publishedPage: filePresence(publishedPage),
          };
        }
      } catch { /* Preserve the command outcome; an unavailable observation remains unknown. */ }
    }

    return {
      status: result.timedOut ? 'timed_out' : result.exitCode === 0 ? 'succeeded' : 'failed',
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      outputTruncated: result.outputTruncated,
      durationMs: Math.min(Date.now() - startedAt, 300_000),
      ...(result.timedOut ? { errorCode: 'COMMAND_TIMEOUT' } : {}),
      ...(observedState ? { observedState } : {}),
    };
  } catch (error) {
    console.error(`SSH job ${job.id} failed`, error instanceof Error ? error.message : error);
    return failedCompletion(startedAt, classifyError(error));
  }
}

function runSshCommand(config: ConnectConfig, command: string, timeoutMs: number, stdin?: string) {
  return new Promise<{
    exitCode: number | null;
    stdout: string;
    stderr: string;
    outputTruncated: boolean;
    timedOut: boolean;
  }>((resolve, reject) => {
    const client = new Client();
    let settled = false;

    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      client.end();
      reject(error);
    };

    client
      .once('ready', () => {
        client.exec(command, (error, stream) => {
          if (error) {
            fail(error);
            return;
          }

          const stdout = limitedOutput();
          const stderr = limitedOutput();
          let timedOut = false;
          const timer = setTimeout(() => {
            timedOut = true;
            stream.close();
          }, timeoutMs);

          stream.on('data', (chunk: Buffer | string) => stdout.add(chunk));
          stream.stderr.on('data', (chunk: Buffer | string) => stderr.add(chunk));
          stream.once('close', (code: number | null) => {
            clearTimeout(timer);
            if (settled) return;
            settled = true;
            client.end();
            resolve({
              exitCode: code,
              stdout: stdout.text(),
              stderr: stderr.text(),
              outputTruncated: stdout.truncated() || stderr.truncated(),
              timedOut,
            });
          });
          stream.once('error', fail);
          stream.end(stdin);
        });
      })
      .once('error', fail)
      .connect(config);
  });
}

function limitedOutput() {
  const chunks: Buffer[] = [];
  let size = 0;
  let wasTruncated = false;

  return {
    add(value: Buffer | string) {
      const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
      const remaining = maxOutputBytes - size;
      if (remaining <= 0) {
        wasTruncated = true;
        return;
      }
      if (chunk.length > remaining) wasTruncated = true;
      const accepted = chunk.subarray(0, remaining);
      chunks.push(accepted);
      size += accepted.length;
    },
    text: () => Buffer.concat(chunks, size).toString('utf8'),
    truncated: () => wasTruncated,
  };
}

function fingerprint(key: Buffer | string) {
  return `SHA256:${createHash('sha256').update(key).digest('base64').replace(/=+$/, '')}`;
}

function failedCompletion(startedAt: number, errorCode: string): WorkerCompletionRequest {
  return {
    status: 'failed',
    exitCode: null,
    stdout: '',
    stderr: '',
    outputTruncated: false,
    durationMs: Math.min(Date.now() - startedAt, 300_000),
    errorCode,
  };
}

function classifyError(error: unknown) {
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  if (message.includes('host verification failed') || message.includes('verification failed')) return 'HOST_KEY_MISMATCH';
  if (message.includes('authentication')) return 'SSH_AUTH_FAILED';
  if (message.includes('timed out') || message.includes('timeout')) return 'SSH_CONNECT_TIMEOUT';
  if (message.includes('refused')) return 'SSH_CONNECTION_REFUSED';
  return 'SSH_EXECUTION_FAILED';
}

async function apiRequest<T = void>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-worker-token': workerToken,
      ...init.headers,
    },
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`API ${response.status}: ${body.slice(0, 300)}`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function positiveNumber(value: string | undefined, fallback: number) {
  const parsed = Number(value ?? fallback);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function delay(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
