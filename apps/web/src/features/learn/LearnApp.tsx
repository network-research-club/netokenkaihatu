import { api, completedQuestions, PracticeSession, type CourseProgress } from './livePractice';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { BookIcon, ListIcon, UserIcon } from './icons';
import { DictionaryScreen } from './DictionaryScreen';
import { LessonDetailScreen } from './LessonDetailScreen';
import { LessonListScreen } from './LessonListScreen';
import { lessons as initialLessons, liveWebServerOutline } from './mockData';
import { PracticeScreen } from './PracticeScreen';
import { getQuestion } from './questions';

type Tab = 'dictionary' | 'lessons' | 'profile';
type LessonsView =
  | { screen: 'list' }
  | { screen: 'detail'; lessonId: string }
  | { screen: 'practice'; lessonId: string; number: number };

const vmStarting = { message: 'VMを確保しています。初回は数分かかることがあります。', canRetry: false };
const vmConnected = { message: '演習VMを確保しました。', canRetry: false };

export function LearnApp({ live, accountLabel, onSignOut }: { live: boolean; accountLabel: string; onSignOut: () => Promise<void> | void }) {
  const [tab, setTab] = useState<Tab>('lessons');
  const [view, setView] = useState<LessonsView>({ screen: 'list' });
  const [lessons, setLessons] = useState(() => live
    ? initialLessons.map(lesson => ({ ...lesson, solvedCount: 0, ...(lesson.id === 'web-server' ? liveWebServerOutline : {}) }))
    : initialLessons);
  const [practiceSession, setPracticeSession] = useState(() => new PracticeSession());
  const [completed, setCompleted] = useState(() => new Set<string>());
  const [accountAction, setAccountAction] = useState('');
  const [accountMessage, setAccountMessage] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [vmStatus, setVmStatus] = useState(vmStarting);
  const [vmAttempt, setVmAttempt] = useState(0);
  const showVmConnected = useCallback(() => setVmStatus(vmConnected), []);

  useEffect(() => {
    if (!live) return;
    let current = true;
    void practiceSession.connect().then(() => {
      if (current) setVmStatus(vmConnected);
    }).catch(error => {
      if (current) {
        setVmStatus({ message: error instanceof Error ? error.message : 'VMを確保できませんでした', canRetry: true });
      }
    });
    return () => { current = false; };
  }, [live, practiceSession, vmAttempt]);

  async function signOut() {
    if (accountAction) return;
    setAccountAction('ログアウト中…');
    setAccountMessage('');
    let released = false;
    try {
      if (live) {
        await practiceSession.end(() => setAccountAction('VMの起動が終わり次第、返却してログアウトします…'));
        released = true;
      }
      await onSignOut();
    } catch (error) {
      if (released) {
        setVmStatus(vmStarting);
        setPracticeSession(new PracticeSession());
      }
      setAccountMessage(error instanceof Error ? error.message : '処理に失敗しました。時間をおいて再試行してください。');
    } finally {
      setAccountAction('');
    }
  }

  function applyProgress(keys: Set<string>) {
    setCompleted(keys);
    let count = 0;
    while (keys.has('question-' + (count + 1))) count++;
    const solvedCount = count;
    setLessons(old => old.map(lesson => lesson.id === 'web-server' ? { ...lesson, solvedCount } : lesson));
  }

  async function resetPractice() {
    if (accountAction || !confirmReset) return;
    setConfirmReset(false);
    setAccountAction('学習履歴と演習VMを初期化しています…');
    setAccountMessage('');
    try {
      await practiceSession.reset();
      applyProgress(new Set());
      setJustCleared(null);
      setView({ screen: 'list' });
      setVmStatus(vmStarting);
      setPracticeSession(new PracticeSession());
      setAccountMessage('学習履歴を初期化しました。新しい演習VMを準備しています。');
    } catch (error) {
      setAccountMessage(error instanceof Error ? error.message : '初期化を確認できませんでした。');
    } finally {
      setAccountAction('');
    }
  }

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    void api<CourseProgress>('/progress', controller.signal).then(progress => {
      if (!controller.signal.aborted) applyProgress(completedQuestions(progress));
    }).catch(() => { if (!controller.signal.aborted) console.warn('進捗を取得できませんでした'); });
    return () => controller.abort();
  }, [live, practiceSession]);
  // 直前にクリアした問。詳細画面の履歴で強調する
  const [justCleared, setJustCleared] = useState<{ lessonId: string; number: number } | null>(null);

  const currentLesson = view.screen !== 'list' ? lessons.find((lesson) => lesson.id === view.lessonId) : undefined;

  const practiceNumber = view.screen === 'practice' ? view.number : 0;
  const practiceQuestion = currentLesson ? getQuestion(currentLesson.id, practiceNumber, live) : undefined;

  if (view.screen === 'practice' && currentLesson && practiceQuestion) {
    return (
      <Frame>
        <PracticeScreen
          live={live && currentLesson.id === 'web-server'}
          session={practiceSession}
          onVmReady={showVmConnected}
          // 問が変わったら画面の状態（ログ・入力中のコマンド）を作り直す
          key={`${currentLesson.id}-${practiceNumber}`}
          lesson={currentLesson}
          questionNumber={practiceNumber}
          question={practiceQuestion}
          hasNextQuestion={Boolean(getQuestion(currentLesson.id, practiceNumber + 1, live))}
          onExit={() => {
            setView({ screen: 'detail', lessonId: currentLesson.id });
          }}
          onSolved={(after) => {
            // 次に解くべき問をクリアしたときだけ進捗を進める（復習や先の問では進めない）
            const isNextInOrder = practiceNumber === currentLesson.solvedCount + 1;
            if (live) {
              applyProgress(new Set([...completed, 'question-' + practiceNumber]));
              setJustCleared({ lessonId: currentLesson.id, number: practiceNumber });
            } else if (isNextInOrder) {
              setLessons((current) =>
                current.map((lesson) =>
                  lesson.id === currentLesson.id ? { ...lesson, solvedCount: lesson.solvedCount + 1 } : lesson,
                ),
              );
              setJustCleared({ lessonId: currentLesson.id, number: practiceNumber });
            }
            setView(
              after === 'next'
                ? { screen: 'practice', lessonId: currentLesson.id, number: practiceNumber + 1 }
                : { screen: 'detail', lessonId: currentLesson.id },
            );
          }}
        />
      </Frame>
    );
  }

  return (
    <Frame>
      {live && (
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
          <p role="status">{vmStatus.message}</p>
          {vmStatus.canRetry && (
            <button
              type="button"
              disabled={Boolean(accountAction)}
              onClick={() => {
                setVmStatus(vmStarting);
                setVmAttempt(attempt => attempt + 1);
              }}
              className="shrink-0 rounded border border-slate-300 px-2 py-1 disabled:opacity-50"
            >
              再試行
            </button>
          )}
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col">
        {tab === 'lessons' &&
          (view.screen === 'detail' && currentLesson ? (
            <LessonDetailScreen
              key={currentLesson.id}
              lesson={currentLesson}
              justCleared={justCleared?.lessonId === currentLesson.id ? justCleared.number : undefined}
              onBack={() => {
                setJustCleared(null);
                setView({ screen: 'list' });
              }}
              onStartQuestion={(number) => setView({ screen: 'practice', lessonId: currentLesson.id, number })}
            />
          ) : (
            <LessonListScreen
              lessons={lessons}
              onOpenLesson={(lessonId) => setView({ screen: 'detail', lessonId })}
              onStartQuestion={(lessonId, number) => setView({ screen: 'practice', lessonId, number })}
            />
          ))}
        {tab === 'dictionary' && <DictionaryScreen />}
        {tab === 'profile' && (
          <Placeholder title="プロフィール" text={accountLabel}>
            <button
              type="button"
              disabled={Boolean(accountAction)}
              onClick={() => void signOut()}
              className="mt-4 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm"
            >
              ログアウト
            </button>
            {(accountAction || accountMessage) && (
              <p role="status" className="mt-3 text-sm text-slate-600">{accountAction || accountMessage}</p>
            )}
            {live ? (
              confirmReset ? (
                <div className="mt-4 max-w-xs rounded-xl border border-rose-300 bg-white p-3 text-sm">
                  <p>「Webサーバー構築」の進捗、コマンド出力、保存したHTMLが消えます。今の演習VMは削除され、新しいVMが作成されます。元には戻せません。</p>
                  <div className="mt-3 flex justify-center gap-2">
                    <button type="button" onClick={() => setConfirmReset(false)} className="rounded-lg border border-slate-300 px-3 py-2">
                      キャンセル
                    </button>
                    <button type="button" onClick={() => void resetPractice()} className="rounded-lg bg-rose-700 px-3 py-2 text-white">
                      初期化する
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" disabled={Boolean(accountAction)} onClick={() => setConfirmReset(true)}
                  className="mt-3 rounded-xl border border-rose-300 bg-white px-4 py-2 text-sm text-rose-800 disabled:opacity-50">
                  学習履歴と演習VMを初期化
                </button>
              )
            ) : (
              <button type="button" onClick={() => setLessons(initialLessons)} className="mt-2 block text-xs text-slate-400 underline">
                モックの進捗を初期状態に戻す
              </button>
            )}
          </Placeholder>
        )}
      </div>

      <nav className="flex justify-around border-t border-slate-200 bg-white pb-5 pt-2.5">
        {[
          { id: 'dictionary' as const, label: '辞書', icon: <BookIcon className="size-6" /> },
          { id: 'lessons' as const, label: 'レッスン', icon: <ListIcon className="size-6" /> },
          { id: 'profile' as const, label: 'プロフィール', icon: <UserIcon className="size-6" /> },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            aria-label={item.label}
            aria-current={tab === item.id ? 'page' : undefined}
            disabled={Boolean(accountAction)}
            onClick={() => {
              if (item.id === 'lessons' && tab === 'lessons') setView({ screen: 'list' });
              setTab(item.id);
            }}
            className={`grid h-11 w-16 place-items-center rounded-xl ${
              tab === item.id ? 'bg-blue-100 text-blue-700' : 'text-slate-400'
            }`}
          >
            {item.icon}
          </button>
        ))}
      </nav>
    </Frame>
  );
}

/** スマホ幅の画面。PCで開いたときは中央に表示する。 */
function Frame({ children }: { children: ReactNode }) {
  return (
    <main className="h-dvh overflow-hidden bg-slate-200 text-slate-900">
      <div className="mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-slate-50 shadow-xl">{children}</div>
    </main>
  );
}

function Placeholder({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <>
      <header className="border-b border-slate-200 bg-white px-4 pb-3 pt-4 text-center">
        <h1 className="text-lg font-bold">{title}</h1>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <p className="text-sm text-slate-500">{text}</p>
        {children}
      </div>
    </>
  );
}
