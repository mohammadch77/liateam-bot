'use client';

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { toFaDigits } from '@/lib/format/number';
import { Alert, Button, Icon } from '@/ui';
import type {
  AdminWalletAffiliateGroup,
  AdminWalletLedgerRow,
  AdminWalletUserRow,
  AdminWalletsOverview,
  WalletSegment,
} from '@/server/services/wallet-admin.service';
import type { WalletEntryKind } from '@/server/repositories/wallet.repository';
import s from './wallets.module.css';

const dateFa = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function fmtToman(n: number): string {
  return `${toFaDigits(Math.round(n).toLocaleString('en-US'))} تومان`;
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return dateFa.format(new Date(iso));
  } catch {
    return '—';
  }
}

function segmentLabel(seg: WalletSegment): string {
  if (seg === 'affiliate') return 'همکار در فروش';
  if (seg === 'referred') return 'زیرمجموعه همکار';
  return 'مشتری عادی';
}

function segmentBadgeClass(seg: WalletSegment): string {
  if (seg === 'affiliate') return s.badgeAffiliate ?? '';
  if (seg === 'referred') return s.badgeReferred ?? '';
  return s.badgeRegular ?? '';
}

function kindLabel(kind: WalletEntryKind): string {
  switch (kind) {
    case 'topup':
      return 'شارژ کیف پول';
    case 'commission':
      return 'پورسانت همکاری';
    case 'refund':
      return 'بازگشت وجه';
    case 'withdrawal_return':
      return 'عودت برداشت';
    case 'order_payment':
      return 'پرداخت سفارش';
    case 'withdrawal':
      return 'برداشت / کسر';
    default:
      return kind;
  }
}

const PRESETS = [50_000, 100_000, 250_000, 500_000, 1_000_000];

