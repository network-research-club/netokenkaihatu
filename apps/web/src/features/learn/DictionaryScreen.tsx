import { useState } from 'react';
import { dictionary, dictionaryCategories, type DictionaryCategory, type DictionaryEntry } from './commandDictionary';

type Filter = 'all' | DictionaryCategory;

/** コマンド辞書。検索と分類で絞り込み、押すと使い方の例が開く */
export function DictionaryScreen() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [openName, setOpenName] = useState<string | null>(null);

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = dictionary.filter(
    (entry) =>
      (filter === 'all' || entry.category === filter) &&
      words.every((word) => searchText(entry).includes(word)),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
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
          <ul className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {rows.map((entry) => (
              <EntryRow
                key={entry.name}
                entry={entry}
                open={openName === entry.name}
                onToggle={() => setOpenName((current) => (current === entry.name ? null : entry.name))}
              />
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-400">
            見つかりませんでした
          </p>
        )}
      </div>
    </div>
  );
}

function EntryRow({ entry, open, onToggle }: { entry: DictionaryEntry; open: boolean; onToggle: () => void }) {
  const category = dictionaryCategories.find((item) => item.id === entry.category)?.label;
  return (
    <li className="border-b border-slate-100 last:border-b-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3 text-left">
        <span className="mt-0.5 shrink-0 rounded-md bg-[#0b1220] px-2 py-1 font-mono text-[13px] font-bold text-green-300">
          {entry.name}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm leading-6 text-slate-800">{entry.summary}</span>
          {!open && <span className="mt-0.5 block text-[11px] text-slate-400">{category}</span>}
        </span>
        <span aria-hidden="true" className={`mt-1 text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}>
          ›
        </span>
      </button>

      {open && (
        <div className="space-y-3 px-4 pb-4">
          {entry.reading && <p className="text-xs text-slate-500">読み方：{entry.reading}</p>}
          <ul className="space-y-1.5 rounded-xl bg-[#0b1220] p-3">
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
          {entry.note && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-[13px] leading-6 text-amber-900">{entry.note}</p>
          )}
          <p className="flex flex-wrap gap-1.5">
            {entry.usedIn.map((place) => (
              <span key={place} className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-800">
                {place}
              </span>
            ))}
          </p>
        </div>
      )}
    </li>
  );
}

function searchText(entry: DictionaryEntry) {
  return [entry.name, entry.reading, entry.summary, entry.note, ...entry.examples.flatMap((example) => [example.command, example.meaning])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}
