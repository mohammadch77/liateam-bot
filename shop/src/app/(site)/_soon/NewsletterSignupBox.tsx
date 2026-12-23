'use client';

import { useState, type FormEvent } from 'react';
import { Alert, Button } from '@/ui';
import s from './cms-page.module.css';

export function NewsletterSignupBox({ initialJoined = false }: { initialJoined?: boolean }) {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    initialJoined ? { tone: 'success', text: 'شماره موبایل شما در خبرنامه پیامکی لومینا ثبت شد.' } : null,
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setStatus({ tone: 'danger', text: data.message || 'ثبت شماره موبایل ناموفق بود.' });
        return;
      }
      setStatus({ tone: 'success', text: data.message || 'عضویت شما ثبت شد.' });
      setPhone('');
    } catch {
      setStatus({ tone: 'danger', text: 'خطا در ارتباط با سرور.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={s.newsletterBox} onSubmit={submit}>
      <strong style={{ fontSize: 15 }}>ثبت شماره موبایل در خبرنامه پیامکی لومینا</strong>
      {status && <Alert tone={status.tone}>{status.text}</Alert>}
      <div className={s.newsletterRow}>
        <input
          type="tel"
          dir="ltr"
          className={s.newsletterInput}
          placeholder="09123456789"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
        />
        <Button type="submit" disabled={busy}>
          {busy ? 'در حال ثبت...' : 'عضویت در خبرنامه'}
        </Button>
      </div>
    </form>
  );
}
