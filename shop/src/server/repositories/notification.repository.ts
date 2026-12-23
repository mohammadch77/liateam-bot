import 'server-only';
import { query, queryOne, type Queryable } from '@/lib/db';

export type UserNotificationRow = {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  product_id: number | null;
  is_read: boolean;
  created_at: Date;
  read_at: Date | null;
};

export type StockAlertWithProductRow = {
  id: string;
  product_id: number;
  product_name: string | null;
  slug_en: string | null;
  image_url: string | null;
  stock: number | null;
  created_at: Date;
  notified_at: Date | null;
};

export type RestockedMatchRow = {
  alert_id: string;
  user_id: string;
  product_id: number;
  name: string;
  slug_en: string | null;
};

export const notificationRepository = {
  async hasPendingStockAlert(userId: string, productId: number, db?: Queryable): Promise<boolean> {
    const row = await queryOne<{ id: string }>(
      'notif.has_alert',
      `SELECT id::text FROM stock_alerts WHERE user_id = $1 AND product_id = $2 AND notified_at IS NULL`,
      [userId, productId],
      db,
    );
    return Boolean(row);
  },

  async subscribeStockAlert(userId: string, productId: number, db?: Queryable): Promise<void> {
    await query(
      'notif.subscribe_alert',
      `INSERT INTO stock_alerts (user_id, product_id, created_at, notified_at)
       VALUES ($1, $2, now(), NULL)
       ON CONFLICT (user_id, product_id) DO UPDATE
         SET notified_at = NULL, created_at = now()`,
      [userId, productId],
      db,
    );
  },

  async removeStockAlert(userId: string, productId: number, db?: Queryable): Promise<void> {
    await query(
      'notif.remove_alert',
      `DELETE FROM stock_alerts WHERE user_id = $1 AND product_id = $2`,
      [userId, productId],
      db,
    );
  },

  async findRestockedPending(limit = 200, db?: Queryable): Promise<RestockedMatchRow[]> {
    return query<RestockedMatchRow>(
      'notif.find_restocked',
      `SELECT a.id::text AS alert_id, a.user_id::text, a.product_id, p.name, p.slug_en
         FROM stock_alerts a
         JOIN public.product_catalog p ON p.id = a.product_id
        WHERE a.notified_at IS NULL
          AND p.is_sellable = TRUE
          AND p.missing_since IS NULL
          AND p.stock > 0
        ORDER BY a.created_at ASC
        LIMIT $1`,
      [limit],
      db,
    );
  },

  async markAlertNotified(alertId: string, db?: Queryable): Promise<boolean> {
    const row = await queryOne(
      'notif.mark_alert_notified',
      `UPDATE stock_alerts SET notified_at = now() WHERE id = $1 AND notified_at IS NULL RETURNING id`,
      [alertId],
      db,
    );
    return Boolean(row);
  },

  async insertNotification(
    input: {
      userId: string;
      kind: string;
      title: string;
      body: string;
      link: string | null;
      productId: number | null;
    },
    db?: Queryable,
  ): Promise<void> {
    await query(
      'notif.insert',
      `INSERT INTO user_notifications (user_id, kind, title, body, link, product_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [input.userId, input.kind, input.title, input.body, input.link, input.productId],
      db,
    );
  },

  async listNotifications(userId: string, limit = 50, db?: Queryable): Promise<UserNotificationRow[]> {
    return query<UserNotificationRow>(
      'notif.list_user',
      `SELECT id::text, user_id::text, kind, title, body, link, product_id, is_read, created_at, read_at
         FROM user_notifications
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT $2`,
      [userId, limit],
      db,
    );
  },

  async listStockAlerts(userId: string, db?: Queryable): Promise<StockAlertWithProductRow[]> {
    return query<StockAlertWithProductRow>(
      'notif.list_alerts',
      `SELECT a.id::text, a.product_id, p.name AS product_name, p.slug_en, p.image_url, p.stock, a.created_at, a.notified_at
         FROM stock_alerts a
         LEFT JOIN public.product_catalog p ON p.id = a.product_id
        WHERE a.user_id = $1 AND a.notified_at IS NULL
        ORDER BY a.created_at DESC`,
      [userId],
      db,
    );
  },

  async unreadCount(userId: string, db?: Queryable): Promise<number> {
    const row = await queryOne<{ cnt: number }>(
      'notif.unread_count',
      `SELECT count(*)::int AS cnt FROM user_notifications WHERE user_id = $1 AND is_read = FALSE`,
      [userId],
      db,
    );
    return row?.cnt ?? 0;
  },

  async markRead(userId: string, notificationId: string, db?: Queryable): Promise<void> {
    await query(
      'notif.mark_read',
      `UPDATE user_notifications SET is_read = TRUE, read_at = now() WHERE id = $1 AND user_id = $2`,
      [notificationId, userId],
      db,
    );
  },

  async markAllRead(userId: string, db?: Queryable): Promise<void> {
    await query(
      'notif.mark_all_read',
      `UPDATE user_notifications SET is_read = TRUE, read_at = now() WHERE user_id = $1 AND is_read = FALSE`,
      [userId],
      db,
    );
  },
};
