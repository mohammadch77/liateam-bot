'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { toFaDigits } from '@/lib/format/number';
import { Alert, Button, Icon } from '@/ui';
import s from './live-chat-panel.module.css';

export type SupportOperatorItem = {
  userId: string;
  username: string;
  displayName: string;
  role: 'admin' | 'support';
  isActive: boolean;
  phone: string | null;
  presence: 'online' | 'away' | 'offline';
  lastLoginAt: string | null;
  createdAt: string;
};

const dateFa = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function fmtDate(iso: string | null): string {
  if (!iso) return 'هنوز وارد نشده';
  try {
    return dateFa.format(new Date(iso));
  } catch {
    return '—';
  }
}

export function OperatorsTab({ isAdmin }: { isAdmin: boolean }) {
  const [items, setItems] = useState<SupportOperatorItem[]>([]);
  const [loading, setLoading] = useState(isAdmin);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  // Create form
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'support' | 'admin'>('support');
  const [phone, setPhone] = useState('');

  // Inline password reset
  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/live-chat/operators', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setItems(data.operators ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const createOperator = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/live-chat/operators', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName,
          username,
          password,
          role,
          phone: phone.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setMsg({ tone: 'danger', text: data.message || 'خطا در ساخت حساب اپراتور.' });
        return;
      }
      setItems((prev) => [data.operator, ...prev]);
      setDisplayName('');
      setUsername('');
      setPassword('');
      setPhone('');
      setRole('support');
      setMsg({
        tone: 'success',
        text: `اپراتور «${data.operator.displayName}» با نام کاربری ${data.operator.username} ساخته شد و اکنون می‌تواند در اپلیکیشن وارد شود.`,
      });
    } catch {
      setMsg({ tone: 'danger', text: 'خطا در ارتباط با سرور.' });
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (op: SupportOperatorItem) => {
    setMsg(null);
    const res = await fetch(`/api/admin/live-chat/operators/${op.userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !op.isActive }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setMsg({ tone: 'danger', text: data.message || 'خطا در تغییر وضعیت اپراتور.' });
      return;
    }
    setItems((prev) => prev.map((x) => (x.userId === op.userId ? data.operator : x)));
    setMsg({
      tone: 'success',
      text: data.operator.isActive ? 'حساب اپراتور فعال شد.' : 'حساب اپراتور غیرفعال شد و نشست‌های فعلی او بسته شد.',
    });
  };

  const submitPasswordReset = async (userId: string) => {
    if (resetPassword.length < 4) {
      setMsg({ tone: 'danger', text: 'رمز عبور جدید باید حداقل ۴ کاراکتر باشد.' });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/live-chat/operators/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: resetPassword }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setMsg({ tone: 'danger', text: data.message || 'خطا در تغییر رمز عبور.' });
        return;
      }
      setResetId(null);
      setResetPassword('');
      setMsg({ tone: 'success', text: 'رمز عبور اپراتور با موفقیت تغییر کرد.' });
    } finally {
      setBusy(false);
    }
  };

  const removeOperator = async (op: SupportOperatorItem) => {
    if (!window.confirm(`حساب اپراتور «${op.displayName}» (${op.username}) حذف شود؟`)) return;
    setMsg(null);
    const res = await fetch(`/api/admin/live-chat/operators/${op.userId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setMsg({ tone: 'danger', text: data.message || 'خطا در حذف اپراتور.' });
      return;
    }
    setItems((prev) => prev.filter((x) => x.userId !== op.userId));
    setMsg({ tone: 'success', text: 'حساب اپراتور حذف شد.' });
  };

  const copySupportUrl = async () => {
    const url = `${window.location.origin}/support-app`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      window.prompt('آدرس وب‌اپلیکیشن پشتیبانی:', url);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Mobile App & APK Download Card */}
      <div className={s.cardBox}>
        <h2 className={s.sectionTitle}>اپلیکیشن موبایل پشتیبانی (آیفون PWA + اندروید APK)</h2>
        <p className={s.muted} style={{ lineHeight: 1.7 }}>
          اپراتورها روی گوشی فقط با <strong>نام کاربری و رمز عبوری</strong> که مدیر در پایین می‌سازد وارد می‌شوند،
          تمام امکانات پنل دسکتاپ را در اختیار دارند و پیام‌های جدید را با <strong>پوش نوتیفیکیشن فوری</strong> دریافت می‌کنند.
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 12,
          }}
        >
          <div className={s.visitorMiniCard}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14 }}>
              <Icon name="sms" size={20} />
              نسخه وب‌اپلیکیشن آیفون (iOS PWA)
            </div>
            <p className={s.muted} style={{ margin: 0, fontSize: 12.5, lineHeight: 1.6 }}>
              آدرس زیر را در <strong>Safari</strong> آیفون باز کنید، روی دکمه <strong>Share</strong> بزنید و گزینه{' '}
              <strong>Add to Home Screen</strong> را انتخاب کنید تا مانند اپلیکیشن اصلی با پوش نوتیفیکیشن اجرا شود.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a
                href="/support-app"
                target="_blank"
                rel="noopener noreferrer"
                className={s.miniBtn}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  textDecoration: 'none',
                  background: 'var(--color-primary)',
                  color: '#fff',
                  borderColor: 'transparent',
                }}
              >
                باز کردن وب‌اپ پشتیبانی
              </a>
              <button type="button" className={s.miniBtn} onClick={() => void copySupportUrl()}>
                {copiedUrl ? '✓ لینک کپی شد' : 'کپی لینک /support-app'}
              </button>
            </div>
          </div>

          <div className={s.visitorMiniCard}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14 }}>
              <Icon name="bolt" size={20} />
              نسخه اندروید (فایل نصب APK)
            </div>
            <p className={s.muted} style={{ margin: 0, fontSize: 12.5, lineHeight: 1.6 }}>
              اپلیکیشن اختصاصی اندروید با سرویس پوش نوتیفیکیشن بومی (حتی در پس‌زمینه و بدون نیاز به سرویس گوگل)، ضبط ویس،
              ارسال فایل و قابلیت تغییر آدرس سرور پس از انتقال هاست.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a
                href="/downloads/lumina-support.apk"
                download="lumina-support.apk"
                className={s.miniBtn}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  textDecoration: 'none',
                  background: '#166534',
                  color: '#fff',
                  borderColor: 'transparent',
                }}
              >
                ⬇ دانلود فایل APK پشتیبانی لومینا (نسخه جدید)
              </a>
            </div>
          </div>
        </div>
      </div>

      {!isAdmin ? (
        <Alert tone="warning">مدیریت حساب‌های کاربری اپراتورها فقط برای نقش مدیر کل فروشگاه فعال است.</Alert>
      ) : (
        <div className={s.twoColGrid}>
          {/* Create Operator Form */}
          <form className={s.cardBox} onSubmit={createOperator}>
            <h2 className={s.sectionTitle}>ساخت حساب اپراتور جدید</h2>
            {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
            <div className={s.formGrid}>
              <div className={s.fieldCol}>
                <label>نام نمایشی اپراتور</label>
                <input
                  className={s.input}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="مثلاً: سارا محمدی"
                  required
                  minLength={2}
                  maxLength={80}
                />
              </div>

              <div className={s.fieldCol}>
                <label>نام کاربری ورود (انگلیسی، بدون فاصله)</label>
                <input
                  className={s.input}
                  dir="ltr"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                  placeholder="sara.support"
                  required
                  minLength={3}
                  maxLength={40}
                />
              </div>

              <div className={s.fieldCol}>
                <label>رمز عبور</label>
                <input
                  type="text"
                  dir="ltr"
                  className={s.input}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="حداقل ۴ کاراکتر"
                  required
                  minLength={4}
                  maxLength={128}
                />
              </div>

              <div className={s.fieldCol}>
                <label>سطح دسترسی</label>
                <select
                  className={s.selectField}
                  value={role}
                  onChange={(e) => setRole(e.target.value === 'admin' ? 'admin' : 'support')}
                >
                  <option value="support">پشتیبان (پاسخ‌گویی، انتقال، پاسخ‌های آماده)</option>
                  <option value="admin">مدیر پشتیبانی (دسترسی کامل + تنظیمات و اپراتورها)</option>
                </select>
              </div>

              <div className={s.fieldCol}>
                <label>شماره موبایل (اختیاری)</label>
                <input
                  dir="ltr"
                  className={s.input}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="09..."
                />
              </div>
            </div>
            <div>
              <Button type="submit" disabled={busy}>
                {busy ? 'در حال ثبت...' : 'ساخت حساب اپراتور'}
              </Button>
            </div>
          </form>

          {/* Operators List */}
          <div className={s.cardBox}>
            <h2 className={s.sectionTitle}>اپراتورهای ثبت‌شده ({toFaDigits(items.length)})</h2>
            {loading ? (
              <div className={s.emptyState}>در حال بارگذاری...</div>
            ) : items.length === 0 ? (
              <div className={s.emptyState}>
                هنوز اپراتوری ساخته نشده است. از فرم کنار اولین نام کاربری و رمز عبور را بسازید.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {items.map((op) => (
                  <div
                    key={op.userId}
                    className={s.visitorMiniCard}
                    style={{ opacity: op.isActive ? 1 : 0.72 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <div>
                        <strong style={{ fontSize: 14 }}>{op.displayName}</strong>{' '}
                        <span
                          dir="ltr"
                          style={{
                            fontSize: 12,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: 'var(--color-white)',
                            border: '1px solid var(--color-line)',
                          }}
                        >
                          @{op.username}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
                        <span
                          style={{
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: op.role === 'admin' ? 'var(--color-blush)' : '#f1f5f9',
                            color: op.role === 'admin' ? 'var(--color-primary)' : '#334155',
                            fontWeight: 600,
                          }}
                        >
                          {op.role === 'admin' ? 'مدیر' : 'پشتیبان'}
                        </span>
                        <span style={{ color: op.isActive ? '#15803d' : '#b91c1c', fontWeight: 600 }}>
                          {op.isActive ? '● فعال' : '○ غیرفعال'}
                        </span>
                      </div>
                    </div>

                    <div className={s.muted} style={{ fontSize: 12, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                      <span>آخرین ورود: {fmtDate(op.lastLoginAt)}</span>
                      {op.phone && <span>موبایل: {toFaDigits(op.phone)}</span>}
                    </div>

                    {resetId === op.userId ? (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <input
                          type="text"
                          dir="ltr"
                          className={s.input}
                          style={{ flex: 1, minWidth: 140 }}
                          placeholder="رمز عبور جدید..."
                          value={resetPassword}
                          onChange={(e) => setResetPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          className={s.miniBtn}
                          style={{ background: 'var(--color-primary)', color: '#fff', borderColor: 'transparent' }}
                          onClick={() => void submitPasswordReset(op.userId)}
                          disabled={busy}
                        >
                          ذخیره رمز
                        </button>
                        <button
                          type="button"
                          className={s.miniBtn}
                          onClick={() => {
                            setResetId(null);
                            setResetPassword('');
                          }}
                        >
                          انصراف
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className={s.miniBtn}
                          onClick={() => {
                            setResetId(op.userId);
                            setResetPassword('');
                          }}
                        >
                          تغییر رمز عبور
                        </button>
                        <button type="button" className={s.miniBtn} onClick={() => void toggleActive(op)}>
                          {op.isActive ? 'غیرفعال کردن' : 'فعال کردن'}
                        </button>
                        <button
                          type="button"
                          className={`${s.miniBtn} ${s.miniBtnDanger}`}
                          onClick={() => void removeOperator(op)}
                        >
                          حذف
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
