'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  CRM_STAGE_META,
  isFollowUpDue,
  type AdminCrmOverviewDTO,
  type CrmStage,
} from '@/lib/crm/types';
import { formatToman } from '@/lib/format/money';
import { toFaDigits } from '@/lib/format/number';
import { Icon } from '@/ui';
import s from './crm.module.css';

const dateFa = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'short' });

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return dateFa.format(new Date(iso));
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

function initials(name: string | null, phone: string): string {
  const clean = name?.trim();
  if (clean) return clean.slice(0, 2);
  return phone.slice(-2);
}

export function AdminCrmClient({ overview }: { overview: AdminCrmOverviewDTO }) {
  const [tab, setTab] = useState<'regular' | 'affiliates' | 'referred'>('regular');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<CrmStage | 'all'>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'spent' | 'wallet' | 'orders'>('spent');
  const [selectedAffiliateFilter, setSelectedAffiliateFilter] = useState<string>('all');

  const q = search.trim().toLowerCase();

  const filteredRegular = useMemo(() => {
    const list = overview.regularCustomers.filter((c) => {
      if (stageFilter !== 'all' && c.stage !== stageFilter) return false;
      if (!q) return true;
      return `${c.fullName ?? ''} ${c.phone} ${c.tags.join(' ')} ${c.referrerName ?? ''}`.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'spent') return b.totalSpentToman - a.totalSpentToman;
      if (sortBy === 'wallet') return b.walletBalanceToman - a.walletBalanceToman;
      if (sortBy === 'orders') return b.ordersCount - a.ordersCount;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [overview.regularCustomers, stageFilter, q, sortBy]);

  const filteredAffiliates = useMemo(() => {
    const list = overview.affiliates.filter((a) => {
      if (stageFilter !== 'all' && a.stage !== stageFilter) return false;
      if (!q) return true;
      return `${a.fullName ?? ''} ${a.phone} ${a.affiliateCode ?? ''} ${a.currentTierTitle}`.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'wallet') return b.walletBalanceToman - a.walletBalanceToman;
      if (sortBy === 'orders') return b.subCustomerCount - a.subCustomerCount;
      return b.referredSales30dToman - a.referredSales30dToman;
    });
  }, [overview.affiliates, stageFilter, q, sortBy]);

  const filteredReferred = useMemo(() => {
    return overview.referredCustomers.filter((r) => {
      if (selectedAffiliateFilter !== 'all' && r.affiliateId !== selectedAffiliateFilter) return false;
      if (stageFilter !== 'all' && r.stage !== stageFilter) return false;
      if (!q) return true;
      return `${r.customerName ?? ''} ${r.customerPhone} ${r.affiliateName ?? ''} ${r.affiliateCode}`
        .toLowerCase()
        .includes(q);
    });
  }, [overview.referredCustomers, selectedAffiliateFilter, stageFilter, q]);

  return (
    <div className={s.shell} data-admin-crm>
      {/* Hero Bar */}
      <div className={s.heroBar}>
        <div>
          <h1 className={s.heroTitle}>
            <Icon name="person" size={23} />
            باشگاه مشتریان و مدیریت CRM
          </h1>
          <p className={s.heroSub}>
            تفکیک کامل مشتریان عادی و همکاران در فروش، مشاهده سفارش‌ها، مدیریت مستقیم کیف پول، درصد پورسانت پلکانی و زیرمجموعه‌ها
          </p>
        </div>
        <Link href="/admin/affiliates?status=settings" className={s.actionLink}>
          تنظیم سطوح و درصد همکاری ↗
        </Link>
      </div>

      {/* KPI Cards */}
      <section className={s.kpiGrid} aria-label="شاخص‌های کلیدی مشتریان">
        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>مشتریان عادی</span>
          <strong className={s.kpiValue}>{toFaDigits(overview.kpis.regularCustomersCount)} نفر</strong>
          <span className={s.kpiHint}>جدا از همکاران در فروش</span>
        </div>
        <div className={`${s.kpiCard} ${s.kpiCardAccent}`}>
          <span className={s.kpiLabel}>همکاران فعال فروش</span>
          <strong className={s.kpiValue}>{toFaDigits(overview.kpis.affiliatesCount)} نفر</strong>
          <span className={s.kpiHint}>{toFaDigits(overview.kpis.referredCustomersCount)} مشتری زیرمجموعه</span>
        </div>
        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>کل موجودی کیف پول‌ها</span>
          <strong className={s.kpiValue}>{formatToman(overview.kpis.totalWalletBalanceToman)}</strong>
          <span className={s.kpiHint}>تومان (قابل مدیریت در پروفایل)</span>
        </div>
        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>جمع خرید ثبت‌شده</span>
          <strong className={s.kpiValue}>{formatToman(overview.kpis.totalRevenueToman)}</strong>
          <span className={s.kpiHint}>تومان سفارش پرداخت‌شده</span>
        </div>
        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>پورسانت تأییدشده همکاران</span>
          <strong className={s.kpiValue}>{formatToman(overview.kpis.totalCommissionsToman)}</strong>
          <span className={s.kpiHint}>تومان سهم همکاری در فروش</span>
        </div>
      </section>

      {/* Main Separated Tabs */}
      <div className={s.tabs} role="tablist" aria-label="بخش‌های CRM">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'regular'}
          className={`${s.tabBtn} ${tab === 'regular' ? s.tabBtnActive : ''}`}
          onClick={() => setTab('regular')}
          data-crm-tab="regular"
        >
          مشتریان عادی
          <span className={s.tabCount}>{toFaDigits(overview.regularCustomers.length)}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'affiliates'}
          className={`${s.tabBtn} ${tab === 'affiliates' ? s.tabBtnActive : ''}`}
          onClick={() => setTab('affiliates')}
          data-crm-tab="affiliates"
        >
          همکاران در فروش و درصد پورسانت
          <span className={s.tabCount}>{toFaDigits(overview.affiliates.length)}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'referred'}
          className={`${s.tabBtn} ${tab === 'referred' ? s.tabBtnActive : ''}`}
          onClick={() => setTab('referred')}
          data-crm-tab="referred"
        >
          مشتریان زیرمجموعه همکاران
          <span className={s.tabCount}>{toFaDigits(overview.referredCustomers.length)}</span>
        </button>
      </div>

      {/* Filter & Search Panel */}
      <div className={s.panelBox}>
        <div className={s.toolbar}>
          <div className={s.toolbarLeft}>
            <input
              type="search"
              className={`${s.input} ${s.searchField}`}
              placeholder="جستجوی نام، شماره موبایل، کد معرف یا برچسب..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              data-crm-search
            />

            {tab === 'referred' && (
              <select
                className={s.select}
                value={selectedAffiliateFilter}
                onChange={(e) => setSelectedAffiliateFilter(e.target.value)}
                aria-label="فیلتر بر اساس همکار معرف"
              >
                <option value="all">همه همکاران معرف</option>
                {overview.affiliates.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.fullName || a.phone} ({a.affiliateCode || '—'})
                  </option>
                ))}
              </select>
            )}

            {tab !== 'referred' && (
              <select
                className={s.select}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="مرتب‌سازی"
              >
                <option value="spent">بیشترین فروش / خرید</option>
                <option value="wallet">بیشترین موجودی کیف پول</option>
                <option value="orders">{tab === 'affiliates' ? 'بیشترین زیرمجموعه' : 'بیشترین تعداد سفارش'}</option>
                <option value="recent">جدیدترین عضویت</option>
              </select>
            )}
          </div>

          <div className={s.filterChips}>
            <button
              type="button"
              className={`${s.chip} ${stageFilter === 'all' ? s.chipActive : ''}`}
              onClick={() => setStageFilter('all')}
            >
              همه وضعیت‌ها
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

        {/* ── TAB 1: REGULAR CUSTOMERS ── */}
        {tab === 'regular' && (
          <div className={s.list} data-crm-regular-list>
            {filteredRegular.length === 0 ? (
              <div className={s.emptyState}>مشتری عادی‌ای با این فیلتر یافت نشد.</div>
            ) : (
              filteredRegular.map((c) => {
                const due = isFollowUpDue(c.nextFollowUpAt);
                return (
                  <div key={c.id} className={s.rowCard} data-crm-customer-row={c.id}>
                    <div className={s.personBlock}>
                      <div className={s.avatar}>{initials(c.fullName, c.phone)}</div>
                      <div className={s.personInfo}>
                        <div className={s.personNameRow}>
                          <span className={s.personName}>{c.fullName || 'بدون نام'}</span>
                          <span className={`${s.pill} ${stageToneClass(c.stage)}`}>
                            {CRM_STAGE_META[c.stage].label}
                          </span>
                          {c.status === 'disabled' && <span className={`${s.pill} ${s.pillDanger}`}>مسدود</span>}
                          {due === 'overdue' && <span className={`${s.pill} ${s.pillDanger}`}>پیگیری معوق</span>}
                          {due === 'today' && <span className={`${s.pill} ${s.pillWarning}`}>پیگیری امروز</span>}
                        </div>
                        <span className={s.muted} dir="ltr" style={{ textAlign: 'right' }}>
                          {c.phone} · عضویت: {fmtDate(c.createdAt)}
                        </span>
                        {c.referrerName && (
                          <span className={s.muted}>
                            معرف: <strong>{c.referrerName}</strong> ({c.referrerCode})
                          </span>
                        )}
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
                        <span className={s.metricLabel}>موجودی کیف پول</span>
                        <span className={s.metricVal} style={{ color: 'var(--color-primary)' }}>
                          {formatToman(c.walletBalanceToman)} تومان
                        </span>
                      </div>
                      <div className={s.metric}>
                        <span className={s.metricLabel}>آخرین سفارش</span>
                        <span className={s.metricVal}>{fmtDate(c.lastOrderAt)}</span>
                      </div>
                    </div>

                    <div className={s.rowActions}>
                      <Link
                        href={`/admin/crm/customers/${c.id}`}
                        className={`${s.actionLink} ${s.actionLinkPrimary}`}
                        data-crm-open-customer={c.id}
                      >
                        پروفایل CRM و کیف پول
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── TAB 2: AFFILIATES + COMMISSION % + SUB-CUSTOMERS ── */}
        {tab === 'affiliates' && (
          <div className={s.list} data-crm-affiliates-list>
            {filteredAffiliates.length === 0 ? (
              <div className={s.emptyState}>همکار فروشی با این فیلتر یافت نشد.</div>
            ) : (
              filteredAffiliates.map((a) => (
                <div key={a.id} className={s.rowCard} data-crm-affiliate-row={a.id}>
                  <div className={s.personBlock}>
                    <div className={`${s.avatar} ${s.avatarDark}`}>{initials(a.fullName, a.phone)}</div>
                    <div className={s.personInfo}>
                      <div className={s.personNameRow}>
                        <span className={s.personName}>{a.fullName || 'بدون نام'}</span>
                        <span className={`${s.pill} ${s.pillBrand}`}>
                          سطح {a.currentTierTitle} · {toFaDigits(a.currentCommissionPercent)}٪
                        </span>
                        <span className={`${s.pill} ${a.maintenanceMet ? s.pillSuccess : s.pillWarning}`}>
                          {a.maintenanceMet ? 'شرط خرید ماهانه فعال' : 'نیاز به خرید شخصی'}
                        </span>
                        {a.hasCustomPolicy && <span className={`${s.pill} ${s.pillMuted}`}>تنظیم اختصاصی</span>}
                      </div>
                      <span className={s.muted} dir="ltr" style={{ textAlign: 'right' }}>
                        {a.phone} · کد معرف: <strong>{a.affiliateCode || '—'}</strong>
                      </span>
                      <div className={s.tierBar} title={`پیشرفت سطح فروش: ${a.tierProgressPercent}%`}>
                        <div className={s.tierBarFill} style={{ width: `${a.tierProgressPercent}%` }} />
                      </div>
                    </div>
                  </div>

                  <div className={s.metricsRow}>
                    <div className={s.metric}>
                      <span className={s.metricLabel}>زیرمجموعه‌ها</span>
                      <span className={s.metricVal}>{toFaDigits(a.subCustomerCount)} مشتری</span>
                    </div>
                    <div className={s.metric}>
                      <span className={s.metricLabel}>فروش زیرمجموعه (۳۰ روز)</span>
                      <span className={s.metricVal}>{formatToman(a.referredSales30dToman)} تومان</span>
                    </div>
                    <div className={s.metric}>
                      <span className={s.metricLabel}>کل پورسانت کسب‌شده</span>
                      <span className={s.metricVal} style={{ color: 'var(--color-success)' }}>
                        {formatToman(a.totalCommissionEarnedToman)} تومان
                      </span>
                    </div>
                    <div className={s.metric}>
                      <span className={s.metricLabel}>کیف پول همکار</span>
                      <span className={s.metricVal} style={{ color: 'var(--color-primary)' }}>
                        {formatToman(a.walletBalanceToman)} تومان
                      </span>
                    </div>
                  </div>

                  <div className={s.rowActions}>
                    <Link
                      href={`/admin/crm/customers/${a.id}`}
                      className={`${s.actionLink} ${s.actionLinkPrimary}`}
                    >
                      مدیریت همکار و زیرمجموعه‌ها
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* ── TAB 3: REFERRED SUB-CUSTOMERS OF AFFILIATES ── */}
        {tab === 'referred' && (
          <div className={s.list} data-crm-referred-list>
            {filteredReferred.length === 0 ? (
              <div className={s.emptyState}>مشتری زیرمجموعه‌ای با این فیلتر یافت نشد.</div>
            ) : (
              filteredReferred.map((r) => (
                <div key={r.customerId} className={s.rowCard}>
                  <div className={s.personBlock}>
                    <div className={s.avatar}>{initials(r.customerName, r.customerPhone)}</div>
                    <div className={s.personInfo}>
                      <div className={s.personNameRow}>
                        <span className={s.personName}>{r.customerName || 'بدون نام'}</span>
                        <span className={`${s.pill} ${stageToneClass(r.stage)}`}>
                          {CRM_STAGE_META[r.stage].label}
                        </span>
                      </div>
                      <span className={s.muted} dir="ltr" style={{ textAlign: 'right' }}>
                        {r.customerPhone} · معرفی‌شده در {fmtDate(r.joinedAt)}
                      </span>
                      <span className={s.muted}>
                        زیرمجموعه همکار:{' '}
                        <Link href={`/admin/crm/customers/${r.affiliateId}`} style={{ fontWeight: 700 }}>
                          {r.affiliateName || r.affiliatePhone} ({r.affiliateCode})
                        </Link>
                      </span>
                    </div>
                  </div>

                  <div className={s.metricsRow}>
                    <div className={s.metric}>
                      <span className={s.metricLabel}>سفارش‌ها</span>
                      <span className={s.metricVal}>{toFaDigits(r.ordersCount)} سفارش</span>
                    </div>
                    <div className={s.metric}>
                      <span className={s.metricLabel}>مجموع خرید</span>
                      <span className={s.metricVal}>{formatToman(r.totalSpentToman)} تومان</span>
                    </div>
                    <div className={s.metric}>
                      <span className={s.metricLabel}>پورسانت تولیدشده</span>
                      <span className={s.metricVal} style={{ color: 'var(--color-success)' }}>
                        {formatToman(r.commissionGeneratedToman)} تومان
                      </span>
                    </div>
                  </div>

                  <div className={s.rowActions}>
                    <Link href={`/admin/crm/customers/${r.customerId}`} className={s.actionLink}>
                      مشاهده پروفایل مشتری
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
