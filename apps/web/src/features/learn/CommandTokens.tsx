import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Token } from './questions';

/** この距離（px）以上動かしたらドラッグとみなす。それより短ければタップ */
const DRAG_THRESHOLD = 6;
/** 組み立て欄の外側でも、この幅（px）までは欄の中とみなす */
const DROP_MARGIN = 16;
/**
 * この時間（ミリ秒）動かさずに押し続けたら長押しとみなし、簡単解説を出す。
 * 3秒は、ドラッグしようとして少し止まっただけで出ないようにするための目安（根拠のある値ではない）
 */
const LONG_PRESS = 3000;

type Hint = { label: string; text: string; x: number; y: number };

type DragSource = { from: 'palette'; token: Token } | { from: 'row'; token: Token; index: number };

type Drag = {
  source: DragSource;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  /** しきい値を超えて動かしたか（超えるまではタップ扱い） */
  moved: boolean;
};

function withoutSource(tokens: Token[], source: DragSource) {
  return source.from === 'row' ? tokens.filter((_, i) => i !== source.index) : tokens;
}

/**
 * コマンドの組み立て欄とボタンのパレット。
 * - パレットのボタンをタップ：末尾に追加
 * - パレットのボタンを組み立て欄へドラッグ：その位置に追加
 * - 組み立て欄のボタンをドラッグ：欄の中なら並べ替え、欄の外で離すと取り除く
 */
