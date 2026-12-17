import type { Session } from '@supabase/supabase-js';
import {
  type CommandJobStatus,
  type SshTestActionId,
  type SshTestConfigResponse,
  type SshTestJobResponse,
  type SshTestJobSubmissionResponse,
  type SshTestSessionEndResponse,
  type SshTestSessionStatusResponse,
} from '@server-assistant/shared';
import { useEffect, useState } from 'react';

const finished = new Set<CommandJobStatus>(['succeeded', 'failed', 'timed_out', 'cancelled']);

export function SshTestScreen({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const [config, setConfig] = useState<SshTestConfigResponse | null>(null);
  const [actionId, setActionId] = useState<SshTestActionId>('identity.check-user');
  const [job, setJob] = useState<SshTestJobResponse['job'] | null>(null);
  const [running, setRunning] = useState(false);
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void apiRequest<SshTestConfigResponse>('/api/ssh-test/config', session.access_token)
      .then((value) => {
        if (!cancelled) setConfig(value);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(messageFrom(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [session.access_token]);

  async function execute() {
    setRunning(true);
    setError(null);
    setNotice(null);
    setJob(null);
    try {
      let submission = await apiRequest<SshTestJobSubmissionResponse>('/api/ssh-test/jobs', session.access_token, {
        method: 'POST',
        body: JSON.stringify({ actionId }),
      });
      if (submission.state === 'provisioning') {
        setNotice('空きVMがないため、Ubuntu VMを自動作成しています。画面を閉じずにお待ちください。');
        const provisioningDeadline = Date.now() + 15 * 60_000;
        let ready = false;
        while (Date.now() < provisioningDeadline) {
          await delay(2000);
          const status = await apiRequest<SshTestSessionStatusResponse>(
            '/api/ssh-test/session/status',
            session.access_token,
          );
          if (status.state === 'failed') {
            throw new Error(`VMの自動作成に失敗しました${status.errorCode ? `: ${status.errorCode}` : ''}`);
          }
          if (status.state === 'ready') {
            setNotice(`${status.targetLabel}の準備が完了しました。コマンドを実行します。`);
            ready = true;
            break;
          }
        }
        if (!ready) throw new Error('15分以内にVMの準備完了を確認できませんでした。成功扱いにはしていません。');
        submission = await apiRequest<SshTestJobSubmissionResponse>('/api/ssh-test/jobs', session.access_token, {
          method: 'POST',
          body: JSON.stringify({ actionId }),
        });
      }
      if (submission.state !== 'job') throw new Error('VMの準備がまだ完了していません。');

      let response: SshTestJobResponse = { job: submission.job };
      setJob(response.job);

      const waitMilliseconds = actionId === 'nginx.install-and-start' ? 310_000 : 45_000;
      const deadline = Date.now() + waitMilliseconds;
      while (!finished.has(response.job.status) && Date.now() < deadline) {
        await delay(1000);
        response = await apiRequest<SshTestJobResponse>(`/api/ssh-test/jobs/${response.job.id}`, session.access_token);
        setJob(response.job);
      }
      if (!finished.has(response.job.status)) {
        setError(`${Math.round(waitMilliseconds / 1000)}秒以内に完了を確認できませんでした。成功扱いにはしていません。`);
      }
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setRunning(false);
    }
  }

  async function endSession() {
    if (!window.confirm('現在の学習セッションを終了し、割り当て中のVMを解放しますか？')) return;
    setEnding(true);
    setError(null);
    setNotice(null);
    try {
      const response = await apiRequest<SshTestSessionEndResponse>(
        '/api/ssh-test/session/end',
        session.access_token,
        { method: 'POST' },
      );
      setJob(null);
      setNotice(response.released
        ? '学習セッションを終了し、VMを解放しました。'
        : '解放対象の学習セッションはありません。');
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setEnding(false);
    }
  }

  const selected = config?.actions.find((action) => action.id === actionId);
  return (
    <main className="page">
      <div className="shell">
        <header className="header">
          <div>
            <p className="eyebrow">Independent development tool</p>
            <h1>SSH実連携テスト</h1>
            <p className="muted">stdout / stderrはワーカーが保存した実行結果だけを表示します。モック出力はありません。</p>
          </div>
          <div className="header-actions">
            <button
              className="danger"
              disabled={running || ending}
              onClick={() => void endSession()}
            >
              {ending ? 'VM解放中...' : 'セッション終了・VM解放'}
            </button>
            <button className="secondary" disabled={running || ending} onClick={onSignOut}>
              ログアウト
            </button>
          </div>
        </header>

        <section className="card">
          <div className="facts">
            <div><span>接続先</span><strong>{config?.targetLabel ?? '設定を確認中...'}</strong></div>
            <div><span>認証ユーザー</span><strong>{session.user.email ?? session.user.id}</strong></div>
          </div>
          {notice && <p className="notice-line">{notice}</p>}
          {error && <p className="card-error">{error}</p>}
          <fieldset disabled={!config || running || ending}>
            <legend>許可されたコマンド</legend>
            <div className="actions">
              {config?.actions.map((action) => (
                <label className={actionId === action.id ? 'action selected' : 'action'} key={action.id}>
                  <input type="radio" name="action" checked={actionId === action.id} onChange={() => setActionId(action.id)} />
                  <code>$ {action.command}</code><small>{action.label}</small>
                </label>
              ))}
            </div>
          </fieldset>
          <button className="primary" disabled={!config || running || ending} onClick={() => void execute()}>
            {running ? '実行結果を待っています...' : `${selected?.command ?? 'コマンド'} を実行`}
          </button>
        </section>

        {job && (
          <section className="terminal">
            <div className="terminal-head"><span>job: {job?.id ?? '作成失敗'}</span>{job && <Status status={job.status} />}</div>
            {job?.workerErrorCode && <p className="warning-line">worker error: {job.workerErrorCode}</p>}
            <Output title="stdout" value={job?.result?.stdout} />
            <Output title="stderr" value={job?.result?.stderr} errorTone />
            {job?.result && <p className="meta">exit={job.result.exitCode ?? 'null'} · {job.result.durationMs}ms{job.result.outputTruncated ? ' · output truncated' : ''}</p>}
          </section>
        )}
      </div>
    </main>
  );
}

function Status({ status }: { status: CommandJobStatus }) {
  const labels: Record<CommandJobStatus, string> = {
    queued: '待機中', running: '実行中', succeeded: '成功', failed: '失敗', timed_out: 'タイムアウト', cancelled: 'キャンセル',
  };
  return <b className={`status ${status}`}>{labels[status]}</b>;
}

function Output({ title, value, errorTone = false }: { title: string; value?: string; errorTone?: boolean }) {
  return <div className="output"><span>{title}</span><pre className={errorTone ? 'stderr' : ''}>{value === undefined ? '（実行結果はまだありません）' : value || '（出力なし）'}</pre></div>;
}

async function apiRequest<T>(path: string, token: string, init: RequestInit = {}) {
  const response = await fetch(path, {
    ...init,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...init.headers },
  });
  const body = (await response.json().catch(() => null)) as ({ error?: string } & T) | null;
  if (!response.ok) throw new Error(body?.error || `API request failed (${response.status})`);
  return body as T;
}

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : '処理を完了できませんでした。';
}

function delay(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
