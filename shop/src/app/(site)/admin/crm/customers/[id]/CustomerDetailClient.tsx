'use client';

import Link from 'next/link';
import { useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  CRM_CHANNEL_LABEL,
  CRM_STAGE_META,
  WALLET_KIND_LABEL,
  type AdminCustomerDetailDTO,
  type AdminWalletEntryDTO,
  type CrmChannel,
  type CrmNoteDTO,
  type CrmStage,
} from '@/lib/crm/types';
import { formatToman } from '@/lib/format/money';
import { toFaDigits } from '@/lib/format/number';
import { Alert, Button, Icon } from '@/ui';
import s from '../../crm.module.css';

const dateFa = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'short', timeStyle: 'short' });

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return dateFa.format(new Date(iso));
  } catch {
    return '—';
  }
}

function toDateInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

const ORDER_STATUS_FA: Record<string, string> = {
  pending_payment: 'در انتظار پرداخت',
  paid: 'پرداخت‌شده',
  confirmed: 'تأییدشده',
  processing: 'در حال آماده‌سازی',
  shipped: 'ارسال‌شده',
  delivered: 'تحویل‌شده',
  canceled: 'لغوشده',
  refunded: 'مرجوع‌شده',
};

export function CustomerDetailClient({ detail }: { detail: AdminCustomerDetailDTO }) {
  const { customer, affiliateInfo, subCustomers, orders } = detail;

  // Account & CRM profile state
  const [accountStatus, setAccountStatus] = useState<'active' | 'disabled'>(customer.status);
  const [stage, setStage] = useState<CrmStage>(customer.stage);
  const [tags, setTags] = useState<string[]>(customer.tags);
  const [tagDraft, setTagDraft] = useState('');
  const [followUp, setFollowUp] = useState<string>(toDateInput(customer.nextFollowUpAt));
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  // Wallet state
  const [walletBalance, setWalletBalance] = useState(detail.wallet.balanceToman);
  const [walletCredits, setWalletCredits] = useState(detail.wallet.totalCreditsToman);
  const [walletDebits, setWalletDebits] = useState(detail.wallet.totalDebitsToman);
  const [entries, setEntries] = useState<AdminWalletEntryDTO[]>(detail.wallet.entries);
  const [direction, setDirection] = useState<'credit' | 'debit'>('credit');
  const [amountRaw, setAmountRaw] = useState('');
  const [walletNote, setWalletNote] = useState('');
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletMsg, setWalletMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  // Notes state
  const [notes, setNotes] = useState<CrmNoteDTO[]>(detail.notes);
  const [channel, setChannel] = useState<CrmChannel>('note');
  const [noteBody, setNoteBody] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);

  const addTag = (raw: string) => {
    const clean = raw.trim().replace(/^[#،,]+|[،,]+$/g, '');
    if (clean && !tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTags((prev) => [...prev, clean]);
    }
    setTagDraft('');
  };

  const onTagKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === '،') {
      e.preventDefault();
      addTag(tagDraft);
    }
  };

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setProfileMsg(null);
    const finalTags = tagDraft.trim() ? [...tags, tagDraft.trim()] : tags;
    try {
      const res = await fetch(`/api/admin/crm/customers/${customer.id}/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stage,
          tags: finalTags,
          nextFollowUpAt: followUp ? new Date(`${followUp}T12:00:00`).toISOString() : null,
          accountStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setProfileMsg({ tone: 'danger', text: data.message || 'ذخیره اطلاعات ناموفق بود.' });
        return;
      }
      setTags(finalTags);
      setTagDraft('');
      setProfileMsg({ tone: 'success', text: 'تنظیمات CRM و وضعیت کاربر با موفقیت ذخیره شد.' });
    } catch {
      setProfileMsg({ tone: 'danger', text: 'ارتباط با سرور برقرار نشد.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const submitWallet = async (e: FormEvent) => {
    e.preventDefault();
    if (walletBusy) return;
    const digits = amountRaw.replace(/[^\d]/g, '');
    const amount = Number(digits);
    if (!Number.isFinite(amount) || amount < 1000) {
      setWalletMsg({ tone: 'danger', text: 'مبلغ معتبر (حداقل ۱٬۰۰۰ تومان) وارد کنید.' });
      return;
    }
    setWalletBusy(true);
    setWalletMsg(null);
    try {
      const res = await fetch(`/api/admin/crm/customers/${customer.id}/wallet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ direction, amountToman: amount, note: walletNote }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setWalletMsg({ tone: 'danger', text: data.message || 'تغییر موجودی کیف پول ناموفق بود.' });
        return;
      }
      setWalletBalance(data.newBalanceToman);
      if (direction === 'credit') setWalletCredits((c) => c + amount);
      else setWalletDebits((d) => d + amount);
      if (data.entry) setEntries((prev) => [data.entry, ...prev]);
      setAmountRaw('');
      setWalletNote('');
      setWalletMsg({
        tone: 'success',
        text:
          direction === 'credit'
            ? `مبلغ ${formatToman(amount)} تومان با موفقیت به کیف پول اضافه شد.`
            : `مبلغ ${formatToman(amount)} تومان با موفقیت از کیف پول کسر شد.`,
      });
    } catch {
      setWalletMsg({ tone: 'danger', text: 'خطا در ارتباط با سرور.' });
    } finally {
      setWalletBusy(false);
    }
  };

  const submitNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!noteBody.trim() || noteBusy) return;
    setNoteBusy(true);
    try {
      const res = await fetch(`/api/admin/crm/customers/${customer.id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, body: noteBody }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.note) {
        setNotes((prev) => [data.note, ...prev]);
        setNoteBody('');
      }
    } finally {
      setNoteBusy(false);
    }
  };

  return (
    <div className={s.shell} data-admin-crm-detail>
      {/* Top 360° Header */}
      <div className={s.heroBar}>
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <h1 className={s.heroTitle}>{customer.fullName || 'مشتری بدون نام'}</h1>
            <span className={`${s.pill} ${customer.isAffiliate ? s.pillBrand : s.pillMuted}`}>
              {customer.isAffiliate ? 'همکار در فروش' : 'مشتری عادی'}
            </span>
            <span className={`${s.pill} ${accountStatus === 'active' ? s.pillSuccess : s.pillDanger}`}>
              {accountStatus === 'active' ? 'حساب فعال' : 'حساب مسدود'}
            </span>
            {affiliateInfo && (
              <span className={`${s.pill} ${s.pillBrand}`}>
                سطح {affiliateInfo.currentTierTitle} ({toFaDigits(affiliateInfo.currentCommissionPercent)}٪)
              </span>
            )}
          </div>
          <p className={s.heroSub}>
            موبایل: <strong dir="ltr">{customer.phone}</strong> · عضویت: {fmtDate(customer.createdAt)} · آخرین ورود:{' '}
            {fmtDate(customer.lastLoginAt)}
            {customer.referrerName && (
              <>
                {' '}
                · معرف: <strong>{customer.referrerName}</strong> ({customer.referrerCode})
              </>
            )}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link href="/admin/crm" className={s.actionLink}>
            بازگشت به لیست CRM
          </Link>
          {customer.isAffiliate && (
            <Link href="/admin/affiliates?status=settings" className={`${s.actionLink} ${s.actionLinkPrimary}`}>
              تنظیم سقف و درصد اختصاصی
            </Link>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <section className={s.kpiGrid}>
        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>تعداد کل سفارش‌ها</span>
          <strong className={s.kpiValue}>{toFaDigits(customer.ordersCount)} سفارش</strong>
          <span className={s.kpiHint}>{toFaDigits(customer.paidOrdersCount)} پرداخت‌شده</span>
        </div>
        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>مجموع خرید شخصی</span>
          <strong className={s.kpiValue}>{formatToman(customer.totalSpentToman)}</strong>
          <span className={s.kpiHint}>تومان</span>
        </div>
        <div className={`${s.kpiCard} ${s.kpiCardAccent}`}>
          <span className={s.kpiLabel}>موجودی فعلی کیف پول</span>
          <strong className={s.kpiValue} data-crm-wallet-balance>
            {formatToman(walletBalance)} تومان
          </strong>
          <span className={s.kpiHint}>
            واریز: {formatToman(walletCredits)} · برداشت: {formatToman(walletDebits)}
          </span>
        </div>
        {affiliateInfo && (
          <div className={s.kpiCard}>
            <span className={s.kpiLabel}>فروش زیرمجموعه (۳۰ روز)</span>
            <strong className={s.kpiValue}>{formatToman(affiliateInfo.referredSales30dToman)}</strong>
            <span className={s.kpiHint}>
              {toFaDigits(affiliateInfo.subCustomerCount)} زیرمجموعه · سهم فعلی {toFaDigits(affiliateInfo.currentCommissionPercent)}٪
            </span>
          </div>
        )}
      </section>

      <div className={s.detailGrid}>
        {/* Left Main Column: Affiliate Sub-Customers (if affiliate) + Orders + Wallet Ledger */}
        <div className={s.colStack}>
          {affiliateInfo && (
            <section className={s.panelBox} data-crm-affiliate-section>
              <div className={s.panelHead}>
                <div>
                  <h2 className={s.sectionTitle}>عملکرد همکاری در فروش و مشتریان زیرمجموعه ({toFaDigits(subCustomers.length)})</h2>
                  <p className={s.muted}>
                    کد معرف: <strong dir="ltr">{affiliateInfo.affiliateCode || '—'}</strong> · سطح فعلی:{' '}
                    <strong>{affiliateInfo.currentTierTitle} ({toFaDigits(affiliateInfo.currentCommissionPercent)}٪)</strong>
                    {affiliateInfo.nextTierTitle
                      ? ` · تا سطح ${affiliateInfo.nextTierTitle}: ${formatToman(affiliateInfo.remainingToNextTierToman)} تومان`
                      : ' · بالاترین سطح فعال'}
                  </p>
                </div>
                <span className={`${s.pill} ${affiliateInfo.maintenanceMet ? s.pillSuccess : s.pillWarning}`}>
                  خرید شخصی ۳۰ روز: {formatToman(affiliateInfo.personalPurchase30dToman)} /{' '}
                  {formatToman(affiliateInfo.maintenanceTargetToman)} تومان
                </span>
              </div>

              {subCustomers.length === 0 ? (
                <p className={s.muted}>این همکار هنوز مشتری زیرمجموعه‌ای ندارد.</p>
              ) : (
                <div className={s.list}>
                  {subCustomers.map((sub) => (
                    <div key={sub.customerId} className={s.ledgerRow}>
                      <div>
                        <strong>{sub.customerName || 'بدون نام'}</strong>{' '}
                        <span className={s.muted} dir="ltr">
                          ({sub.customerPhone})
                        </span>
                        <div className={s.muted}>
                          عضویت: {fmtDate(sub.joinedAt)} · {toFaDigits(sub.ordersCount)} سفارش · خرید:{' '}
                          <strong>{formatToman(sub.totalSpentToman)} تومان</strong>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className={s.amountPos}>
                          پورسانت: {formatToman(sub.commissionGeneratedToman)} ت
                        </span>
                        <Link href={`/admin/crm/customers/${sub.customerId}`} className={s.actionLink}>
                          پروفایل
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Full Orders History */}
          <section className={s.panelBox} data-crm-orders-section>
            <div className={s.panelHead}>
              <h2 className={s.sectionTitle}>لیست کامل سفارش‌های کاربر ({toFaDigits(orders.length)})</h2>
            </div>

            {orders.length === 0 ? (
              <div className={s.emptyState}>
                <Icon name="shopping_bag" size={32} />
                <span>این کاربر هنوز سفارشی ثبت نکرده است.</span>
              </div>
            ) : (
              <div className={s.list}>
                {orders.map((ord) => (
                  <div key={ord.id} className={s.ledgerRow}>
                    <div>
                      <Link href={`/admin/orders/${ord.number}`} style={{ fontWeight: 800 }}>
                        سفارش {ord.number}
                      </Link>
                      <div className={s.muted}>
                        {fmtDate(ord.createdAt)} · پرداخت: {ord.paymentMethod === 'wallet' ? 'کیف پول' : 'درگاه بانکی'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className={`${s.pill} ${ord.status === 'canceled' || ord.status === 'refunded' ? s.pillDanger : s.pillSuccess}`}>
                        {ORDER_STATUS_FA[ord.status] ?? ord.status}
                      </span>
                      <strong className="tnum">{formatToman(ord.totalPayableToman)} تومان</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Wallet Ledger History */}
          <section className={s.panelBox} data-crm-wallet-ledger>
            <h2 className={s.sectionTitle}>گردش حساب و تاریخچه کیف پول ({toFaDigits(entries.length)})</h2>
            {entries.length === 0 ? (
              <p className={s.muted}>هنوز تراکنشی در کیف پول این کاربر ثبت نشده است.</p>
            ) : (
              <div className={s.ledgerList}>
                {entries.map((entry) => (
                  <div key={entry.id} className={s.ledgerRow}>
                    <div>
                      <strong>{WALLET_KIND_LABEL[entry.kind] ?? entry.kind}</strong>
                      {entry.note && <div className={s.muted}>{entry.note}</div>}
                      <div className={s.muted}>{fmtDate(entry.createdAt)}</div>
                    </div>
                    <div style={{ textAlign: 'left' }}>
                      <div className={entry.amount >= 0 ? s.amountPos : s.amountNeg}>
                        {entry.amount >= 0 ? '+' : ''}
                        {formatToman(entry.amount)} تومان
                      </div>
                      <div className={s.muted}>مانده: {formatToman(entry.balanceAfter)} تومان</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Sidebar Column: Manual Wallet Control + CRM Stage/Tags + Notes Timeline */}
        <div className={s.colStack}>
          {/* Wallet Management Control */}
          <section className={s.panelBox} data-crm-wallet-manager>
            <h2 className={s.sectionTitle}>مدیریت مستقیم کیف پول</h2>

            <div className={s.walletHero}>
              <span className={s.muted}>موجودی قابل استفاده</span>
              <strong style={{ fontSize: 20, fontWeight: 900, color: 'var(--color-primary)' }}>
                {formatToman(walletBalance)} تومان
              </strong>
            </div>

            {walletMsg && <Alert tone={walletMsg.tone}>{walletMsg.text}</Alert>}

            <form onSubmit={submitWallet} className={s.walletForm} data-crm-wallet-form>
              <div className={s.segGroup}>
                <button
                  type="button"
                  className={`${s.segBtn} ${direction === 'credit' ? s.segCreditActive : ''}`}
                  onClick={() => setDirection('credit')}
                  data-wallet-dir="credit"
                >
                  + افزایش موجودی (شارژ)
                </button>
                <button
                  type="button"
                  className={`${s.segBtn} ${direction === 'debit' ? s.segDebitActive : ''}`}
                  onClick={() => setDirection('debit')}
                  data-wallet-dir="debit"
                >
                  - کسر از کیف پول
                </button>
              </div>

              <input
                className={s.input}
                dir="ltr"
                inputMode="numeric"
                placeholder="مبلغ به تومان (مثلاً 250000)"
                value={amountRaw}
                onChange={(e) => setAmountRaw(e.target.value.replace(/[^\d]/g, ''))}
                required
                data-wallet-amount
              />

              <input
                className={s.input}
                placeholder="دلیل تغییر (مثلاً: هدیه وفاداری / اصلاح تراکنش)"
                value={walletNote}
                onChange={(e) => setWalletNote(e.target.value)}
                required
                data-wallet-note
              />

              <Button type="submit" size="sm" loading={walletBusy} loadingText="در حال ثبت..." data-wallet-submit>
                {direction === 'credit' ? 'ثبت افزایش موجودی' : 'ثبت کسر از کیف پول'}
              </Button>
            </form>
          </section>

          {/* CRM Profile & Status Card */}
          <form onSubmit={saveProfile} className={s.panelBox} data-crm-profile-form>
            <h2 className={s.sectionTitle}>وضعیت CRM، برچسب‌ها و پیگیری</h2>
            {profileMsg && <Alert tone={profileMsg.tone}>{profileMsg.text}</Alert>}

            <label style={{ fontSize: 12.5, fontWeight: 700 }}>
              مرحله مشتری در قیف CRM
              <select
                className={s.select}
                style={{ width: '100%', marginTop: 5 }}
                value={stage}
                onChange={(e) => setStage(e.target.value as CrmStage)}
              >
                {(['lead', 'active', 'vip', 'at_risk', 'churned'] as CrmStage[]).map((st) => (
                  <option key={st} value={st}>
                    {CRM_STAGE_META[st].label}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ fontSize: 12.5, fontWeight: 700 }}>
              وضعیت حساب کاربری
              <select
                className={s.select}
                style={{ width: '100%', marginTop: 5 }}
                value={accountStatus}
                onChange={(e) => setAccountStatus(e.target.value as 'active' | 'disabled')}
              >
                <option value="active">فعال</option>
                <option value="disabled">مسدود / غیرفعال</option>
              </select>
            </label>

            <label style={{ fontSize: 12.5, fontWeight: 700 }}>
              تاریخ یادآوری پیگیری بعدی
              <input
                type="date"
                className={s.input}
                style={{ width: '100%', marginTop: 5 }}
                dir="ltr"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
              />
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>برچسب‌های مشتری (Enter برای افزودن)</span>
              <div className={s.tagsRow}>
                {tags.map((t) => (
                  <span key={t} className={s.tagChip}>
                    #{t}
                    <button
                      type="button"
                      className={s.tagRemove}
                      onClick={() => setTags((p) => p.filter((x) => x !== t))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <input
                className={s.input}
                placeholder="مثلاً: مشتری VIP، پوست خشک..."
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={onTagKeyDown}
              />
            </div>

            <Button type="submit" size="sm" loading={savingProfile} loadingText="در حال ذخیره...">
              ذخیره تنظیمات CRM
            </Button>
          </form>

          {/* CRM Interaction Notes Timeline */}
          <section className={s.panelBox} data-crm-notes-section>
            <h2 className={s.sectionTitle}>یادداشت‌ها و تاریخچه تماس‌ها ({toFaDigits(notes.length)})</h2>

            <form onSubmit={submitNote} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <select
                className={s.select}
                value={channel}
                onChange={(e) => setChannel(e.target.value as CrmChannel)}
              >
                {(['note', 'call', 'sms', 'chat', 'whatsapp'] as CrmChannel[]).map((ch) => (
                  <option key={ch} value={ch}>
                    {CRM_CHANNEL_LABEL[ch]}
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                className={s.textarea}
                placeholder="یادداشت مشاوره، نتیجه تماس یا نکته مهم برای پیگیری..."
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                required
                data-crm-note-input
              />
              <Button type="submit" size="sm" variant="outline" loading={noteBusy} loadingText="ثبت..." data-crm-note-submit>
                ثبت یادداشت جدید
              </Button>
            </form>

            {notes.length > 0 && (
              <div className={s.notesList}>
                {notes.map((n) => (
                  <div key={n.id} className={s.noteCard}>
                    <div className={s.noteHead}>
                      <strong>{CRM_CHANNEL_LABEL[n.channel]}</strong>
                      <span>
                        {n.authorName ? `${n.authorName} · ` : ''}
                        {fmtDate(n.createdAt)}
                      </span>
                    </div>
                    <p className={s.noteBody}>{n.body}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
