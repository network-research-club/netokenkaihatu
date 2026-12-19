import { useEffect, useRef, useState } from 'react';
import { BackIcon, CheckIcon, ChevronIcon, FlagIcon } from './icons';
import { questionTitle, totalQuestions, type LessonMock } from './mockData';
import { PlayButton } from './PlayButton';
import { getQuestion } from './questions';

/**
 * レッスン詳細。上はクリアした問のコマンド履歴（ターミナル風）、下のシートにステップと問を並べる。
 * 開始は「次は 問N」の右の大きな▶。問の行の小さな▶からは、その問を直接始められる。
 */
/** 上のターミナルに見せる行数。入力待ちの「$」を含めて3行（クリア済みの問は最新の2つ、それより前はスクロール） */
const TERMINAL_ROWS = 3;
const HISTORY_ROWS = TERMINAL_ROWS - 1;

export function LessonDetailScreen({
  lesson,
  justCleared,
  onBack,
  onStartQuestion,
}: {
  lesson: LessonMock;
  /** 直前にクリアした問の番号。履歴の該当行をライムで強調する */
  justCleared?: number;
  onBack: () => void;
  onStartQuestion: (number: number) => void;
}) {
  const total = totalQuestions(lesson);
  const solved = lesson.solvedCount;
  const isCompleted = solved >= total;
  const nextNumber = solved + 1;
  const isPlayable = (number: number) => Boolean(getQuestion(lesson.id, number));
  const minutesPerQuestion = Math.max(1, Math.round(lesson.minutes / total));

  // ステップごとの問の範囲と状態
  let firstNumber = 1;
  const steps = lesson.milestones.map((milestone) => {
    const from = firstNumber;
    const to = from + milestone.questionCount - 1;
    firstNumber = to + 1;
    const state = solved >= to ? 'done' : solved >= from - 1 ? 'current' : 'todo';
    return { ...milestone, from, to, state: state as 'done' | 'current' | 'todo' };
  });
  const currentIndex = steps.findIndex((step) => step.state === 'current');
  const [openIndex, setOpenIndex] = useState(currentIndex);

  const history = lesson.questions.slice(0, solved);
  // 履歴は最新の3行ぶんの高さに固定し、それより前はスクロールで見る。開いたときは最新の行を見せる
  const historyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = historyRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [solved]);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#0b1220]">
      {/* ターミナル風のコマンド履歴 */}
      <section className="px-4 pb-9 pt-4 text-slate-200">
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={onBack} aria-label="レッスン一覧へ戻る" className="text-blue-300">
            <BackIcon className="size-5" />
          </button>
          <h1 className="flex-1 text-base font-bold text-white">{lesson.title}</h1>
          <span className="rounded-md bg-green-400/10 px-2 py-0.5 font-mono text-[13px] text-green-400">
            {solved} / {total}
          </span>
        </div>
        <p className="ml-7.5 mt-1.5 flex items-center gap-1.5 text-xs text-amber-400">
          <FlagIcon className="size-3.5" />
          ゴール：{lesson.goal}
        </p>

        <div className="mt-3 font-mono text-[13px] leading-[1.9]">
          <div
            ref={historyRef}
            aria-label="クリアした問のコマンド"
            tabIndex={history.length > HISTORY_ROWS ? 0 : -1}
            // 3行ぶんの高さで固定。問の数が増えても下のステップの位置が動かない
            className={`flex h-[calc(3*1.9*13px)] flex-col overflow-y-auto overscroll-contain ${
              history.length > HISTORY_ROWS ? '[mask-image:linear-gradient(to_bottom,transparent,black_40%)]' : ''
            }`}
          >
            <div className="mt-auto">
            {/* クリアした問が少ないときも、空のプロンプト「$」で埋めて、いつも「$」が3行並ぶようにする */}
            {Array.from({ length: Math.max(0, HISTORY_ROWS - history.length) }, (_, index) => (
              <p key={`empty-${index}`} className="flex gap-2" aria-hidden="true">
                <span className="text-green-400">$</span>
              </p>
            ))}
            {history.map((question, index) => {
              const number = index + 1;
              const isNew = number === justCleared;
              return (
                <p
                  key={number}
                  className={`flex gap-2 ${isNew ? '-mx-2 rounded-md bg-lime-300/10 px-2' : ''}`}
                >
                  <span className="text-green-400">$</span>
                  <span className="min-w-0 flex-1 truncate">{question.command}</span>
                  <span className={`shrink-0 text-xs ${isNew ? 'text-lime-300' : 'text-slate-600'}`}>問{number} ✓</span>
                </p>
              );
            })}
            {/* 入力待ちのプロンプト。3行の枠の一番下に置く */}
            <p className="flex gap-2">
              <span className="text-green-400">$</span>
              <span className="my-auto inline-block h-4 w-2 animate-pulse bg-slate-200" />
            </p>
            </div>
          </div>
          <p className="text-xs text-blue-300">
            {isCompleted ? '# レッスン完了' : `# 次：${questionTitle(lesson, nextNumber)}`}
          </p>
        </div>
      </section>

      {/* 下のシート */}
      <section className="-mt-5 min-h-0 flex-1 overflow-y-auto rounded-t-3xl bg-slate-50 px-4 pb-5 pt-5">
        {isCompleted ? (
          <p className="rounded-2xl bg-green-50 p-4 text-center text-sm font-bold text-green-800">
            このレッスンは完了しています
          </p>
        ) : (
          <div className="flex items-center justify-between gap-3 pl-1">
            <div className="min-w-0">
              <p className="text-xs font-bold text-blue-700">
                次は 問{nextNumber}・約{minutesPerQuestion}分
              </p>
              <p className="text-[22px] font-extrabold leading-snug">{questionTitle(lesson, nextNumber)}</p>
              {!isPlayable(nextNumber) && <p className="mt-1 text-xs text-slate-400">この問はモックでは未実装です</p>}
            </div>
            <PlayButton
              variant="hero"
              label={`問${nextNumber}をはじめる`}
              onClick={() => onStartQuestion(nextNumber)}
              disabled={!isPlayable(nextNumber)}
            />
          </div>
        )}

        <h2 className="mx-1 mb-2 mt-5 text-xs font-bold tracking-widest text-slate-500">ステップ</h2>
        <ol className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {steps.map((step, index) => {
            const isOpen = openIndex === index;
            return (
              <li key={step.title} className={`border-b border-slate-100 last:border-b-0 ${isOpen ? 'bg-slate-50/60' : ''}`}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIndex(isOpen ? -1 : index)}
                  className="flex w-full items-center gap-2.5 px-3.5 py-3 text-left"
                >
                  <span
                    className={`grid size-[26px] shrink-0 place-items-center rounded-lg text-xs font-extrabold ${
                      step.state === 'done'
                        ? 'bg-green-600 text-white'
                        : step.state === 'current'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {step.state === 'done' ? <CheckIcon className="size-3.5" /> : index + 1}
                  </span>
                  <span
                    className={`flex-1 text-[14.5px] ${
                      step.state === 'done'
                        ? 'text-slate-400'
                        : step.state === 'current'
                          ? 'font-extrabold'
                          : 'font-semibold text-slate-600'
                    }`}
                  >
                    {step.title}
                  </span>
                  {step.state === 'done' ? (
                    <span className="flex items-center gap-0.5 text-[11px] font-bold text-green-600">
                      <CheckIcon className="size-3" />
                      完了
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400">{step.questionCount}問</span>
                  )}
                  <ChevronIcon open={isOpen} className={`size-4 ${isOpen ? 'text-blue-700' : 'text-slate-300'}`} />
                </button>

                {isOpen && (
                  <ul className="pb-2 pl-6 pr-2.5">
                    {Array.from({ length: step.to - step.from + 1 }, (_, offset) => {
                      const number = step.from + offset;
                      const done = number <= solved;
                      const isNext = number === nextNumber;
                      return (
                        <li
                          key={number}
                          className={`flex items-center gap-2.5 rounded-r-xl border-l-2 py-1.5 pl-2.5 pr-1.5 ${
                            isNext ? 'border-blue-700 bg-blue-100' : 'border-slate-200'
                          }`}
                        >
                          <span
                            className={`grid size-[22px] shrink-0 place-items-center rounded-full text-[11px] font-extrabold ${
                              done
                                ? 'bg-green-600 text-white'
                                : isNext
                                  ? 'bg-blue-700 text-white'
                                  : 'bg-slate-100 text-slate-400'
                            }`}
                          >
                            {done ? <CheckIcon className="size-3" /> : number}
                          </span>
                          <span
                            className={`flex-1 text-[13.5px] ${
                              done ? 'text-slate-400' : isNext ? 'font-extrabold' : 'font-semibold text-slate-700'
                            }`}
                          >
                            {questionTitle(lesson, number)}
                          </span>
                          <PlayButton
                            variant={isNext ? 'solid' : 'outline'}
                            label={`問${number}をはじめる`}
                            onClick={() => onStartQuestion(number)}
                            disabled={!isPlayable(number)}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
