'use client';

import Link from 'next/link';
import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  CRM_CHANNEL_LABEL,
  CRM_STAGE_META,
  isFollowUpDue,
  type AffiliateCrmDashboardDTO,
  type AffiliateSubCustomerDetailDTO,
  type AffiliateSubCustomerRowDTO,
  type CrmChannel,
  type CrmStage,
} from '@/lib/crm/types';
import { formatToman } from '@/lib/format/money';
import { toFaDigits } from '@/lib/format/number';
import { Alert, Button, Icon } from '@/ui';
import s from '../../../admin/crm/crm.module.css';

const dateFa = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'short' });
const dateTimeFa = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'short', timeStyle: 'short' });

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return dateFa.format(new Date(iso));
  } catch {
    return '—';
  }
}

function fmtDateTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return dateTimeFa.format(new Date(iso));
  } catch {
    return '—';
  }
}

function stageToneClass(stage: CrmStage): string {
  const tone = CRM_STAGE_META[stage].tone;
  if (tone === 'success') return s.pillSuccess ?? '';
  if (tone === 'brand') return s.pillBrand ?? '';
  if (tone === 'warning') return s.pillWarning ?? '';
  if (tone === 'danger') return s.pillDanger ?? '';
  return s.pillMuted ?? '';
}

function toDateInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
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

