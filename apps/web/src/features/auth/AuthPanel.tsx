import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuthTerminal } from './AuthTerminal';
import { AuthLayout, AuthMessage, authCardClass, authInputClass, authLabelClass, authSubmitClass } from './AuthLayout';

type AuthMode = 'sign-in' | 'sign-up' | 'forgot-password';

const commands: Record<AuthMode, string> = {
  'sign-in': 'ssh you@server-assistant',
  'sign-up': 'sudo adduser you',
  'forgot-password': 'passwd --reset',
};

/** ボタンを押したときにターミナルに出す、実行中・成功・失敗の行 */
const outputs: Record<AuthMode, { running: string; success: string; failure: string }> = {
  'sign-in': {
    running: 'Connecting to server-assistant ...',
    success: 'Connected. ようこそ！',
    failure: 'Permission denied (password).',
  },
  'sign-up': {
    running: "Adding user `you' ...",
    success: 'Done.',
    failure: 'adduser: アカウントを作成できませんでした',
  },
  'forgot-password': {
    running: 'Sending reset link ...',
    success: 'Sent.',
    failure: 'passwd: 再設定メールを送れませんでした',
  },
};

interface AuthPanelProps {
  configured: boolean;
  onOpenPreview: () => void;
}

export function AuthPanel({ configured, onOpenPreview }: AuthPanelProps) {
  const [mode, setMode] = useState<AuthMode>('sign-in');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const terminal = useAuthTerminal(commands['sign-in']);

  function changeMode(nextMode: AuthMode) {
    if (terminal.animating || isSubmitting) return;
    // ^C で今のコマンドを止め、clear してから次のコマンドを打ち込み、打ち終えたら画面を切り替える
    void terminal.switchTo(commands[nextMode], () => {
      setMode(nextMode);
      setMessage(null);
      setIsError(false);
      setPassword('');
      setPasswordConfirmation('');
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setIsError(false);

    if (!supabase) {
      terminal.run(outputs[mode].running);
      terminal.finish('ssh: connect to host server-assistant port 22: Connection refused', 'error', commands[mode]);
      setIsError(true);
      setMessage('Supabaseの接続情報がまだ設定されていません。');
      return;
    }

    if (mode === 'sign-up' && password !== passwordConfirmation) {
      setIsError(true);
      setMessage('確認用パスワードが一致しません。');
      return;
    }

    setIsSubmitting(true);
    // ボタンを押すと、上のコマンドが実行された風に出力が流れる
    terminal.run(outputs[mode].running);

    try {
      if (mode === 'sign-in') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        terminal.finish(outputs[mode].success, 'success', commands[mode]);
        return;
      }

      if (mode === 'sign-up') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: displayName.trim() || 'Learner' },
            emailRedirectTo: window.location.origin,
          },
        });
        if (error) throw error;

        terminal.finish(data.session ? outputs[mode].success : `${outputs[mode].success} 確認メールを送りました。`, 'success', commands[mode]);
        if (!data.session) {
          setMessage('確認メールを送信しました。メール内のリンクを開いて登録を完了してください。');
        }
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (error) throw error;
      terminal.finish(outputs[mode].success, 'success', commands[mode]);
      setMessage('再設定メールを送信しました。メール内のリンクを開いてください。');
    } catch {
      terminal.finish(outputs[mode].failure, 'error', commands[mode]);
      setIsError(true);
      setMessage(
        mode === 'sign-in'
          ? 'メールアドレスまたはパスワードを確認してください。'
          : '処理を完了できませんでした。しばらく待ってから再度お試しください。',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const title =
    mode === 'sign-in'
      ? 'おかえりなさい'
      : mode === 'sign-up'
        ? 'アカウントを作成'
        : 'パスワードを再設定';

  return (
    <AuthLayout
      title={title}
      command={commands[mode]}
      terminal={terminal.view}
      lead={
        mode === 'sign-in'
          ? '保存した進捗と、あなた専用の学習セッションへ接続します。'
          : mode === 'sign-up'
            ? '進捗を保存し、安全に専用VMを利用するためのアカウントです。'
            : '登録済みのメールアドレスへ再設定リンクを送信します。'
      }
    >
      {/* 開発モードの案内は、下端の入力欄より上に出す */}
      {!configured && (
        <section className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-bold text-amber-700">開発モード</p>
          <p className="mt-1.5 text-sm leading-6 text-slate-600">
            Supabase未設定のため認証送信は無効です。現在のUIはローカルプレビューできます。
          </p>
          <button
            type="button"
            onClick={onOpenPreview}
            className="mt-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 active:bg-slate-100"
          >
            ダッシュボードをプレビュー
          </button>
        </section>
      )}

      <form onSubmit={(event) => void handleSubmit(event)} className={authCardClass}>
        {mode === 'sign-up' && (
          <AuthField
            id="display-name"
            label="表示名"
            type="text"
            value={displayName}
            onChange={setDisplayName}
            autoComplete="nickname"
            maxLength={50}
          />
        )}

        <AuthField
          id="email"
          label="メールアドレス"
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          required
        />

        {mode !== 'forgot-password' && (
          <AuthField
            id="password"
            label="パスワード"
            type="password"
            value={password}
            onChange={setPassword}
            autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
            minLength={8}
            required
          />
        )}

        {mode === 'sign-up' && (
          <AuthField
            id="password-confirmation"
            label="パスワード（確認）"
            type="password"
            value={passwordConfirmation}
            onChange={setPasswordConfirmation}
            autoComplete="new-password"
            minLength={8}
            required
          />
        )}

        {message && <AuthMessage tone={isError ? 'error' : 'info'}>{message}</AuthMessage>}

        <button type="submit" disabled={isSubmitting || !configured || terminal.animating} className={`mt-1 ${authSubmitClass}`}>
          {isSubmitting
            ? '処理中...'
            : mode === 'sign-in'
              ? 'ログイン'
              : mode === 'sign-up'
                ? '登録する'
                : '再設定メールを送る'}
        </button>

        <div className="mt-4 flex items-center justify-between text-[13px]">
          {mode === 'sign-in' ? (
            <>
              <button type="button" onClick={() => changeMode('sign-up')} disabled={terminal.animating} className="font-bold text-blue-700">
                新規登録
              </button>
              <button type="button" onClick={() => changeMode('forgot-password')} disabled={terminal.animating} className="text-slate-500">
                パスワードを忘れた
              </button>
            </>
          ) : (
            <button type="button" onClick={() => changeMode('sign-in')} disabled={terminal.animating} className="font-bold text-blue-700">
              ← ログインへ戻る
            </button>
          )}
        </div>
      </form>

    </AuthLayout>
  );
}

function AuthField({
  id,
  label,
  type,
  value,
  onChange,
  autoComplete,
  required = false,
  minLength,
  maxLength,
}: {
  id: string;
  label: string;
  type: 'text' | 'email' | 'password';
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
}) {
  return (
    <label htmlFor={id} className="mb-4 block">
      <span className={authLabelClass}>{label}</span>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        required={required}
        minLength={minLength}
        maxLength={maxLength}
        className={authInputClass}
      />
    </label>
  );
}
