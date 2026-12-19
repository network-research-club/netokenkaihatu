import type { ReactNode } from 'react';

/**
 * ログインまわりの画面の共通レイアウト。レッスン詳細と同じ「上が暗いターミナル、下が明るいシート」の構成で、
 * ダッシュボードと色合いをそろえる（地 slate-50、カード白、アクセント blue-700、ターミナル #0b1220）。
 */
export function AuthLayout({
  title,
  command,
  terminal,
  lead,
  children,
}: {
  title: string;
  /** ターミナル行に出すコマンド。画面ごとに変える */
  command: string;
  /** ターミナルの表示を差し替えるとき（コマンドを打ち込む演出つき）。あれば command の代わりに出す */
  terminal?: ReactNode;
  lead: string;
  children: ReactNode;
}) {
  return (
    <main className="min-h-dvh bg-slate-50 text-slate-900">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
        {/* ターミナルの部分が伸びて、入力のシートを画面の下端に寄せる（親指で届きやすく、画面を切り替えても位置がぶれない） */}
        <header className="flex-1 bg-[#0b1220] px-5 pb-11 pt-8 text-slate-200">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-blue-700 font-mono text-sm font-bold text-white">
              &gt;_
            </span>
            <span className="text-sm font-bold text-slate-300">server assistant</span>
          </div>
          <h1 className="mt-7 text-[26px] font-extrabold leading-tight text-white">{title}</h1>
          {terminal ? (
            <>
              <p className="mt-3 text-sm leading-6 text-slate-400">{lead}</p>
              {terminal}
            </>
          ) : (
            <>
              <p className="mt-3 flex items-center gap-2 font-mono text-[13px]">
                <span className="text-green-400">$</span>
                <span className="truncate">{command}</span>
                <span className="inline-block h-4 w-2 shrink-0 animate-pulse bg-slate-200" />
              </p>
              <p className="mt-3 text-sm leading-6 text-slate-400">{lead}</p>
            </>
          )}
        </header>

        <div className="-mt-5 rounded-t-3xl bg-slate-50 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5">{children}</div>
      </div>
    </main>
  );
}

export const authCardClass = 'rounded-2xl border border-slate-200 bg-white p-5';

export const authInputClass =
  'min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-base text-slate-900 outline-none transition-colors focus:border-blue-700 focus:ring-3 focus:ring-blue-100';

export const authLabelClass = 'mb-1.5 block text-xs font-bold text-slate-500';

export const authSubmitClass =
  'min-h-12 w-full rounded-xl bg-blue-700 px-4 py-3 text-[15px] font-bold text-white transition-colors active:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500';

export function AuthMessage({ tone, children }: { tone: 'error' | 'info'; children: ReactNode }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`mb-4 rounded-xl border px-3.5 py-2.5 text-sm ${
        tone === 'error' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-blue-200 bg-blue-50 text-blue-900'
      }`}
    >
      {children}
    </p>
  );
}