export function WalletsAdminClient({ initial }: { initial: AdminWalletsOverview }) {
  const [data, setData] = useState<AdminWalletsOverview>(initial);
  const [tab, setTab] = useState<'users' | 'affiliates' | 'ledger'>('users');
  const [refreshing, setRefreshing] = useState(false);

  // Filters for Users tab
  const [segment, setSegment] = useState<'all' | WalletSegment>('all');
  const [affiliateFilter, setAffiliateFilter] = useState<string>('all');
  const [onlyPositive, setOnlyPositive] = useState(false);
  const [sortBy, setSortBy] = useState<'balance' | 'recent' | 'joined'>('balance');
  const [search, setSearch] = useState('');

  // Filters for Ledger tab
  const [ledgerKind, setLedgerKind] = useState<'all' | WalletEntryKind>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');

  // Expanded affiliate groups
  const [expandedAff, setExpandedAff] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    if (initial.affiliateGroups[0]) map[initial.affiliateGroups[0].affiliateId] = true;
    return map;
  });

  // Active user modal state
  const [selectedUser, setSelectedUser] = useState<AdminWalletUserRow | null>(null);
  const [userLedger, setUserLedger] = useState<AdminWalletLedgerRow[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [direction, setDirection] = useState<'credit' | 'debit'>('credit');
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalFeedback, setModalFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const reloadAll = async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/admin/wallets', { cache: 'no-store' });
      const json = await res.json();
      if (res.ok && json.ok && json.data) {
        setData(json.data as AdminWalletsOverview);
        if (selectedUser) {
          const fresh = (json.data as AdminWalletsOverview).users.find((u) => u.id === selectedUser.id);
          if (fresh) setSelectedUser(fresh);
        }
      }
    } finally {
      setRefreshing(false);
    }
  };

  const openManageModal = async (u: AdminWalletUserRow, initialDir: 'credit' | 'debit' = 'credit') => {
    setSelectedUser(u);
    setDirection(initialDir);
    setAmountInput('');
    setNoteInput('');
    setModalFeedback(null);
    setLoadingLedger(true);
    try {
      const res = await fetch(`/api/admin/wallets?userId=${encodeURIComponent(u.id)}`, { cache: 'no-store' });
      const json = await res.json();
      if (res.ok && json.ok) {
        setUserLedger(json.entries ?? []);
      } else {
        setUserLedger([]);
      }
    } catch {
      setUserLedger([]);
    } finally {
      setLoadingLedger(false);
    }
  };

  const submitAdjustment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedUser || submitting) return;
    const numericAmount = Number(amountInput.replace(/[^\d]/g, ''));
    if (!Number.isFinite(numericAmount) || numericAmount < 1000) {
      setModalFeedback({ tone: 'danger', text: 'مبلغ باید حداقل ۱٬۰۰۰ تومان باشد.' });
      return;
    }
    if (direction === 'debit' && numericAmount > selectedUser.balanceToman) {
      setModalFeedback({ tone: 'danger', text: 'مبلغ کسر نمی‌تواند از موجودی فعلی کاربر بیشتر باشد.' });
      return;
    }
    if (noteInput.trim().length < 3) {
      setModalFeedback({ tone: 'danger', text: 'لطفاً توضیح دلیل تراکنش را (حداقل ۳ حرف) وارد کنید.' });
      return;
    }

    setSubmitting(true);
    setModalFeedback(null);
    try {
      const res = await fetch('/api/admin/wallets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: selectedUser.id,
          direction,
          amountToman: numericAmount,
          note: noteInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setModalFeedback({ tone: 'danger', text: json.message || 'ثبت تراکنش ناموفق بود.' });
        return;
      }

      setModalFeedback({
        tone: 'success',
        text: `${direction === 'credit' ? 'شارژ' : 'کسر'} ${fmtToman(numericAmount)} با موفقیت ثبت شد. موجودی جدید: ${fmtToman(json.newBalanceToman)}.`,
      });
      setAmountInput('');
      setNoteInput('');

      // Refresh both user's ledger and global overview
      const [ledRes] = await Promise.all([
        fetch(`/api/admin/wallets?userId=${encodeURIComponent(selectedUser.id)}`, { cache: 'no-store' }),
        reloadAll(),
      ]);
      const ledJson = await ledRes.json();
      if (ledRes.ok && ledJson.ok) setUserLedger(ledJson.entries ?? []);
    } catch {
      setModalFeedback({ tone: 'danger', text: 'خطا در ارتباط با سرور.' });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.users
      .filter((u) => {
        if (segment !== 'all' && u.segment !== segment) return false;
        if (affiliateFilter !== 'all') {
          if (u.id !== affiliateFilter && u.referrerId !== affiliateFilter) return false;
        }
        if (onlyPositive && u.balanceToman <= 0) return false;
        if (q) {
          const hay = `${u.fullName ?? ''} ${u.phone} ${u.affiliateCode ?? ''} ${u.referrerName ?? ''} ${u.referrerCode ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'balance') return b.balanceToman - a.balanceToman;
        if (sortBy === 'recent') {
          return (b.lastTxAt ? Date.parse(b.lastTxAt) : 0) - (a.lastTxAt ? Date.parse(a.lastTxAt) : 0);
        }
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      });
  }, [data.users, segment, affiliateFilter, onlyPositive, search, sortBy]);

  const filteredLedger = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return data.recentTransactions.filter((t) => {
      if (ledgerKind !== 'all' && t.kind !== ledgerKind) return false;
      if (q) {
        const hay = `${t.userName} ${t.userPhone} ${t.note ?? ''} ${t.referrerName ?? ''} ${t.actorName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.recentTransactions, ledgerKind, ledgerSearch]);

  const parsedInputAmount = Number(amountInput.replace(/[^\d]/g, '')) || 0;
  const previewBalance = selectedUser
    ? selectedUser.balanceToman + (direction === 'credit' ? parsedInputAmount : -parsedInputAmount)
    : 0;

  return (
    <div className={s.shell}>
      {/* Header */}
      <div className={s.headerCard}>
        <div className={s.titleWrap}>
          <h1 className={s.title}>
            <Icon name="account_balance_wallet" size={24} />
            مدیریت یکپارچه کیف پول‌ها
          </h1>
          <p className={s.subtitle}>
            کنترل کامل موجودی، شارژ و کسر دستی، و رهگیری تراکنش‌های مشتریان عادی، همکاران در فروش و زیرمجموعه‌های هر همکار
          </p>
        </div>

        <div className={s.headerActions}>
          <Button variant="outline" size="sm" icon="refresh" onClick={() => void reloadAll()} loading={refreshing}>
            بروزرسانی
          </Button>
          <Button href="/admin/withdrawals" variant="primary" size="sm" icon="account_balance_wallet">
            درخواست‌های برداشت ({toFaDigits(data.kpis.pendingWithdrawalsCount)})
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className={s.kpiGrid}>
        <div className={`${s.kpiCard} ${s.kpiCardPrimary}`}>
          <span className={s.kpiLabel}>مجموع کل موجودی کیف پول‌ها</span>
          <span className={`${s.kpiValue} ${s.kpiValuePrimary}`}>{fmtToman(data.kpis.totalBalanceToman)}</span>
          <span className={s.kpiMeta}>
            {toFaDigits(data.kpis.usersWithBalanceCount)} کاربر دارای موجودی از {toFaDigits(data.kpis.totalUsersCount)}
          </span>
        </div>

        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>کیف پول همکاران در فروش</span>
          <span className={s.kpiValue}>{fmtToman(data.kpis.affiliateBalanceToman)}</span>
          <span className={s.kpiMeta}>{toFaDigits(data.kpis.affiliateCount)} همکار فعال</span>
        </div>

        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>کیف پول زیرمجموعه‌های همکاران</span>
          <span className={s.kpiValue}>{fmtToman(data.kpis.referredBalanceToman)}</span>
          <span className={s.kpiMeta}>{toFaDigits(data.kpis.referredCount)} مشتری معرفی‌شده</span>
        </div>

        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>کیف پول مشتریان عادی</span>
          <span className={s.kpiValue}>{fmtToman(data.kpis.regularBalanceToman)}</span>
          <span className={s.kpiMeta}>{toFaDigits(data.kpis.regularCount)} مشتری مستقیم</span>
        </div>

        <div className={s.kpiCard}>
          <span className={s.kpiLabel}>برداشت‌های در انتظار تأیید</span>
          <span className={s.kpiValue}>{fmtToman(data.kpis.pendingWithdrawalsToman)}</span>
          <span className={s.kpiMeta}>
            {toFaDigits(data.kpis.pendingWithdrawalsCount)} درخواست ·{' '}
            <Link href="/admin/withdrawals" style={{ color: 'var(--color-primary)', fontWeight: 700 }}>
              بررسی ←
            </Link>
          </span>
        </div>
      </div>

      {/* Main Tabs */}
      <div className={s.tabs} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'users'}
          className={`${s.tabBtn} ${tab === 'users' ? s.tabBtnActive : ''}`}
          onClick={() => setTab('users')}
        >
          کیف پول همه کاربران
          <span className={s.tabCount}>{toFaDigits(data.users.length)}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'affiliates'}
          className={`${s.tabBtn} ${tab === 'affiliates' ? s.tabBtnActive : ''}`}
          onClick={() => setTab('affiliates')}
        >
          همکاران و زیرمجموعه‌ها
          <span className={s.tabCount}>{toFaDigits(data.affiliateGroups.length)}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ledger'}
          className={`${s.tabBtn} ${tab === 'ledger' ? s.tabBtnActive : ''}`}
          onClick={() => setTab('ledger')}
        >
          دفتر کل تراکنش‌ها
          <span className={s.tabCount}>{toFaDigits(data.recentTransactions.length)}</span>
        </button>
      </div>

      {/* TAB 1: ALL USERS WALLETS */}
      {tab === 'users' && (
        <div className={s.panel}>
          <div className={s.toolbar}>
            <div className={s.filterGroup}>
              {([
                ['all', `همه (${toFaDigits(data.users.length)})`],
                ['regular', `مشتریان عادی (${toFaDigits(data.kpis.regularCount)})`],
                ['affiliate', `همکاران (${toFaDigits(data.kpis.affiliateCount)})`],
                ['referred', `زیرمجموعه‌ها (${toFaDigits(data.kpis.referredCount)})`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`${s.chip} ${segment === key ? s.chipActive : ''}`}
                  onClick={() => setSegment(key)}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className={`${s.chip} ${onlyPositive ? s.chipActive : ''}`}
                onClick={() => setOnlyPositive((v) => !v)}
              >
                فقط دارای موجودی
              </button>
            </div>

            <div className={s.controls}>
              <input
                type="search"
                className={s.input}
                placeholder="جستجوی نام، موبایل یا کد همکار..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ minWidth: 210 }}
              />
              {data.affiliateGroups.length > 0 && (
                <select
                  className={s.select}
                  value={affiliateFilter}
                  onChange={(e) => setAffiliateFilter(e.target.value)}
                  aria-label="فیلتر بر اساس همکار معرف"
                >
                  <option value="all">همه همکاران (فیلتر شبکه)</option>
                  {data.affiliateGroups.map((g) => (
                    <option key={g.affiliateId} value={g.affiliateId}>
                      شبکه {g.affiliateName} ({toFaDigits(g.subCustomersCount)} زیرمجموعه)
                    </option>
                  ))}
                </select>
              )}
              <select
                className={s.select}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'balance' | 'recent' | 'joined')}
                aria-label="مرتب‌سازی"
              >
                <option value="balance">بیشترین موجودی</option>
                <option value="recent">جدیدترین تراکنش</option>
                <option value="joined">جدیدترین عضویت</option>
              </select>
            </div>
          </div>

          {filteredUsers.length === 0 ? (
            <div className={s.empty}>کاربری با این فیلتر یافت نشد.</div>
          ) : (
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>کاربر</th>
                    <th>نقش / جایگاه</th>
                    <th>معرف / کد همکار</th>
                    <th>موجودی فعلی</th>
                    <th>کل واریز / پورسانت</th>
                    <th>آخرین تراکنش</th>
                    <th>عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div className={s.userCell}>
                          <span className={s.userName}>{u.fullName?.trim() || 'بدون نام'}</span>
                          <span className={s.userSub}>{toFaDigits(u.phone)}</span>
                        </div>
                      </td>
                      <td>
                        <span className={`${s.badge} ${segmentBadgeClass(u.segment)}`}>{segmentLabel(u.segment)}</span>
                      </td>
                      <td>
                        {u.isAffiliate && u.affiliateCode ? (
                          <span className={s.userSub}>کد همکار: <strong>{u.affiliateCode}</strong></span>
                        ) : u.referrerName ? (
                          <span className={s.userSub}>معرف: <strong>{u.referrerName}</strong></span>
                        ) : (
                          <span className={s.userSub}>—</span>
                        )}
                      </td>
                      <td>
                        <div className={s.userCell}>
                          <span className={`${s.balance} ${u.balanceToman > 0 ? s.balancePos : s.balanceZero}`}>
                            {fmtToman(u.balanceToman)}
                          </span>
                          {u.pendingWithdrawalToman > 0 && (
                            <span className={s.userSub} style={{ color: '#b45309' }}>
                              برداشت در انتظار: {fmtToman(u.pendingWithdrawalToman)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className={s.userCell}>
                          <span className={s.userSub}>واریز: {fmtToman(u.totalCreditedToman)}</span>
                          {u.totalCommissionToman > 0 && (
                            <span className={s.userSub} style={{ color: 'var(--color-primary)' }}>
                              پورسانت: {fmtToman(u.totalCommissionToman)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className={s.userCell}>
                          <span className={s.userSub}>{fmtDate(u.lastTxAt)}</span>
                          <span className={s.userSub}>{toFaDigits(u.entriesCount)} تراکنش</span>
                        </div>
                      </td>
                      <td>
                        <div className={s.rowActions}>
                          <button type="button" className={s.actionBtn} onClick={() => void openManageModal(u, 'credit')}>
                            شارژ / کسر
                          </button>
                          <Link href={`/admin/crm/customers/${u.id}`} className={s.linkBtn}>
                            پرونده
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: AFFILIATES & SUB-CUSTOMERS TREE */}
      {tab === 'affiliates' && (
        <div className={s.panel}>
          {data.affiliateGroups.length === 0 ? (
            <div className={s.empty}>هنوز همکار در فروشی ثبت نشده است.</div>
          ) : (
            <div className={s.groupList}>
              {data.affiliateGroups.map((g: AdminWalletAffiliateGroup) => {
                const open = Boolean(expandedAff[g.affiliateId]);
                const affUser = data.users.find((u) => u.id === g.affiliateId);
                return (
                  <div key={g.affiliateId} className={s.groupCard}>
                    <div
                      className={s.groupHead}
                      onClick={() => setExpandedAff((prev) => ({ ...prev, [g.affiliateId]: !prev[g.affiliateId] }))}
                    >
                      <div className={s.userCell}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className={s.userName}>{g.affiliateName}</span>
                          <span className={`${s.badge} ${s.badgeAffiliate}`}>همکار در فروش</span>
                          {g.affiliateCode && <span className={s.userSub}>کد: {g.affiliateCode}</span>}
                        </div>
                        <span className={s.userSub}>{toFaDigits(g.affiliatePhone)}</span>
                      </div>

                      <div className={s.groupStats}>
                        <div>
                          <span className={s.userSub}>موجودی همکار: </span>
                          <strong className={g.balanceToman > 0 ? s.balancePos : s.balanceZero}>
                            {fmtToman(g.balanceToman)}
                          </strong>
                        </div>
                        <div>
                          <span className={s.userSub}>کل پورسانت: </span>
                          <strong>{fmtToman(g.totalCommissionToman)}</strong>
                        </div>
                        <div>
                          <span className={s.userSub}>زیرمجموعه‌ها ({toFaDigits(g.subCustomersCount)}): </span>
                          <strong>{fmtToman(g.subCustomersTotalBalanceToman)}</strong>
                        </div>
                        {affUser && (
                          <button
                            type="button"
                            className={s.actionBtn}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              void openManageModal(affUser, 'credit');
                            }}
                          >
                            مدیریت کیف پول همکار
                          </button>
                        )}
                      </div>
                    </div>

                    {open && (
                      <div className={s.subList}>
                        {g.subCustomers.length === 0 ? (
                          <div className={s.empty} style={{ padding: 18 }}>
                            این همکار هنوز مشتری زیرمجموعه‌ای ندارد.
                          </div>
                        ) : (
                          <div className={s.tableWrap}>
                            <table className={s.table}>
                              <thead>
                                <tr>
                                  <th>مشتری زیرمجموعه</th>
                                  <th>موجودی کیف پول</th>
                                  <th>کل واریز</th>
                                  <th>آخرین تراکنش</th>
                                  <th>عملیات</th>
                                </tr>
                              </thead>
                              <tbody>
                                {g.subCustomers.map((sub) => (
                                  <tr key={sub.id}>
                                    <td>
                                      <div className={s.userCell}>
                                        <span className={s.userName}>{sub.fullName?.trim() || 'بدون نام'}</span>
                                        <span className={s.userSub}>{toFaDigits(sub.phone)}</span>
                                      </div>
                                    </td>
                                    <td>
                                      <span className={`${s.balance} ${sub.balanceToman > 0 ? s.balancePos : s.balanceZero}`}>
                                        {fmtToman(sub.balanceToman)}
                                      </span>
                                    </td>
                                    <td className={s.userSub}>{fmtToman(sub.totalCreditedToman)}</td>
                                    <td className={s.userSub}>{fmtDate(sub.lastTxAt)}</td>
                                    <td>
                                      <div className={s.rowActions}>
                                        <button
                                          type="button"
                                          className={s.actionBtn}
                                          onClick={() => void openManageModal(sub, 'credit')}
                                        >
                                          شارژ / کسر
                                        </button>
                                        <Link href={`/admin/crm/customers/${sub.id}`} className={s.linkBtn}>
                                          پرونده
                                        </Link>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: GLOBAL WALLET LEDGER */}
      {tab === 'ledger' && (
        <div className={s.panel}>
          <div className={s.toolbar}>
            <div className={s.filterGroup}>
              {([
                ['all', 'همه تراکنش‌ها'],
                ['topup', 'شارژ'],
                ['commission', 'پورسانت'],
                ['order_payment', 'پرداخت سفارش'],
                ['withdrawal', 'برداشت / کسر'],
                ['refund', 'بازگشت وجه'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`${s.chip} ${ledgerKind === key ? s.chipActive : ''}`}
                  onClick={() => setLedgerKind(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className={s.controls}>
              <input
                type="search"
                className={s.input}
                placeholder="جستجوی کاربر، شرح یا معرف..."
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                style={{ minWidth: 220 }}
              />
            </div>
          </div>

          {filteredLedger.length === 0 ? (
            <div className={s.empty}>تراکنشی در این فیلتر ثبت نشده است.</div>
          ) : (
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>تاریخ</th>
                    <th>کاربر</th>
                    <th>نوع</th>
                    <th>مبلغ</th>
                    <th>مانده پس از تراکنش</th>
                    <th>شرح و ثبت‌کننده</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLedger.map((tx) => {
                    const isPos = tx.amount >= 0;
                    return (
                      <tr key={tx.id}>
                        <td className={s.userSub}>{fmtDate(tx.createdAt)}</td>
                        <td>
                          <div className={s.userCell}>
                            <span className={s.userName}>{tx.userName}</span>
                            <span className={s.userSub}>
                              {toFaDigits(tx.userPhone)} · {segmentLabel(tx.userSegment)}
                              {tx.referrerName ? ` (معرف: ${tx.referrerName})` : ''}
                            </span>
                          </div>
                        </td>
                        <td>
                          <span className={`${s.badge} ${isPos ? s.badgeCredit : s.badgeDebit}`}>
                            {kindLabel(tx.kind)}
                          </span>
                        </td>
                        <td>
                          <span className={s.balance} style={{ color: isPos ? '#047857' : '#b91c1c' }}>
                            {isPos ? '+' : '−'}
                            {fmtToman(Math.abs(tx.amount))}
                          </span>
                        </td>
                        <td className={s.balance}>{fmtToman(tx.balanceAfter)}</td>
                        <td>
                          <div className={s.userCell}>
                            <span>{tx.note || '—'}</span>
                            {tx.actorName && <span className={s.userSub}>توسط: {tx.actorName}</span>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MANAGE WALLET MODAL */}
      {selectedUser && (
        <div
          className={s.modalOverlay}
          onClick={() => {
            if (!submitting) setSelectedUser(null);
          }}
        >
          <div className={s.modalCard} onClick={(e) => e.stopPropagation()}>
            <div className={s.modalHead}>
              <div className={s.userCell}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 15.5 }}>{selectedUser.fullName?.trim() || 'بدون نام'}</strong>
                  <span className={`${s.badge} ${segmentBadgeClass(selectedUser.segment)}`}>
                    {segmentLabel(selectedUser.segment)}
                  </span>
                </div>
                <span className={s.userSub}>
                  {toFaDigits(selectedUser.phone)}
                  {selectedUser.referrerName ? ` · زیرمجموعه ${selectedUser.referrerName}` : ''}
                  {selectedUser.affiliateCode ? ` · کد همکار: ${selectedUser.affiliateCode}` : ''}
                </span>
              </div>
              <button
                type="button"
                className={s.linkBtn}
                onClick={() => setSelectedUser(null)}
                aria-label="بستن"
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            <div className={s.modalBody}>
              <div className={s.summaryStrip}>
                <div className={s.summaryBox}>
                  <span className={s.userSub}>موجودی فعلی</span>
                  <strong className={s.balancePos}>{fmtToman(selectedUser.balanceToman)}</strong>
                </div>
                <div className={s.summaryBox}>
                  <span className={s.userSub}>مجموع واریز</span>
                  <strong>{fmtToman(selectedUser.totalCreditedToman)}</strong>
                </div>
                <div className={s.summaryBox}>
                  <span className={s.userSub}>مجموع برداشت/خرید</span>
                  <strong>{fmtToman(selectedUser.totalDebitedToman)}</strong>
                </div>
              </div>

              {modalFeedback && <Alert tone={modalFeedback.tone}>{modalFeedback.text}</Alert>}

              <form onSubmit={submitAdjustment} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className={s.dirToggle}>
                  <button
                    type="button"
                    className={`${s.dirBtn} ${direction === 'credit' ? s.dirCreditActive : ''}`}
                    onClick={() => setDirection('credit')}
                  >
                    + شارژ (افزایش موجودی)
                  </button>
                  <button
                    type="button"
                    className={`${s.dirBtn} ${direction === 'debit' ? s.dirDebitActive : ''}`}
                    onClick={() => setDirection('debit')}
                  >
                    − کسر (کاهش موجودی)
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 12.5, fontWeight: 700 }}>مبلغ (تومان)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    className={s.input}
                    placeholder="مثلاً 250000"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value.replace(/[^\d]/g, ''))}
                    required
                  />
                  <div className={s.presets}>
                    {PRESETS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={s.presetBtn}
                        onClick={() => setAmountInput(String(p))}
                      >
                        {fmtToman(p)}
                      </button>
                    ))}
                  </div>
                  {parsedInputAmount > 0 && (
                    <span className={s.userSub}>
                      موجودی جدید پس از ثبت:{' '}
                      <strong style={{ color: previewBalance < 0 ? '#b91c1c' : '#047857' }}>
                        {fmtToman(previewBalance)}
                      </strong>
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 12.5, fontWeight: 700 }}>توضیح / دلیل تراکنش (ثبت در دفتر کل)</label>
                  <input
                    type="text"
                    className={s.input}
                    placeholder={direction === 'credit' ? 'مثلاً هدیه وفاداری / جبران خسارت / پاداش فروش' : 'مثلاً تسویه دستی / اصلاح خطا'}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    maxLength={150}
                    required
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <Button type="submit" loading={submitting} loadingText="در حال ثبت...">
                    {direction === 'credit' ? 'ثبت شارژ کیف پول' : 'ثبت کسر از کیف پول'}
                  </Button>
                  <Link href={`/admin/crm/customers/${selectedUser.id}`} className={s.linkBtn}>
                    مشاهده پرونده کامل CRM ←
                  </Link>
                </div>
              </form>

              <div>
                <h3 style={{ margin: '6px 0 10px', fontSize: 13.5, fontWeight: 800 }}>
                  تاریخچه تراکنش‌های این کاربر
                </h3>
                {loadingLedger ? (
                  <div className={s.empty} style={{ padding: 16 }}>
                    در حال بارگذاری تراکنش‌ها...
                  </div>
                ) : userLedger.length === 0 ? (
                  <div className={s.empty} style={{ padding: 16 }}>
                    هنوز تراکنشی برای این کاربر ثبت نشده است.
                  </div>
                ) : (
                  <div className={s.ledgerList}>
                    {userLedger.slice(0, 20).map((tx) => {
                      const isPos = tx.amount >= 0;
                      return (
                        <div key={tx.id} className={s.ledgerItem}>
                          <div className={s.userCell}>
                            <strong style={{ fontSize: 12.5 }}>{kindLabel(tx.kind)}</strong>
                            <span className={s.userSub}>{tx.note || '—'}</span>
                            <span className={s.userSub}>{fmtDate(tx.createdAt)}</span>
                          </div>
                          <div style={{ textAlign: 'left' }}>
                            <div className={s.balance} style={{ color: isPos ? '#047857' : '#b91c1c' }}>
                              {isPos ? '+' : '−'}
                              {fmtToman(Math.abs(tx.amount))}
                            </div>
                            <div className={s.userSub}>مانده: {fmtToman(tx.balanceAfter)}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
