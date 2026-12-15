import type { Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { AuthPanel } from './features/auth/AuthPanel';
import { PasswordRecoveryPanel } from './features/auth/PasswordRecoveryPanel';
import { LearnApp } from './features/learn/LearnApp';
import { isSupabaseConfigured, supabase } from './lib/supabase';

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isPreview, setIsPreview] = useState(false);
  const [isRecoveringPassword, setIsRecoveringPassword] = useState(false);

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

    await supabase?.auth.signOut();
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
        onOpenPreview={() => setIsPreview(true)}
      />
    );
  }

  return (
    <LearnApp
      accountLabel={isPreview ? 'ローカルプレビュー（ログインなし）' : (session?.user.email ?? '')}
      onSignOut={() => void handleSignOut()}
    />
  );
}

function LoadingScreen() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#070a12] text-slate-100">
      <p className="font-mono text-xs tracking-[0.2em] text-cyan-300">AUTH / INITIALIZING</p>
    </main>
  );
}
