import { WEB_PRACTICE_STEPS, matchesWebPracticeCommand, type CommandJob, type LearningSession, type NginxObservedState, type WorkerJobResult } from '@server-assistant/shared';
import { supabase } from '../../lib/supabase';

const errors: Record<string, string> = {
  NO_VM_AVAILABLE: '空きVMがありません。しばらく待ってください',
  HOST_CAPACITY_REACHED: '同時利用数の上限です。しばらく待ってください',
  SESSION_ALREADY_OPEN: '別の演習か簡易テストを先に終了してください',
  SESSION_HAS_RUNNING_JOB: 'コマンドの実行完了を待ってから終了してください',
  SESSION_PROVISIONING: 'VMの起動完了を待ってから終了してください',
  PREPARATION_REQUIRED: '先にVMを準備してください',
  PRACTICE_VM_NOT_ENABLED: '実機演習のサーバー設定がまだ完了していません',
  INVALID_PAGE_TEXT: 'ページ本文を200バイト以内で入力してください',
};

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
  if (!response.ok) throw new Error(errors[data.error] || data.error || '通信に失敗しました');
  return data;
}

export type CourseProgress = { lessons: { lessonId: string; completedStepIds: string[] }[] };

export function completedQuestions(progress: CourseProgress) {
  return new Set(progress.lessons.find(lesson => lesson.lessonId === 'web-server')?.completedStepIds ?? []);
}
type SessionResponse = { session: LearningSession };
type Report = {
  job: CommandJob & { errorCode?: string };
  result: (Pick<WorkerJobResult, 'stdout' | 'stderr' | 'exitCode' | 'outputTruncated'> & {
    observedState: (WorkerJobResult['observedState'] & { previewOpened?: boolean }) | null;
  }) | null;
};
const wait = () => new Promise(resolve => setTimeout(resolve, 1500));

export class PracticeSession {
  private id = '';
  ready = false;
  observed: NginxObservedState = { active: null, enabled: null };
  private preparing?: Promise<Report>;
  private pending?: { key: string; requestId: string; jobId?: string };
  private controller = new AbortController();

  prepare(question: number, notify: (message: string) => void): Promise<Report> {
    if (this.preparing) return this.preparing;
    this.preparing = this.prepareVm(question, notify).catch(error => {
      this.preparing = undefined;
      throw error;
    });
    return this.preparing;
  }

  private async prepareVm(question: number, notify: (message: string) => void) {
    const { signal } = this.controller;
    const config = await api<{ enabled: boolean; courseReady?: boolean }>('/practice/config', signal);
    if (!config.enabled) throw new Error(errors.PRACTICE_VM_NOT_ENABLED);
    if (!config.courseReady) throw new Error('全11問用のDBマイグレーションが未適用です');
    if (!this.id) {
      notify('VMを割り当てています');
      const { session } = await api<SessionResponse>('/sessions', signal, { lessonId: 'intro-web-server' });
      this.id = session.id;
    }
    notify('VMを起動しています（初回作成には数分かかります）');
    const deadline = Date.now() + 15 * 60_000;
    for (;;) {
      const { session } = await api<SessionResponse>('/sessions/' + this.id, signal);
      if (session.status === 'active') break;
      if (session.status !== 'starting') throw new Error('VMの準備に失敗しました。演習を終了してください');
      if (Date.now() >= deadline) throw new Error('VMは準備中です。準備ボタンから状態を再確認できます');
      await wait();
    }
    notify('演習環境を準備しています');
    const { job } = await api<{ job: CommandJob }>('/sessions/' + this.id + '/prepare', signal, { question });
    const report = await this.poll(job.id, 6 * 60_000);
    const nginx = report.result?.observedState?.nginx;
    if (report.job.status !== 'succeeded' || report.result?.exitCode !== 0) {
      throw new Error([report.result?.stderr, report.job.errorCode, '演習の初期化を確認できません。演習を終了してやり直してください'].filter(Boolean).join('\n'));
    }
    this.ready = true;
    if (nginx) this.observed = nginx;
    return report;
  }

  async run(question: number, input: string, notify: (message: string) => void, pageText?: string) {
    if (!this.ready) throw new Error('先に「VMを準備する」を押してください');
    const step = WEB_PRACTICE_STEPS.find(candidate => candidate.question === question && matchesWebPracticeCommand(candidate, input));
    if (!step) throw new Error('この問のミッションにあるコマンドを入力してください');
    const key = JSON.stringify([step.id, step.command, pageText]);
    if (this.pending && this.pending.key !== key) throw new Error('前と同じ入力で受付状況を確認してください');
    this.pending ??= { key, requestId: crypto.randomUUID() };
    if (!this.pending.jobId) {
      notify('コマンドを送信しています');
      const { job } = await api<{ job: CommandJob }>('/sessions/' + this.id + '/jobs', this.controller.signal, {
        stepId: step.id, input: step.command, requestId: this.pending.requestId,
        ...(pageText === undefined ? {} : { pageText }),
      });
      this.pending.jobId = job.id;
    }
    notify('実行結果を待っています');
    const report = await this.poll(this.pending.jobId, question <= 2 ? 6 * 60_000 : 60_000);
    const observed = report.result?.observedState?.nginx;
    if (observed) this.observed = observed;
    this.pending = undefined;
    return report;
  }

  private async poll(jobId: string, timeout: number): Promise<Report> {
    const deadline = Date.now() + timeout;
    for (;;) {
      const report = await api<Report>('/jobs/' + jobId, this.controller.signal);
      if (!['queued', 'running'].includes(report.job.status)) return report;
      if (Date.now() >= deadline) throw new Error('結果未確認です。同じボタンで状態のみ再取得します');
      await wait();
    }
  }

  async previewWasConfirmed(jobId: string) {
    const { result } = await api<Report>('/jobs/' + jobId, this.controller.signal);
    return result?.observedState?.previewOpened === true;
  }

  async end() {
    if (!this.id) {
      const { session } = await api<{ session: LearningSession | null }>('/sessions/current', new AbortController().signal);
      if (session) this.id = session.id;
    }
    if (this.id) await api('/sessions/' + this.id + '/end', new AbortController().signal, {});
    this.controller.abort();
  }
}
