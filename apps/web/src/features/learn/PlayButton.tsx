import { PlayIcon } from './icons';

/**
 * 再生ボタン（▶）。押している間は、地が暗い緑・三角がライムになる。
 * - hero: 詳細画面の大きな▶。立体で、押すと沈み、周りがライムに光る
 * - bar: 一覧の常駐バーの▶。ライムの細い縁（1.5px）
 * - solid / outline: 問の行の小さな▶。ライムの細い縁（1px）
 */
type Variant = 'hero' | 'bar' | 'solid' | 'outline';

const base =
  'group grid shrink-0 place-items-center rounded-full transition-[translate,scale,box-shadow,background-color,border-color] duration-75 disabled:cursor-not-allowed';

const variants: Record<Variant, string> = {
  hero:
    'mb-1.5 size-[60px] bg-[#04a33a] pl-1 text-white shadow-[inset_0_2px_0_rgba(255,255,255,.25),0_6px_0_#037a2c,0_10px_16px_-6px_rgba(4,120,44,.5)] ' +
    'active:translate-y-[5px] active:bg-[#037a2c] active:shadow-[0_0_0_6px_rgba(190,242,100,.35),0_1px_0_#037a2c] ' +
    'disabled:bg-slate-300 disabled:shadow-[0_6px_0_#cbd5e1]',
  bar:
    'size-11 bg-[#04a33a] pl-0.5 text-white active:scale-[.94] active:bg-[#037a2c] ' +
    'active:shadow-[0_0_0_1.5px_#bef264,0_0_8px_1px_rgba(190,242,100,.4)] disabled:bg-slate-600',
  solid:
    'size-8 bg-[#04a33a] pl-0.5 text-white active:scale-[.92] active:bg-[#037a2c] ' +
    'active:shadow-[0_0_0_1px_#bef264,0_0_6px_1px_rgba(190,242,100,.45)] disabled:bg-slate-300',
  outline:
    'size-8 border-[1.5px] border-green-200 bg-white pl-0.5 text-[#04a33a] active:scale-[.92] active:border-transparent active:bg-[#037a2c] ' +
    'active:shadow-[0_0_0_1px_#bef264,0_0_6px_1px_rgba(190,242,100,.45)] disabled:border-slate-200 disabled:text-slate-300',
};

const iconSize: Record<Variant, string> = {
  hero: 'size-7',
  bar: 'size-4',
  solid: 'size-3.5',
  outline: 'size-3.5',
};

export function PlayButton({
  variant,
  label,
  onClick,
  disabled,
}: {
  variant: Variant;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={disabled ? 'この問はモックでは未実装です' : label}
      onClick={onClick}
      disabled={disabled}
      // iOS Safari で :active を効かせるため
      onTouchStart={() => {}}
      className={`${base} ${variants[variant]}`}
    >
      <PlayIcon className={`${iconSize[variant]} group-active:text-[#bef264] group-disabled:text-current`} />
    </button>
  );
}