export function AffiliateCrmClient({ initial }: { initial: AffiliateCrmDashboardDTO }) {
  const [customers, setCustomers] = useState<AffiliateSubCustomerRowDTO[]>(initial.customers);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<CrmStage | 'all'>('all');
  const [sortBy, setSortBy] = useState<'spent' | 'commission' | 'orders' | 'recent'>('spent');

  // Slide-over 360° drawer state
  const [drawerDetail, setDrawerDetail] = useState<AffiliateSubCustomerDetailDTO | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [drawerErr, setDrawerErr] = useState<string | null>(null);

  // Editable CRM fields in drawer
  const [editStage, setEditStage] = useState<CrmStage>('lead');
  const [editTags, setEditTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [editFollowUp, setEditFollowUp] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  // New interaction note in drawer
  const [noteChannel, setNoteChannel] = useState<CrmChannel>('call');
  const [noteBody, setNoteBody] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = customers.filter((c) => {
      if (stageFilter !== 'all' && c.stage !== stageFilter) return false;
      if (!q) return true;
      return `${c.name} ${c.phone} ${c.tags.join(' ')}`.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'commission') return b.commissionEarnedToman - a.commissionEarnedToman;
      if (sortBy === 'orders') return b.ordersCount - a.ordersCount;
      if (sortBy === 'recent') return Date.parse(b.joinedAt) - Date.parse(a.joinedAt);
      return b.totalSpentToman - a.totalSpentToman;
    });
  }, [customers, search, stageFilter, sortBy]);

  const openCustomer = async (customerId: string) => {
    setLoadingId(customerId);
    setDrawerErr(null);
    setProfileMsg(null);
    try {
      const res = await fetch(`/api/affiliate/crm/customers/${customerId}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setDrawerErr(data.message || 'خطا در بارگذاری اطلاعات مشتری.');
        return;
      }
      const det: AffiliateSubCustomerDetailDTO = {
        customer: data.customer,
        orders: data.orders ?? [],
        notes: data.notes ?? [],
      };
      setDrawerDetail(det);
      setEditStage(det.customer.stage);
      setEditTags(det.customer.tags);
      setTagDraft('');
      setEditFollowUp(toDateInput(det.customer.nextFollowUpAt));
    } catch {
      setDrawerErr('ارتباط با سرور برقرار نشد.');
    } finally {
      setLoadingId(null);
    }
  };

  const addTag = (raw: string) => {
    const clean = raw.trim().replace(/^[#،,]+|[،,]+$/g, '');
    if (clean && !editTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setEditTags((p) => [...p, clean]);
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
    if (!drawerDetail || savingProfile) return;
    setSavingProfile(true);
    setProfileMsg(null);
    const finalTags = tagDraft.trim() ? [...editTags, tagDraft.trim()] : editTags;
    const nextIso = editFollowUp ? new Date(`${editFollowUp}T12:00:00`).toISOString() : null;
    try {
      const res = await fetch(`/api/affiliate/crm/customers/${drawerDetail.customer.customerId}/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: editStage, tags: finalTags, nextFollowUpAt: nextIso }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setProfileMsg({ tone: 'danger', text: data.message || 'ذخیره تغییرات ناموفق بود.' });
        return;
      }
      setEditTags(finalTags);
      setTagDraft('');
      setCustomers((prev) =>
        prev.map((c) =>
          c.customerId === drawerDetail.customer.customerId
            ? { ...c, stage: editStage, tags: finalTags, nextFollowUpAt: nextIso }
            : c,
        ),
      );
      setDrawerDetail((prev) =>
        prev
          ? {
              ...prev,
              customer: { ...prev.customer, stage: editStage, tags: finalTags, nextFollowUpAt: nextIso },
            }
          : null,
      );
      setProfileMsg({ tone: 'success', text: 'وضعیت و برچسب‌های مشتری ذخیره شد.' });
    } catch {
      setProfileMsg({ tone: 'danger', text: 'خطا در ارتباط با سرور.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const submitNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!drawerDetail || !noteBody.trim() || noteBusy) return;
    setNoteBusy(true);
    try {
      const res = await fetch(`/api/affiliate/crm/customers/${drawerDetail.customer.customerId}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: noteChannel, body: noteBody }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.note) {
        setDrawerDetail((prev) => (prev ? { ...prev, notes: [data.note, ...prev.notes] } : null));
        setCustomers((prev) =>
          prev.map((c) =>
            c.customerId === drawerDetail.customer.customerId ? { ...c, notesCount: c.notesCount + 1 } : c,
          ),
        );
        setNoteBody('');
      }
    } finally {
      setNoteBusy(false);
    }
  };

  return (
    <div className={s.shell} data-affiliate-crm>
      <div className={s.heroBar}>
        <div>
          <h1 className={s.heroTitle}>
            <Icon name="verified" size={23} />
            CRM و رصد مشتریان من
          </h1>
          <p className={s.heroSub}>
            رصد کامل مشتریان معرفی‌شده، بررسی سفارش‌ها و پورسانت هر مشتری، دسته‌بندی اختصاصی، یادآوری پیگیری و ثبت یادداشت‌های مشاوره
          </p>
        </div>
        <Link href="/account/affiliate" className={s.actionLink}>
          بازگشت به داشبورد همکاری
        </Link>
      </div>

      {/* Affiliate CRM KPIs */}
      <section className={s.kpiGrid}>
        <div className={`${s.kpiCard} ${s.kpiCardAccent}`}>
          <span className={s.kpiLabel}>سطح و سهم فروش فعلی شما</span>
          <strong className={s.kpiValue}>
            {initial.kpis.currentTierTitle} · {toFaDigits(initial.kpis.currentCommissionPercent)}٪
          </strong>
          <span className={s.kpiHint}>
            فروش ۳۰ روزه: {formatToman(initial.kpis.sales30dToman)} تومان
          </span>
        </div>
        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>کل مشتریان من</span>
          <strong className={s.kpiValue}>{toFaDigits(initial.kpis.totalCustomers)} نفر</strong>
          <span className={s.kpiHint}>
            {toFaDigits(initial.kpis.activeBuyers)} خریدار فعال · {toFaDigits(initial.kpis.repeatBuyers)} وفادار
          </span>
        </div>
        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>نیاز به پیگیری</span>
          <strong className={s.kpiValue}>{toFaDigits(initial.kpis.needsFollowUp)} نفر</strong>
          <span className={s.kpiHint}>سرنخ جدید یا بدون خرید اخیر</span>
        </div>
        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>مجموع فروش مشتریان من</span>
          <strong className={s.kpiValue}>{formatToman(initial.kpis.totalSalesToman)}</strong>
          <span className={s.kpiHint}>تومان</span>
        </div>
        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>مجموع پورسانت کسب‌شده</span>
          <strong className={s.kpiValue} style={{ color: 'var(--color-success)' }}>
            {formatToman(initial.kpis.totalCommissionToman)}
          </strong>
          <span className={s.kpiHint}>تومان</span>
        </div>
      </section>

      {drawerErr && <Alert tone="danger">{drawerErr}</Alert>}

      {/* Sub-Customers CRM List */}
      <div className={s.panelBox}>
        <div className={s.toolbar}>
          <div className={s.toolbarLeft}>
            <input
              type="search"
              className={`${s.input} ${s.searchField}`}
              placeholder="جستجوی نام مشتری، شماره موبایل یا برچسب..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className={s.select}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="مرتب‌سازی مشتریان"
            >
              <option value="spent">بیشترین خرید</option>
              <option value="commission">بیشترین پورسانت</option>
              <option value="orders">بیشترین سفارش</option>
              <option value="recent">جدیدترین عضویت</option>
            </select>
          </div>

          <div className={s.filterChips}>
            <button
              type="button"
              className={`${s.chip} ${stageFilter === 'all' ? s.chipActive : ''}`}
              onClick={() => setStageFilter('all')}
            >
              همه ({toFaDigits(customers.length)})
            </button>
            {(['vip', 'active', 'lead', 'at_risk', 'churned'] as CrmStage[]).map((st) => (
              <button
                key={st}
                type="button"
                className={`${s.chip} ${stageFilter === st ? s.chipActive : ''}`}
                onClick={() => setStageFilter(st)}
              >
                {CRM_STAGE_META[st].label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className={s.emptyState}>
            <Icon name="person" size={34} />
            <strong>مشتری‌ای در این دسته پیدا نشد.</strong>
            <span>با اشتراک‌گذاری لینک یا کارت ویزیت اختصاصی خود، مشتریان جدیدتان به‌صورت خودکار اینجا ثبت می‌شوند.</span>
          </div>
        ) : (
          <div className={s.list} data-affiliate-crm-list>
            {filtered.map((c) => {
              const due = isFollowUpDue(c.nextFollowUpAt);
              return (
                <div key={c.customerId} className={s.rowCard} data-affiliate-crm-row={c.customerId}>
                  <div className={s.personBlock}>
                    <div className={s.avatar}>{c.name.slice(0, 2)}</div>
                    <div className={s.personInfo}>
                      <div className={s.personNameRow}>
                        <span className={s.personName}>{c.name}</span>
                        <span className={`${s.pill} ${stageToneClass(c.stage)}`}>
                          {CRM_STAGE_META[c.stage].label}
                        </span>
                        {due === 'overdue' && <span className={`${s.pill} ${s.pillDanger}`}>پیگیری معوق</span>}
                        {due === 'today' && <span className={`${s.pill} ${s.pillWarning}`}>پیگیری امروز</span>}
                      </div>
                      <span className={s.muted} dir="ltr" style={{ textAlign: 'right' }}>
                        {c.phone} · عضویت: {fmtDate(c.joinedAt)}
                      </span>
                      {c.tags.length > 0 && (
                        <div className={s.tagsRow} style={{ marginTop: 3 }}>
                          {c.tags.map((t) => (
                            <span key={t} className={s.tagChip}>
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className={s.metricsRow}>
                    <div className={s.metric}>
                      <span className={s.metricLabel}>سفارش‌ها</span>
                      <span className={s.metricVal}>{toFaDigits(c.ordersCount)} سفارش</span>
                    </div>
                    <div className={s.metric}>
                      <span className={s.metricLabel}>مجموع خرید</span>
                      <span className={s.metricVal}>{formatToman(c.totalSpentToman)} تومان</span>
                    </div>
                    <div className={s.metric}>
                      <span className={s.metricLabel}>سهم پورسانت شما</span>
                      <span className={s.metricVal} style={{ color: 'var(--color-success)' }}>
                        {formatToman(c.commissionEarnedToman)} تومان
                      </span>
                    </div>
                    <div className={s.metric}>
                      <span className={s.metricLabel}>آخرین خرید</span>
                      <span className={s.metricVal}>{fmtDate(c.lastOrderAt)}</span>
                    </div>
                  </div>

                  <div className={s.rowActions}>
                    <a href={`tel:${c.phone}`} className={s.actionLink} title="تماس با مشتری">
                      تماس
                    </a>
                    <button
                      type="button"
                      className={`${s.actionLink} ${s.actionLinkPrimary}`}
                      disabled={loadingId === c.customerId}
                      onClick={() => void openCustomer(c.customerId)}
                      data-affiliate-crm-open={c.customerId}
                    >
                      {loadingId === c.customerId ? 'بازکردن...' : 'پروفایل CRM و سفارش‌ها'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 360° Sub-Customer CRM Drawer */}
      {drawerDetail && (
        <div
          className={s.drawerOverlay}
          role="dialog"
          aria-label="جزئیات CRM مشتری"
          data-affiliate-crm-drawer
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerDetail(null);
          }}
        >
          <div className={s.drawerSheet}>
            <div className={s.panelHead}>
              <div>
                <h2 className={s.sectionTitle}>{drawerDetail.customer.name}</h2>
                <span className={s.muted} dir="ltr">
                  {drawerDetail.customer.phone} · عضویت: {fmtDate(drawerDetail.customer.joinedAt)}
                </span>
              </div>
              <button type="button" className={s.actionLink} onClick={() => setDrawerDetail(null)}>
                بستن ✕
              </button>
            </div>

            {/* Editable CRM Stage, Tags, Follow-up */}
            <form onSubmit={saveProfile} className={s.walletForm} data-affiliate-crm-profile-form>
              <strong style={{ fontSize: 13.5 }}>دسته‌بندی و یادآوری پیگیری اختصاصی شما</strong>
              {profileMsg && <Alert tone={profileMsg.tone}>{profileMsg.text}</Alert>}

              <select
                className={s.select}
                value={editStage}
                onChange={(e) => setEditStage(e.target.value as CrmStage)}
                data-aff-stage-select
              >
                {(['lead', 'active', 'vip', 'at_risk', 'churned'] as CrmStage[]).map((st) => (
                  <option key={st} value={st}>
                    مرحله: {CRM_STAGE_META[st].label}
                  </option>
                ))}
              </select>

              <label style={{ fontSize: 12, fontWeight: 700 }}>
                تاریخ پیگیری بعدی
                <input
                  type="date"
                  className={s.input}
                  style={{ width: '100%', marginTop: 4 }}
                  dir="ltr"
                  value={editFollowUp}
                  onChange={(e) => setEditFollowUp(e.target.value)}
                />
              </label>

              <div className={s.tagsRow}>
                {editTags.map((t) => (
                  <span key={t} className={s.tagChip}>
                    #{t}
                    <button
                      type="button"
                      className={s.tagRemove}
                      onClick={() => setEditTags((p) => p.filter((x) => x !== t))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <input
                className={s.input}
                placeholder="افزودن برچسب (مثلاً: پوست چرب، علاقه‌مند سرم) + Enter"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={onTagKeyDown}
              />

              <Button type="submit" size="sm" loading={savingProfile} loadingText="ذخیره..." data-aff-profile-save>
                ذخیره وضعیت CRM مشتری
              </Button>
            </form>

            {/* Sub-Customer Orders */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h3 className={s.sectionTitle}>سفارش‌های این مشتری ({toFaDigits(drawerDetail.orders.length)})</h3>
              {drawerDetail.orders.length === 0 ? (
                <p className={s.muted}>این مشتری هنوز سفارشی ثبت نکرده است.</p>
              ) : (
                drawerDetail.orders.map((ord) => (
                  <div key={ord.number} className={s.ledgerRow}>
                    <div>
                      <strong>سفارش {ord.number}</strong>
                      <div className={s.muted}>
                        {fmtDateTime(ord.createdAt)} · {ORDER_STATUS_FA[ord.status] ?? ord.status}
                      </div>
                    </div>
                    <div style={{ textAlign: 'left' }}>
                      <strong className="tnum">{formatToman(ord.totalPayableToman)} تومان</strong>
                      {ord.commissionAmountToman > 0 && (
                        <div className={s.amountPos}>
                          پورسانت شما: +{formatToman(ord.commissionAmountToman)} ت
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Private Seller Notes */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h3 className={s.sectionTitle}>یادداشت‌های شخصی و پیگیری‌های شما ({toFaDigits(drawerDetail.notes.length)})</h3>
              <form onSubmit={submitNote} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <select
                  className={s.select}
                  value={noteChannel}
                  onChange={(e) => setNoteChannel(e.target.value as CrmChannel)}
                >
                  {(['call', 'whatsapp', 'sms', 'chat', 'note'] as CrmChannel[]).map((ch) => (
                    <option key={ch} value={ch}>
                      {CRM_CHANNEL_LABEL[ch]}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  className={s.textarea}
                  placeholder="نتیجه مشاوره، نیاز پوستی مشتری یا زمان سفارش بعدی..."
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  required
                  data-aff-note-input
                />
                <Button type="submit" size="sm" variant="outline" loading={noteBusy} loadingText="ثبت..." data-aff-note-submit>
                  ثبت یادداشت
                </Button>
              </form>

              {drawerDetail.notes.length > 0 && (
                <div className={s.notesList}>
                  {drawerDetail.notes.map((n) => (
                    <div key={n.id} className={s.noteCard}>
                      <div className={s.noteHead}>
                        <strong>{CRM_CHANNEL_LABEL[n.channel]}</strong>
                        <span>{fmtDateTime(n.createdAt)}</span>
                      </div>
                      <p className={s.noteBody}>{n.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
