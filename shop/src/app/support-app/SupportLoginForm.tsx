'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Alert } from '@/ui';
import s from './support-app.module.css';

declare global {
  interface Window {
    AvinaAndroidBridge?: {
      onLoginSuccess?: (token: string, username: string, displayName: string) => void;
      onLogout?: () => void;
      openServerSettings?: () => void;
      isNativePushActive?: () => boolean;
      sendTestNativeNotification?: () => void;
      playAlertSound?: () => void;
    };
  }
}

export function SupportLoginForm() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAndroidApk = typeof window !== 'undefined' && Boolean(window.AvinaAndroidBridge);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (typeof window !== 'undefined' && window.AvinaAndroidBridge) {
        headers['X-Support-App-Client'] = 'android-apk';
      }
      const res = await fetch('/api/support-app/auth/login', {
        method: 'POST',
        headers,
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message || 'نام کاربری یا رمز عبور اشتباه است.');
        return;
      }
      if (data.sessionToken && typeof window !== 'undefined' && window.AvinaAndroidBridge?.onLoginSuccess) {
        window.AvinaAndroidBridge.onLoginSuccess(
          String(data.sessionToken),
          String(data.operator?.username || username.trim()),
          String(data.operator?.displayName || ''),
        );
      }
      router.replace('/support-app');
      router.refresh();
    } catch {
      setError('اتصال به سرور برقرار نشد. اینترنت خود را بررسی کنید.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={s.loginShell}>
      <div className={s.loginCard}>
        <div className={s.brandHeader}>
          <div className={s.brandBadge}>
            <img src="/icons/support-192.png" alt="پشتیبانی آنلاین لومینا" />
          </div>
          <h1 className={s.brandTitle}>پشتیبانی آنلاین لومینا</h1>
          <p className={s.brandSub}>ورود اختصاصی اپراتورها با نام کاربری و رمز عبور تعریف‌شده توسط مدیر</p>
        </div>

        {error && <Alert tone="danger">{error}</Alert>}

        <form className={s.form} onSubmit={submit}>
          <label className={s.field}>
            <span className={s.label}>نام کاربری</span>
            <input
              type="text"
              dir="ltr"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              className={s.input}
              placeholder="operator.username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </label>

          <label className={s.field}>
            <span className={s.label}>رمز عبور</span>
            <input
              type="password"
              dir="ltr"
              autoComplete="current-password"
              className={s.input}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>

          <button type="submit" className={s.submitBtn} disabled={busy}>
            {busy ? 'در حال ورود...' : 'ورود به پنل پشتیبانی'}
          </button>
        </form>

        <div className={s.loginFooter}>
          حساب کاربری ندارید؟ از مدیر فروشگاه بخواهید در بخش «پشتیبانی آنلاین ← اپراتورها» برای شما نام کاربری بسازد.
          {isAndroidApk && (
            <div style={{ marginTop: 10 }}>
              <button
                type="button"
                className={s.bannerBtnGhost}
                onClick={() => window.AvinaAndroidBridge?.openServerSettings?.()}
              >
                ⚙ تنظیم آدرس سرور
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
