'use client';

import Link from 'next/link';
import { useState } from 'react';
import { toFaDigits } from '@/lib/format/number';
import type { NotificationDTO, StockAlertDTO } from '@/server/services/notification.service';
import { Button, Icon } from '@/ui';

const dateFa = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function fmtDate(iso: string) {
  try {
    return dateFa.format(new Date(iso));
  } catch {
    return '';
  }
}

export function NotificationsClient({
  initialNotifications,
  initialAlerts,
}: {
  initialNotifications: NotificationDTO[];
  initialAlerts: StockAlertDTO[];
}) {
  const [notifications, setNotifications] = useState(initialNotifications);
  const [alerts, setAlerts] = useState(initialAlerts);
  const [busy, setBusy] = useState(false);

  const unread = notifications.filter((n) => !n.isRead).length;

  const act = async (payload: { action: string; id?: string; productId?: number }) => {
    setBusy(true);
    try {
      const res = await fetch('/api/account/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setNotifications(data.notifications ?? []);
        setAlerts(data.alerts ?? []);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Notifications inbox */}
      <section
        style={{
          background: 'var(--color-white)',
          border: '1px solid var(--color-line)',
          borderRadius: 18,
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>
              اعلان‌های من {unread > 0 && `(${toFaDigits(unread)} خوانده‌نشده)`}
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' }}>
              به‌محض موجود شدن کالاهایی که روی «خبرم کن» زده‌اید، اعلان آن اینجا ثبت می‌شود.
            </p>
          </div>
          {unread > 0 && (
            <Button variant="outline" onClick={() => void act({ action: 'read_all' })} disabled={busy}>
              خواندن همه
            </Button>
          )}
        </div>

        {notifications.length === 0 ? (
          <div style={{ padding: '28px 14px', textAlign: 'center', color: 'var(--color-muted)', fontSize: 13.5 }}>
            هنوز اعلانی برای شما ثبت نشده است.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {notifications.map((n) => (
              <div
                key={n.id}
                style={{
                  padding: 14,
                  borderRadius: 14,
                  border: n.isRead ? '1px solid var(--color-line)' : '1.5px solid var(--color-primary)',
                  background: n.isRead ? 'var(--color-surface)' : 'var(--color-blush)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 14.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Icon name="notifications" size={18} />
                    {n.title}
                  </strong>
                  <span style={{ fontSize: 11.5, color: 'var(--color-muted)' }}>{fmtDate(n.createdAt)}</span>
                </div>
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--color-ink-2)', lineHeight: 1.7 }}>{n.body}</p>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 4 }}>
                  {n.link && (
                    <Link
                      href={n.link}
                      onClick={() => {
                        if (!n.isRead) void act({ action: 'read', id: n.id });
                      }}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 999,
                        background: 'var(--color-primary)',
                        color: '#fff',
                        fontSize: 12.5,
                        fontWeight: 700,
                        textDecoration: 'none',
                      }}
                    >
                      مشاهده و خرید محصول ←
                    </Link>
                  )}
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => void act({ action: 'read', id: n.id })}
                      disabled={busy}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 999,
                        border: '1px solid var(--color-line-strong)',
                        background: '#fff',
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      علامت‌گذاری به‌عنوان خوانده‌شده
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Active stock alert watchlist */}
      <section
        style={{
          background: 'var(--color-white)',
          border: '1px solid var(--color-line)',
          borderRadius: 18,
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
          کالاهای در انتظار موجود شدن ({toFaDigits(alerts.length)})
        </h2>
        {alerts.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>
            هیچ کالایی در صف «خبرم کن» ندارید. در صفحه کالاهای ناموجود روی دکمه «خبرم کن» بزنید.
          </p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 12 }}>
            {alerts.map((a) => (
              <div
                key={a.id}
                style={{
                  padding: 12,
                  borderRadius: 12,
                  border: '1px solid var(--color-line)',
                  background: 'var(--color-surface)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <Link href={a.href} style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--color-ink)', textDecoration: 'none' }}>
                  {a.name}
                </Link>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                  <span style={{ color: 'var(--color-muted)' }}>ثبت: {fmtDate(a.createdAt)}</span>
                  <button
                    type="button"
                    onClick={() => void act({ action: 'remove_alert', productId: a.productId })}
                    disabled={busy}
                    style={{
                      border: '1px solid var(--color-danger-line)',
                      background: '#fff',
                      color: 'var(--color-danger)',
                      borderRadius: 8,
                      padding: '4px 10px',
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    حذف از لیست
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
