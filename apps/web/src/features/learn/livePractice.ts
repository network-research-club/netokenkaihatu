import { WEB_PRACTICE_STEPS, matchesWebPracticeCommand, type CommandJob, type LearningSession, type PracticeObservedState, type PracticeResetState, type WorkerJobResult } from '@server-assistant/shared';
import { supabase } from '../../lib/supabase';

const errors: Record<string, string> = {
  NO_VM_AVAILABLE: '空きVMがありません。しばらく待ってください',
  HOST_CAPACITY_REACHED: '同時利用数の上限です。しばらく待ってください',
  SESSION_ALREADY_OPEN: '別の演習か簡易テストを先に終了してください',
  SESSION_HAS_RUNNING_JOB: 'コマンドの実行完了を待ってから終了してください',
  SESSION_PROVISIONING: 'VMの起動完了を待ってから終了します',
  SESSION_NOT_READY: '演習VMの確保が完了してから初期化できます',
  PRACTICE_RESET_PENDING: '演習VMの初期化中です。プロフィールで初期化の状況を確認できます',
  PRACTICE_RESET_NOT_CONFIGURED: '学習履歴を初期化するサーバー設定がまだ完了していません',
  PREPARATION_REQUIRED: '先にVMを準備してください',
  PRACTICE_VM_NOT_ENABLED: '実機演習のサーバー設定がまだ完了していません',
  INVALID_PAGE_TEXT: 'ページ本文を200バイト以内で入力してください',
};

class PracticeApiError extends Error {
  constructor(readonly code: string) {
    super(errors[code] || code || '通信に失敗しました');
  }
}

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
  if (!response.ok) throw new PracticeApiError(data.error);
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
    observedState: (PracticeObservedState & { previewOpened?: boolean }) | null;
  }) | null;
};
const wait = () => new Promise(resolve => setTimeout(resolve, 1500));

export const unobservedPracticeState: PracticeObservedState = { nginx: { active: null, enabled: null } };

export class PracticeSession {
  private id = '';
  ready = false;
  observed = unobservedPracticeState;
  private connecting?: Promise<void>;
  private reserving?: Promise<void>;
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

  connect(): Promise<void> {
    this.connecting ??= this.connectVm().finally(() => {
      this.connecting = undefined;
    });
    return this.connecting;
  }

  private async reserveVm() {
    const { signal } = this.controller;
    const config = await api<{ enabled: boolean; courseReady?: boolean }>('/practice/config', signal);
    if (!config.enabled) throw new Error(errors.PRACTICE_VM_NOT_ENABLED);
    if (!config.courseReady) throw new Error('全11問用のDBマイグレーションが未適用です');
    const { session } = await api<SessionResponse>('/sessions', signal, { lessonId: 'intro-web-server' });
    this.id = session.id;
  }

  private async connectVm() {
    if (!this.id) {
      this.reserving = this.reserveVm();
      try {
        await this.reserving;
      } finally {
        this.reserving = undefined;
      }
    }

    const status = await this.waitForVm(this.id);
    if (status !== 'active') {
      this.id = '';
      throw new Error('VMを起動できませんでした。もう一度お試しください');
    }
  }

  private async waitForVm(id: string) {
    const { signal } = this.controller;
    const deadline = Date.now() + 15 * 60_000;
    for (;;) {
      const { session } = await api<SessionResponse>('/sessions/' + id, signal);
      if (session.status !== 'starting') return session.status;
      if (Date.now() >= deadline) throw new Error('VMは起動中です。時間をおいて再試行してください');
      await wait();
    }
  }

  private async prepareVm(question: number, notify: (message: string) => void) {
    notify('VMの起動を確認しています（初回作成には数分かかります）');
    await this.connect();
    const { signal } = this.controller;
    notify('演習環境を準備しています');
    const { job } = await api<{ job: CommandJob }>('/sessions/' + this.id + '/prepare', signal, { question });
    const report = await this.poll(job.id, 6 * 60_000);
    if (report.job.status !== 'succeeded' || report.result?.exitCode !== 0) {
      throw new Error([report.result?.stderr, report.job.errorCode, '演習の初期化を確認できません。演習を終了してやり直してください'].filter(Boolean).join('\n'));
    }
    if (job.status === 'succeeded') {
      // The preparation result can predate commands executed before reloading the screen.
      const latest = await api<SessionResponse & { observedState?: PracticeObservedState | null }>(
        '/sessions/' + this.id + '?include=map', signal,
      ).catch(() => null);
      this.observed = latest?.observedState ?? unobservedPracticeState;
    } else {
      this.observed = report.result?.observedState ?? unobservedPracticeState;
    }
    this.ready = true;
    return report;
  }

  async run(question: number, input: string, notify: (message: string) => void, pageText?: string) {
    if (!this.ready) throw new Error('演習の準備が完了してからコマンドを実行してください');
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
    this.observed = report.result?.observedState ?? unobservedPracticeState;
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

  async reset() {
    await this.reserving?.catch(() => undefined);
    const { signal } = this.controller;
    const id = this.id || (await api<{ session: LearningSession | null }>('/sessions/current', signal)).session?.id;
    if (!id) throw new Error(errors.SESSION_NOT_READY);

    let reset = await api<PracticeResetState>('/practice/reset', signal, { sessionId: id, confirmed: true });
    const deadline = Date.now() + 10 * 60_000;
    while (reset.status === 'queued' || reset.status === 'running') {
      if (Date.now() >= deadline) throw new Error('初期化は処理中です。プロフィールで「初期化する」をもう一度選ぶと状況を確認できます');
      await wait();
      reset = await api<PracticeResetState>('/practice/reset/' + reset.id, signal);
    }
    if (reset.status !== 'succeeded') {
      throw new Error('VMの初期化に失敗しました。学習履歴は残っています。時間をおいて再試行してください');
    }
    this.controller.abort();
  }

  async end(onProvisioning: () => void) {
    // A failed response can still mean the server reserved a VM. Check before signing out.
    await this.reserving?.catch(() => undefined);
    const { signal } = this.controller;
    const id = this.id || (await api<{ session: LearningSession | null }>('/sessions/current', signal)).session?.id;
    if (id) {
      const path = '/sessions/' + id + '/end';
      try {
        await api(path, signal, {});
      } catch (error) {
        if (error instanceof PracticeApiError && error.code === 'PRACTICE_RESET_PENDING') {
          // The server already reserved this VM for reset and will finish without the browser.
          this.controller.abort();
          return;
        }
        if (!(error instanceof PracticeApiError) || error.code !== 'SESSION_PROVISIONING') throw error;
        onProvisioning();
        await this.waitForVm(id);
        await api(path, signal, {});
      }
    }
    this.controller.abort();
  }
}
