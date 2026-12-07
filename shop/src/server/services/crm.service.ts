import 'server-only';
import crypto from 'node:crypto';
import { withTransaction } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { computePurchaseProgress, computeSalesTierProgress } from '@/lib/affiliate/tiers';
import {
  cleanCrmTags,
  type AdminAffiliateRowDTO,
  type AdminCrmOverviewDTO,
  type AdminCustomerDetailDTO,
  type AffiliateCrmDashboardDTO,
  type AffiliateSubCustomerDetailDTO,
  type CrmChannel,
  type CrmNoteDTO,
  type CrmStage,
} from '@/lib/crm/types';
import { authorize } from '@/server/auth/guards';
import { affiliateProgramRepository } from '@/server/repositories/affiliate-program.repository';
import { auditRepository } from '@/server/repositories/audit.repository';
import { crmRepository } from '@/server/repositories/crm.repository';
import { walletRepository } from '@/server/repositories/wallet.repository';
import { affiliateProgramService } from '@/server/services/affiliate-program.service';
import { isAffiliateUser } from '@/server/services/affiliate-panel.service';

const VALID_STAGES: CrmStage[] = ['lead', 'active', 'vip', 'at_risk', 'churned'];
const VALID_CHANNELS: CrmChannel[] = ['note', 'call', 'sms', 'chat', 'whatsapp'];

function parseStage(raw: unknown): CrmStage {
  return VALID_STAGES.includes(raw as CrmStage) ? (raw as CrmStage) : 'active';
}

function parseChannel(raw: unknown): CrmChannel {
  return VALID_CHANNELS.includes(raw as CrmChannel) ? (raw as CrmChannel) : 'note';
}

function parseFollowUp(raw: unknown): Date | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const d = new Date(raw.trim());
  return Number.isNaN(d.getTime()) ? null : d;
}

function cleanBody(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, 2000);
}

