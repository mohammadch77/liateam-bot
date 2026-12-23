import 'server-only';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { logger } from '@/lib/logger';
import type { ChatConversationSummary, ChatMessageDTO } from '@/lib/live-chat/types';
import { supportAppRepository, type VapidConfigRow } from '@/server/repositories/support-app.repository';

let cachedVapid: VapidConfigRow | null = null;

async function getVapid(): Promise<VapidConfigRow> {
  if (cachedVapid) return cachedVapid;
  const envPub = process.env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim();
  const envSub = process.env.WEB_PUSH_VAPID_SUBJECT?.trim() || 'mailto:support@luminacare.ir';
  if (envPub && envPriv) {
    cachedVapid = { vapid_public_key: envPub, vapid_private_key: envPriv, vapid_subject: envSub };
    return cachedVapid;
  }
  const existing = await supportAppRepository.getVapidConfig();
  if (existing) {
    cachedVapid = existing;
    return existing;
  }
  const generated = generateVAPIDKeys();
  cachedVapid = await supportAppRepository.ensureVapidConfig(generated.publicKey, generated.privateKey, envSub);
  return cachedVapid;
}

export type SupportPushPayload = {
  title: string;
  body: string;
  url: string;
  conversationId?: string;
  tag?: string;
};

export const supportPushService = {
  async getPublicKey(): Promise<string> {
    const v = await getVapid();
    return v.vapid_public_key;
  },

  async subscribe(
    userId: string,
    sub: { endpoint: string; keys: { p256dh: string; auth: string } },
    meta: { platform?: string; userAgent?: string | null },
  ): Promise<void> {
    await supportAppRepository.upsertSubscription({
      userId,
      endpoint: sub.endpoint.trim(),
      p256dh: sub.keys.p256dh.trim(),
      auth: sub.keys.auth.trim(),
      platform: (meta.platform || 'web').slice(0, 32),
      userAgent: meta.userAgent?.slice(0, 250) ?? null,
    });
  },

  async unsubscribe(userId: string, endpoint: string): Promise<void> {
    await supportAppRepository.deleteSubscription(userId, endpoint.trim());
  },

  async dispatch(
    payload: SupportPushPayload,
    opts: { onlyUserId?: string; excludeUserId?: string } = {},
  ): Promise<{ sent: number; failed: number }> {
    try {
      const subs = await supportAppRepository.listStaffSubscriptions(opts);
      if (!subs.length) return { sent: 0, failed: 0 };
      const vapid = await getVapid();
      const bodyStr = JSON.stringify(payload);
      let sent = 0;
      let failed = 0;

      await Promise.all(
        subs.map(async (sub) => {
          try {
            await sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              bodyStr,
              {
                vapidDetails: {
                  subject: vapid.vapid_subject,
                  publicKey: vapid.vapid_public_key,
                  privateKey: vapid.vapid_private_key,
                },
                TTL: 3600,
                urgency: 'high',
              },
            );
            sent += 1;
          } catch (err: unknown) {
            failed += 1;
            const status = (err as { statusCode?: number } | null)?.statusCode;
            if (status === 404 || status === 410) {
              await supportAppRepository.deleteSubscriptionByEndpoint(sub.endpoint).catch(() => {});
            } else {
              logger.warn('support_push.send_failed', {
                status: status ?? 0,
                err: err instanceof Error ? err.message : 'unknown',
              });
            }
          }
        }),
      );
      return { sent, failed };
    } catch (e) {
      logger.warn('support_push.dispatch_error', { err: e instanceof Error ? e.message : 'unknown' });
      return { sent: 0, failed: 0 };
    }
  },

  async notifyNewVisitorMessage(conv: ChatConversationSummary, msg: ChatMessageDTO): Promise<void> {
    const sender =
      conv.visitor.name?.trim() ||
      conv.visitor.mobile ||
      conv.visitor.email ||
      `بازدیدکننده #${conv.visitor.id}`;
    const preview =
      msg.type === 'image'
        ? '📷 تصویر جدید ارسال شد'
        : msg.type === 'audio'
          ? '🎤 پیام صوتی جدید'
          : msg.type === 'file'
            ? `📎 فایل: ${msg.attachmentName || 'پیوست'}`
            : (msg.body || '').slice(0, 140);

    await this.dispatch(
      {
        title: `پیام جدید از ${sender}`,
        body: preview || 'پیام جدید در پشتیبانی آنلاین لومینا',
        url: `/support-app?conv=${conv.id}`,
        conversationId: conv.id,
        tag: `avina-chat-${conv.id}`,
      },
      conv.assignedUserId ? { onlyUserId: conv.assignedUserId } : {},
    );
  },

  async notifyConversationAssigned(
    conv: ChatConversationSummary,
    targetUserId: string,
    byUserId: string,
  ): Promise<void> {
    if (targetUserId === byUserId) return;
    const visitorName = conv.visitor.name?.trim() || conv.visitor.mobile || `بازدیدکننده #${conv.visitor.id}`;
    await this.dispatch(
      {
        title: 'گفتگوی جدید به شما ارجاع شد',
        body: `مشتری: ${visitorName}`,
        url: `/support-app?conv=${conv.id}`,
        conversationId: conv.id,
        tag: `avina-assign-${conv.id}`,
      },
      { onlyUserId: targetUserId },
    );
  },

  async sendTest(userId: string): Promise<{ sent: number; failed: number }> {
    return this.dispatch(
      {
        title: 'پشتیبانی آنلاین لومینا',
        body: 'پوش نوتیفیکیشن با موفقیت فعال است و پیام‌های جدید را فوری دریافت می‌کنید.',
        url: '/support-app',
        tag: 'avina-test-push',
      },
      { onlyUserId: userId },
    );
  },
};
