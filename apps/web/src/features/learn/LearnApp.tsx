import { api, completedQuestions, PracticeSession, type CourseProgress } from './livePractice';
import { useEffect, useState, type ReactNode } from 'react';
import { BookIcon, ListIcon, UserIcon } from './icons';
import { LessonDetailScreen } from './LessonDetailScreen';
import { LessonListScreen } from './LessonListScreen';
import { lessons as initialLessons } from './mockData';
import { PracticeScreen } from './PracticeScreen';
import { getQuestion } from './questions';

type Tab = 'dictionary' | 'lessons' | 'profile';
type LessonsView =
  | { screen: 'list' }
  | { screen: 'detail'; lessonId: string }
  | { screen: 'practice'; lessonId: string; number: number };

export function LearnApp({ live, accountLabel, onSignOut }: { live: boolean; accountLabel: string; onSignOut: () => Promise<void> | void }) {
  const [tab, setTab] = useState<Tab>('lessons');
  const [view, setView] = useState<LessonsView>({ screen: 'list' });
  const [lessons, setLessons] = useState(() => live
    ? initialLessons.map(lesson => ({ ...lesson, solvedCount: 0 })) : initialLessons);
  const [practiceSession, setPracticeSession] = useState(() => new PracticeSession());
  const [completed, setCompleted] = useState(() => new Set<string>());
  const [accountAction, setAccountAction] = useState('');
  const [accountMessage, setAccountMessage] = useState('');

  async function releaseVm(signOut: boolean) {
    if (accountAction) return;
    setAccountAction(signOut ? 'ログアウト中…' : 'VM返却中…');
    setAccountMessage('');
    try {
      if (live) {
        await practiceSession.end();
        setPracticeSession(new PracticeSession());
      }
      if (signOut) await onSignOut();
      else setAccountMessage('VMの返却を受け付けました。次の演習で再確保できます。');
    } catch (error) {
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

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    void api<CourseProgress>('/progress', controller.signal).then(progress => {
      if (!controller.signal.aborted) applyProgress(completedQuestions(progress));
    }).catch(() => { if (!controller.signal.aborted) console.warn('進捗を取得できませんでした'); });
    return () => controller.abort();
  }, [live]);
  // 直前にクリアした問。詳細画面の履歴で強調する
  const [justCleared, setJustCleared] = useState<{ lessonId: string; number: number } | null>(null);

  const currentLesson = view.screen !== 'list' ? lessons.find((lesson) => lesson.id === view.lessonId) : undefined;

  const practiceNumber = view.screen === 'practice' ? view.number : 0;
  const practiceQuestion = currentLesson ? getQuestion(currentLesson.id, practiceNumber) : undefined;

  if (view.screen === 'practice' && currentLesson && practiceQuestion) {
    return (
      <Frame>
        <PracticeScreen
          live={live && currentLesson.id === 'web-server'}
          session={practiceSession}
          // 問が変わったら画面の状態（ログ・入力中のコマンド）を作り直す
          key={`${currentLesson.id}-${practiceNumber}`}
          lesson={currentLesson}
          questionNumber={practiceNumber}
          question={practiceQuestion}
          hasNextQuestion={Boolean(getQuestion(currentLesson.id, practiceNumber + 1))}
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
        {tab === 'dictionary' && <Placeholder title="コマンド辞書" text="辞書の中身はまだ設計していません。" />}
        {tab === 'profile' && (
          <Placeholder title="プロフィール" text={accountLabel}>
            <button
              type="button"
              disabled={Boolean(accountAction)}
              onClick={() => void releaseVm(true)}
              className="mt-4 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm"
            >
              ログアウト
            </button>
            {live && (
              <button
                type="button"
                disabled={Boolean(accountAction)}
                onClick={() => void releaseVm(false)}
                className="mt-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm disabled:opacity-50"
              >
                VMを返却する
              </button>
            )}
            {(accountAction || accountMessage) && (
              <p role="status" className="mt-3 text-sm text-slate-600">{accountAction || accountMessage}</p>
            )}
            <button
              type="button"
              onClick={() => setLessons(initialLessons)}
              className="mt-2 block text-xs text-slate-400 underline"
            >
              モックの進捗を初期状態に戻す
            </button>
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