export const crmService = {
  // ═══════════════════════════════════════════════════════════════════════════
  // ADMIN CRM
  // ═══════════════════════════════════════════════════════════════════════════

  async adminOverview(): Promise<AdminCrmOverviewDTO> {
    await authorize('admin');
    const [allUsers, referredCustomers, globalCfg] = await Promise.all([
      crmRepository.listAllUsersWithStats(),
      crmRepository.listReferredCustomers(),
      affiliateProgramRepository.getGlobal(),
    ]);

    const regularCustomers = allUsers.filter((u) => !u.isAffiliate);
    const affiliateUsers = allUsers.filter((u) => u.isAffiliate);
    const affIds = affiliateUsers.map((u) => u.id);

    const [metricsMap, overrides] = await Promise.all([
      crmRepository.listAffiliateMetrics(affIds),
      Promise.all(affIds.map((id) => affiliateProgramRepository.getOverride(id))),
    ]);

    const overrideMap = new Map(affIds.map((id, i) => [id, overrides[i] ?? null]));

    const affiliates: AdminAffiliateRowDTO[] = affiliateUsers.map((u) => {
      const m = metricsMap.get(u.id);
      const ov = overrideMap.get(u.id) ?? null;

      const maintenanceTarget = ov?.active_min_monthly_toman ?? globalCfg.active_min_monthly_toman;
      const tiers = ov?.tiers ?? globalCfg.tiers;
      const personal30d = Number(m?.personal_30d ?? '0') || 0;
      const ref30d = Number(m?.referred_sales_30d ?? '0') || 0;

      const maintenance = computePurchaseProgress(personal30d, maintenanceTarget, ov?.active_min_monthly_toman != null);
      const sales = computeSalesTierProgress(ref30d, tiers, ov?.tiers != null);

      return {
        ...u,
        affiliateCode: m?.code ?? null,
        subCustomerCount: Number(m?.sub_count ?? '0') || 0,
        referredSales30dToman: ref30d,
        referredSalesTotalToman: Number(m?.referred_sales_total ?? '0') || 0,
        personalPurchase30dToman: personal30d,
        maintenanceMet: maintenance.met,
        maintenanceTargetToman: maintenanceTarget,
        currentTierTitle: sales.currentTier?.title ?? tiers[0]?.title ?? 'پایه',
        currentCommissionPercent: sales.currentTier?.commissionPercent ?? tiers[0]?.commissionPercent ?? 0,
        nextTierTitle: sales.nextTier?.title ?? null,
        remainingToNextTierToman: sales.remainingToNextToman,
        tierProgressPercent: sales.overallPercent,
        totalCommissionEarnedToman: Number(m?.total_commission ?? '0') || 0,
        pendingCommissionToman: Number(m?.pending_commission ?? '0') || 0,
        hasCustomPolicy: Boolean(m?.has_override),
      };
    });

    const totalWalletBalanceToman = allUsers.reduce((acc, u) => acc + u.walletBalanceToman, 0);
    const totalRevenueToman = allUsers.reduce((acc, u) => acc + u.totalSpentToman, 0);
    const totalCommissionsToman = affiliates.reduce((acc, a) => acc + a.totalCommissionEarnedToman, 0);

    return {
      kpis: {
        regularCustomersCount: regularCustomers.length,
        affiliatesCount: affiliates.length,
        referredCustomersCount: referredCustomers.length,
        totalWalletBalanceToman,
        totalRevenueToman,
        totalCommissionsToman,
      },
      regularCustomers,
      affiliates,
      referredCustomers,
    };
  },

  async adminCustomerDetail(userId: string): Promise<AdminCustomerDetailDTO> {
    await authorize('admin');
    if (!/^\d+$/.test(userId)) throw new AppError('NOT_FOUND', { message: 'کاربر یافت نشد.' });

    const customer = await crmRepository.findUserWithStats(userId);
    if (!customer) throw new AppError('NOT_FOUND', { message: 'کاربر یافت نشد.' });

    const [orders, wallet, notes, subCustomers] = await Promise.all([
      crmRepository.listCustomerOrders(userId, 100),
      crmRepository.customerWalletSummary(userId),
      crmRepository.listAdminNotes(userId),
      customer.isAffiliate ? crmRepository.listReferredCustomers({ affiliateUserId: userId }) : Promise.resolve([]),
    ]);

    let affiliateInfo: AdminAffiliateRowDTO | null = null;
    if (customer.isAffiliate) {
      const [metricsMap, progress] = await Promise.all([
        crmRepository.listAffiliateMetrics([userId]),
        affiliateProgramService.progressForAffiliate(userId),
      ]);
      const m = metricsMap.get(userId);
      affiliateInfo = {
        ...customer,
        affiliateCode: m?.code ?? null,
        subCustomerCount: Number(m?.sub_count ?? '0') || subCustomers.length,
        referredSales30dToman: progress.sales.monthlySalesToman,
        referredSalesTotalToman: Number(m?.referred_sales_total ?? '0') || 0,
        personalPurchase30dToman: progress.maintenance.currentToman,
        maintenanceMet: progress.maintenance.met,
        maintenanceTargetToman: progress.maintenance.requiredToman,
        currentTierTitle: progress.sales.currentTier?.title ?? 'پایه',
        currentCommissionPercent: progress.sales.currentTier?.commissionPercent ?? 0,
        nextTierTitle: progress.sales.nextTier?.title ?? null,
        remainingToNextTierToman: progress.sales.remainingToNextToman,
        tierProgressPercent: progress.sales.overallPercent,
        totalCommissionEarnedToman: Number(m?.total_commission ?? '0') || 0,
        pendingCommissionToman: Number(m?.pending_commission ?? '0') || 0,
        hasCustomPolicy: Boolean(m?.has_override),
      };
    }

    return {
      customer,
      affiliateInfo,
      subCustomers,
      orders,
      wallet,
      notes,
    };
  },

  /**
   * Admin manual wallet adjustment (credit or debit).
   * Uses wallet_ledger append-only double-entry trigger + atomic advisory lock + audit log.
   */
  async adminAdjustWallet(input: {
    userId: string;
    direction: 'credit' | 'debit';
    amountToman: number;
    note: string;
  }) {
    const admin = await authorize('admin');
    if (!/^\d+$/.test(input.userId)) throw new AppError('NOT_FOUND', { message: 'کاربر یافت نشد.' });

    const amount = Math.round(Number(input.amountToman));
    if (!Number.isFinite(amount) || amount < 1000 || amount > 500_000_000) {
      throw new AppError('INVALID_DATA', { message: 'مبلغ باید بین ۱٬۰۰۰ تا ۵۰۰٬۰۰۰٬۰۰۰ تومان باشد.' });
    }
    const reason = cleanBody(input.note).slice(0, 150);
    if (reason.length < 3) {
      throw new AppError('INVALID_DATA', { message: 'توضیح دلیل تغییر کیف پول الزامی است (حداقل ۳ حرف).' });
    }

    const isCredit = input.direction === 'credit';
    const signedAmount = isCredit ? amount : -amount;
    const kind = isCredit ? 'topup' : 'withdrawal';
    const prefix = isCredit ? 'شارژ دستی مدیر: ' : 'کسر دستی مدیر: ';
    const idempotencyKey = `admin_crm_${admin.id}_${input.userId}_${crypto.randomUUID().slice(0, 16)}`;

    const entry = await withTransaction(async (db) => {
      const posted = await walletRepository.post(
        {
          userId: input.userId,
          kind,
          amount: signedAmount,
          idempotencyKey,
          ref: 'admin_crm_adjust',
          note: `${prefix}${reason}`.slice(0, 200),
          createdBy: admin.id,
        },
        db,
      );
      await auditRepository.record(
        {
          actorUserId: admin.id,
          action: 'setting.update',
          entityType: 'wallet_ledger',
          entityId: posted.entry.id,
          meta: { targetUserId: input.userId, direction: input.direction, amount, reason },
          ip: null,
        },
        db,
      );
      return posted.entry;
    });

    return {
      entry: {
        id: entry.id,
        kind: entry.kind,
        amount: entry.amount,
        balanceAfter: entry.balance_after,
        ref: entry.ref,
        note: entry.note,
        createdAt: entry.created_at.toISOString(),
      },
      newBalanceToman: entry.balance_after,
    };
  },

  async adminUpdateCustomerProfile(
    userId: string,
    input: { stage?: unknown; tags?: unknown; nextFollowUpAt?: unknown },
  ) {
    const admin = await authorize('admin');
    if (!/^\d+$/.test(userId)) throw new AppError('NOT_FOUND');
    await crmRepository.saveAdminCrmProfile({
      userId,
      stage: parseStage(input.stage),
      tags: cleanCrmTags(input.tags),
      nextFollowUpAt: parseFollowUp(input.nextFollowUpAt),
      actorUserId: admin.id,
    });
  },

  async adminAddNote(userId: string, input: { channel?: unknown; body?: unknown }): Promise<CrmNoteDTO> {
    const admin = await authorize('admin');
    if (!/^\d+$/.test(userId)) throw new AppError('NOT_FOUND');
    const body = cleanBody(input.body);
    if (body.length < 2) throw new AppError('INVALID_DATA', { message: 'متن یادداشت نباید خالی باشد.' });
    const note = await crmRepository.addAdminNote({
      userId,
      authorUserId: admin.id,
      channel: parseChannel(input.channel),
      body,
    });
    return { ...note, authorName: admin.fullName?.trim() || admin.phone };
  },

  async adminSetCustomerStatus(userId: string, status: 'active' | 'disabled') {
    const admin = await authorize('admin');
    if (!/^\d+$/.test(userId)) throw new AppError('NOT_FOUND');
    if (userId === admin.id && status === 'disabled') {
      throw new AppError('INVALID_DATA', { message: 'نمی‌توانید حساب خودتان را غیرفعال کنید.' });
    }
    const ok = await crmRepository.setUserStatus(userId, status);
    if (!ok) throw new AppError('NOT_FOUND', { message: 'کاربر یافت نشد.' });
    await auditRepository
      .record({
        actorUserId: admin.id,
        action: 'setting.update',
        entityType: 'user_status',
        entityId: userId,
        meta: { status },
        ip: null,
      })
      .catch(() => {});
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // AFFILIATE MEMBER'S OWN CRM (STRICTLY ISOLATED PER AFFILIATE)
  // ═══════════════════════════════════════════════════════════════════════════

  async affiliateDashboard(): Promise<AffiliateCrmDashboardDTO> {
    const user = await authorize();
    if (!isAffiliateUser(user)) {
      throw new AppError('FORBIDDEN', { message: 'این بخش مخصوص اعضای فعال همکاری در فروش است.' });
    }

    const [customers, progress] = await Promise.all([
      crmRepository.listAffiliateSubCustomers(user.id),
      affiliateProgramService.progressForAffiliate(user.id),
    ]);

    const activeBuyers = customers.filter((c) => c.paidOrdersCount >= 1).length;
    const repeatBuyers = customers.filter((c) => c.paidOrdersCount >= 2).length;
    const needsFollowUp = customers.filter((c) => c.stage === 'at_risk' || c.stage === 'churned' || c.stage === 'lead').length;
    const totalSalesToman = customers.reduce((acc, c) => acc + c.totalSpentToman, 0);
    const totalCommissionToman = customers.reduce((acc, c) => acc + c.commissionEarnedToman, 0);

    return {
      kpis: {
        totalCustomers: customers.length,
        activeBuyers,
        repeatBuyers,
        needsFollowUp,
        totalSalesToman,
        sales30dToman: progress.sales.monthlySalesToman,
        totalCommissionToman,
        currentTierTitle: progress.sales.currentTier?.title ?? 'پایه',
        currentCommissionPercent: progress.sales.currentTier?.commissionPercent ?? 0,
        maintenanceMet: progress.maintenance.met,
      },
      customers,
    };
  },

  async affiliateSubCustomerDetail(customerId: string): Promise<AffiliateSubCustomerDetailDTO> {
    const user = await authorize();
    if (!isAffiliateUser(user)) throw new AppError('FORBIDDEN');
    if (!/^\d+$/.test(customerId)) throw new AppError('NOT_FOUND');

    const owns = await crmRepository.verifyAffiliateOwnsCustomer(user.id, customerId);
    if (!owns) throw new AppError('FORBIDDEN', { message: 'این مشتری زیرمجموعه شما نیست.' });

    const [allSubs, orders, notes] = await Promise.all([
      crmRepository.listAffiliateSubCustomers(user.id),
      crmRepository.listAffiliateSubCustomerOrders(user.id, customerId),
      crmRepository.listAffiliateCrmNotes(user.id, customerId),
    ]);
    const customer = allSubs.find((c) => c.customerId === customerId);
    if (!customer) throw new AppError('NOT_FOUND');

    return { customer, orders, notes };
  },

  async affiliateUpdateSubCustomerProfile(
    customerId: string,
    input: { stage?: unknown; tags?: unknown; nextFollowUpAt?: unknown },
  ) {
    const user = await authorize();
    if (!isAffiliateUser(user)) throw new AppError('FORBIDDEN');
    if (!/^\d+$/.test(customerId)) throw new AppError('NOT_FOUND');

    const owns = await crmRepository.verifyAffiliateOwnsCustomer(user.id, customerId);
    if (!owns) throw new AppError('FORBIDDEN', { message: 'این مشتری زیرمجموعه شما نیست.' });

    await crmRepository.saveAffiliateCrmProfile({
      affiliateUserId: user.id,
      customerUserId: customerId,
      stage: parseStage(input.stage),
      tags: cleanCrmTags(input.tags),
      nextFollowUpAt: parseFollowUp(input.nextFollowUpAt),
    });
  },

  async affiliateAddSubCustomerNote(
    customerId: string,
    input: { channel?: unknown; body?: unknown },
  ): Promise<CrmNoteDTO> {
    const user = await authorize();
    if (!isAffiliateUser(user)) throw new AppError('FORBIDDEN');
    if (!/^\d+$/.test(customerId)) throw new AppError('NOT_FOUND');

    const owns = await crmRepository.verifyAffiliateOwnsCustomer(user.id, customerId);
    if (!owns) throw new AppError('FORBIDDEN', { message: 'این مشتری زیرمجموعه شما نیست.' });

    const body = cleanBody(input.body);
    if (body.length < 2) throw new AppError('INVALID_DATA', { message: 'متن یادداشت نباید خالی باشد.' });

    return crmRepository.addAffiliateCrmNote({
      affiliateUserId: user.id,
      customerUserId: customerId,
      channel: parseChannel(input.channel),
      body,
    });
  },
};
