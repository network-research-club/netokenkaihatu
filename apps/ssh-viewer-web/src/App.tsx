import type { Session } from '@supabase/supabase-js';
import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from './lib/supabase';
import { ViewerScreen } from './ViewerScreen';

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setReady(true);
      return;
    }

    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setReady(true);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  if (!ready) return <main className="center-message">認証状態を確認中...</main>;
  if (!supabase) {
    return (
      <main className="center-message error-text">
        Supabaseの公開用設定がありません。モック表示は行いません。
      </main>
    );
  }
  if (!session) return <SignIn />;

  const configuredSupabase = supabase;
  return (
    <ViewerScreen
      session={session}
      onSignOut={() => void configuredSupabase.auth.signOut()}
    />
  );
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;

    setSubmitting(true);
    setError(null);
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
    if (authError) {
      setError('ログインできませんでした。メールアドレスとパスワードを確認してください。');
    }
    setSubmitting(false);
  }

  return (
    <main className="auth-layout">
      <form className="panel auth-panel" onSubmit={(event) => void submit(event)}>
        <p className="eyebrow">READ-ONLY COMMAND VIEWER</p>
        <h1>SSHコマンド<br />ビューアー</h1>
        <p className="muted">
          PCで実行したコマンドの状態と出力だけを表示します。この画面からコマンドは実行できません。
        </p>
        <label>
          メールアドレス
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label>
          パスワード
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        {error && <p className="error-text">{error}</p>}
        <button className="primary-button" disabled={submitting}>
          {submitting ? 'ログイン中...' : 'ログイン'}
        </button>
      </form>
    </main>
  );
}
