import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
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
import { NginxMap } from './NginxMap';
import { totalQuestions, type LessonMock } from './mockData';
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
  lesson,
  questionNumber,
  question,
  hasNextQuestion,
  onExit,
  onSolved,
}: {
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
  const [log, setLog] = useState<LogLine[]>(question.initialLog);
  const [nginx, setNginx] = useState<NginxState>(question.initialState);
  const [showHint, setShowHint] = useState(false);
  const [keyboardMode, setKeyboardMode] = useState(false);
  const [typed, setTyped] = useState('');
  const [clearSheetOpen, setClearSheetOpen] = useState(false);
  const showNginxMap = panel === 'mission' && tool === null && lesson.id === 'web-server';
  const missionRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<HTMLDivElement>(null);
  const solved = question.isSolved(nginx);
  // 復習や先の問を解いても進捗は増えない
  const solvedCount = lesson.solvedCount + (solved && questionNumber === lesson.solvedCount + 1 ? 1 : 0);

  // 左端スワイプで戻る
  const swipeStartX = useRef<number | null>(null);
  const [dragX, setDragX] = useState(0);

  useEffect(() => {
    terminalRef.current?.scrollTo({ top: terminalRef.current.scrollHeight });