import { PRACTICE_PAGE_MAX_BYTES, WEB_PRACTICE_STEPS, matchesWebPracticeCommand, type NginxObservedState } from '@server-assistant/shared';
import { PracticeSession } from './livePractice';
import { useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from 'react';
import {
  BackIcon,
  CheckIcon,
  CloseIcon,
  GlobeIcon,
  KeyboardIcon,
  MenuIcon,
  PulseIcon,
  ReloadIcon,
  SideChevronIcon,
} from './icons';
import { CommandBuilder } from './CommandTokens';
import { totalQuestions, type LessonMock } from './mockData';
import { NginxMap } from './NginxMap';
import { runShell, type ShellState } from './mockShell';
import { runCommand, type LogLine, type NginxState, type QuestionDef, type Token, type TokenKind } from './questions';

const tokenClasses: Record<TokenKind, string> = {
  base: 'bg-slate-600',
  command: 'bg-blue-600',
  action: 'bg-teal-600',
  target: 'bg-orange-700',
  option: 'bg-violet-700',
};

/** アイコン列の開閉を覚えておく localStorage のキー */
const TOOLS_RAIL_OPEN_KEY = 'practice.toolsRailOpen';

function readToolsRailOpen() {
  try {
    return window.localStorage.getItem(TOOLS_RAIL_OPEN_KEY) !== 'false';
  } catch {
    return true;
  }
}

/** 左端からこの距離（px）以上スワイプしたら戻る */
const SWIPE_BACK_DISTANCE = 90;

type Panel = 'mission' | 'progress';
type Tool = 'browser' | 'status';
export type AfterClear = 'next' | 'detail';

export function PracticeScreen({
  live,
  session,
  onVmReady,
  lesson,
  questionNumber,
  question,
  hasNextQuestion,
  onExit,
  onSolved,
}: {
  live: boolean;
  session: PracticeSession;
  onVmReady: () => void;
  lesson: LessonMock;
  questionNumber: number;
  question: QuestionDef;
  /** 次の問がモックで遊べるか */
  hasNextQuestion: boolean;
  onExit: () => void;
  onSolved: (after: AfterClear) => void;
}) {
  const total = totalQuestions(lesson);
  const isLastQuestion = questionNumber >= total;
  const [panel, setPanel] = useState<Panel>('mission');
  // 左のアイコン列で選んでいる道具。null ならミッションを出す。問ごとに選択なしから始める
  const [tool, setTool] = useState<Tool | null>(null);
  // アイコン列の開閉。前の状態を覚えておき、次の問や再読み込みのあとも引き継ぐ
  const [railOpen, setRailOpen] = useState(readToolsRailOpen);

  function changeRailOpen(open: boolean) {
    setRailOpen(open);
    // 閉じたときは道具の選択も外して、ミッションを見せる
    if (!open) setTool(null);
    try {
      window.localStorage.setItem(TOOLS_RAIL_OPEN_KEY, String(open));
    } catch {
      // 保存できない環境では、この画面を開いている間だけ覚える
    }
  }
  const [tokens, setTokens] = useState<Token[]>(question.initialTokens);
  const [log, setLog] = useState<LogLine[]>(live ? [] : question.initialLog);
  const [nginx, setNginx] = useState<NginxState>(question.initialState);
  // 模擬演習の簡易シェル（ls・cd なども動く）。shell が無い問は今までの簡易判定を使う
  const [shell, setShell] = useState<ShellState | null>(live ? null : (question.shell?.initial ?? null));
  const [showHint, setShowHint] = useState(false);
  const [keyboardMode, setKeyboardMode] = useState(false);
  const [typed, setTyped] = useState('');
  const [clearSheetOpen, setClearSheetOpen] = useState(false);
  const terminalRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState('');
  const [vmReady, setVmReady] = useState(session.ready);
  const [prepareAttempt, setPrepareAttempt] = useState(0);
  const [prepareFailed, setPrepareFailed] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [pageText, setPageText] = useState('');
  const [previewJobId, setPreviewJobId] = useState('');
  const [observed, setObserved] = useState<NginxObservedState>(session.observed);
  const currentState = live ? observed : shell ? { active: shell.active, enabled: shell.enabled } : nginx;
  // 実機演習では問6（本文の入力欄）と問11（リンク作成）がボタン操作。模擬演習では問11だけ
  const commandQuestion = live ? questionNumber !== 6 && questionNumber !== 11 : questionNumber !== 11;
  const solved = completed || (!live && (shell && question.shell ? question.shell.isSolved(shell) : question.isSolved(nginx)));
  const previewUrl = new URL(window.location.href);
  previewUrl.hash = '';
  previewUrl.search = '';
  if (previewJobId) previewUrl.searchParams.set('practicePreview', previewJobId);

  function clearQuestion() {
    setCompleted(true);
    setClearSheetOpen(true);
  }

  useEffect(() => {
    if (!live || vmReady) return;
    let current = true;
    setBusy('演習を自動で準備しています…');

    async function prepareQuestion() {
      try {
        const report = await session.prepare(questionNumber, message => {
          if (current) setBusy(message);
        });
        if (!current) return;
        setVmReady(true);
        setObserved(report.result?.observedState?.nginx ?? { active: null, enabled: null });
        setLog(old => [...old,
          ...(report.result?.stdout ? [{ text: report.result.stdout, tone: 'output' as const }] : []),
          ...(report.result?.stderr ? [{ text: report.result.stderr, tone: 'muted' as const }] : []),
          { text: '実機VMで演習を始められます', tone: 'success' },
        ]);
        onVmReady();
      } catch (error) {
        if (!current) return;
        setPrepareFailed(true);
        setLog(old => [...old, { text: error instanceof Error ? error.message : '演習の準備を確認できません', tone: 'error' }]);
      } finally {
        if (current) setBusy('');
      }
    }

    void prepareQuestion();
    return () => { current = false; };
  }, [live, vmReady, session, questionNumber, prepareAttempt, onVmReady]);

  function leave(next: () => void) {
    setDragX(0);
    if (live && busy) {
      setLog(old => [...old, { text: '処理が完了してから戻ってください', tone: 'muted' }]);
      return;
    }
    // Screen navigation does not release the signed-in learner's VM.
    next();
  }

  async function submit(input: string, text?: string) {
    setBusy('送信中');
    setObserved({ active: null, enabled: null });
    setLog(old => [...old, { text: input, tone: 'prompt' }]);
    try {
      const { job, result } = await session.run(questionNumber, input, setBusy, text);
      const state = result?.observedState?.nginx ?? { active: null, enabled: null };
      setObserved(job.status === 'succeeded' ? state : { active: null, enabled: null });
      const lines: LogLine[] = [];
      if (result?.stdout) lines.push({ text: result.stdout, tone: 'output' });
      if (result?.stderr) lines.push({ text: result.stderr, tone: 'error' });
      if (result?.outputTruncated) lines.push({ text: '出力を一部省略しました', tone: 'muted' });
      lines.push({ text: [job.status, job.errorCode, result?.exitCode != null ? 'exit ' + result.exitCode : ''].filter(Boolean).join(' / '),
        tone: job.status === 'succeeded' ? 'success' : 'error' });
      setLog(old => [...old, ...lines]);
      setTokens(question.initialTokens);
      setTyped('');
      if (job.status === 'succeeded' && result?.exitCode === 0) {
        if (questionNumber === 11 && result.stdout && !result.outputTruncated) setPreviewJobId(job.id);
        else if (questionNumber !== 11 && (questionNumber !== 4 || (state.active === true && state.enabled === true))) clearQuestion();
      }
    } catch (error) {
      setLog(old => [...old, { text: error instanceof Error ? error.message : '結果未確認', tone: 'error' }]);
    } finally {
      setBusy('');
    }
  }

  async function confirmPreview() {
    if (busy || !previewJobId) return;
    setBusy('スマホでの確認結果を取得しています');
    try {
      if (await session.previewWasConfirmed(previewJobId)) clearQuestion();
      else setLog(old => [...old, { text: 'リンク先の「表示を確認した」を押してから、確認結果を取得してください。', tone: 'muted' }]);
    } catch (error) {
      setLog(old => [...old, { text: error instanceof Error ? error.message : '表示確認を取得できません', tone: 'error' }]);
    } finally { setBusy(''); }
  }
  // 復習や先の問を解いても進捗は増えない
  const solvedCount = lesson.solvedCount + (solved && questionNumber === lesson.solvedCount + 1 ? 1 : 0);

  // 左端スワイプで戻る
  const swipeStartX = useRef<number | null>(null);
  const [dragX, setDragX] = useState(0);

  useEffect(() => {
    terminalRef.current?.scrollTo({ top: terminalRef.current.scrollHeight });
  }, [log]);

  function execute(command: string) {
    if (!command.trim() || solved || busy || (live && !vmReady)) return;
    if (live) return void submit(command.trim());
    if (shell && question.shell) {
      const result = runShell(command, shell);
      setLog((current) => (result.clear ? [] : [...current, { text: command.trim(), tone: 'prompt' }, ...result.lines]));
      setShell(result.next);
      setTokens(question.initialTokens);
      setTyped('');
      if (question.shell.isSolved(result.next)) setClearSheetOpen(true);
      return;
    }
    if (questionNumber !== 4 && questionNumber !== 5) {
      if (WEB_PRACTICE_STEPS.some(step => step.question === questionNumber && matchesWebPracticeCommand(step, command))) {
        setLog(old => [...old, { text: command.trim(), tone: 'prompt' },
          { text: '模擬演習の入力を確認しました', tone: 'muted' }]);
        clearQuestion();
      } else setLog(old => [...old, { text: 'ミッションにあるコマンドを入力してください', tone: 'error' }]);
      return;
    }
    const matched = WEB_PRACTICE_STEPS.find(step => step.question === questionNumber && matchesWebPracticeCommand(step, command));
    const result = runCommand(matched?.command ?? command, nginx);
    setLog((current) => [...current, { text: command.trim(), tone: 'prompt' }, ...result.lines]);
    setNginx(result.next);
    setTokens(question.initialTokens);
    setTyped('');
    if (question.isSolved(result.next)) setClearSheetOpen(true);
  }

  function handleTypedSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    execute(typed);
  }

  function handleSwipeStart(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    swipeStartX.current = event.clientX;
  }

  function handleSwipeMove(event: PointerEvent<HTMLDivElement>) {
    if (swipeStartX.current === null) return;
    setDragX(Math.max(0, event.clientX - swipeStartX.current));
  }

  function handleSwipeEnd() {
    if (swipeStartX.current === null) return;
    swipeStartX.current = null;
    if (dragX >= SWIPE_BACK_DISTANCE) {
      void leave(onExit);
    } else {
      setDragX(0);
    }
  }

  const stateText = shell && !shell.nginxInstalled ? 'nginx は未インストール' : currentState.active === null || currentState.enabled === null ? '一部未確認' : !currentState.active
    ? 'nginx は停止中'
    : currentState.enabled
      ? 'nginx は起動中・自動起動 有効'
      : 'nginx は起動中・自動起動 無効';
  const isDragging = swipeStartX.current !== null;
  // ファイルマップは nginx を扱うレッスンだけ。ほかのレッスンでは今までどおりミッションを出す
  const hasNginxMap = lesson.id === 'web-server';
  // ミッションは進捗の欄の上に出す（ファイルマップが無いレッスンでは上の欄にも出す）
  const missionCard = (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-xs font-bold text-blue-700">ミッション</p>
        <p className="mt-1.5 text-[15px] leading-7">{question.mission}</p>
      </div>
      <p className="flex items-center gap-2 text-sm text-slate-600">
        <span className={`size-2.5 rounded-full ${currentState.active ? 'bg-green-500' : 'bg-slate-400'}`} />
        いまの状態：{stateText}
      </p>
      {solved ? (
        <button
          type="button"
          onClick={() => setClearSheetOpen(true)}
          className="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-2 text-sm font-bold text-green-800"
        >
          <CheckIcon className="size-4" />
          ミッションクリア（次へ進む）
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowHint((current) => !current)}
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm"
        >
          {showHint ? 'ヒントを閉じる' : 'ヒントを見る'}
        </button>
      )}
      {showHint && !solved && (
        <p className="rounded-xl bg-blue-50 p-3 text-sm leading-6 text-blue-900">{question.hint}</p>
      )}
    </div>
  );
  const swipeProgress = Math.min(1, dragX / SWIPE_BACK_DISTANCE);

  return (
    <div className="relative h-full overflow-hidden bg-slate-200">
      {/* スワイプ中に見える「戻る」の目印 */}
      <div
        className="absolute left-3 top-1/2 z-0 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white text-blue-700 shadow"
        style={{ opacity: swipeProgress, transform: `translateY(-50%) scale(${0.6 + swipeProgress * 0.4})` }}
        aria-hidden="true"
      >
        <BackIcon className="size-5" />
      </div>

      <div
        className={`relative z-10 flex h-full flex-col bg-slate-900 shadow-2xl ${isDragging ? '' : 'transition-transform duration-200'}`}
        style={{ transform: `translateX(${dragX}px)` }}
      >

        <header className="grid grid-cols-[2.5rem_1fr_2.5rem] items-center border-b border-slate-200 bg-white px-2 pb-2.5 pt-3">
          <span aria-hidden="true" />
          <div className="text-center">
            <p className="text-[11px] text-slate-500">
              {lesson.title}・{questionNumber} / {total}
            </p>
            <h1 className="text-base font-bold">
              問{questionNumber}
              {'　'}
              {question.title}
            </h1>
          </div>
          {/* 進捗を開くボタンは、上の欄の右下の端に置く（左下の「＞」と対になる） */}
          <span aria-hidden="true" />
        </header>

        <div className="flex h-[42%] shrink-0 bg-slate-50">
          {railOpen && (
            <ToolsRail
              tool={tool}
              onSelect={(next) => {
                // 選んでいる道具をもう一度押すと選択が外れ、ミッションに戻る
                setTool((current) => (current === next ? null : next));
                setPanel('mission');
              }}
              onClose={() => changeRailOpen(false)}
            />
          )}
          <div className="relative min-w-0 flex-1">
            {!railOpen && (
              // 閉じているときは、左下の端に「＞」のつまみを中身に重ねて出す（＜と同じく下に置く）
              <button
                type="button"
                aria-label="道具のアイコン列を開く"
                onClick={() => changeRailOpen(true)}
                className="absolute bottom-3 left-0 z-10 grid h-10 w-6 place-items-center rounded-r-xl border border-l-0 border-slate-200 bg-white text-slate-700 shadow-md active:bg-slate-100"
              >
                <SideChevronIcon direction="right" className="size-5" />
              </button>
            )}
            {/* 右下の端の「≡」のつまみ。進捗の欄を開き、開いている間は「✕」で閉じる */}
            <button
              type="button"
              aria-label={panel === 'progress' ? '進捗を閉じる' : '進捗を開く'}
              aria-expanded={panel === 'progress'}
              onClick={() => setPanel(panel === 'progress' ? 'mission' : 'progress')}
              className="absolute bottom-3 right-0 z-10 grid h-10 w-6 place-items-center rounded-l-xl border border-r-0 border-slate-200 bg-white text-slate-700 shadow-md active:bg-slate-100"
            >
              {panel === 'progress' ? <CloseIcon className="size-5" /> : <MenuIcon className="size-5" />}
            </button>
            <div className="h-full overflow-y-auto">
              {panel === 'mission' && tool !== null && (live ? <p className="p-4 text-sm">実機の確認結果 {stateText}</p> : <ToolContent tool={tool} nginxActive={currentState.active === true} />)}

            {panel === 'mission' && tool === null &&
              (hasNginxMap ? (
                <div className="h-full bg-[#061323]">
                  <NginxMap {...currentState} />
                </div>
              ) : (
                <div className="p-4">{missionCard}</div>
              ))}

            {panel === 'progress' && (
              <ProgressPanel
                lesson={lesson}
                solvedCount={solvedCount}
                total={total}
                mission={missionCard}
                onExit={() => void leave(onExit)}
              />
            )}

            </div>
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col">
          {/* 左端のスワイプ受け付け領域。上のアイコン列と重ならないよう、ターミナルより下だけに置く */}
          <div
            className="absolute inset-y-0 left-0 z-30 w-4 touch-none"
            onPointerDown={handleSwipeStart}
            onPointerMove={handleSwipeMove}
            onPointerUp={handleSwipeEnd}
            onPointerCancel={handleSwipeEnd}
            aria-hidden="true"
          />

          <div ref={terminalRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3 font-mono text-[13px] leading-6">
            {!live && <p className="text-slate-400">模擬演習 · VMには接続しません{shell ? ' · ls や cd なども使えます' : ''}</p>}
            {live && <p role="status" className="text-cyan-300">
              実機演習 · {busy || (vmReady ? '演習準備完了' : prepareFailed ? '演習の準備に失敗しました' : '演習を自動で準備しています…')}
            </p>}
            {live && prepareFailed && !vmReady && (
              <button type="button" onClick={() => {
                setPrepareFailed(false);
                setPrepareAttempt(attempt => attempt + 1);
              }} className="my-2 rounded-lg bg-cyan-700 px-4 py-2 font-sans font-bold text-white">
                演習の準備を再試行
              </button>
            )}
            {log.map((line, index) => (
              <p
                key={index}
                className={
                  line.tone === 'prompt'
                    ? 'text-slate-100'
                    : line.tone === 'error'
                      ? 'text-rose-300'
                      : line.tone === 'success'
                        ? 'text-green-400'
                        : line.tone === 'muted'
                          ? 'text-slate-400'
                          : 'text-slate-200'
                }
              >
                {line.tone === 'prompt' && <Prompt />}
                <span className="whitespace-pre-wrap break-all">{line.text}</span>
              </p>
            ))}
            <p>
              <Prompt />
            </p>
          </div>

          {live && questionNumber === 6 && (
            <div className="space-y-2 border-t border-slate-800 p-4 text-slate-200">
              <label htmlFor="practice-page-text">index.html の本文</label>
              <textarea id="practice-page-text" rows={3} value={pageText} maxLength={PRACTICE_PAGE_MAX_BYTES}
                onChange={event => setPageText(event.target.value)} disabled={Boolean(busy) || solved}
                className="block w-full rounded-md bg-slate-800 p-2" />
              <button type="button" className="rounded-lg bg-green-700 px-4 py-2"
                disabled={Boolean(busy) || solved || !pageText.trim() || new TextEncoder().encode(pageText).length > PRACTICE_PAGE_MAX_BYTES || (live && !vmReady)}
                onClick={() => live ? void submit('nano index.html', pageText) : clearQuestion()}>
                index.html を保存
              </button>
            </div>
          )}
          {questionNumber === 11 && (
            <div className="space-y-2 border-t border-slate-800 p-4 text-sm text-slate-200">
              {!previewJobId && <button type="button" className="rounded-lg bg-green-700 px-4 py-2"
                disabled={Boolean(busy) || solved || (live && !vmReady)}
                onClick={() => live ? void submit('スマホ用リンクを作る') : clearQuestion()}>
                {live ? 'スマホ用リンクを作る' : '模擬演習を完了'}
              </button>}
              {previewJobId && <>
                <a href={previewUrl.href} target="_blank" rel="noopener noreferrer" className="block break-all text-cyan-300 underline">{previewUrl.href}</a>
                <p>スマホで同じアカウントにログインして開き、表示を確認してください。</p>
                {['localhost', '127.0.0.1', '[::1]'].includes(previewUrl.hostname) &&
                  <p>スマホでは、リンクの localhost をスマホから到達できるフロントのアドレスに変更してください。</p>}
                <button type="button" onClick={() => void confirmPreview()} disabled={Boolean(busy) || solved}
                  className="rounded-lg bg-green-700 px-4 py-2">確認結果を取得</button>
              </>}
            </div>
          )}

          {commandQuestion && (keyboardMode ? (
            <form
              onSubmit={handleTypedSubmit}
              className="flex items-center gap-2 border-t border-slate-800 bg-[#111b33] px-4 py-2.5"
            >
              <span className="font-mono text-slate-400">$</span>
              <input
                autoFocus
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder="コマンドを入力"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="min-w-0 flex-1 rounded-md bg-slate-800 px-2 py-1.5 font-mono text-sm text-white outline-none placeholder:text-slate-500 focus:ring-2 focus:ring-blue-500"
              />
            </form>
          ) : (
            <>
              <CommandBuilder
                tokens={tokens}
                palette={[...question.initialTokens, ...question.palette]
                  .filter((token) => !live || !['stop', 'restart', 'apache2'].includes(token.label))
                  .filter(
                    (token) =>
                      !question.initialTokens.includes(token) || !tokens.some((used) => used.label === token.label),
                  )}
                onChange={setTokens}
                classFor={(token) => tokenClasses[token.kind]}
              />
            </>
          ))}

          {solved ? (
            // クリアしたら、キーボード・消す・実行の代わりに「詳細に戻る」と「次の問題へ」を出す
            <div className="flex gap-2 px-4 pb-5 pt-2">
              <button
                type="button"
                onClick={() => void leave(() => onSolved('detail'))}
                className={`rounded-xl py-3 text-sm font-bold ${
                  hasNextQuestion && !isLastQuestion
                    ? 'flex-1 border border-slate-600 text-slate-200'
                    : 'flex-1 bg-green-600 text-white active:bg-green-700'
                }`}
              >
                詳細に戻る
              </button>
              {hasNextQuestion && !isLastQuestion && (
                <button
                  type="button"
                  onClick={() => { if (!busy) onSolved('next'); }}
                  className="flex-[1.6] rounded-xl bg-green-600 py-3 text-base font-bold text-white active:bg-green-700"
                >
                  次の問題へ ▶
                </button>
              )}
            </div>
          ) : (
            commandQuestion && <div className="flex gap-2 px-4 pb-5 pt-2">
              <button
                type="button"
                onClick={() => setKeyboardMode((current) => !current)}
                className={`flex flex-[1.5] items-center justify-center gap-2 rounded-xl border py-3 text-sm ${
                  keyboardMode ? 'border-blue-500 bg-blue-500/10 text-blue-200' : 'border-slate-700 text-slate-200'
                }`}
              >
                <KeyboardIcon className="size-5" />
                {keyboardMode ? 'ボタン入力' : 'キーボード'}
              </button>
              <button
                type="button"
                onClick={() => (keyboardMode ? setTyped('') : setTokens((current) => current.slice(0, -1)))}
                className="flex-1 rounded-xl border border-slate-700 py-3 text-sm text-slate-200"
              >
                消す
              </button>
              <button
                type="button"
                disabled={Boolean(busy) || solved || (live && !vmReady)}
                onClick={() => execute(keyboardMode ? typed : tokens.map((token) => token.label).join(' '))}
                className="flex-[1.3] rounded-xl bg-green-600 py-3 text-base font-bold text-white active:bg-green-700"
              >
                {busy ? '処理中…' : '実行 ▶'}
              </button>
            </div>
          )}
        </div>

        {clearSheetOpen && (
          <ClearSheet
            questionNumber={questionNumber}
            isLastQuestion={isLastQuestion}
            hasNextQuestion={hasNextQuestion}
            onNext={() => { if (!busy) onSolved('next'); }}
            onDetail={() => void leave(() => onSolved('detail'))}
            onClose={() => setClearSheetOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

/** 問をクリアしたときに出す確認。次の問へ進むか、レッスン詳細へ戻るかを選ぶ。 */
function ClearSheet({
  questionNumber,
  isLastQuestion,
  hasNextQuestion,
  onNext,
  onDetail,
  onClose,
}: {
  questionNumber: number;
  isLastQuestion: boolean;
  hasNextQuestion: boolean;
  onNext: () => void;
  onDetail: () => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute inset-0 z-40 flex items-end bg-slate-900/50" role="dialog" aria-modal="true">
      <button type="button" aria-label="閉じる" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div className="relative w-full rounded-t-3xl bg-white px-5 pb-7 pt-5">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-300" />
        <p className="flex items-center gap-2 text-lg font-bold text-green-800">
          <span className="grid size-7 place-items-center rounded-full bg-green-600 text-white">
            <CheckIcon className="size-4" />
          </span>
          {isLastQuestion ? 'レッスン完了！' : `問${questionNumber} クリア！`}
        </p>
        <p className="mt-2 text-sm text-slate-600">
          {isLastQuestion
            ? 'このレッスンのすべての問を解きました。'
            : hasNextQuestion
              ? `このまま問${questionNumber + 1}へ進みますか？`
              : `問${questionNumber + 1}はモックでは未実装です。`}
        </p>
        <div className="mt-5 space-y-2">
          {!isLastQuestion && hasNextQuestion && (
            <button
              type="button"
              onClick={onNext}
              className="w-full rounded-xl bg-green-600 py-3 text-base font-bold text-white active:bg-green-700"
            >
              次の問へ ▶
            </button>
          )}
          <button
            type="button"
            onClick={onDetail}
            className={`w-full rounded-xl py-3 text-sm font-bold ${
              !isLastQuestion && hasNextQuestion
                ? 'border border-slate-300 text-slate-700'
                : 'bg-green-600 text-white'
            }`}
          >
            レッスン詳細へ戻る
          </button>
        </div>
      </div>
    </div>
  );
}

function ProgressPanel({
  lesson,
  solvedCount,
  total,
  mission,
  onExit,
}: {
  lesson: LessonMock;
  solvedCount: number;
  total: number;
  mission: ReactNode;
  onExit: () => void;
}) {
  let questionsBefore = 0;
  return (
    <div className="space-y-3 p-4">
      {mission}
      <hr className="border-slate-200" />
      <div className="flex items-center justify-between">
        <span className="font-bold">進捗</span>
        <span className="text-sm text-slate-600">
          {solvedCount} / {total}問
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-blue-700" style={{ width: `${(solvedCount / total) * 100}%` }} />
      </div>
      <p className="text-sm font-bold text-slate-600">ゴール：{lesson.goal}</p>
      <ul className="space-y-1.5">
        {lesson.milestones.map((milestone) => {
          const start = questionsBefore;
          questionsBefore += milestone.questionCount;
          const done = solvedCount >= questionsBefore;
          const current = !done && solvedCount >= start;
          return (
            <li key={milestone.title} className="flex items-center gap-2.5 text-sm">
              <span
                className={`grid size-6 place-items-center rounded-full border-2 ${
                  done
                    ? 'border-green-700 bg-green-700 text-white'
                    : current
                      ? 'border-blue-700 bg-blue-100'
                      : 'border-slate-300'
                }`}
              >
                {done && <CheckIcon className="size-3.5" />}
              </span>
              {milestone.title}
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={onExit} className="text-sm font-bold text-blue-700">
        ← レッスン詳細へ戻る
      </button>
    </div>
  );
}

function Prompt() {
  return (
    <span className="mr-2">
      <span className="text-green-400">user@server</span>
      <span className="text-slate-300">:</span>
      <span className="text-blue-400">~</span>
      <span className="text-slate-300">$</span>
    </span>
  );
}

/** 演習画面の左に常に出しておく道具のアイコン列 */
function ToolsRail({
  tool,
  onSelect,
  onClose,
}: {
  tool: Tool | null;
  onSelect: (tool: Tool) => void;
  onClose: () => void;
}) {
  return (
    <nav className="flex w-14 shrink-0 flex-col items-center gap-2 border-r border-slate-200 bg-slate-100 pb-2 pt-3">
      {[
        { id: 'browser' as const, label: 'ブラウザ', icon: <GlobeIcon className="size-6" /> },
        { id: 'status' as const, label: '状態', icon: <PulseIcon className="size-6" /> },
      ].map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelect(item.id)}
          aria-label={item.label}
          aria-pressed={tool === item.id}
          title={item.label}
          className={`grid size-11 place-items-center rounded-xl ${
            tool === item.id ? 'bg-blue-100 text-blue-700' : 'text-slate-500'
          }`}
        >
          {item.icon}
        </button>
      ))}
      {/* 閉じるボタンは常に列の一番下に置く */}
      <button
        type="button"
        onClick={onClose}
        aria-label="道具のアイコン列を閉じる"
        title="閉じる"
        className="mt-auto grid size-9 place-items-center rounded-xl text-slate-500 active:bg-slate-200"
      >
        <SideChevronIcon direction="left" className="size-5" />
      </button>
    </nav>
  );
}

function ToolContent({ tool, nginxActive }: { tool: Tool; nginxActive: boolean }) {
  const [reloadedActive, setReloadedActive] = useState(nginxActive);

  return tool === 'browser' ? (
      <div className="flex h-full min-w-0 flex-col bg-white">
        <div className="flex items-center gap-2 border-b border-slate-200 p-2">
          <span className="min-w-0 flex-1 truncate rounded-lg bg-slate-100 px-3 py-2 font-mono text-xs">
            http://localhost/
          </span>
          <button
            type="button"
            aria-label="再読み込み"
            onClick={() => setReloadedActive(nginxActive)}
            className="grid size-9 place-items-center rounded-lg border border-slate-300"
          >
            <ReloadIcon className="size-5" />
          </button>
        </div>
        <div className="grid flex-1 place-items-center p-4 text-center">
          {reloadedActive ? (
            <div>
              <p className="text-lg font-bold">Welcome to nginx!</p>
              <p className="mt-1 text-xs text-slate-500">nginxが応答しています。</p>
            </div>
          ) : (
            <div>
              <p className="font-bold">このサイトにアクセスできません</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                localhost で接続が拒否されました。
                <br />
                Webサーバーが動いていないようです。
              </p>
            </div>
          )}
        </div>
      </div>
    ) : (
      <div className="space-y-2 p-4 text-sm">
        <p className="font-bold">サービスの状態</p>
        <p className="flex items-center justify-between rounded-lg bg-white p-3 font-mono">
          nginx
          <span className={nginxActive ? 'text-green-700' : 'text-slate-500'}>
            {nginxActive ? 'active' : 'inactive'}
          </span>
        </p>
        <p className="text-xs text-slate-400">ログ・ファイル・ネットワークはモックでは未実装です。</p>
      </div>
  );
}
