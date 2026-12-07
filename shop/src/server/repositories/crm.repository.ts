import 'server-only';
import { query, queryOne, type Queryable } from '@/lib/db';
import {
  inferCrmStage,
  type AdminCustomerOrderDTO,
  type AdminCustomerRowDTO,
  type AdminReferredCustomerRowDTO,
  type AdminWalletEntryDTO,
  type AffiliateSubCustomerOrderDTO,
  type AffiliateSubCustomerRowDTO,
  type CrmChannel,
  type CrmNoteDTO,
  type CrmStage,
} from '@/lib/crm/types';

const PAID_ORDER_EXCL = `('canceled', 'refunded', 'pending_payment')`;

type RawAdminUserRow = {
  id: string;
  phone: string;
  full_name: string | null;
  status: 'active' | 'disabled';
  roles: string[] | null;
  created_at: Date;
  last_login_at: Date | null;
  orders_count: string;
  paid_orders_count: string;
  total_spent: string;
  last_order_at: Date | null;
  wallet_balance: string;
  referrer_id: string | null;
  referrer_name: string | null;
  referrer_code: string | null;
  crm_stage: CrmStage | null;
  crm_tags: string[] | null;
  next_follow_up_at: Date | null;
};

type RawAffiliateMetricsRow = {
  user_id: string;
  code: string | null;
  sub_count: string;
  referred_sales_30d: string;
  referred_sales_total: string;
  personal_30d: string;
  total_commission: string;
  pending_commission: string;
  has_override: boolean;
};

type RawReferredRow = {
  customer_id: string;
  customer_name: string | null;
  customer_phone: string;
  joined_at: Date;
  affiliate_id: string;
  affiliate_name: string | null;
  affiliate_phone: string;
  affiliate_code: string;
  orders_count: string;
  paid_orders_count: string;
  total_spent: string;
  commission_generated: string;
  last_order_at: Date | null;
  crm_stage: CrmStage | null;
};

function mapAdminUserRow(r: RawAdminUserRow): AdminCustomerRowDTO {
  const roles = Array.isArray(r.roles) ? r.roles : [];
  const paidOrdersCount = Number(r.paid_orders_count) || 0;
  const totalSpentToman = Number(r.total_spent) || 0;
  return {
    id: r.id,
    phone: r.phone,
    fullName: r.full_name,
    status: r.status,
    roles,
    isAffiliate: roles.includes('affiliate'),
    createdAt: r.created_at.toISOString(),
    lastLoginAt: r.last_login_at ? r.last_login_at.toISOString() : null,
    ordersCount: Number(r.orders_count) || 0,
    paidOrdersCount,
    totalSpentToman,
    lastOrderAt: r.last_order_at ? r.last_order_at.toISOString() : null,
    walletBalanceToman: Number(r.wallet_balance) || 0,
    referrerId: r.referrer_id,
    referrerName: r.referrer_name,
    referrerCode: r.referrer_code,
    stage:
      r.crm_stage ??
      inferCrmStage({
        paidOrdersCount,
        totalSpentToman,
        lastOrderAt: r.last_order_at,
      }),
    tags: Array.isArray(r.crm_tags) ? r.crm_tags : [],
    nextFollowUpAt: r.next_follow_up_at ? r.next_follow_up_at.toISOString() : null,
  };
}

