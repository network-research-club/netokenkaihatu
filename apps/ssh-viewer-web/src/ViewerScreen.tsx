import {
  SSH_TEST_ACTIONS,
  type CommandJobStatus,
  type SshTestActionId,
} from '@server-assistant/shared';
import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './lib/supabase';

interface CommandResultRow {
  exit_code: number | null;
  stdout: string;
  stderr: string;
  output_truncated: boolean;
  duration_ms: number;
}

interface LatestJobRow {
  id: string;
  action_id: string;
  status: CommandJobStatus;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  worker_error_code: string | null;
  command_results: CommandResultRow[] | CommandResultRow | null;
}

const statusLabel: Record<CommandJobStatus, string> = {
  queued: '待機中',
  running: '実行中',
  succeeded: '成功',
  failed: '失敗',
  timed_out: 'タイムアウト',
  cancelled: 'キャンセル',
};

const terminalStatuses = new Set<CommandJobStatus>([
  'succeeded',
  'failed',
  'timed_out',
  'cancelled',
]);

export function ViewerScreen({
  session,
  onSignOut,
}: {
  session: Session;
  onSignOut: () => void;
}) {
  const [job, setJob] = useState<LatestJobRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);
  const requestInFlight = useRef(false);

  const loadLatest = useCallback(async (manual = false) => {
    if (!supabase || requestInFlight.current) return;
    requestInFlight.current = true;
    if (manual) setRefreshing(true);

    const { data, error: queryError } = await supabase
      .from('command_jobs')
      .select(
        'id, action_id, status, created_at, started_at, completed_at, worker_error_code, command_results(exit_code, stdout, stderr, output_truncated, duration_ms)',
      )
      .eq('lesson_id', 'ssh-test')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (queryError) {
      setError('最新の実行結果を取得できませんでした。');
    } else {
      setJob((data as LatestJobRow | null) ?? null);
      setError(null);
      setLastCheckedAt(new Date());
    }

    requestInFlight.current = false;
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadLatest();
    const intervalId = window.setInterval(() => void loadLatest(), 1_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void loadLatest();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [loadLatest]);

  const action = SSH_TEST_ACTIONS.find(
    (candidate) => candidate.id === job?.action_id as SshTestActionId,
  );
  const rawResult = job?.command_results;
  const result = Array.isArray(rawResult) ? rawResult[0] : rawResult;
  const isLive = job ? !terminalStatuses.has(job.status) : false;

  return (
    <main className="viewer-layout">
      <header className="viewer-header">
        <div>
          <p className="eyebrow">READ-ONLY COMMAND VIEWER</p>
          <h1>SSHコマンド<br />ビューアー</h1>
        </div>
        <button className="quiet-button" onClick={onSignOut}>ログアウト</button>
      </header>

      <section className="connection-row" aria-label="接続状態">
        <span className={error ? 'connection-dot error-dot' : 'connection-dot'} />
        <div>
          <strong>{error ? '取得エラー' : isLive ? '実行を追跡中' : 'Supabase接続中'}</strong>
          <small>{session.user.email ?? '認証済みユーザー'}</small>
        </div>
        <button
          className="icon-button"
          aria-label="今すぐ更新"
          onClick={() => void loadLatest(true)}
          disabled={refreshing}
        >
          {refreshing ? '…' : '↻'}
        </button>
      </section>

      {error && <p className="panel error-panel">{error}</p>}

      {loading ? (
        <section className="panel empty-panel">最新の実行状態を読み込んでいます...</section>
      ) : !job ? (
        <section className="panel empty-panel">
          <strong>まだ実行結果がありません</strong>
          <p>PCのテスト画面でコマンドを実行すると、ここへ自動的に表示されます。</p>
        </section>
      ) : (
        <>
          <section className="panel job-panel">
            <div className="job-heading">
              <div>
                <p className="section-label">LATEST COMMAND</p>
                <code>$ {action?.command ?? job.action_id}</code>
                <p>{action?.label ?? '許可されたコマンド'}</p>
              </div>
              <span className={`status-pill ${job.status}`}>
                {isLive && <span className="pulse-dot" />}
                {statusLabel[job.status]}
              </span>
            </div>
            <dl className="job-meta">
              <div><dt>開始</dt><dd>{formatTime(job.started_at ?? job.created_at)}</dd></div>
              <div><dt>終了</dt><dd>{job.completed_at ? formatTime(job.completed_at) : '—'}</dd></div>
              <div><dt>ジョブ</dt><dd>{job.id.slice(0, 8)}</dd></div>
            </dl>
          </section>

          <OutputPanel title="STDOUT" value={result?.stdout} />
          <OutputPanel title="STDERR" value={result?.stderr} errorTone />

          <section className="panel result-meta">
            <span>exit <strong>{result ? result.exit_code ?? 'null' : '—'}</strong></span>
            <span>duration <strong>{result ? `${result.duration_ms}ms` : '—'}</strong></span>
            <span>truncated <strong>{result?.output_truncated ? 'yes' : 'no'}</strong></span>
          </section>

          {job.worker_error_code && (
            <p className="panel error-panel">worker error: {job.worker_error_code}</p>
          )}
        </>
      )}

      <footer>
        <span>自動更新: 1秒</span>
        <span>最終確認: {lastCheckedAt ? lastCheckedAt.toLocaleTimeString('ja-JP') : '—'}</span>
      </footer>
    </main>
  );
}

function OutputPanel({
  title,
  value,
  errorTone = false,
}: {
  title: string;
  value?: string;
  errorTone?: boolean;
}) {
  const display = value === undefined
    ? '（実行結果を待っています）'
    : value || '（出力なし）';
  return (
    <section className={`panel output-panel ${errorTone ? 'stderr-panel' : ''}`}>
      <p className="section-label">{title}</p>
      <pre>{display}</pre>
    </section>
  );
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString('ja-JP', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}
