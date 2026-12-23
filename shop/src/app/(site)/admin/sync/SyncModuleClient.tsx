'use client';

import { useState, type FormEvent } from 'react';
import { formatToman } from '@/lib/format/money';
import { toFaDigits } from '@/lib/format/number';
import type { SyncDashboardData } from '@/server/services/sync-admin.service';
import { Alert, Button } from '@/ui';

type SyncTab = 'overview' | 'schedule' | 'bots' | 'runs' | 'orders';

const dateFa = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function fmtDate(iso: string | null | undefined) {
  if (!iso) return '—';
  try {
    return dateFa.format(new Date(iso));
  } catch {
    return '—';
  }
}

function isRecent(iso: string | null | undefined, maxMs = 180_000): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) && Date.now() - t < maxMs;
}

const cardStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  border: '1px solid var(--color-line)',
  borderRadius: 18,
  padding: 18,
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
};

const inputStyle: React.CSSProperties = {
  padding: '9px 12px',
  borderRadius: 10,
  border: '1px solid var(--color-line-strong)',
  background: '#fff',
  fontFamily: 'inherit',
  fontSize: 13.5,
  width: '100%',
};

export function SyncModuleClient({ initial }: { initial: SyncDashboardData }) {
  const [data, setData] = useState<SyncDashboardData>(initial);
  const [tab, setTab] = useState<SyncTab>('overview');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [invite, setInvite] = useState<{ code: string; expiresAt: string; role: string } | null>(null);

  // Schedule form states
  const workerSched = (data.status.worker?.value?.schedule as { windows?: Array<{ name: string; from: string; minutes?: Record<string, number> }> } | undefined);
  const dayWin = workerSched?.windows?.find((w) => w.name === 'day');
  const eveWin = workerSched?.windows?.find((w) => w.name === 'evening');
  const nightWin = workerSched?.windows?.find((w) => w.name === 'night');

  const [dayStart, setDayStart] = useState(String(data.syncSettings.day_start ?? dayWin?.from ?? '07:00'));
  const [eveningStart, setEveningStart] = useState(String(data.syncSettings.evening_start ?? eveWin?.from ?? '19:00'));
  const [nightStart, setNightStart] = useState(String(data.syncSettings.night_start ?? nightWin?.from ?? '23:00'));
  const [dayCatalog, setDayCatalog] = useState(String(data.syncSettings.day_catalog_minutes ?? dayWin?.minutes?.catalog ?? 60));
  const [eveCatalog, setEveCatalog] = useState(String(data.syncSettings.evening_catalog_minutes ?? eveWin?.minutes?.catalog ?? 240));
  const [dayHero, setDayHero] = useState(String(data.syncSettings.day_hero_minutes ?? dayWin?.minutes?.hero ?? 60));
  const [dayDetails, setDayDetails] = useState(String(data.syncSettings.day_details_minutes ?? dayWin?.minutes?.details ?? 180));

  // Numeric bot settings
  const [limitedStock, setLimitedStock] = useState(String(data.settings.limitedStock ?? 5));
  const [priceJumpPct, setPriceJumpPct] = useState(String(Math.round(Number(data.settings.priceJumpLimit ?? 0.5) * 100)));

  const postAction = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setMsg({ tone: 'danger', text: json.message || 'عملیات ناموفق بود.' });
        return null;
      }
      if (json.data) setData(json.data);
      if (json.message) setMsg({ tone: 'success', text: json.message });
      return json;
    } catch {
      setMsg({ tone: 'danger', text: 'خطا در ارتباط با سرور.' });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/sync', { cache: 'no-store' });
      const json = await res.json();
      if (res.ok && json.ok && json.data) setData(json.data);
    } finally {
      setBusy(false);
    }
  };

  const workerVal = data.status.worker?.value ?? {};
  const sessionVal = data.status.session?.value ?? {};
  const baleVal = data.status.messenger_bale?.value ?? {};
  const tgVal = data.status.messenger_telegram?.value ?? {};
  const ordersVal = data.status.orders?.value ?? {};

  const paused = Boolean(data.syncSettings.paused ?? workerVal.paused);
  const baleEnabled = Boolean(data.settings.baleEnabled);
  const telegramEnabled = Boolean(data.settings.telegramEnabled);
  const dailyOnly = data.settings.syncDailyReportOnly !== false;
  const ordersDryRun = data.settings.ordersDryRun !== false;

  const saveScheduleForm = async (e: FormEvent) => {
    e.preventDefault();
    await postAction({
      action: 'save_schedule',
      windows: { day_start: dayStart, evening_start: eveningStart, night_start: nightStart },
      intervals: {
        day_catalog_minutes: Number(dayCatalog),
        evening_catalog_minutes: Number(eveCatalog),
        day_hero_minutes: Number(dayHero),
        evening_hero_minutes: Number(dayHero),
        day_details_minutes: Number(dayDetails),
        evening_details_minutes: Number(dayDetails),
      },
    });
  };

  const saveNumericSettings = async (e: FormEvent) => {
    e.preventDefault();
    await postAction({ action: 'save_setting', key: 'limitedStock', value: Number(limitedStock) });
    await postAction({ action: 'save_setting', key: 'priceJumpLimit', value: Math.max(0.05, Number(priceJumpPct) / 100) });
  };

  const generateInvite = async (role: 'admin' | 'viewer') => {
    const res = await postAction({ action: 'create_invite', role });
    if (res?.invite) {
      setInvite({ code: res.invite.code, expiresAt: res.invite.expiresAt, role });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div style={{ ...cardStyle, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>مدیریت جامع ربات همگام‌سازی و سفارش‌گذار لومینا</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' }}>
            کنترل زنده همگام‌سازی کاتالوگ لیاتیم، زمان‌بندی، ربات‌های بله/تلگرام، تاریخچه اجراها و صف سفارش‌های لیاتیم
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button variant="outline" onClick={() => void refresh()} disabled={busy}>
            به‌روزرسانی وضعیت
          </Button>
          <Button
            onClick={() => void postAction({ action: 'manual_run' })}
            disabled={busy || data.pendingManualRun}
          >
            {data.pendingManualRun ? '⏳ اجرای دستی در صف است...' : '🔄 اجرای دستی همگام‌سازی الان'}
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {([
          ['overview', 'نمای کلی و سلامت'],
          ['schedule', 'زمان‌بندی و پنجره‌ها'],
          ['bots', 'تنظیمات و ربات بله/تلگرام'],
          ['runs', `اجراها و تغییرات (${toFaDigits(data.runs.length)})`],
          ['orders', `سفارش‌های لیاتیم (${toFaDigits(data.botOrders.length)})`],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            style={{
              height: 38,
              padding: '0 15px',
              borderRadius: 999,
              border: tab === key ? '1.5px solid var(--color-primary)' : '1px solid var(--color-line)',
              background: tab === key ? 'var(--color-blush)' : 'var(--color-white)',
              color: tab === key ? 'var(--color-primary)' : 'var(--color-ink-2)',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
            {[
              {
                label: 'سرویس همگام‌سازی (Worker)',
                val: isRecent(String(workerVal.heartbeat ?? '')) ? (paused ? '⏸ متوقف موقت' : '✅ فعال') : '❌ خاموش/بی‌پاسخ',
                sub: `پنجره فعلی: ${String(workerVal.window ?? '—')}`,
              },
              {
                label: 'اتصال به حساب لیاتیم',
                val: sessionVal.ok === false ? '❌ نیاز به بررسی' : '✅ متصل',
                sub: `انقضا: ${fmtDate(String(sessionVal.expires_at ?? ''))}`,
              },
              {
                label: 'سرویس سفارش‌گذار لیاتیم',
                val: isRecent(String(ordersVal.heartbeat ?? '')) ? '✅ فعال' : '❌ متوقف',
                sub: ordersVal.dry_run ? '🧪 حالت آزمایشی (Dry-Run)' : '⚡ ثبت واقعی تا مرحله پرداخت',
              },
              {
                label: 'ربات بله / تلگرام',
                val: `بله: ${baleVal.ok ? '✅' : '○'} · تلگرام: ${tgVal.ok ? '✅' : '○'}`,
                sub: dailyOnly ? '☀️ حالت گزارش روزانه + نوتیف خرید' : '🔔 حالت اعلان‌های لحظه‌ای',
              },
            ].map((k) => (
              <div key={k.label} style={cardStyle}>
                <span style={{ fontSize: 12.5, color: 'var(--color-muted)', fontWeight: 700 }}>{k.label}</span>
                <strong style={{ fontSize: 16 }}>{k.val}</strong>
                <span style={{ fontSize: 12, color: 'var(--color-ink-2)' }}>{k.sub}</span>
              </div>
            ))}
          </div>

          {/* Catalog KPIs */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>وضعیت کاتالوگ همگام‌شده</h2>
              <button
                type="button"
                disabled={busy}
                onClick={() => void postAction({ action: 'save_schedule', paused: !paused })}
                style={{
                  padding: '8px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--color-line-strong)',
                  background: paused ? '#166534' : '#fff',
                  color: paused ? '#fff' : 'var(--color-ink)',
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                }}
              >
                {paused ? '▶️ ازسرگیری همگام‌سازی خودکار' : '⏸ توقف موقت همگام‌سازی خودکار'}
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
              {[
                ['کل محصولات', data.catalogStats.total],
                ['قابل فروش', data.catalogStats.sellable],
                ['ناموجود', data.catalogStats.outOfStock],
                ['کم‌موجودی', data.catalogStats.lowStock],
                ['بنرهای صفحه اصلی', data.catalogStats.heroSlides],
              ].map(([l, v]) => (
                <div
                  key={String(l)}
                  style={{ padding: 12, borderRadius: 12, background: 'var(--color-surface)', border: '1px solid var(--color-line)' }}
                >
                  <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{l}</div>
                  <div style={{ fontSize: 20, fontWeight: 800 }}>{toFaDigits(Number(v))}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Next runs */}
          <div style={cardStyle}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>برنامه اجراهای بعدی</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              {data.schedule.map((sc) => (
                <div
                  key={sc.task}
                  style={{ padding: 12, borderRadius: 12, background: 'var(--color-surface)', border: '1px solid var(--color-line)', fontSize: 13 }}
                >
                  <strong>
                    {sc.task === 'catalog'
                      ? '📦 قیمت و موجودی (Catalog)'
                      : sc.task === 'hero'
                        ? '🖼 بنرهای صفحه اصلی (Hero)'
                        : '📝 جزئیات و عکس‌ها (Details)'}
                  </strong>
                  <div style={{ marginTop: 6, color: 'var(--color-muted)' }}>اجرای بعدی: {fmtDate(sc.nextRunAt)}</div>
                  <div style={{ color: 'var(--color-muted)' }}>آخرین اجرا: {fmtDate(sc.lastRunAt)} ({sc.lastStatus ?? '—'})</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SCHEDULE */}
      {tab === 'schedule' && (
        <form style={cardStyle} onSubmit={saveScheduleForm}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>پنجره‌های زمانی و فاصله اجرای همگام‌سازی (به وقت تهران)</h2>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>
            این تنظیمات مستقیماً در دیتابیس ربات ذخیره می‌شوند و با ربات بله/تلگرام کاملاً همگام هستند.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
              شروع پنجره روز (HH:MM)
              <input dir="ltr" style={inputStyle} value={dayStart} onChange={(e) => setDayStart(e.target.value)} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
              شروع پنجره عصر (HH:MM)
              <input dir="ltr" style={inputStyle} value={eveningStart} onChange={(e) => setEveningStart(e.target.value)} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
              شروع خواب شبانه (HH:MM)
              <input dir="ltr" style={inputStyle} value={nightStart} onChange={(e) => setNightStart(e.target.value)} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
              قیمت و موجودی در روز (دقیقه، حداقل ۳۰)
              <input type="number" min={30} max={1440} dir="ltr" style={inputStyle} value={dayCatalog} onChange={(e) => setDayCatalog(e.target.value)} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
              قیمت و موجودی در عصر (دقیقه، حداقل ۳۰)
              <input type="number" min={30} max={1440} dir="ltr" style={inputStyle} value={eveCatalog} onChange={(e) => setEveCatalog(e.target.value)} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
              بررسی بنرها (دقیقه، حداقل ۱۵)
              <input type="number" min={15} max={1440} dir="ltr" style={inputStyle} value={dayHero} onChange={(e) => setDayHero(e.target.value)} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
              جزئیات و تصاویر محصولات (دقیقه، حداقل ۶۰)
              <input type="number" min={60} max={1440} dir="ltr" style={inputStyle} value={dayDetails} onChange={(e) => setDayDetails(e.target.value)} />
            </label>
          </div>
          <div>
            <Button type="submit" disabled={busy}>
              {busy ? 'در حال ذخیره...' : 'ذخیره زمان‌بندی'}
            </Button>
          </div>
        </form>
      )}

      {/* TAB 3: SETTINGS & MESSENGER BOTS */}
      {tab === 'bots' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 16 }}>
          <div style={cardStyle}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>کلیدهای کنترلی ربات و پیام‌رسان‌ها</h2>
            {([
              ['baleEnabled', 'ربات بله (Bale)', 'ارسال نوتیف خرید، لینک پرداخت لیاتیم و گزارش روزانه در بله', baleEnabled],
              ['telegramEnabled', 'ربات تلگرام (Telegram)', 'ارسال نوتیف خرید، لینک پرداخت لیاتیم و گزارش روزانه در تلگرام', telegramEnabled],
              ['syncDailyReportOnly', 'حالت گزارش روزانه (بدون اسپم همگام‌سازی)', 'پیام‌های مکرر تغییر قیمت/موجودی خاموش و فقط یک گزارش روزانه ساعت ۹ صبح ارسال شود', dailyOnly],
              ['ordersDryRun', 'حالت آزمایشی ثبت سفارش در لیاتیم (Dry-Run)', 'اگر خاموش باشد سفارش‌های پرداخت‌شده واقعی روی سایت لیاتیم تا مرحله پرداخت نهایی ثبت می‌شوند', ordersDryRun],
            ] as const).map(([key, title, desc, checked]) => (
              <div
                key={key}
                style={{
                  padding: 12,
                  borderRadius: 12,
                  border: '1px solid var(--color-line)',
                  background: 'var(--color-surface)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <div>
                  <strong style={{ fontSize: 13.5 }}>{title}</strong>
                  <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 2 }}>{desc}</div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void postAction({ action: 'save_setting', key, value: !checked })}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 999,
                    border: 'none',
                    background: checked ? '#166534' : '#64748b',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {checked ? 'روشن' : 'خاموش'}
                </button>
              </div>
            ))}

            <form onSubmit={saveNumericSettings} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, paddingTop: 6 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, fontWeight: 700 }}>
                آستانه کم‌موجودی (عدد)
                <input type="number" min={0} max={1000} dir="ltr" style={inputStyle} value={limitedStock} onChange={(e) => setLimitedStock(e.target.value)} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, fontWeight: 700 }}>
                آستانه جهش غیرعادی قیمت (٪)
                <input type="number" min={5} max={500} dir="ltr" style={inputStyle} value={priceJumpPct} onChange={(e) => setPriceJumpPct(e.target.value)} />
              </label>
              <div style={{ gridColumn: '1 / -1' }}>
                <Button type="submit" disabled={busy}>
                  ذخیره آستانه‌ها
                </Button>
              </div>
            </form>
          </div>

          <div style={cardStyle}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>اتصال مدیران به ربات بله / تلگرام</h2>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--color-muted)' }}>
              کد ۶ رقمی بسازید و آن را مستقیم برای ربات بله یا تلگرام بفرستید تا چت شما متصل شود. (اعلان سفارش‌ها فقط برای نقش «مدیر» ارسال می‌شود.)
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button onClick={() => void generateInvite('admin')} disabled={busy}>
                ساخت کد دعوت مدیر
              </Button>
              <Button variant="outline" onClick={() => void generateInvite('viewer')} disabled={busy}>
                ساخت کد دعوت بیننده
              </Button>
            </div>
            {invite && (
              <Alert tone="success">
                کد دعوت ({invite.role === 'admin' ? 'مدیر' : 'بیننده'}):{' '}
                <strong dir="ltr" style={{ fontSize: 18, letterSpacing: 3 }}>{invite.code}</strong> — معتبر تا{' '}
                {fmtDate(invite.expiresAt)}
              </Alert>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 13.5 }}>چت‌های متصل‌شده ({toFaDigits(data.chats.length)})</strong>
              {data.chats.map((ch) => (
                <div
                  key={ch.id}
                  style={{
                    padding: 10,
                    borderRadius: 12,
                    border: '1px solid var(--color-line)',
                    background: 'var(--color-surface)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    fontSize: 12.5,
                  }}
                >
                  <div>
                    <strong>{ch.displayName || ch.chatId}</strong> ·{' '}
                    <span>{ch.platform === 'bale' ? 'بله' : 'تلگرام'}</span> ·{' '}
                    <span style={{ color: ch.role === 'admin' ? 'var(--color-primary)' : 'var(--color-muted)', fontWeight: 700 }}>
                      {ch.role === 'admin' ? 'مدیر' : 'بیننده'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void postAction({
                          action: 'set_chat_role',
                          chatId: ch.id,
                          role: ch.role === 'admin' ? 'viewer' : 'admin',
                        })
                      }
                      style={{ padding: '4px 9px', borderRadius: 8, border: '1px solid var(--color-line-strong)', background: '#fff', fontSize: 12, cursor: 'pointer' }}
                    >
                      تبدیل به {ch.role === 'admin' ? 'بیننده' : 'مدیر'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm('اتصال این چت حذف شود؟')) {
                          void postAction({ action: 'remove_chat', chatId: ch.id });
                        }
                      }}
                      style={{ padding: '4px 9px', borderRadius: 8, border: '1px solid var(--color-danger-line)', background: '#fff', color: 'var(--color-danger)', fontSize: 12, cursor: 'pointer' }}
                    >
                      حذف
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: RUNS & CHANGES */}
      {tab === 'runs' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          <div style={cardStyle}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>آخرین اجراهای همگام‌سازی</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 540, overflowY: 'auto' }}>
              {data.runs.map((r) => (
                <div
                  key={r.id}
                  style={{ padding: 10, borderRadius: 12, border: '1px solid var(--color-line)', background: 'var(--color-surface)', fontSize: 12.5 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span>
                      {r.status === 'ok' ? '✅ موفق' : r.status === 'warning' ? '⚠️ هشدار' : '🚨 ناموفق'} · #{toFaDigits(r.id)}
                    </span>
                    <span style={{ color: 'var(--color-muted)' }}>{fmtDate(r.startedAt)}</span>
                  </div>
                  <div style={{ color: 'var(--color-muted)', marginTop: 4 }}>
                    دریافتی: {toFaDigits(r.fetched ?? 0)} · ذخیره‌شده: {toFaDigits(r.written ?? 0)} · مدت:{' '}
                    {r.durationMs ? `${toFaDigits(Math.round(r.durationMs / 1000))} ثانیه` : '—'}
                  </div>
                  {r.alerts.length > 0 && (
                    <div style={{ marginTop: 6, color: '#b45309', fontSize: 12 }}>
                      {r.alerts.slice(0, 3).map((a, i) => (
                        <div key={i}>• {a}</div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div style={cardStyle}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>آخرین تغییرات کاتالوگ و قیمت‌ها</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 540, overflowY: 'auto' }}>
              {data.changes.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>تغییری ثبت نشده است.</p>
              ) : (
                data.changes.map((c) => (
                  <div
                    key={c.id}
                    style={{ padding: 10, borderRadius: 12, border: '1px solid var(--color-line)', background: 'var(--color-surface)', fontSize: 12.5 }}
                  >
                    <div style={{ fontWeight: 600 }}>{c.summaryFa}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--color-muted)', marginTop: 4 }}>
                      {fmtDate(c.occurredAt)} · {c.eventType}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: LIATEAM BOT ORDERS */}
      {tab === 'orders' && (
        <div style={cardStyle}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>صف سفارش‌های ارسال‌شده به ربات لیاتیم</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {data.botOrders.map((o) => (
              <div
                key={o.id}
                style={{
                  padding: 12,
                  borderRadius: 12,
                  border: '1px solid var(--color-line)',
                  background: 'var(--color-surface)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  fontSize: 13,
                }}
              >
                <div>
                  <strong>سفارش ربات #{toFaDigits(o.id)}</strong> · {o.customerName} ·{' '}
                  <span>{formatToman(o.itemsTotal + o.shippingPrice)} تومان</span>
                  <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 3 }}>
                    وضعیت: <strong>{o.status}</strong> · کد لیاتیم: {o.liateamOrderCode ?? '—'} · ثبت: {fmtDate(o.createdAt)}
                  </div>
                  {o.lastError && <div style={{ fontSize: 12, color: 'var(--color-danger)', marginTop: 3 }}>{o.lastError}</div>}
                </div>
                {o.paymentUrl && o.status === 'awaiting_payment' && (
                  <a
                    href={o.paymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      padding: '7px 14px',
                      borderRadius: 10,
                      background: 'var(--color-primary)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: 12.5,
                      textDecoration: 'none',
                    }}
                  >
                    💳 پرداخت نهایی در لیاتیم
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