export const crmRepository = {
  // ═══════════════════════════════════════════════════════════════════════════
  // ADMIN CRM QUERIES
  // ═══════════════════════════════════════════════════════════════════════════

  async listAllUsersWithStats(db?: Queryable): Promise<AdminCustomerRowDTO[]> {
    const rows = await query<RawAdminUserRow>(
      'crm.admin.list_users',
      `SELECT u.id::text, u.phone, u.full_name, u.status::text AS status,
              u.created_at, u.last_login_at,
              COALESCE(rl.roles, ARRAY[]::text[]) AS roles,
              COALESCE(ord.orders_count, 0)::text AS orders_count,
              COALESCE(ord.paid_orders_count, 0)::text AS paid_orders_count,
              COALESCE(ord.total_spent, 0)::text AS total_spent,
              ord.last_order_at,
              COALESCE(wl.balance_after, 0)::text AS wallet_balance,
              ar.referrer_user_id::text AS referrer_id,
              COALESCE(NULLIF(BTRIM(ru.full_name), ''), ru.phone) AS referrer_name,
              ar.code AS referrer_code,
              cp.stage AS crm_stage,
              cp.tags AS crm_tags,
              cp.next_follow_up_at
         FROM users u
         LEFT JOIN LATERAL (
           SELECT ARRAY_AGG(r.role::text ORDER BY r.role) AS roles
             FROM user_roles r WHERE r.user_id = u.id
         ) rl ON TRUE
         LEFT JOIN LATERAL (
           SELECT COUNT(*) AS orders_count,
                  COUNT(*) FILTER (WHERE o.status NOT IN ${PAID_ORDER_EXCL}) AS paid_orders_count,
                  COALESCE(SUM(o.total_payable) FILTER (WHERE o.status NOT IN ${PAID_ORDER_EXCL}), 0) AS total_spent,
                  MAX(o.created_at) AS last_order_at
             FROM orders o WHERE o.user_id = u.id
         ) ord ON TRUE
         LEFT JOIN LATERAL (
           SELECT w.balance_after FROM wallet_ledger w WHERE w.user_id = u.id ORDER BY w.id DESC LIMIT 1
         ) wl ON TRUE
         LEFT JOIN affiliate_referrals ar ON ar.buyer_user_id = u.id
         LEFT JOIN users ru ON ru.id = ar.referrer_user_id
         LEFT JOIN crm_customer_profiles cp ON cp.user_id = u.id
        WHERE u.deleted_at IS NULL
        ORDER BY u.created_at DESC
        LIMIT 500`,
      [],
      db,
    );
    return rows.map(mapAdminUserRow);
  },

  async findUserWithStats(userId: string, db?: Queryable): Promise<AdminCustomerRowDTO | null> {
    const row = await queryOne<RawAdminUserRow>(
      'crm.admin.find_user',
      `SELECT u.id::text, u.phone, u.full_name, u.status::text AS status,
              u.created_at, u.last_login_at,
              COALESCE(rl.roles, ARRAY[]::text[]) AS roles,
              COALESCE(ord.orders_count, 0)::text AS orders_count,
              COALESCE(ord.paid_orders_count, 0)::text AS paid_orders_count,
              COALESCE(ord.total_spent, 0)::text AS total_spent,
              ord.last_order_at,
              COALESCE(wl.balance_after, 0)::text AS wallet_balance,
              ar.referrer_user_id::text AS referrer_id,
              COALESCE(NULLIF(BTRIM(ru.full_name), ''), ru.phone) AS referrer_name,
              ar.code AS referrer_code,
              cp.stage AS crm_stage,
              cp.tags AS crm_tags,
              cp.next_follow_up_at
         FROM users u
         LEFT JOIN LATERAL (
           SELECT ARRAY_AGG(r.role::text ORDER BY r.role) AS roles
             FROM user_roles r WHERE r.user_id = u.id
         ) rl ON TRUE
         LEFT JOIN LATERAL (
           SELECT COUNT(*) AS orders_count,
                  COUNT(*) FILTER (WHERE o.status NOT IN ${PAID_ORDER_EXCL}) AS paid_orders_count,
                  COALESCE(SUM(o.total_payable) FILTER (WHERE o.status NOT IN ${PAID_ORDER_EXCL}), 0) AS total_spent,
                  MAX(o.created_at) AS last_order_at
             FROM orders o WHERE o.user_id = u.id
         ) ord ON TRUE
         LEFT JOIN LATERAL (
           SELECT w.balance_after FROM wallet_ledger w WHERE w.user_id = u.id ORDER BY w.id DESC LIMIT 1
         ) wl ON TRUE
         LEFT JOIN affiliate_referrals ar ON ar.buyer_user_id = u.id
         LEFT JOIN users ru ON ru.id = ar.referrer_user_id
         LEFT JOIN crm_customer_profiles cp ON cp.user_id = u.id
        WHERE u.id = $1 AND u.deleted_at IS NULL`,
      [userId],
      db,
    );
    return row ? mapAdminUserRow(row) : null;
  },

  async listAffiliateMetrics(userIds: readonly string[], db?: Queryable): Promise<Map<string, RawAffiliateMetricsRow>> {
    const map = new Map<string, RawAffiliateMetricsRow>();
    if (!userIds.length) return map;
    const rows = await query<RawAffiliateMetricsRow>(
      'crm.admin.affiliate_metrics',
      `SELECT u.id::text AS user_id,
              ac.code,
              COALESCE(sub.cnt, 0)::text AS sub_count,
              COALESCE(ref30.sales_30d, 0)::text AS referred_sales_30d,
              COALESCE(reftot.sales_total, 0)::text AS referred_sales_total,
              COALESCE(pers30.personal_30d, 0)::text AS personal_30d,
              COALESCE(comm.total_comm, 0)::text AS total_commission,
              COALESCE(comm.pending_comm, 0)::text AS pending_commission,
              (ov.user_id IS NOT NULL) AS has_override
         FROM users u
         LEFT JOIN affiliate_codes ac ON ac.user_id = u.id
         LEFT JOIN affiliate_user_overrides ov ON ov.user_id = u.id
         LEFT JOIN LATERAL (
           SELECT COUNT(*) AS cnt FROM affiliate_referrals ar WHERE ar.referrer_user_id = u.id
         ) sub ON TRUE
         LEFT JOIN LATERAL (
           SELECT COALESCE(SUM(o.total_payable), 0) AS sales_30d
             FROM orders o
             JOIN affiliate_referrals ar ON ar.buyer_user_id = o.user_id
            WHERE ar.referrer_user_id = u.id
              AND o.status NOT IN ${PAID_ORDER_EXCL}
              AND o.created_at >= now() - interval '30 days'
         ) ref30 ON TRUE
         LEFT JOIN LATERAL (
           SELECT COALESCE(SUM(o.total_payable), 0) AS sales_total
             FROM orders o
             JOIN affiliate_referrals ar ON ar.buyer_user_id = o.user_id
            WHERE ar.referrer_user_id = u.id
              AND o.status NOT IN ${PAID_ORDER_EXCL}
         ) reftot ON TRUE
         LEFT JOIN LATERAL (
           SELECT COALESCE(SUM(o.total_payable), 0) AS personal_30d
             FROM orders o
            WHERE o.user_id = u.id
              AND o.status NOT IN ${PAID_ORDER_EXCL}
              AND o.created_at >= now() - interval '30 days'
         ) pers30 ON TRUE
         LEFT JOIN LATERAL (
           SELECT COALESCE(SUM(c.amount) FILTER (WHERE c.status IN ('approved', 'paid')), 0) AS total_comm,
                  COALESCE(SUM(c.amount) FILTER (WHERE c.status = 'pending'), 0) AS pending_comm
             FROM commissions c WHERE c.affiliate_user_id = u.id
         ) comm ON TRUE
        WHERE u.id = ANY($1::bigint[])`,
      [userIds],
      db,
    );
    for (const r of rows) map.set(r.user_id, r);
    return map;
  },

  async listReferredCustomers(
    opts: { affiliateUserId?: string } = {},
    db?: Queryable,
  ): Promise<AdminReferredCustomerRowDTO[]> {
    const params: unknown[] = [];
    const where = ['cu.deleted_at IS NULL'];
    if (opts.affiliateUserId) {
      params.push(opts.affiliateUserId);
      where.push(`ar.referrer_user_id = $${params.length}`);
    }

    const rows = await query<RawReferredRow>(
      'crm.admin.list_referred',
      `SELECT cu.id::text AS customer_id,
              cu.full_name AS customer_name,
              cu.phone AS customer_phone,
              ar.created_at AS joined_at,
              au.id::text AS affiliate_id,
              au.full_name AS affiliate_name,
              au.phone AS affiliate_phone,
              ar.code AS affiliate_code,
              COALESCE(ord.orders_count, 0)::text AS orders_count,
              COALESCE(ord.paid_orders_count, 0)::text AS paid_orders_count,
              COALESCE(ord.total_spent, 0)::text AS total_spent,
              COALESCE(comm.comm_sum, 0)::text AS commission_generated,
              ord.last_order_at,
              cp.stage AS crm_stage
         FROM affiliate_referrals ar
         JOIN users cu ON cu.id = ar.buyer_user_id
         JOIN users au ON au.id = ar.referrer_user_id
         LEFT JOIN crm_customer_profiles cp ON cp.user_id = cu.id
         LEFT JOIN LATERAL (
           SELECT COUNT(*) AS orders_count,
                  COUNT(*) FILTER (WHERE o.status NOT IN ${PAID_ORDER_EXCL}) AS paid_orders_count,
                  COALESCE(SUM(o.total_payable) FILTER (WHERE o.status NOT IN ${PAID_ORDER_EXCL}), 0) AS total_spent,
                  MAX(o.created_at) AS last_order_at
             FROM orders o WHERE o.user_id = cu.id
         ) ord ON TRUE
         LEFT JOIN LATERAL (
           SELECT COALESCE(SUM(c.amount) FILTER (WHERE c.status <> 'cancelled'), 0) AS comm_sum
             FROM commissions c
             JOIN orders o ON o.id = c.order_id
            WHERE o.user_id = cu.id AND c.affiliate_user_id = au.id
         ) comm ON TRUE
        WHERE ${where.join(' AND ')}
        ORDER BY COALESCE(ord.total_spent, 0) DESC, ar.created_at DESC
        LIMIT 500`,
      params,
      db,
    );

    return rows.map((r) => {
      const paidOrdersCount = Number(r.paid_orders_count) || 0;
      const totalSpentToman = Number(r.total_spent) || 0;
      return {
        customerId: r.customer_id,
        customerName: r.customer_name,
        customerPhone: r.customer_phone,
        joinedAt: r.joined_at.toISOString(),
        affiliateId: r.affiliate_id,
        affiliateName: r.affiliate_name,
        affiliatePhone: r.affiliate_phone,
        affiliateCode: r.affiliate_code,
        ordersCount: Number(r.orders_count) || 0,
        totalSpentToman,
        commissionGeneratedToman: Number(r.commission_generated) || 0,
        lastOrderAt: r.last_order_at ? r.last_order_at.toISOString() : null,
        stage:
          r.crm_stage ??
          inferCrmStage({
            paidOrdersCount,
            totalSpentToman,
            lastOrderAt: r.last_order_at,
          }),
      };
    });
  },

  async listCustomerOrders(userId: string, limit = 100, db?: Queryable): Promise<AdminCustomerOrderDTO[]> {
    const rows = await query<{
      id: string;
      number: string;
      status: string;
      payment_method: string;
      total_payable: string;
      items_total: string;
      discount_total: string;
      created_at: Date;
      paid_at: Date | null;
    }>(
      'crm.admin.customer_orders',
      `SELECT id::text, number, status::text, payment_method::text,
              total_payable::text, items_total::text, discount_total::text,
              created_at, paid_at
         FROM orders
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT $2`,
      [userId, limit],
      db,
    );
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      status: r.status,
      paymentMethod: r.payment_method,
      totalPayableToman: Number(r.total_payable) || 0,
      itemsTotalToman: Number(r.items_total) || 0,
      discountTotalToman: Number(r.discount_total) || 0,
      createdAt: r.created_at.toISOString(),
      paidAt: r.paid_at ? r.paid_at.toISOString() : null,
    }));
  },

  async customerWalletSummary(
    userId: string,
    db?: Queryable,
  ): Promise<{
    balanceToman: number;
    totalCreditsToman: number;
    totalDebitsToman: number;
    entries: AdminWalletEntryDTO[];
  }> {
    const agg = await queryOne<{ credits: string; debits: string }>(
      'crm.admin.wallet_agg',
      `SELECT COALESCE(SUM(amount) FILTER (WHERE amount > 0), 0)::text AS credits,
              COALESCE(SUM(ABS(amount)) FILTER (WHERE amount < 0), 0)::text AS debits
         FROM wallet_ledger
        WHERE user_id = $1`,
      [userId],
      db,
    );
    const rows = await query<{
      id: string;
      kind: string;
      amount: string;
      balance_after: string;
      ref: string | null;
      note: string | null;
      created_at: Date;
    }>(
      'crm.admin.wallet_entries',
      `SELECT id::text, kind::text, amount::text, balance_after::text, ref, note, created_at
         FROM wallet_ledger
        WHERE user_id = $1
        ORDER BY id DESC
        LIMIT 80`,
      [userId],
      db,
    );
    return {
      balanceToman: rows[0] ? Number(rows[0].balance_after) || 0 : 0,
      totalCreditsToman: Number(agg?.credits ?? '0') || 0,
      totalDebitsToman: Number(agg?.debits ?? '0') || 0,
      entries: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        amount: Number(r.amount) || 0,
        balanceAfter: Number(r.balance_after) || 0,
        ref: r.ref,
        note: r.note,
        createdAt: r.created_at.toISOString(),
      })),
    };
  },

  async saveAdminCrmProfile(
    input: {
      userId: string;
      stage: CrmStage;
      tags: string[];
      nextFollowUpAt: Date | null;
      actorUserId: string;
    },
    db?: Queryable,
  ): Promise<void> {
    await query(
      'crm.admin.save_profile',
      `INSERT INTO crm_customer_profiles (user_id, stage, tags, next_follow_up_at, updated_by, updated_at)
       VALUES ($1, $2::crm_stage, $3::text[], $4, $5, now())
       ON CONFLICT (user_id) DO UPDATE SET
         stage = EXCLUDED.stage,
         tags = EXCLUDED.tags,
         next_follow_up_at = EXCLUDED.next_follow_up_at,
         updated_by = EXCLUDED.updated_by,
         updated_at = now()`,
      [input.userId, input.stage, input.tags, input.nextFollowUpAt, input.actorUserId],
      db,
    );
  },

  async listAdminNotes(userId: string, db?: Queryable): Promise<CrmNoteDTO[]> {
    const rows = await query<{
      id: string;
      channel: CrmChannel;
      body: string;
      author_name: string | null;
      created_at: Date;
    }>(
      'crm.admin.list_notes',
      `SELECT n.id::text, n.channel, n.body,
              COALESCE(NULLIF(BTRIM(u.full_name), ''), u.phone) AS author_name,
              n.created_at
         FROM crm_notes n
         LEFT JOIN users u ON u.id = n.author_user_id
        WHERE n.user_id = $1
        ORDER BY n.created_at DESC
        LIMIT 80`,
      [userId],
      db,
    );
    return rows.map((r) => ({
      id: r.id,
      channel: r.channel,
      body: r.body,
      authorName: r.author_name,
      createdAt: r.created_at.toISOString(),
    }));
  },

  async addAdminNote(
    input: { userId: string; authorUserId: string; channel: CrmChannel; body: string },
    db?: Queryable,
  ): Promise<CrmNoteDTO> {
    const row = await queryOne<{ id: string; channel: CrmChannel; body: string; created_at: Date }>(
      'crm.admin.add_note',
      `INSERT INTO crm_notes (user_id, author_user_id, channel, body)
       VALUES ($1, $2, $3::crm_channel, $4)
       RETURNING id::text, channel, body, created_at`,
      [input.userId, input.authorUserId, input.channel, input.body],
      db,
    );
    return {
      id: row!.id,
      channel: row!.channel,
      body: row!.body,
      authorName: null,
      createdAt: row!.created_at.toISOString(),
    };
  },

  async setUserStatus(userId: string, status: 'active' | 'disabled', db?: Queryable): Promise<boolean> {
    const rows = await query<{ id: string }>(
      'crm.admin.set_user_status',
      `UPDATE users SET status = $2::user_status, updated_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING id::text`,
      [userId, status],
      db,
    );
    return rows.length > 0;
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // AFFILIATE MEMBER'S OWN CRM QUERIES (STRICTLY SCOPED TO affiliateUserId)
  // ═══════════════════════════════════════════════════════════════════════════

  async listAffiliateSubCustomers(
    affiliateUserId: string,
    db?: Queryable,
  ): Promise<AffiliateSubCustomerRowDTO[]> {
    const rows = await query<{
      customer_id: string;
      full_name: string | null;
      phone: string;
      joined_at: Date;
      orders_count: string;
      paid_orders_count: string;
      total_spent: string;
      comm_earned: string;
      comm_pending: string;
      last_order_at: Date | null;
      crm_stage: CrmStage | null;
      crm_tags: string[] | null;
      next_follow_up_at: Date | null;
      notes_count: string;
    }>(
      'crm.affiliate.list_sub_customers',
      `SELECT cu.id::text AS customer_id,
              cu.full_name,
              cu.phone,
              ar.created_at AS joined_at,
              COALESCE(ord.orders_count, 0)::text AS orders_count,
              COALESCE(ord.paid_orders_count, 0)::text AS paid_orders_count,
              COALESCE(ord.total_spent, 0)::text AS total_spent,
              COALESCE(comm.earned, 0)::text AS comm_earned,
              COALESCE(comm.pending, 0)::text AS comm_pending,
              ord.last_order_at,
              acp.stage AS crm_stage,
              acp.tags AS crm_tags,
              acp.next_follow_up_at,
              COALESCE(nt.cnt, 0)::text AS notes_count
         FROM affiliate_referrals ar
         JOIN users cu ON cu.id = ar.buyer_user_id
         LEFT JOIN affiliate_crm_profiles acp
                ON acp.affiliate_user_id = ar.referrer_user_id AND acp.customer_user_id = cu.id
         LEFT JOIN LATERAL (
           SELECT COUNT(*) AS orders_count,
                  COUNT(*) FILTER (WHERE o.status NOT IN ${PAID_ORDER_EXCL}) AS paid_orders_count,
                  COALESCE(SUM(o.total_payable) FILTER (WHERE o.status NOT IN ${PAID_ORDER_EXCL}), 0) AS total_spent,
                  MAX(o.created_at) AS last_order_at
             FROM orders o WHERE o.user_id = cu.id
         ) ord ON TRUE
         LEFT JOIN LATERAL (
           SELECT COALESCE(SUM(c.amount) FILTER (WHERE c.status IN ('approved', 'paid')), 0) AS earned,
                  COALESCE(SUM(c.amount) FILTER (WHERE c.status = 'pending'), 0) AS pending
             FROM commissions c
             JOIN orders o ON o.id = c.order_id
            WHERE o.user_id = cu.id AND c.affiliate_user_id = ar.referrer_user_id
         ) comm ON TRUE
         LEFT JOIN LATERAL (
           SELECT COUNT(*) AS cnt
             FROM affiliate_crm_notes n
            WHERE n.affiliate_user_id = ar.referrer_user_id AND n.customer_user_id = cu.id
         ) nt ON TRUE
        WHERE ar.referrer_user_id = $1 AND cu.deleted_at IS NULL
        ORDER BY COALESCE(ord.total_spent, 0) DESC, ar.created_at DESC
        LIMIT 400`,
      [affiliateUserId],
      db,
    );

    return rows.map((r) => {
      const paidOrdersCount = Number(r.paid_orders_count) || 0;
      const totalSpentToman = Number(r.total_spent) || 0;
      return {
        customerId: r.customer_id,
        name: r.full_name?.trim() || `مشتری ${r.phone.slice(-4)}`,
        phone: r.phone,
        joinedAt: r.joined_at.toISOString(),
        ordersCount: Number(r.orders_count) || 0,
        paidOrdersCount,
        totalSpentToman,
        commissionEarnedToman: Number(r.comm_earned) || 0,
        commissionPendingToman: Number(r.comm_pending) || 0,
        lastOrderAt: r.last_order_at ? r.last_order_at.toISOString() : null,
        stage:
          r.crm_stage ??
          inferCrmStage({
            paidOrdersCount,
            totalSpentToman,
            lastOrderAt: r.last_order_at,
          }),
        tags: Array.isArray(r.crm_tags) ? r.crm_tags : [],
        nextFollowUpAt: r.next_follow_up_at ? r.next_follow_up_at.toISOString() : null,
        notesCount: Number(r.notes_count) || 0,
      };
    });
  },

  async verifyAffiliateOwnsCustomer(
    affiliateUserId: string,
    customerUserId: string,
    db?: Queryable,
  ): Promise<boolean> {
    const row = await queryOne<{ ok: number }>(
      'crm.affiliate.verify_owner',
      `SELECT 1 AS ok FROM affiliate_referrals WHERE referrer_user_id = $1 AND buyer_user_id = $2`,
      [affiliateUserId, customerUserId],
      db,
    );
    return Boolean(row);
  },

  async listAffiliateSubCustomerOrders(
    affiliateUserId: string,
    customerUserId: string,
    db?: Queryable,
  ): Promise<AffiliateSubCustomerOrderDTO[]> {
    const rows = await query<{
      number: string;
      status: string;
      total_payable: string;
      commission_amount: string;
      commission_status: string | null;
      created_at: Date;
    }>(
      'crm.affiliate.sub_customer_orders',
      `SELECT o.number, o.status::text, o.total_payable::text,
              COALESCE(c.amount, 0)::text AS commission_amount,
              c.status::text AS commission_status,
              o.created_at
         FROM orders o
         LEFT JOIN commissions c ON c.order_id = o.id AND c.affiliate_user_id = $1
        WHERE o.user_id = $2
        ORDER BY o.created_at DESC
        LIMIT 80`,
      [affiliateUserId, customerUserId],
      db,
    );
    return rows.map((r) => ({
      number: r.number,
      status: r.status,
      totalPayableToman: Number(r.total_payable) || 0,
      commissionAmountToman: Number(r.commission_amount) || 0,
      commissionStatus: r.commission_status,
      createdAt: r.created_at.toISOString(),
    }));
  },

  async saveAffiliateCrmProfile(
    input: {
      affiliateUserId: string;
      customerUserId: string;
      stage: CrmStage;
      tags: string[];
      nextFollowUpAt: Date | null;
    },
    db?: Queryable,
  ): Promise<void> {
    await query(
      'crm.affiliate.save_profile',
      `INSERT INTO affiliate_crm_profiles (affiliate_user_id, customer_user_id, stage, tags, next_follow_up_at, updated_at)
       VALUES ($1, $2, $3::crm_stage, $4::text[], $5, now())
       ON CONFLICT (affiliate_user_id, customer_user_id) DO UPDATE SET
         stage = EXCLUDED.stage,
         tags = EXCLUDED.tags,
         next_follow_up_at = EXCLUDED.next_follow_up_at,
         updated_at = now()`,
      [input.affiliateUserId, input.customerUserId, input.stage, input.tags, input.nextFollowUpAt],
      db,
    );
  },

  async listAffiliateCrmNotes(
    affiliateUserId: string,
    customerUserId: string,
    db?: Queryable,
  ): Promise<CrmNoteDTO[]> {
    const rows = await query<{ id: string; channel: CrmChannel; body: string; created_at: Date }>(
      'crm.affiliate.list_notes',
      `SELECT id::text, channel, body, created_at
         FROM affiliate_crm_notes
        WHERE affiliate_user_id = $1 AND customer_user_id = $2
        ORDER BY created_at DESC
        LIMIT 60`,
      [affiliateUserId, customerUserId],
      db,
    );
    return rows.map((r) => ({
      id: r.id,
      channel: r.channel,
      body: r.body,
      authorName: 'شما',
      createdAt: r.created_at.toISOString(),
    }));
  },

  async addAffiliateCrmNote(
    input: { affiliateUserId: string; customerUserId: string; channel: CrmChannel; body: string },
    db?: Queryable,
  ): Promise<CrmNoteDTO> {
    const row = await queryOne<{ id: string; channel: CrmChannel; body: string; created_at: Date }>(
      'crm.affiliate.add_note',
      `INSERT INTO affiliate_crm_notes (affiliate_user_id, customer_user_id, channel, body)
       VALUES ($1, $2, $3::crm_channel, $4)
       RETURNING id::text, channel, body, created_at`,
      [input.affiliateUserId, input.customerUserId, input.channel, input.body],
      db,
    );
    return {
      id: row!.id,
      channel: row!.channel,
      body: row!.body,
      authorName: 'شما',
      createdAt: row!.created_at.toISOString(),
    };
  },
};
