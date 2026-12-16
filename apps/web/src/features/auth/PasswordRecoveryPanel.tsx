import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { AuthLayout, AuthMessage, authCardClass, authInputClass, authLabelClass, authSubmitClass } from './AuthLayout';

export function PasswordRecoveryPanel({ onComplete }: { onComplete: () => void }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    if (!supabase || password !== confirmation) {
      setMessage('確認用パスワードが一致しません。');
      return;
    }

    setIsSubmitting(true);
    const { error } = await supabase.auth.updateUser({ password });
    setIsSubmitting(false);

    if (error) {
      setMessage('パスワードを更新できませんでした。再設定リンクをもう一度取得してください。');
      return;
    }

    onComplete();
  }

  return (
    <AuthLayout title="新しいパスワードを設定" command="passwd" lead="8文字以上の新しいパスワードを入力してください。">
      <form onSubmit={(event) => void handleSubmit(event)} className={authCardClass}>
        <label className="mb-4 block">
          <span className={authLabelClass}>新しいパスワード</span>
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={authInputClass}
          />
        </label>

        <label className="mb-4 block">
          <span className={authLabelClass}>確認</span>
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            className={authInputClass}
          />
        </label>

        {message && <AuthMessage tone="error">{message}</AuthMessage>}

        <button type="submit" disabled={isSubmitting} className={`mt-1 ${authSubmitClass}`}>
          {isSubmitting ? '更新中...' : 'パスワードを更新'}
        </button>
      </form>
    </AuthLayout>
  );
}
