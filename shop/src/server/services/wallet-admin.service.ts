import 'server-only';
import { query, queryOne } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { authorize } from '@/server/auth/guards';
import type { WalletEntryKind } from '@/server/repositories/wallet.repository';
import { crmService } from '@/server/services/crm.service';

export type WalletSegment = 'regular' | 'affiliate' | 'referred';

export type AdminWalletUserRow = {
  id: string;
  fullName: string | null;
  phone: string;
  status: 'active' | 'disabled';
  roles: string[];
  isAffiliate: boolean;
  segment: WalletSegment;
  affiliateCode: string | null;
  referrerId: string | null;
  referrerName: string | null;
  referrerCode: string | null;
  balanceToman: number;
  totalCreditedToman: number;
  totalDebitedToman: number;
  totalCommissionToman: number;
  entriesCount: number;
  pendingWithdrawalToman: number;
  lastTxAt: string | null;
  createdAt: string;
};

export type AdminWalletLedgerRow = {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  userSegment: WalletSegment;
  referrerName: string | null;
  kind: WalletEntryKind;
  amount: number;
  balanceAfter: number;
  orderId: string | null;
  ref: string | null;
  note: string | null;
  actorName: string | null;
  createdAt: string;
};

export type AdminWalletAffiliateGroup = {
  affiliateId: string;
  affiliateName: string;
  affiliatePhone: string;
  affiliateCode: string | null;
  balanceToman: number;
  totalCommissionToman: number;
  pendingWithdrawalToman: number;
  subCustomersCount: number;
  subCustomersTotalBalanceToman: number;
  subCustomers: AdminWalletUserRow[];
};

export type AdminWalletsOverview = {
  kpis: {
    totalUsersCount: number;
    usersWithBalanceCount: number;
    totalBalanceToman: number;
    regularCount: number;
    regularBalanceToman: number;
    affiliateCount: number;
    affiliateBalanceToman: number;
    referredCount: number;
    referredBalanceToman: number;
    totalCreditedToman: number;
    totalDebitedToman: number;
    pendingWithdrawalsCount: number;
    pendingWithdrawalsToman: number;
  };
  users: AdminWalletUserRow[];
  affiliateGroups: AdminWalletAffiliateGroup[];
  recentTransactions: AdminWalletLedgerRow[];
};

type RawWalletUser = {
  id: string;
  full_name: string | null;
  phone: string;
  status: 'active' | 'disabled';
  created_at: Date;
  roles: string[] | null;
  affiliate_code: string | null;
  referrer_id: string | null;
  referrer_name: string | null;
  referrer_code: string | null;
  balance: number;
  total_credited: number;
  total_debited: number;
  total_commission: number;
  entries_count: number;
  last_tx_at: Date | null;
  pending_withdrawal: number;
};

type RawLedgerRow = {
  id: string;
  user_id: string;
  user_name: string | null;
  user_phone: string;
  is_affiliate: boolean;
  referrer_id: string | null;
  referrer_name: string | null;
  kind: WalletEntryKind;
  amount: number;
  balance_after: number;
  order_id: string | null;
  ref: string | null;
  note: string | null;
  actor_name: string | null;
  created_at: Date;
};

function computeSegment(isAffiliate: boolean, referrerId: string | null): WalletSegment {
  if (isAffiliate) return 'affiliate';
  if (referrerId) return 'referred';
  return 'regular';
}

