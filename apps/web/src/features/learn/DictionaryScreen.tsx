import { useEffect, useState } from 'react';
import { CloseIcon } from './icons';
import { dictionary, dictionaryCategories, type DictionaryCategory, type DictionaryEntry } from './commandDictionary';

type Filter = 'all' | DictionaryCategory;

/** コマンド辞書。2列のカードで一覧し、押すとポップアップで詳しく見せる */
export function DictionaryScreen() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [openEntry, setOpenEntry] = useState<DictionaryEntry | null>(null);

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = dictionary.filter(
    (entry) =>
      (filter === 'all' || entry.category === filter) &&
      words.every((word) => searchText(entry).includes(word)),
  );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <header className="px-5 pb-3 pt-5">
        <p className="text-xs text-slate-500">server assistant</p>
        <h1 className="text-[26px] font-extrabold leading-tight">コマンド辞書</h1>
      </header>

      <div className="px-5">
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 focus-within:border-blue-700">
          <span aria-hidden="true" className="font-mono text-sm text-slate-400">
            $
          </span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="コマンドや意味で探す（例：起動）"
            aria-label="辞書を検索"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-slate-400"
          />
        </label>
      </div>

      <div role="tablist" aria-label="分類" className="flex gap-1.5 overflow-x-auto px-5 py-3">
        {[{ id: 'all' as const, label: 'すべて' }, ...dictionaryCategories].map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[13px] font-bold ${
              filter === item.id ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4">
        <p className="mx-1 mb-2 text-xs text-slate-500">{rows.length}件</p>
        {rows.length > 0 ? (
          <ul className="grid grid-cols-2 gap-2.5">
            {rows.map((entry) => (
              <li key={entry.name}>
                <button
                  type="button"
                  onClick={() => setOpenEntry(entry)}
                  className="flex h-full w-full flex-col items-start gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-left active:bg-slate-50"
                >
                  <CommandName name={entry.name} />
                  <span className="line-clamp-3 text-[13px] leading-5 text-slate-700">{entry.summary}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-400">
            見つかりませんでした
          </p>
        )}
      </div>

      {openEntry && <EntryPopup entry={openEntry} onClose={() => setOpenEntry(null)} />}
    </div>
  );
}

function CommandName({ name, large = false }: { name: string; large?: boolean }) {
  return (
    <span
      className={`max-w-full break-all rounded-md bg-[#0b1220] font-mono font-bold text-green-300 ${
        large ? 'px-2.5 py-1 text-lg' : 'px-2 py-0.5 text-[13px]'
      }`}
    >
      {name}
    </span>
  );
}

/** カードを押したときの詳しい説明。コマンド名・簡単解説・読み方・例・説明の順に出す */
function EntryPopup({ entry, onClose }: { entry: DictionaryEntry; onClose: () => void }) {
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-5" role="dialog" aria-modal="true" aria-label={entry.name}>
      <button type="button" aria-label="閉じる" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div className="relative max-h-full w-full overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <CommandName name={entry.name} large />
          </div>
          <button type="button" onClick={onClose} aria-label="閉じる" className="-mr-1 -mt-1 grid size-9 place-items-center rounded-full text-slate-500 active:bg-slate-100">
            <CloseIcon className="size-5" />
          </button>
        </div>
        <p className="mt-3 text-[15px] font-bold leading-7 text-slate-900">{entry.summary}</p>
        {entry.reading && <p className="mt-1 text-xs text-slate-500">読み方：{entry.reading}</p>}

        <ul className="mt-4 space-y-2 rounded-xl bg-[#0b1220] p-3">
          {entry.examples.map((example) => (
            <li key={example.command}>
              <p className="break-all font-mono text-[13px] text-slate-100">
                <span className="text-green-400">$ </span>
                {example.command}
              </p>
              <p className="mt-0.5 text-xs leading-5 text-slate-400">{example.meaning}</p>
            </li>
          ))}
        </ul>

        {entry.note && <p className="mt-4 text-sm leading-7 text-slate-700">{entry.note}</p>}
      </div>
    </div>
  );
}

function searchText(entry: DictionaryEntry) {
  return [entry.name, entry.reading, entry.summary, entry.note, ...entry.examples.flatMap((example) => [example.command, example.meaning])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}
