'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import s from './support-app.module.css';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    out[i] = rawData.charCodeAt(i);
  }
  return out;
}

type PushState = 'unknown' | 'android-native' | 'ios-needs-install' | 'unsupported' | 'prompt' | 'enabled' | 'denied';

export function SupportAppChrome({
  operatorName,
  isAdmin,
  children,
}: {
  operatorName: string;
  isAdmin: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [pushState, setPushState] = useState<PushState>('unknown');
  const [busyPush, setBusyPush] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [dismissInstall, setDismissInstall] = useState(false);

  const detectPushState = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if (window.AvinaAndroidBridge) {
      setPushState('android-native');
      return;
    }
    const ua = navigator.userAgent || '';
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;

    if (isIos && !isStandalone) {
      setPushState('ios-needs-install');
      return;
    }
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setPushState('unsupported');
      return;
    }
    if (Notification.permission === 'denied') {
      setPushState('denied');
      return;
    }
    try {
      const reg = await navigator.serviceWorker.register('/support-sw.js', { scope: '/' });
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        setPushState('enabled');
        // Refresh subscription on backend silently
        const json = existing.toJSON();
        if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
          void fetch('/api/support-app/push/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subscription: { endpoint: json.endpoint, keys: json.keys },
              platform: isIos ? 'ios_pwa' : 'web_pwa',
            }),
          }).catch(() => {});
        }
      } else {
        setPushState('prompt');
      }
    } catch {
      setPushState('unsupported');
    }
  }, []);

  useEffect(() => {
    void detectPushState();
  }, [detectPushState]);

  const enablePush = async () => {
    if (busyPush) return;
    if (pushState === 'android-native') {
      window.AvinaAndroidBridge?.sendTestNativeNotification?.();
      setNotice('نوتیفیکیشن تست اندروید ارسال شد.');
      setTimeout(() => setNotice(null), 3500);
      return;
    }
    setBusyPush(true);
    setNotice(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushState('denied');
        setNotice('دسترسی اعلان توسط مرورگر رد شد. از تنظیمات گوشی اجازه اعلان را فعال کنید.');
        return;
      }
      const vapidRes = await fetch('/api/support-app/push/vapid');
      const vapidData = await vapidRes.json();
      if (!vapidRes.ok || !vapidData.publicKey) {
        setNotice('خطا در دریافت کلید پوش نوتیفیکیشن از سرور.');
        return;
      }
      const reg = await navigator.serviceWorker.register('/support-sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidData.publicKey),
      });
      const json = sub.toJSON();
      const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
      const saveRes = await fetch('/api/support-app/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: { endpoint: json.endpoint, keys: json.keys },
          platform: isIos ? 'ios_pwa' : 'web_pwa',
        }),
      });
      if (!saveRes.ok) {
        setNotice('ذخیره اشتراک پوش با خطا مواجه شد.');
        return;
      }
      setPushState('enabled');
      setNotice('پوش نوتیفیکیشن با موفقیت فعال شد!');
      setTimeout(() => setNotice(null), 4000);
    } catch {
      setNotice('فعال‌سازی پوش نوتیفیکیشن انجام نشد (برای iOS باید HTTPS معتبر و نصب روی صفحه اصلی فعال باشد).');
    } finally {
      setBusyPush(false);
    }
  };

  const sendTestPush = async () => {
    if (pushState === 'android-native') {
      window.AvinaAndroidBridge?.sendTestNativeNotification?.();
      setNotice('نوتیفیکیشن تست روی گوشی ارسال شد.');
      setTimeout(() => setNotice(null), 3000);
      return;
    }
    setBusyPush(true);
    try {
      const res = await fetch('/api/support-app/push/test', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.ok && data.sent > 0) {
        setNotice('اعلان تست ارسال شد — تا لحظاتی دیگر روی گوشی نمایش داده می‌شود.');
      } else {
        setNotice('ابتدا پوش نوتیفیکیشن را روی این دستگاه فعال کنید.');
      }
      setTimeout(() => setNotice(null), 4000);
    } finally {
      setBusyPush(false);
    }
  };

  const logout = async () => {
    await fetch('/api/support-app/auth/logout', { method: 'POST' }).catch(() => {});
    window.AvinaAndroidBridge?.onLogout?.();
    router.replace('/support-app/login');
    router.refresh();
  };

  return (
    <div className={s.appShell}>
      <header className={s.appHeader}>
        <div className={s.appHeaderLeft}>
          <img src="/icons/support-192.png" alt="" className={s.appHeaderLogo} />
          <div style={{ minWidth: 0 }}>
            <p className={s.appHeaderTitle}>پشتیبانی لومینا</p>
            <p className={s.appHeaderSub}>
              {operatorName} · {isAdmin ? 'مدیر پشتیبانی' : 'پشتیبان'}
            </p>
          </div>
        </div>

        <div className={s.appHeaderActions}>
          {pushState === 'enabled' || pushState === 'android-native' ? (
            <button
              type="button"
              className={`${s.headerIconBtn} ${s.headerIconBtnActive}`}
              onClick={() => void sendTestPush()}
              disabled={busyPush}
              title="ارسال اعلان تست"
            >
              🔔 پوش فعال
            </button>
          ) : pushState === 'prompt' ? (
            <button
              type="button"
              className={s.headerIconBtn}
              onClick={() => void enablePush()}
              disabled={busyPush}
            >
              {busyPush ? '...' : '🔔 فعال‌سازی پوش'}
            </button>
          ) : null}

          <button type="button" className={s.headerIconBtn} onClick={() => void logout()}>
            خروج
          </button>
        </div>
      </header>

      {pushState === 'ios-needs-install' && !dismissInstall && (
        <div className={s.bannerBox}>
          <span>
            📲 برای دریافت <strong>پوش نوتیفیکیشن روی آیفون</strong> و اجرای تمام‌صفحه، در Safari روی{' '}
            <strong>Share (⬆️)</strong> بزنید و <strong>Add to Home Screen</strong> را انتخاب کنید.
          </span>
          <button type="button" className={s.bannerBtnGhost} onClick={() => setDismissInstall(true)}>
            بستن
          </button>
        </div>
      )}

      {pushState === 'prompt' && (
        <div className={s.bannerBox}>
          <span>🔔 برای دریافت فوری پیام‌های جدید حتی هنگام بسته بودن برنامه، پوش نوتیفیکیشن را فعال کنید.</span>
          <button type="button" className={s.bannerBtn} onClick={() => void enablePush()} disabled={busyPush}>
            {busyPush ? 'در حال فعال‌سازی...' : 'فعال‌سازی اعلان'}
          </button>
        </div>
      )}

      {notice && (
        <div className={s.bannerBox}>
          <span>{notice}</span>
          <button type="button" className={s.bannerBtnGhost} onClick={() => setNotice(null)}>
            باشه
          </button>
        </div>
      )}

      <main className={s.appBody}>{children}</main>
    </div>
  );
}
