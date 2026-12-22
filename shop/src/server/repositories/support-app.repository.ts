import 'server-only';
import { query, queryOne, type Queryable } from '@/lib/db';
import type { ChatOperatorPresence } from '@/lib/live-chat/types';
import type { UserRole, UserStatus } from './user.repository';

export type SupportOperatorAccountRow = {
  user_id: string;
  username: string;
  password_hash: string;
  display_name: string;
  is_active: boolean;
  phone: string;
  user_status: UserStatus;
  roles: UserRole[];
  presence: ChatOperatorPresence | null;
  last_login_at: Date | null;
  created_at: Date;
};

export type PushSubscriptionRow = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  platform: string;
};

export type VapidConfigRow = {
  vapid_public_key: string;
  vapid_private_key: string;
  vapid_subject: string;
};

const ACCOUNT_SELECT = `
  SELECT a.user_id::text, a.username, a.password_hash, a.display_name, a.is_active,
         u.phone, u.status AS user_status, u.last_login_at, a.created_at,
         s.status AS presence,
         COALESCE(array_agg(r.role::text ORDER BY r.role) FILTER (WHERE r.role IS NOT NULL), '{}') AS roles
    FROM support_operator_accounts a
    JOIN users u ON u.id = a.user_id AND u.deleted_at IS NULL
    LEFT JOIN user_roles r ON r.user_id = u.id
    LEFT JOIN chat_operator_status s ON s.user_id = u.id
`;

