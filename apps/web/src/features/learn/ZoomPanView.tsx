import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { FitIcon, MinusIcon, PlusIcon } from './icons';

const MIN_SCALE = 0.5;
const MAX_SCALE = 4;
const BUTTON_STEP = 1.4;
/** 中身を戻すときに、枠の端から空けておく幅（px） */
const EDGE_GAP = 12;
/** 下端はボタンの列（高さ36px＋余白）に重ならないよう広めに空ける */
const BOTTOM_GAP = 52;

type View = { scale: number; x: number; y: number };
type Point = { x: number; y: number };

const initialView: View = { scale: 1, x: 0, y: 0 };

function clampScale(scale: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** 点 focus（枠内の座標）を動かさずに倍率を変える */
function zoomAt(view: View, nextScale: number, focus: Point): View {
  const scale = clampScale(nextScale);
  const ratio = scale / view.scale;
  return { scale, x: focus.x - (focus.x - view.x) * ratio, y: focus.y - (focus.y - view.y) * ratio };
}

/** 1つの軸で、中身が枠から外れすぎない移動量の範囲に収める */
function clampAxis(offset: number, scale: number, start: number, size: number, frame: number, endGap = EDGE_GAP) {
  const scaledStart = scale * start;
  const scaledEnd = scale * (start + size);
  if (scale * size <= frame - EDGE_GAP - endGap) {
    // 枠より小さいときは、中身全体が枠の中に見えるようにする
    return Math.min(frame - endGap - scaledEnd, Math.max(EDGE_GAP - scaledStart, offset));
  }
  // 枠より大きいときは、枠の端に空きが出すぎないようにする
  return Math.min(EDGE_GAP - scaledStart, Math.max(frame - EDGE_GAP - scaledEnd, offset));
}

/**
 * 中身を拡大縮小・移動できる枠。
 * ＋／−／元に戻すボタン、2本指のピンチと移動、PCではホイールとマウスのドラッグに対応する。
 * 中身が見えなくなるほど動かしたら、指を離したときに近くの見える位置へ戻す。
 * gridSize を渡すと、枠全体に方眼の背景を敷き、拡大縮小・移動に合わせて動かす（模様は className で指定する）。
 */
export function ZoomPanView({
  children,
  label,
  className = '',
  gridSize,
}: {
  children: ReactNode;
  label: string;
  className?: string;
  gridSize?: number;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [view, setViewState] = useState<View>(initialView);
  // イベントの順番どおりに確実に反映するため、最新の表示を参照でも持つ
  const viewRef = useRef<View>(initialView);
  function setView(next: View) {
    viewRef.current = next;
    setViewState(next);
  }
  const [gesturing, setGesturing] = useState(false);
  // 画面に触れている指（マウス）の位置
  const pointers = useRef(new Map<number, Point>());
  // ジェスチャー開始時の状態。指の数が変わるたびに取り直す
  const gesture = useRef<{ view: View; center: Point; distance: number } | null>(null);

  function local(event: { clientX: number; clientY: number }): Point {
    const rect = frameRef.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function frameCenter(): Point {
    const rect = frameRef.current!.getBoundingClientRect();
    return { x: rect.width / 2, y: rect.height / 2 };
  }

  /** 中身が見える範囲に収めた表示。中身の大きさは拡大前の配置から測る */
  function clampView(current: View): View {
    const frame = frameRef.current;
    const content = contentRef.current;
    if (!frame || !content) return current;
    return {
      scale: current.scale,
      x: clampAxis(current.x, current.scale, content.offsetLeft, content.offsetWidth, frame.clientWidth),
      y: clampAxis(current.y, current.scale, content.offsetTop, content.offsetHeight, frame.clientHeight, BOTTOM_GAP),
    };
  }

  function snapshot(current: View) {
    const [a, second] = [...pointers.current.values()];
    const b = second ?? a;
    if (!a || !b) {
      gesture.current = null;
      return;
    }
    gesture.current = {
      view: current,
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.hypot(a.x - b.x, a.y - b.y),
    };
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button')) return;
    // 指が枠の外に出ても追い続ける。取れない環境（合成イベントなど）でも動作は続ける
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // 何もしない
    }
    pointers.current.set(event.pointerId, local(event));
    snapshot(viewRef.current);
    setGesturing(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return;
    pointers.current.set(event.pointerId, local(event));
    const points = [...pointers.current.values()];
    const start = gesture.current;

    const [a, b] = points;
    if (a && b) {
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const zoomed = zoomAt(start.view, start.view.scale * (distance / (start.distance || distance)), start.center);
      // 拡大縮小に加えて、2本指の中心が動いた分だけ移動する
      setView({ ...zoomed, x: zoomed.x + center.x - start.center.x, y: zoomed.y + center.y - start.center.y });
    } else if (event.pointerType === 'mouse') {
      // スマホの1本指では動かさない（2本指で動かす）。マウスはドラッグで動かす
      if (a) setView({ ...start.view, x: start.view.x + a.x - start.center.x, y: start.view.y + a.y - start.center.y });
    }
  }

  function handlePointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    snapshot(viewRef.current);
    if (pointers.current.size === 0) {
      setGesturing(false);
      setView(clampView(viewRef.current));
    }
  }

  // PCのホイール（トラックパッドのピンチを含む）で拡大縮小する。
  // ページのスクロールを止めるため、passive ではないリスナーを直接付ける
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    function handleWheel(event: globalThis.WheelEvent) {
      event.preventDefault();
      const rect = frame!.getBoundingClientRect();
      const focus = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002));
      const current = viewRef.current;
      setView(clampView(zoomAt(current, current.scale * factor, focus)));
    }
    frame.addEventListener('wheel', handleWheel, { passive: false });
    return () => frame.removeEventListener('wheel', handleWheel);
  }, []);

  function zoomBy(factor: number) {
    const current = viewRef.current;
    setView(clampView(zoomAt(current, current.scale * factor, frameCenter())));
  }

  const buttonClass =
    'grid size-9 place-items-center rounded-lg border border-white/15 bg-[#0d2238]/90 text-slate-100 shadow-md backdrop-blur active:bg-[#173455] disabled:opacity-40';

  return (
    <div
      ref={frameRef}
      role="group"
      aria-label={label}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className={`relative h-full w-full touch-none select-none overflow-hidden ${gesturing ? 'cursor-grabbing' : 'cursor-grab'} ${
        gesturing ? '' : 'transition-[background-position,background-size] duration-200'
      } ${className}`}
      style={
        gridSize
          ? {
              // 1枚目が方眼（中身と一緒に動く）、2枚目が全体のぼかし（動かさない）
              backgroundSize: `${gridSize * view.scale}px ${gridSize * view.scale}px, 100% 100%`,
              backgroundPosition: `${view.x}px ${view.y}px, 0 0`,
            }
          : undefined
      }
    >
      <div
        className={`relative grid h-full w-full origin-top-left place-items-center ${gesturing ? '' : 'transition-transform duration-200'}`}
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
      >
        <div ref={contentRef} className="w-full">
          {children}
        </div>
      </div>

      {/* 地図の下の空きに横一列で置き、ファイルの枠に重ならないようにする */}
      <div className="absolute bottom-2 right-3 flex gap-1.5">
        <button
          type="button"
          aria-label="拡大"
          title="拡大"
          disabled={view.scale >= MAX_SCALE}
          onClick={() => zoomBy(BUTTON_STEP)}
          className={buttonClass}
        >
          <PlusIcon className="size-5" />
        </button>
        <button
          type="button"
          aria-label="縮小"
          title="縮小"
          disabled={view.scale <= MIN_SCALE}
          onClick={() => zoomBy(1 / BUTTON_STEP)}
          className={buttonClass}
        >
          <MinusIcon className="size-5" />
        </button>
        <button
          type="button"
          aria-label="元の大きさに戻す"
          title="元の大きさに戻す"
          disabled={view.scale === 1 && view.x === 0 && view.y === 0}
          onClick={() => setView(initialView)}
          className={buttonClass}
        >
          <FitIcon className="size-5" />
        </button>
      </div>
    </div>
  );
}
