/**
 * Pure CRM types, lifecycle stages, interaction channels, and smart segmentation logic
 * shared across Admin CRM and Affiliate Member CRM.
 */

export type CrmStage = 'lead' | 'active' | 'vip' | 'at_risk' | 'churned';
export type CrmChannel = 'note' | 'call' | 'sms' | 'chat' | 'whatsapp';

export const CRM_STAGE_META: Record<
  CrmStage,
  { label: string; tone: 'muted' | 'success' | 'brand' | 'warning' | 'danger' }
> = {
  lead: { label: 'سرنخ جدید', tone: 'muted' },
  active: { label: 'خریدار فعال', tone: 'success' },
  vip: { label: 'مشتری VIP', tone: 'brand' },
  at_risk: { label: 'نیاز به پیگیری', tone: 'warning' },
  churned: { label: 'غیرفعال', tone: 'danger' },
};

export const CRM_CHANNEL_LABEL: Record<CrmChannel, string> = {
  note: 'یادداشت',
  call: 'تماس تلفنی',
  sms: 'پیامک',
  chat: 'چت آنلاین',
  whatsapp: 'واتساپ / پیام‌رسان',
};

export const WALLET_KIND_LABEL: Record<string, string> = {
  topup: 'افزایش موجودی',
  order_payment: 'پرداخت سفارش',
  refund: 'بازگشت وجه سفارش',
  withdrawal: 'برداشت / کسر موجودی',
  commission: 'واریز پورسانت همکاری',
  withdrawal_return: 'بازگشت برداشت لغوشده',
};

export type CrmNoteDTO = {
  id: string;
  channel: CrmChannel;
  body: string;
  authorName: string | null;
  createdAt: string;
};

export type AdminCustomerRowDTO = {
  id: string;
  phone: string;
  fullName: string | null;
  status: 'active' | 'disabled';
  roles: string[];
  isAffiliate: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  ordersCount: number;
  paidOrdersCount: number;
  totalSpentToman: number;
  lastOrderAt: string | null;
  walletBalanceToman: number;
  referrerId: string | null;
  referrerName: string | null;
  referrerCode: string | null;
  stage: CrmStage;
  tags: string[];
  nextFollowUpAt: string | null;
};

export type AdminAffiliateRowDTO = AdminCustomerRowDTO & {
  affiliateCode: string | null;
  subCustomerCount: number;
  referredSales30dToman: number;
  referredSalesTotalToman: number;
  personalPurchase30dToman: number;
  maintenanceMet: boolean;
  maintenanceTargetToman: number;
  currentTierTitle: string;
  currentCommissionPercent: number;
  nextTierTitle: string | null;
  remainingToNextTierToman: number;
  tierProgressPercent: number;
  totalCommissionEarnedToman: number;
  pendingCommissionToman: number;
  hasCustomPolicy: boolean;
};

export type AdminReferredCustomerRowDTO = {
  customerId: string;
  customerName: string | null;
  customerPhone: string;
  joinedAt: string;
  affiliateId: string;
  affiliateName: string | null;
  affiliatePhone: string;
  affiliateCode: string;
  ordersCount: number;
  totalSpentToman: number;
  commissionGeneratedToman: number;
  lastOrderAt: string | null;
  stage: CrmStage;
};

export type AdminCrmOverviewDTO = {
  kpis: {
    regularCustomersCount: number;
    affiliatesCount: number;
    referredCustomersCount: number;
    totalWalletBalanceToman: number;
    totalRevenueToman: number;
    totalCommissionsToman: number;
  };
  regularCustomers: AdminCustomerRowDTO[];
  affiliates: AdminAffiliateRowDTO[];
  referredCustomers: AdminReferredCustomerRowDTO[];
};

export type AdminCustomerOrderDTO = {
  id: string;
  number: string;
  status: string;
  paymentMethod: string;
  totalPayableToman: number;
  itemsTotalToman: number;
  discountTotalToman: number;
  createdAt: string;
  paidAt: string | null;
};

export type AdminWalletEntryDTO = {
  id: string;
  kind: string;
  amount: number;
  balanceAfter: number;
  ref: string | null;
  note: string | null;
  createdAt: string;
};

export type AdminCustomerDetailDTO = {
  customer: AdminCustomerRowDTO;
  affiliateInfo: AdminAffiliateRowDTO | null;
  subCustomers: AdminReferredCustomerRowDTO[];
  orders: AdminCustomerOrderDTO[];
  wallet: {
    balanceToman: number;
    totalCreditsToman: number;
    totalDebitsToman: number;
    entries: AdminWalletEntryDTO[];
  };
  notes: CrmNoteDTO[];
};

// ── Affiliate Member's Own CRM DTOs ──

export type AffiliateSubCustomerRowDTO = {
  customerId: string;
  name: string;
  phone: string;
  joinedAt: string;
  ordersCount: number;
  paidOrdersCount: number;
  totalSpentToman: number;
  commissionEarnedToman: number;
  commissionPendingToman: number;
  lastOrderAt: string | null;
  stage: CrmStage;
  tags: string[];
  nextFollowUpAt: string | null;
  notesCount: number;
};

export type AffiliateSubCustomerOrderDTO = {
  number: string;
  status: string;
  totalPayableToman: number;
  commissionAmountToman: number;
  commissionStatus: string | null;
  createdAt: string;
};

export type AffiliateCrmDashboardDTO = {
  kpis: {
    totalCustomers: number;
    activeBuyers: number;
    repeatBuyers: number;
    needsFollowUp: number;
    totalSalesToman: number;
    sales30dToman: number;
    totalCommissionToman: number;
    currentTierTitle: string;
    currentCommissionPercent: number;
    maintenanceMet: boolean;
  };
  customers: AffiliateSubCustomerRowDTO[];
};

export type AffiliateSubCustomerDetailDTO = {
  customer: AffiliateSubCustomerRowDTO;
  orders: AffiliateSubCustomerOrderDTO[];
  notes: CrmNoteDTO[];
};

/**
 * Compute default lifecycle stage automatically when no manual CRM profile exists yet.
 */
export function inferCrmStage(input: {
  paidOrdersCount: number;
  totalSpentToman: number;
  lastOrderAt: Date | string | null;
}): CrmStage {
  if (input.paidOrdersCount <= 0) return 'lead';
  const lastMs =
    input.lastOrderAt instanceof Date
      ? input.lastOrderAt.getTime()
      : input.lastOrderAt
        ? Date.parse(input.lastOrderAt)
        : 0;
  const daysSince = lastMs > 0 ? (Date.now() - lastMs) / 86_400_000 : 999;

  if (daysSince > 90) return 'churned';
  if (daysSince > 35) return 'at_risk';
  if (input.paidOrdersCount >= 3 || input.totalSpentToman >= 10_000_000) return 'vip';
  return 'active';
}

export function cleanCrmTags(raw: unknown): string[] {
  const arr = Array.isArray(raw)
    ? raw.map((x) => (typeof x === 'string' ? x : ''))
    : typeof raw === 'string'
      ? raw.split(/[،,]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    const clean = item.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 32);
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
      if (out.length >= 12) break;
    }
  }
  return out;
}

export function isFollowUpDue(iso: string | null): 'overdue' | 'today' | 'upcoming' | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfToday = startOfToday + 86_400_000;
  if (t < startOfToday) return 'overdue';
  if (t < endOfToday) return 'today';
  return 'upcoming';
}