export const walletAdminService = {
  async overview(): Promise<AdminWalletsOverview> {
    await authorize('admin');

    const [rawUsers, rawTxs, pendingWdRow] = await Promise.all([
      query<RawWalletUser>(
        'wallet_admin.users',
        `SELECT u.id::text,
                u.full_name,
                u.phone,
                u.status::text AS status,
                u.created_at,
                COALESCE(rl.roles, ARRAY[]::text[]) AS roles,
                ac.code AS affiliate_code,
                ar.referrer_user_id::text AS referrer_id,
                COALESCE(NULLIF(BTRIM(ru.full_name), ''), ru.phone) AS referrer_name,
                ar.code AS referrer_code,
                COALESCE(last_w.balance_after, 0)::float8 AS balance,
                COALESCE(agg.total_credited, 0)::float8 AS total_credited,
                COALESCE(agg.total_debited, 0)::float8 AS total_debited,
                COALESCE(agg.total_commission, 0)::float8 AS total_commission,
                COALESCE(agg.entries_count, 0)::int AS entries_count,
                agg.last_tx_at,
                COALESCE(wd.pending_amount, 0)::float8 AS pending_withdrawal
           FROM users u
           LEFT JOIN LATERAL (
             SELECT ARRAY_AGG(r.role::text ORDER BY r.role) AS roles
               FROM user_roles r WHERE r.user_id = u.id
           ) rl ON TRUE
           LEFT JOIN affiliate_codes ac ON ac.user_id = u.id
           LEFT JOIN affiliate_referrals ar ON ar.buyer_user_id = u.id
           LEFT JOIN users ru ON ru.id = ar.referrer_user_id
           LEFT JOIN LATERAL (
             SELECT w.balance_after FROM wallet_ledger w WHERE w.user_id = u.id ORDER BY w.id DESC LIMIT 1
           ) last_w ON TRUE
           LEFT JOIN LATERAL (
             SELECT COALESCE(SUM(w.amount) FILTER (WHERE w.amount > 0), 0) AS total_credited,
                    COALESCE(SUM(ABS(w.amount)) FILTER (WHERE w.amount < 0), 0) AS total_debited,
                    COALESCE(SUM(w.amount) FILTER (WHERE w.kind = 'commission'), 0) AS total_commission,
                    COUNT(*) AS entries_count,
                    MAX(w.created_at) AS last_tx_at
               FROM wallet_ledger w WHERE w.user_id = u.id
           ) agg ON TRUE
           LEFT JOIN LATERAL (
             SELECT COALESCE(SUM(w.amount), 0) AS pending_amount
               FROM withdrawals w WHERE w.user_id = u.id AND w.status = 'pending'
           ) wd ON TRUE
          WHERE u.deleted_at IS NULL
          ORDER BY COALESCE(last_w.balance_after, 0) DESC, agg.last_tx_at DESC NULLS LAST, u.created_at DESC
          LIMIT 600`,
      ),
      query<RawLedgerRow>(
        'wallet_admin.recent_txs',
        `SELECT w.id::text,
                w.user_id::text,
                COALESCE(NULLIF(BTRIM(u.full_name), ''), u.phone) AS user_name,
                u.phone AS user_phone,
                EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'affiliate') AS is_affiliate,
                ar.referrer_user_id::text AS referrer_id,
                COALESCE(NULLIF(BTRIM(ru.full_name), ''), ru.phone) AS referrer_name,
                w.kind,
                w.amount::float8 AS amount,
                w.balance_after::float8 AS balance_after,
                w.order_id::text,
                w.ref,
                w.note,
                COALESCE(NULLIF(BTRIM(act.full_name), ''), act.phone) AS actor_name,
                w.created_at
           FROM wallet_ledger w
           JOIN users u ON u.id = w.user_id
           LEFT JOIN affiliate_referrals ar ON ar.buyer_user_id = u.id
           LEFT JOIN users ru ON ru.id = ar.referrer_user_id
           LEFT JOIN users act ON act.id = w.created_by
          ORDER BY w.id DESC
          LIMIT 120`,
      ),
      queryOne<{ cnt: number; total: number }>(
        'wallet_admin.pending_wd',
        `SELECT count(*)::int AS cnt, COALESCE(SUM(amount), 0)::float8 AS total
           FROM withdrawals
          WHERE status = 'pending'`,
      ),
    ]);

    const users: AdminWalletUserRow[] = rawUsers.map((r) => {
      const roles = Array.isArray(r.roles) ? r.roles : [];
      const isAffiliate = roles.includes('affiliate');
      return {
        id: r.id,
        fullName: r.full_name,
        phone: r.phone,
        status: r.status,
        roles,
        isAffiliate,
        segment: computeSegment(isAffiliate, r.referrer_id),
        affiliateCode: r.affiliate_code,
        referrerId: r.referrer_id,
        referrerName: r.referrer_name,
        referrerCode: r.referrer_code,
        balanceToman: Number(r.balance) || 0,
        totalCreditedToman: Number(r.total_credited) || 0,
        totalDebitedToman: Number(r.total_debited) || 0,
        totalCommissionToman: Number(r.total_commission) || 0,
        entriesCount: Number(r.entries_count) || 0,
        pendingWithdrawalToman: Number(r.pending_withdrawal) || 0,
        lastTxAt: r.last_tx_at ? r.last_tx_at.toISOString() : null,
        createdAt: r.created_at.toISOString(),
      };
    });

    // Build Affiliate -> Sub-customers groups
    const subsByAffiliate = new Map<string, AdminWalletUserRow[]>();
    for (const u of users) {
      if (u.referrerId) {
        const list = subsByAffiliate.get(u.referrerId) ?? [];
        list.push(u);
        subsByAffiliate.set(u.referrerId, list);
      }
    }

    const affiliateGroups: AdminWalletAffiliateGroup[] = users
      .filter((u) => u.isAffiliate)
      .map((aff) => {
        const subs = subsByAffiliate.get(aff.id) ?? [];
        return {
          affiliateId: aff.id,
          affiliateName: aff.fullName?.trim() || aff.phone,
          affiliatePhone: aff.phone,
          affiliateCode: aff.affiliateCode,
          balanceToman: aff.balanceToman,
          totalCommissionToman: aff.totalCommissionToman,
          pendingWithdrawalToman: aff.pendingWithdrawalToman,
          subCustomersCount: subs.length,
          subCustomersTotalBalanceToman: subs.reduce((acc, s) => acc + s.balanceToman, 0),
          subCustomers: subs,
        };
      })
      .sort((a, b) => b.balanceToman + b.subCustomersTotalBalanceToman - (a.balanceToman + a.subCustomersTotalBalanceToman));

    let totalBalanceToman = 0;
    let regularCount = 0;
    let regularBalanceToman = 0;
    let affiliateCount = 0;
    let affiliateBalanceToman = 0;
    let referredCount = 0;
    let referredBalanceToman = 0;
    let totalCreditedToman = 0;
    let totalDebitedToman = 0;
    let usersWithBalanceCount = 0;

    for (const u of users) {
      totalBalanceToman += u.balanceToman;
      totalCreditedToman += u.totalCreditedToman;
      totalDebitedToman += u.totalDebitedToman;
      if (u.balanceToman > 0) usersWithBalanceCount += 1;
      if (u.segment === 'affiliate') {
        affiliateCount += 1;
        affiliateBalanceToman += u.balanceToman;
      } else if (u.segment === 'referred') {
        referredCount += 1;
        referredBalanceToman += u.balanceToman;
      } else {
        regularCount += 1;
        regularBalanceToman += u.balanceToman;
      }
    }

    const recentTransactions: AdminWalletLedgerRow[] = rawTxs.map((t) => ({
      id: t.id,
      userId: t.user_id,
      userName: t.user_name || t.user_phone,
      userPhone: t.user_phone,
      userSegment: computeSegment(t.is_affiliate, t.referrer_id),
      referrerName: t.referrer_name,
      kind: t.kind,
      amount: Number(t.amount) || 0,
      balanceAfter: Number(t.balance_after) || 0,
      orderId: t.order_id,
      ref: t.ref,
      note: t.note,
      actorName: t.actor_name,
      createdAt: t.created_at.toISOString(),
    }));

    return {
      kpis: {
        totalUsersCount: users.length,
        usersWithBalanceCount,
        totalBalanceToman,
        regularCount,
        regularBalanceToman,
        affiliateCount,
        affiliateBalanceToman,
        referredCount,
        referredBalanceToman,
        totalCreditedToman,
        totalDebitedToman,
        pendingWithdrawalsCount: pendingWdRow?.cnt ?? 0,
        pendingWithdrawalsToman: Number(pendingWdRow?.total ?? 0),
      },
      users,
      affiliateGroups,
      recentTransactions,
    };
  },

  async userLedger(userId: string): Promise<AdminWalletLedgerRow[]> {
    await authorize('admin');
    if (!/^\d+$/.test(userId)) throw new AppError('NOT_FOUND', { message: 'کاربر یافت نشد.' });

    const rows = await query<RawLedgerRow>(
      'wallet_admin.user_ledger',
      `SELECT w.id::text,
              w.user_id::text,
              COALESCE(NULLIF(BTRIM(u.full_name), ''), u.phone) AS user_name,
              u.phone AS user_phone,
              EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'affiliate') AS is_affiliate,
              ar.referrer_user_id::text AS referrer_id,
              COALESCE(NULLIF(BTRIM(ru.full_name), ''), ru.phone) AS referrer_name,
              w.kind,
              w.amount::float8 AS amount,
              w.balance_after::float8 AS balance_after,
              w.order_id::text,
              w.ref,
              w.note,
              COALESCE(NULLIF(BTRIM(act.full_name), ''), act.phone) AS actor_name,
              w.created_at
         FROM wallet_ledger w
         JOIN users u ON u.id = w.user_id
         LEFT JOIN affiliate_referrals ar ON ar.buyer_user_id = u.id
         LEFT JOIN users ru ON ru.id = ar.referrer_user_id
         LEFT JOIN users act ON act.id = w.created_by
        WHERE w.user_id = $1
        ORDER BY w.id DESC
        LIMIT 100`,
      [userId],
    );

    return rows.map((t) => ({
      id: t.id,
      userId: t.user_id,
      userName: t.user_name || t.user_phone,
      userPhone: t.user_phone,
      userSegment: computeSegment(t.is_affiliate, t.referrer_id),
      referrerName: t.referrer_name,
      kind: t.kind,
      amount: Number(t.amount) || 0,
      balanceAfter: Number(t.balance_after) || 0,
      orderId: t.order_id,
      ref: t.ref,
      note: t.note,
      actorName: t.actor_name,
      createdAt: t.created_at.toISOString(),
    }));
  },

  async adjustWallet(input: {
    userId: string;
    direction: 'credit' | 'debit';
    amountToman: number;
    note: string;
  }) {
    return crmService.adminAdjustWallet(input);
  },
};