export const supportAppRepository = {
  async listAccounts(db?: Queryable): Promise<SupportOperatorAccountRow[]> {
    return query<SupportOperatorAccountRow>(
      'support_app.list_accounts',
      `${ACCOUNT_SELECT}
       GROUP BY a.user_id, u.id, s.status
       ORDER BY a.created_at DESC`,
      [],
      db,
    );
  },

  async findByUsername(username: string, db?: Queryable): Promise<SupportOperatorAccountRow | null> {
    return queryOne<SupportOperatorAccountRow>(
      'support_app.find_by_username',
      `${ACCOUNT_SELECT}
       WHERE a.username = $1
       GROUP BY a.user_id, u.id, s.status`,
      [username],
      db,
    );
  },

  async findByUserId(userId: string, db?: Queryable): Promise<SupportOperatorAccountRow | null> {
    return queryOne<SupportOperatorAccountRow>(
      'support_app.find_by_user_id',
      `${ACCOUNT_SELECT}
       WHERE a.user_id = $1
       GROUP BY a.user_id, u.id, s.status`,
      [userId],
      db,
    );
  },

  async createAccount(
    input: {
      userId: string;
      username: string;
      passwordHash: string;
      displayName: string;
      createdBy: string | null;
    },
    db?: Queryable,
  ): Promise<void> {
    await query(
      'support_app.create_account',
      `INSERT INTO support_operator_accounts (user_id, username, password_hash, display_name, is_active, created_by)
       VALUES ($1, $2, $3, $4, TRUE, $5)`,
      [input.userId, input.username, input.passwordHash, input.displayName, input.createdBy],
      db,
    );
  },

  async updateAccount(
    userId: string,
    patch: { displayName?: string; passwordHash?: string; isActive?: boolean },
    db?: Queryable,
  ): Promise<boolean> {
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [userId];
    if (patch.displayName !== undefined) {
      params.push(patch.displayName);
      sets.push(`display_name = $${params.length}`);
    }
    if (patch.passwordHash !== undefined) {
      params.push(patch.passwordHash);
      sets.push(`password_hash = $${params.length}`);
    }
    if (patch.isActive !== undefined) {
      params.push(patch.isActive);
      sets.push(`is_active = $${params.length}`);
    }
    const row = await queryOne(
      'support_app.update_account',
      `UPDATE support_operator_accounts SET ${sets.join(', ')} WHERE user_id = $1 RETURNING user_id`,
      params,
      db,
    );
    return Boolean(row);
  },

  async updateUserFullName(userId: string, fullName: string, db?: Queryable): Promise<void> {
    await query(
      'support_app.update_user_name',
      `UPDATE users SET full_name = $2 WHERE id = $1`,
      [userId, fullName],
      db,
    );
  },

  async deleteAccount(userId: string, db?: Queryable): Promise<boolean> {
    const row = await queryOne(
      'support_app.delete_account',
      `DELETE FROM support_operator_accounts WHERE user_id = $1 RETURNING user_id`,
      [userId],
      db,
    );
    return Boolean(row);
  },

  async allocateInternalPhone(db?: Queryable): Promise<string> {
    const rows = await query<{ phone: string }>(
      'support_app.internal_phones',
      `SELECT phone FROM users WHERE phone LIKE '0900%'`,
      [],
      db,
    );
    const used = new Set(rows.map((r) => r.phone));
    for (let i = 1000001; i < 9999999; i += 1) {
      const candidate = `0900${String(i).padStart(7, '0')}`;
      if (!used.has(candidate)) return candidate;
    }
    throw new Error('Could not allocate internal phone for operator');
  },

  // ── Web Push VAPID & Subscriptions ──

  async getVapidConfig(db?: Queryable): Promise<VapidConfigRow | null> {
    return queryOne<VapidConfigRow>(
      'support_app.get_vapid',
      `SELECT vapid_public_key, vapid_private_key, vapid_subject FROM chat_push_config WHERE id = 1`,
      [],
      db,
    );
  },

  async ensureVapidConfig(
    publicKey: string,
    privateKey: string,
    subject: string,
    db?: Queryable,
  ): Promise<VapidConfigRow> {
    await query(
      'support_app.save_vapid',
      `INSERT INTO chat_push_config (id, vapid_public_key, vapid_private_key, vapid_subject)
       VALUES (1, $1, $2, $3)
       ON CONFLICT (id) DO NOTHING`,
      [publicKey, privateKey, subject],
      db,
    );
    const row = await this.getVapidConfig(db);
    if (!row) throw new Error('Failed to load VAPID config');
    return row;
  },

  async upsertSubscription(
    input: {
      userId: string;
      endpoint: string;
      p256dh: string;
      auth: string;
      platform: string;
      userAgent: string | null;
    },
    db?: Queryable,
  ): Promise<void> {
    await query(
      'support_app.upsert_push_sub',
      `INSERT INTO chat_push_subscriptions (user_id, endpoint, p256dh, auth, platform, user_agent, last_seen_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (endpoint) DO UPDATE
         SET user_id = EXCLUDED.user_id,
             p256dh = EXCLUDED.p256dh,
             auth = EXCLUDED.auth,
             platform = EXCLUDED.platform,
             user_agent = EXCLUDED.user_agent,
             last_seen_at = now()`,
      [input.userId, input.endpoint, input.p256dh, input.auth, input.platform, input.userAgent],
      db,
    );
  },

  async deleteSubscription(userId: string, endpoint: string, db?: Queryable): Promise<void> {
    await query(
      'support_app.delete_push_sub',
      `DELETE FROM chat_push_subscriptions WHERE user_id = $1 AND endpoint = $2`,
      [userId, endpoint],
      db,
    );
  },

  async deleteSubscriptionByEndpoint(endpoint: string, db?: Queryable): Promise<void> {
    await query(
      'support_app.prune_push_sub',
      `DELETE FROM chat_push_subscriptions WHERE endpoint = $1`,
      [endpoint],
      db,
    );
  },

  async listStaffSubscriptions(
    opts: { onlyUserId?: string; excludeUserId?: string } = {},
    db?: Queryable,
  ): Promise<PushSubscriptionRow[]> {
    const params: unknown[] = [];
    const where: string[] = [
      `u.deleted_at IS NULL`,
      `u.status = 'active'`,
      `EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role IN ('admin', 'support'))`,
    ];
    if (opts.onlyUserId) {
      params.push(opts.onlyUserId);
      where.push(`s.user_id = $${params.length}`);
    }
    if (opts.excludeUserId) {
      params.push(opts.excludeUserId);
      where.push(`s.user_id <> $${params.length}`);
    }
    return query<PushSubscriptionRow>(
      'support_app.list_staff_push_subs',
      `SELECT s.id::text, s.user_id::text, s.endpoint, s.p256dh, s.auth, s.platform
         FROM chat_push_subscriptions s
         JOIN users u ON u.id = s.user_id
        WHERE ${where.join(' AND ')}`,
      params,
      db,
    );
  },
};
