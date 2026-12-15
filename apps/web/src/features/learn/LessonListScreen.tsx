import { useState } from 'react';
import { CheckIcon, ChevronIcon, LessonIcon } from './icons';
import { questionTitle, sectionOf, totalQuestions, type LessonMock, type LessonTheme } from './mockData';
import { PlayButton } from './PlayButton';
import { getQuestion } from './questions';

export const themeClasses: Record<LessonTheme, string> = {
  blue: 'bg-blue-100 text-blue-700',
  green: 'bg-green-100 text-green-700',
  amber: 'bg-amber-100 text-amber-700',
  rose: 'bg-rose-100 text-rose-700',
  violet: 'bg-violet-100 text-violet-700',
  slate: 'bg-slate-100 text-slate-500',
};

type Filter = 'all' | 'in_progress' | 'completed';

const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'in_progress', label: '挑戦中' },
  { id: 'completed', label: '完了' },
];

export function LessonListScreen({
  lessons,
  onOpenLesson,
  onStartQuestion,
}: {
  lessons: LessonMock[];
  onOpenLesson: (lessonId: string) => void;
  onStartQuestion: (lessonId: string, number: number) => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');

  const available = lessons.filter((lesson) => !lesson.comingSoon);
  const comingSoon = lessons.filter((lesson) => lesson.comingSoon);
  // 挑戦中を先頭に、完了は後ろに
  const order = { in_progress: 0, recommended: 1, not_started: 2, completed: 3 };
  const rows = available
    .filter((lesson) => filter === 'all' || sectionOf(lesson) === filter)
    .sort((a, b) => order[sectionOf(a)] - order[sectionOf(b)]);
  const continueLesson = available.find((lesson) => sectionOf(lesson) === 'in_progress');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="px-5 pb-3 pt-5">
        <p className="text-xs text-slate-500">server assistant</p>
        <h1 className="text-[26px] font-extrabold leading-tight">レッスン</h1>
      </header>

      <div role="tablist" aria-label="絞り込み" className="mx-5 mb-3 flex rounded-xl bg-slate-200/70 p-1">
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={`flex-1 rounded-lg py-1.5 text-sm font-bold ${
              filter === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {rows.length > 0 ? (
          <ul className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {rows.map((lesson) => (
              <LessonRow key={lesson.id} lesson={lesson} onOpen={() => onOpenLesson(lesson.id)} />
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-400">
            該当するレッスンはありません
          </p>
        )}

        {filter === 'all' && comingSoon.length > 0 && (
          <>
            <h2 className="mx-1 mb-2 mt-5 text-xs font-bold tracking-widest text-slate-500">準備中</h2>
            <ul className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {comingSoon.map((lesson) => (
                <LessonRow key={lesson.id} lesson={lesson} />
              ))}
            </ul>
          </>
        )}
      </div>

      {continueLesson && (
        <ContinueBar
          lesson={continueLesson}
          onOpen={() => onOpenLesson(continueLesson.id)}
          onPlay={() => onStartQuestion(continueLesson.id, continueLesson.solvedCount + 1)}
        />
      )}
    </div>
  );
}

function LessonRow({ lesson, onOpen }: { lesson: LessonMock; onOpen?: () => void }) {
  const section = sectionOf(lesson);
  const total = totalQuestions(lesson);
  const inProgress = section === 'in_progress';
  const completed = section === 'completed';

  const iconClass = lesson.comingSoon
    ? 'bg-slate-100 text-slate-400'
    : inProgress
      ? 'bg-blue-700 text-white'
      : completed
        ? 'bg-green-100 text-green-700'
        : themeClasses[lesson.theme];

  const content = (
    <>
      <span className={`grid size-[46px] shrink-0 place-items-center rounded-[13px] ${iconClass}`}>
        <LessonIcon name={lesson.icon} className="size-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[15px] font-bold ${lesson.comingSoon ? 'text-slate-500' : ''}`}>{lesson.title}</span>
        <span className="block text-xs text-slate-500">
          {lesson.comingSoon ? '近日公開' : `${total}問・約${lesson.minutes}分${inProgress ? '・挑戦中' : ''}`}
        </span>
      </span>
      {lesson.comingSoon ? (
        <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-500">準備中</span>
      ) : inProgress ? (
        <ProgressRing value={lesson.solvedCount} total={total} />
      ) : completed ? (
        <CheckIcon className="size-6 text-green-600" />
      ) : (
        <ChevronIcon open={false} className="size-4 text-slate-300" />
      )}
    </>
  );

  return (
    <li className="border-b border-slate-100 last:border-b-0">
      {onOpen && !lesson.comingSoon ? (
        <button
          type="button"
          onClick={onOpen}
          className={`flex w-full items-center gap-3 px-3.5 py-3 text-left transition active:bg-slate-100 ${
            inProgress ? 'bg-blue-50/60' : ''
          }`}
        >
          {content}
        </button>
      ) : (
        <div aria-disabled="true" className="flex items-center gap-3 px-3.5 py-3">
          {content}
        </div>
      )}
    </li>
  );
}

export function ProgressRing({ value, total, size = 40 }: { value: number; total: number; size?: number }) {
  const stroke = 4.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <span
      className="relative grid shrink-0 place-items-center text-[11px] font-extrabold text-blue-700"
      style={{ width: size, height: size }}
      aria-label={`${value} / ${total}問`}
    >
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#e2e8f0" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(value / total) * circumference} ${circumference}`}
        />
      </svg>
      {value}/{total}
    </span>
  );
}

/** 一覧の下に常駐する「続きから」バー。バーを押すと詳細、▶を押すと次の問をすぐ始める */
function ContinueBar({ lesson, onOpen, onPlay }: { lesson: LessonMock; onOpen: () => void; onPlay: () => void }) {
  const next = lesson.solvedCount + 1;
  const total = totalQuestions(lesson);
  return (
    <div className="px-3 pb-3">
      <div className="relative flex items-center gap-3 overflow-hidden rounded-2xl bg-slate-900 py-2.5 pl-3 pr-2.5 text-white shadow-lg">
        <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-blue-700">
            <LessonIcon name={lesson.icon} className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold">{lesson.title}</span>
            <span className="block truncate text-xs text-white/70">
              問{next}
              {'　'}
              {questionTitle(lesson, next)}
            </span>
          </span>
        </button>
        <PlayButton
          variant="bar"
          label={`問${next}をはじめる`}
          onClick={onPlay}
          disabled={!getQuestion(lesson.id, next)}
        />
        <span className="absolute inset-x-3.5 bottom-1 h-[3px] rounded-full bg-white/15">
          <span
            className="block h-full rounded-full bg-blue-400"
            style={{ width: `${(lesson.solvedCount / total) * 100}%` }}
          />
        </span>
      </div>
    </div>
  );
}
