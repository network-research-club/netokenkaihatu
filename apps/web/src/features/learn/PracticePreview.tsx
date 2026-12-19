import { useEffect, useState } from 'react';
import { api } from './livePractice';

export function PracticePreview({ jobId }: { jobId: string }) {
  const [html, setHtml] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void api<{ html: string }>('/practice/preview/' + encodeURIComponent(jobId), controller.signal)
      .then(result => { if (!controller.signal.aborted) setHtml(result.html); })
      .catch(() => { if (!controller.signal.aborted) setError('このページを開けません。演習と同じアカウントでログインしてください。'); });
    return () => controller.abort();
  }, [jobId]);

  async function confirm() {
    if (!loaded || confirmed || busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/practice/preview/' + encodeURIComponent(jobId) + '/confirm', new AbortController().signal, {});
      setConfirmed(true);
    } catch {
      setError('確認結果を保存できませんでした。もう一度お試しください。');
    } finally { setBusy(false); }
  }

  return <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-4 bg-white p-4 text-slate-900">
    <h1 className="text-lg font-bold">演習ページの表示確認</h1>
    {error && <p role="alert">{error}</p>}
    {!html && !error && <p role="status">VMから取得したページを読み込んでいます…</p>}
    {html && <>
      <iframe title="VMから取得した演習ページ" sandbox="" onLoad={() => setLoaded(true)}
        srcDoc={'<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'">' + html}
        className="min-h-[55dvh] w-full rounded-xl border border-slate-300" />
      <button type="button" onClick={() => void confirm()} disabled={!loaded || busy || confirmed}
        className="rounded-xl bg-blue-700 px-4 py-3 text-white disabled:opacity-70">
        {confirmed ? '確認済み' : '表示を確認した'}
      </button>
      {confirmed && <p role="status">元の演習画面で「確認結果を取得」を押してください。</p>}
    </>}
  </main>;
}
