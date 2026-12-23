'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/ui';

export function NotifyStockButton({
  productId,
  productHref,
  compact = false,
}: {
  productId: number;
  productHref: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/stock-alerts?productId=${productId}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (!alive || !d?.ok) return;
        setSignedIn(Boolean(d.signedIn));
        setSubscribed(Boolean(d.subscribed));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [productId]);

  const toggle = async () => {
    if (busy) return;
    if (signedIn === false) {
      router.push(`/login?next=${encodeURIComponent(productHref)}`);
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/stock-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId }),
      });
      if (res.status === 401) {
        router.push(`/login?next=${encodeURIComponent(productHref)}`);
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback(data.message || 'خطا در ثبت اطلاع‌رسانی.');
        return;
      }
      setSignedIn(true);
      setSubscribed(Boolean(data.subscribed));
      setFeedback(data.message || null);
    } catch {
      setFeedback('خطا در ارتباط با سرور.');
    } finally {
      setBusy(false);
    }
  };

  if (compact) {
    return (
      <Button
        variant={subscribed ? 'primary' : 'outline'}
        icon={subscribed ? 'check_circle' : 'notifications'}
        onClick={() => void toggle()}
        disabled={busy}
      >
        {subscribed ? 'اطلاع‌رسانی فعال ✓' : 'خبرم کن'}
      </Button>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Button
        variant={subscribed ? 'primary' : 'outline'}
        icon={subscribed ? 'check_circle' : 'notifications'}
        block
        onClick={() => void toggle()}
        disabled={busy}
      >
        {busy ? 'در حال ثبت...' : subscribed ? 'اطلاع‌رسانی موجودی فعال است (لغو)' : 'خبرم کن وقتی موجود شد'}
      </Button>
      {feedback && (
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--color-ink-2)', lineHeight: 1.6 }}>
          {feedback}{' '}
          {subscribed && (
            <Link href="/account/notifications" style={{ color: 'var(--color-primary)', fontWeight: 700 }}>
              مشاهده اعلان‌ها ←
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