export function CommandBuilder({
  tokens,
  palette,
  onChange,
  classFor,
  hintFor,
}: {
  tokens: Token[];
  palette: Token[];
  onChange: (tokens: Token[]) => void;
  classFor: (token: Token) => string;
  /** ブロックをホバー（マウス）または長押し（指）したときに出す簡単解説 */
  hintFor?: (token: Token) => string | undefined;
}) {
  const [hint, setHint] = useState<Hint | null>(null);
  const longPressTimer = useRef<number | undefined>(undefined);
  // 長押しで解説を出したあとは、指を離しても追加・取り外しをしない
  const longPressed = useRef(false);

  function showHint(element: HTMLElement, token: Token) {
    const text = hintFor?.(token);
    if (!text) return;
    const rect = element.getBoundingClientRect();
    setHint({ label: token.label, text, x: rect.left + rect.width / 2, y: rect.top });
  }

  function hideHint() {
    window.clearTimeout(longPressTimer.current);
    setHint(null);
  }

  const hoverProps = (token: Token) => ({
    onPointerEnter: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse' && !dragRef.current?.moved) showHint(event.currentTarget, token);
    },
    onPointerLeave: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse') hideHint();
    },
  });
  const rowRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  // ドラッグの直後に起きる click でボタンが追加されないようにする
  const suppressClick = useRef(false);
  // window のリスナーから最新の値を読むための参照
  const latest = useRef({ tokens, onChange });
  useEffect(() => {
    latest.current = { tokens, onChange };
  });

  function updateDrag(next: Drag | null) {
    dragRef.current = next;
    setDrag(next);
  }

  function startDrag(event: ReactPointerEvent<HTMLElement>, source: DragSource) {
    if (event.button !== 0 || dragRef.current) return;
    longPressed.current = false;
    if (event.pointerType !== 'mouse') {
      const element = event.currentTarget;
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = window.setTimeout(() => {
        if (dragRef.current?.moved) return;
        longPressed.current = true;
        showHint(element, source.token);
      }, LONG_PRESS);
    }
    updateDrag({
      source,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      moved: false,
    });
  }

  const pointerId = drag?.pointerId;

  // ドラッグ中は画面全体で指の動きを追う
  useEffect(() => {
    if (pointerId === undefined) return;

    function handleMove(event: PointerEvent) {
      const current = dragRef.current;
      if (!current || event.pointerId !== pointerId) return;
      const moved =
        current.moved || Math.hypot(event.clientX - current.startX, event.clientY - current.startY) >= DRAG_THRESHOLD;
      // 動かし始めたら長押しではない。出ていた解説も消してドラッグにする
      if (moved && !current.moved) hideHint();
      updateDrag({ ...current, x: event.clientX, y: event.clientY, moved });
    }

    function handleUp(event: PointerEvent) {
      const current = dragRef.current;
      if (!current || event.pointerId !== pointerId) return;
      updateDrag(null);
      if (!current.moved) {
        window.clearTimeout(longPressTimer.current);
        if (longPressed.current) {
          // 長押しだった：解説を消すだけで、追加・取り外しはしない
          setHint(null);
          suppressClick.current = true;
          window.setTimeout(() => (suppressClick.current = false), 0);
        }
        return; // タップは click に任せる
      }
      suppressClick.current = true;
      window.setTimeout(() => (suppressClick.current = false), 0);

      const { tokens: currentTokens, onChange: change } = latest.current;
      const rest = withoutSource(currentTokens, current.source);
      if (isOverRow(rowRef.current, event.clientX, event.clientY)) {
        const at = insertionIndex(rowRef.current, event.clientX, event.clientY);
        change([...rest.slice(0, at), current.source.token, ...rest.slice(at)]);
      } else if (current.source.from === 'row') {
        change(rest); // 欄の外で離したら取り除く
      }
    }

    function handleCancel(event: PointerEvent) {
      if (event.pointerId !== pointerId) return;
      updateDrag(null);
      window.clearTimeout(longPressTimer.current);
      setHint(null);
    }

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
    };
  }, [pointerId]);

  const dragging = drag?.moved ? drag : null;
  const overRow = dragging ? isOverRow(rowRef.current, dragging.x, dragging.y) : false;
  // ドラッグ中のボタンは元の位置から外して表示し、入る位置に目印を出す
  const shown = dragging ? withoutSource(tokens, dragging.source) : tokens;
  const markerAt = dragging && overRow ? insertionIndex(rowRef.current, dragging.x, dragging.y) : null;
  const removing = dragging?.source.from === 'row' && !overRow;

  const marker = (
    <span aria-hidden="true" className="h-8 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_#67e8f9]" />
  );

  return (
    <>
      <div
        ref={rowRef}
        className={`flex min-h-14 flex-wrap items-center gap-2 border-t px-4 py-2.5 font-mono text-sm text-slate-400 transition-colors ${
          dragging && overRow ? 'border-cyan-400/60 bg-[#13254a]' : 'border-slate-800 bg-[#111b33]'
        }`}
      >
        $
        {shown.map((token, index) => (
          <span key={index} className="contents">
            {markerAt === index && marker}
            <button
              type="button"
              data-token-index={index}
              aria-label={`${token.label} を外す`}
              // ドラッグしていないときは shown と tokens が同じなので、index がそのまま元の番号になる
              onPointerDown={(event) => startDrag(event, { from: 'row', token, index })}
              {...hoverProps(token)}
              onContextMenu={(event) => event.preventDefault()}
              // 動かさずに離したら（タップ）、そのブロックを外す
              onClick={() => {
                if (suppressClick.current) return;
                onChange(tokens.filter((_, i) => i !== index));
              }}
              className={`cursor-grab touch-none select-none rounded-md px-2.5 py-1.5 text-white active:scale-95 ${classFor(token)}`}
            >
              {token.label}
            </button>
          </span>
        ))}
        {markerAt === shown.length && marker}
        {Array.from({ length: Math.max(1, 4 - shown.length) }, (_, index) => (
          <span key={`slot-${index}`} className="h-8 w-12 rounded-md border border-dashed border-slate-600" />
        ))}
      </div>

      <div className="flex flex-wrap gap-2 px-4 py-3">
        {palette.map((token) => (
          <button
            key={token.label}
            type="button"
            onPointerDown={(event) => startDrag(event, { from: 'palette', token })}
            {...hoverProps(token)}
            onContextMenu={(event) => event.preventDefault()}
            onClick={() => {
              if (suppressClick.current) return;
              onChange([...tokens, token]);
            }}
            className={`touch-none select-none rounded-lg px-3 py-2 font-mono text-sm text-white active:scale-95 ${classFor(token)}`}
          >
            {token.label}
          </button>
        ))}
      </div>

      {hint && !dragging && (
        // ブロックの上に出す簡単解説。画面の端からはみ出さないよう、横位置を内側に寄せる
        <span
          role="tooltip"
          className="pointer-events-none fixed left-0 top-0 z-50 w-max max-w-60 rounded-xl bg-white px-3 py-2 text-left text-xs leading-5 text-slate-700 shadow-xl ring-1 ring-slate-200"
          style={{
            transform: `translate(${Math.min(Math.max(hint.x, 128), window.innerWidth - 128)}px, ${hint.y - 8}px) translate(-50%, -100%)`,
          }}
        >
          <span className="mb-0.5 block font-mono text-[13px] font-bold text-slate-900">{hint.label}</span>
          {hint.text}
        </span>
      )}

      {dragging && (
        // 指に付いてくるボタン。欄の外で離すと外れるときは赤くする
        <span
          aria-hidden="true"
          className={`pointer-events-none fixed left-0 top-0 z-50 whitespace-nowrap rounded-md px-2.5 py-1.5 font-mono text-sm text-white shadow-xl ring-2 ${
            removing ? 'bg-red-600/90 ring-red-300' : `${classFor(dragging.source.token)} ring-white/70`
          }`}
          style={{ transform: `translate(${dragging.x}px, ${dragging.y}px) translate(-50%, -130%) scale(1.1)` }}
        >
          {removing ? `${dragging.source.token.label} を外す` : dragging.source.token.label}
        </span>
      )}
    </>
  );
}

/** 指の位置が組み立て欄の上（少しの余白を含む）にあるか */
function isOverRow(row: HTMLElement | null, x: number, y: number) {
  const rect = row?.getBoundingClientRect();
  if (!rect) return false;
  return (
    x >= rect.left - DROP_MARGIN &&
    x <= rect.right + DROP_MARGIN &&
    y >= rect.top - DROP_MARGIN &&
    y <= rect.bottom + DROP_MARGIN
  );
}

/** 指の位置に入れたときの順番。表示中のボタン（ドラッグ中のものを除く）で数える */
function insertionIndex(row: HTMLElement | null, x: number, y: number) {
  let index = 0;
  for (const element of row?.querySelectorAll<HTMLElement>('[data-token-index]') ?? []) {
    const rect = element.getBoundingClientRect();
    // 指より下の行に来たら、そこより前に入れる
    if (y < rect.top) break;
    if (y <= rect.bottom && x < rect.left + rect.width / 2) break;
    index += 1;
  }
  return index;
}
