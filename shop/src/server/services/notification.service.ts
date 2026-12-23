import 'server-only';
import { withTransaction } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { productPath } from '@/lib/urls';
import { authorize } from '@/server/auth/guards';
import { rateLimit } from '@/server/http/rate-limit';
import { catalogRepository } from '@/server/repositories/catalog.repository';
import { notificationRepository } from '@/server/repositories/notification.repository';

export type NotificationDTO = {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  productId: number | null;
  isRead: boolean;
  createdAt: string;
};

export type StockAlertDTO = {
  id: string;
  productId: number;
  name: string;
  href: string;
  imageUrl: string | null;
  inStock: boolean;
  createdAt: string;
};

export const notificationService = {
  async isSubscribed(userId: string, productId: number): Promise<boolean> {
    return notificationRepository.hasPendingStockAlert(userId, productId).catch(() => false);
  },

  async toggleStockAlert(productId: number): Promise<{ subscribed: boolean; message: string }> {
    const user = await authorize();
    rateLimit(`stock-alert:${user.id}`, 30, 60_000);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new AppError('INVALID_DATA', { message: 'کد محصول معتبر نیست.' });
    }
    const product = await catalogRepository.getProduct(productId);
    if (!product) {
      throw new AppError('NOT_FOUND', { message: 'محصول یافت نشد.' });
    }
    const already = await notificationRepository.hasPendingStockAlert(user.id, productId);
    if (already) {
      await notificationRepository.removeStockAlert(user.id, productId);
      return { subscribed: false, message: 'درخواست اطلاع‌رسانی موجودی این کالا لغو شد.' };
    }
    if (product.stock > 0) {
      return { subscribed: false, message: 'این کالا هم‌اکنون موجود است و می‌توانید مستقیم خرید کنید.' };
    }
    await notificationRepository.subscribeStockAlert(user.id, productId);
    return {
      subscribed: true,
      message: 'ثبت شد! به‌محض موجود شدن این کالا، اعلان آن در بخش «اعلان‌ها»ی حساب کاربری شما ارسال می‌شود.',
    };
  },

  /** Scans pending stock alerts whose product is now back in stock and dispatches real in-account notifications. */
  async processRestockedAlerts(): Promise<number> {
    const matches = await notificationRepository.findRestockedPending(200);
    if (!matches.length) return 0;
    let sent = 0;
    for (const m of matches) {
      try {
        const cleanName = m.name.replace(/\s+/g, ' ').trim();
        const href = productPath(m.product_id, cleanName, m.slug_en);
        const created = await withTransaction(async (db) => {
          const claimed = await notificationRepository.markAlertNotified(m.alert_id, db);
          if (!claimed) return false;
          await notificationRepository.insertNotification(
            {
              userId: m.user_id,
              kind: 'back_in_stock',
              title: `«${cleanName}» دوباره موجود شد!`,
              body: `کالای «${cleanName}» که منتظر آن بودید اکنون در انبار لومینا موجود شده است. برای مشاهده و خرید کلیک کنید.`,
              link: href,
              productId: m.product_id,
            },
            db,
          );
          return true;
        });
        if (created) sent += 1;
      } catch (e) {
        logger.warn('notification.restock_dispatch_failed', {
          productId: m.product_id,
          err: e instanceof Error ? e.message : 'unknown',
        });
      }
    }
    return sent;
  },

  async unreadCount(userId: string): Promise<number> {
    return notificationRepository.unreadCount(userId).catch(() => 0);
  },

  async inboxForCurrentUser(): Promise<{
    notifications: NotificationDTO[];
    alerts: StockAlertDTO[];
    unreadCount: number;
  }> {
    const user = await authorize();
    // Run a quick restock check opportunistically so if the customer opens their inbox right after restock, it's already there!
    await this.processRestockedAlerts().catch(() => {});
    const [rows, alertRows, unreadCount] = await Promise.all([
      notificationRepository.listNotifications(user.id, 60),
      notificationRepository.listStockAlerts(user.id),
      notificationRepository.unreadCount(user.id),
    ]);
    return {
      notifications: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        title: r.title,
        body: r.body,
        link: r.link,
        productId: r.product_id,
        isRead: r.is_read,
        createdAt: r.created_at.toISOString(),
      })),
      alerts: alertRows.map((a) => {
        const name = (a.product_name ?? `محصول #${a.product_id}`).replace(/\s+/g, ' ').trim();
        return {
          id: a.id,
          productId: a.product_id,
          name,
          href: productPath(a.product_id, name, a.slug_en),
          imageUrl: a.image_url,
          inStock: (a.stock ?? 0) > 0,
          createdAt: a.created_at.toISOString(),
        };
      }),
      unreadCount,
    };
  },

  async markRead(id: string): Promise<void> {
    const user = await authorize();
    await notificationRepository.markRead(user.id, id);
  },

  async markAllRead(): Promise<void> {
    const user = await authorize();
    await notificationRepository.markAllRead(user.id);
  },

  async removeAlert(productId: number): Promise<void> {
    const user = await authorize();
    await notificationRepository.removeStockAlert(user.id, productId);
  },
};
