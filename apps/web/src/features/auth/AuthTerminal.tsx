import { useEffect, useRef, useState } from 'react';

/** 1文字を打つ間隔（ミリ秒） */
const TYPE_DELAY = 28;
/** Enter を押したあと、次へ進むまでの間 */
const ENTER_PAUSE = 140;

export type TerminalTone = 'prompt' | 'output' | 'success' | 'error';

interface TerminalLine {
  text: string;
  tone: TerminalTone;
}

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * ログインまわりの画面の上に出す、ターミナル風の表示。
 * 画面を切り替えるときは「^C で中断 → clear → 次のコマンドを打つ」、ボタンを押したときは結果の行を足す。
 */
export function useAuthTerminal(initialCommand: string) {
  const [lines, setLines] = useState<TerminalLine[]>([]);
  const [typing, setTyping] = useState(initialCommand);
  const [animating, setAnimating] = useState(false);
  const typingRef = useRef(initialCommand);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  function setTyped(text: string) {
    typingRef.current = text;
    setTyping(text);
  }

  async function type(text: string) {
    for (let i = 1; i <= text.length; i++) {
      if (!alive.current) return;
      setTyped(text.slice(0, i));
      await sleep(TYPE_DELAY);
    }
  }

  /** 今の行を ^C で止め、clear で消してから、次のコマンドを打ち込む。打ち終えたら onSwitch を呼ぶ */
  async function switchTo(command: string, onSwitch: () => void) {
    if (animating) return;
    if (prefersReducedMotion()) {
      setLines([]);
      setTyped(command);
      onSwitch();
      return;
    }
    setAnimating(true);
    // 更新関数は後から呼ばれるので、打ちかけの文字は先に取っておく
    const interrupted = `${typingRef.current}^C`;
    setLines((current) => [...current, { text: interrupted, tone: 'prompt' }]);
    setTyped('');
    await sleep(ENTER_PAUSE);
    await type('clear');
    await sleep(ENTER_PAUSE);
    if (!alive.current) return;
    setLines([]);
    setTyped('');
    await sleep(ENTER_PAUSE / 2);
    await type(command);
    await sleep(ENTER_PAUSE);
    if (!alive.current) return;
    onSwitch();
    setAnimating(false);
  }

  /** ボタンを押したとき。今のコマンドを実行した行にして、出力を足す */
  function run(output: string) {
    const command = typingRef.current;
    setLines((current) => [...current, { text: command, tone: 'prompt' }, { text: output, tone: 'output' }]);
    setTyped('');
  }

  /** 実行結果の行を足し、次のプロンプトに元のコマンドを戻す */
  function finish(output: string, tone: TerminalTone, nextCommand: string) {
    setLines((current) => [...current, { text: output, tone }]);
    setTyped(nextCommand);
  }

  const view = (
    <div aria-live="polite" className="mt-3 space-y-0.5 font-mono text-[13px] leading-6">
      {lines.map((line, index) => (
        <p key={index} className={`break-all ${toneClass[line.tone]}`}>
          {line.tone === 'prompt' && <span className="text-green-400">$ </span>}
          {line.text}
        </p>
      ))}
      <p className="flex items-center gap-2">
        <span className="text-green-400">$</span>
        <span className="min-w-0 break-all">{typing}</span>
        <span className="inline-block h-4 w-2 shrink-0 animate-pulse bg-slate-200" />
      </p>
    </div>
  );

  return { view, animating, switchTo, run, finish };
}

const toneClass: Record<TerminalTone, string> = {
  prompt: 'text-slate-400',
  output: 'text-slate-300',
  success: 'text-green-400',
  error: 'text-rose-300',
};
