import type { CommandJob, LearningSession, WorkerJobResult } from '@server-assistant/shared';
import { supabase } from '../../lib/supabase';

export async function api<T>(path: string, signal: AbortSignal, body?: object): Promise<T> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  if (!token) throw new Error('再ログインしてください');
  const response = await fetch('/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  const data = await response.json();
  if (!response.ok) {
    if (data.error === 'NO_VM_AVAILABLE') throw new Error('空きVMがありません。しばらく待ってください');
    throw new Error(data.error || '通信に失敗しました');
  }
  return data;
}

const commands = new Map([
  ['sudo systemctl start nginx', 'start-nginx'],
  ['sudo systemctl enable nginx', 'enable-nginx'],
  ['sudo systemctl enable --now nginx', 'enable-nginx-now'],
]);
type SessionResponse = { session: LearningSession };
type Report = {
  job: CommandJob & { errorCode?: string };
  result: Pick<WorkerJobResult, 'stdout' | 'stderr' | 'exitCode' | 'observedState' | 'outputTruncated'> | null;
};

const wait = () => new Promise(resolve => setTimeout(resolve, 1500));

export class PracticeSession {
  private id = '';
  private pending?: { input: string; requestId: string; jobId?: string };
  private controller = new AbortController();

  async run(input: string, notify: (message: string) => void) {
    if (this.pending && this.pending.input !== input) throw new Error('前の入力を再送して受付状況を確認してください');
    const stepId = commands.get(input);
    if (!stepId) throw new Error('問4では start、enable、enable --now が使えます');
    const { signal } = this.controller;
    if (!this.id) {
      notify('VMを割り当てています');
      const { session } = await api<SessionResponse>('/sessions', signal, { lessonId: 'intro-web-server' });
      this.id = session.id;
    }
    const path = '/sessions/' + this.id;
    notify('VMの準備を確認しています');
    if (!this.pending?.jobId) {
      for (let i = 0; ; i++) {
        const { session } = await api<SessionResponse>(path, signal);
        if (session.status === 'active') break;
        if (session.status !== 'starting') throw new Error('VMを利用できません。演習を終了してください');
        if (i >= 40) throw new Error('準備中です。時間を置いてもう一度お試しください');
        await wait();
      }
      this.pending ??= { input, requestId: crypto.randomUUID() };
      const { job } = await api<{ job: CommandJob }>(path + '/jobs', signal, {
        stepId, input, requestId: this.pending.requestId,
      });
      this.pending.jobId = job.id;
    }
    notify('実行結果を待っています');
    for (let i = 0; ; i++) {
      const report = await api<Report>('/jobs/' + this.pending.jobId, signal);
      if (!['queued', 'running'].includes(report.job.status)) {
        this.pending = undefined;
        return report;
      }
      if (i >= 120) throw new Error('結果未確認です。実行ボタンで結果のみ再取得します');
      await wait();
    }
  }

  async end() {
    this.controller.abort();
    if (this.id) await api('/sessions/' + this.id + '/end', new AbortController().signal, {});
  }
}
