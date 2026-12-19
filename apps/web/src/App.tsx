import type { Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { AuthPanel } from './features/auth/AuthPanel';
import { PasswordRecoveryPanel } from './features/auth/PasswordRecoveryPanel';
import { LearnApp } from './features/learn/LearnApp';
import { PracticePreview } from './features/learn/PracticePreview';
import { isSupabaseConfigured, supabase } from './lib/supabase';

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isPreview, setIsPreview] = useState(false);
  const [isRecoveringPassword, setIsRecoveringPassword] = useState(false);
  const previewJobId = new URLSearchParams(window.location.search).get('practicePreview');

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveringPassword(true);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function handleSignOut() {
    if (isPreview) {
      setIsPreview(false);
      return;
    }

    const result = await supabase?.auth.signOut();
    if (result?.error) throw result.error;
  }

  if (!authReady) {
    return <LoadingScreen />;
  }

  if (isRecoveringPassword) {
    return <PasswordRecoveryPanel onComplete={() => setIsRecoveringPassword(false)} />;
  }

  if (!session && !isPreview) {
    return (
      <AuthPanel
        configured={isSupabaseConfigured}
        onOpenPreview={() => { if (!previewJobId) setIsPreview(true); }}
      />
    );
  }

  if (session && previewJobId) return <PracticePreview key={previewJobId} jobId={previewJobId} />;

  return (
    <LearnApp
      key={isPreview ? "preview" : session?.user.id}
      live={Boolean(session) && !isPreview}
      accountLabel={isPreview ? 'ローカルプレビュー（ログインなし）' : (session?.user.email ?? '')}
      onSignOut={handleSignOut}
    />
  );
}

function LoadingScreen() {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#0b1220] text-slate-200">
      <p className="flex items-center gap-2 font-mono text-[13px]">
        <span className="text-green-400">$</span>
        接続中...
        <span className="inline-block h-4 w-2 animate-pulse bg-slate-200" />
      </p>
    </main>
  );
}
