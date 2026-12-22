import 'server-only';
import { getConfig } from '@/lib/config';
import { withTransaction } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { normalizeIranMobile, sanitizeChatText } from '@/lib/live-chat/types';
import { clearSessionCookie, readSessionCookie, writeSessionCookie } from '@/server/auth/cookie';
import { authorize } from '@/server/auth/guards';
import { rateLimit } from '@/server/http/rate-limit';
import type { RequestMeta } from '@/server/http/request';
import { auditRepository } from '@/server/repositories/audit.repository';
import { liveChatRepository } from '@/server/repositories/live-chat.repository';
import { sessionRepository } from '@/server/repositories/session.repository';
import {
  supportAppRepository,
  type SupportOperatorAccountRow,
} from '@/server/repositories/support-app.repository';
import { userRepository } from '@/server/repositories/user.repository';
import { generateSessionToken, hashPassword, hashSessionToken, verifyPassword } from '@/server/security/crypto';

const USERNAME_RE = /^[a-z0-9._-]{3,40}$/;

export type SupportOperatorDTO = {
  userId: string;
  username: string;
  displayName: string;
  role: 'admin' | 'support';
  isActive: boolean;
  phone: string | null;
  presence: 'online' | 'away' | 'offline';
  lastLoginAt: string | null;
  createdAt: string;
};

function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

function mapAccount(r: SupportOperatorAccountRow): SupportOperatorDTO {
  const isInternalPhone = r.phone.startsWith('0900');
  return {
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    role: r.roles.includes('admin') ? 'admin' : 'support',
    isActive: r.is_active && r.user_status === 'active',
    phone: isInternalPhone ? null : r.phone,
    presence: r.presence ?? 'offline',
    lastLoginAt: r.last_login_at ? r.last_login_at.toISOString() : null,
    createdAt: r.created_at.toISOString(),
  };
}

export const supportOperatorService = {
  async login(
    input: { username: unknown; password: unknown },
    meta: RequestMeta,
    opts: { includeToken?: boolean } = {},
  ): Promise<{
    operator: { id: string; username: string; displayName: string; isAdmin: boolean };
    sessionToken?: string;
  }> {
    const username = normalizeUsername(input.username);
    const password = typeof input.password === 'string' ? input.password : '';
    rateLimit(`support-login:ip:${meta.ip ?? 'unknown'}`, 20, 15 * 60_000);
    if (username) rateLimit(`support-login:u:${username}`, 12, 15 * 60_000);

    if (!USERNAME_RE.test(username) || password.length < 4 || password.length > 128) {
      throw new AppError('INVALID_DATA', { message: 'نام کاربری یا رمز عبور نادرست است.' });
    }

    const account = await supportAppRepository.findByUsername(username);
    if (!account) {
      throw new AppError('INVALID_DATA', { message: 'نام کاربری یا رمز عبور نادرست است.' });
    }
    if (!account.is_active || account.user_status !== 'active') {
      throw new AppError('FORBIDDEN', { message: 'حساب کاربری شما غیرفعال شده است. با مدیر تماس بگیرید.' });
    }
    const isStaff = account.roles.includes('admin') || account.roles.includes('support');
    if (!isStaff) {
      throw new AppError('FORBIDDEN', { message: 'این حساب دسترسی پشتیبانی ندارد.' });
    }

    const ok = await verifyPassword(password, account.password_hash);
    if (!ok) {
      throw new AppError('INVALID_DATA', { message: 'نام کاربری یا رمز عبور نادرست است.' });
    }

    const { token, hash } = generateSessionToken();
    const ttlDays = Math.max(getConfig().SESSION_TTL_DAYS, 30);

    const session = await withTransaction(async (db) => {
      const created = await sessionRepository.create(db, {
        userId: account.user_id,
        tokenHash: hash,
        ttlDays,
        userAgent: meta.userAgent?.slice(0, 500) ?? null,
        ip: meta.ip,
      });
      await userRepository.touchLogin(db, account.user_id);
      await liveChatRepository.setOperatorPresence(account.user_id, 'online', db);
      await auditRepository
        .record(
          {
            actorUserId: account.user_id,
            action: 'auth.login',
            entityType: 'support_operator',
            entityId: account.user_id,
            meta: { channel: opts.includeToken ? 'android_apk' : 'support_app', username: account.username },
            ip: meta.ip,
          },
          db,
        )
        .catch(() => {});
      return created;
    });

    await writeSessionCookie(token, session.expires_at);

    return {
      operator: {
        id: account.user_id,
        username: account.username,
        displayName: account.display_name,
        isAdmin: account.roles.includes('admin'),
      },
      ...(opts.includeToken ? { sessionToken: token } : {}),
    };
  },

  async logout(): Promise<void> {
    const token = await readSessionCookie();
    if (token) {
      const revoked = await sessionRepository.revoke(hashSessionToken(token));
      if (revoked?.user_id) {
        await liveChatRepository.setOperatorPresence(revoked.user_id, 'offline').catch(() => {});
      }
    }
    await clearSessionCookie();
  },

  /** Authenticate by session cookie OR Bearer token (used by Android APK native background push service). */
  async authorizeBearerOrCookie(authHeader: string | null) {
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (bearer && /^[A-Za-z0-9_-]{43}$/.test(bearer)) {
      const row = await sessionRepository.findActive(hashSessionToken(bearer));
      if (!row || row.status !== 'active') throw new AppError('UNAUTHORIZED');
      if (!row.roles.includes('support') && !row.roles.includes('admin')) throw new AppError('FORBIDDEN');
      return {
        id: row.user_id,
        fullName: row.full_name,
        roles: row.roles,
      };
    }
    const user = await authorize('support');
    return {
      id: user.id,
      fullName: user.fullName,
      roles: user.roles,
    };
  },

  // ── Admin Operator Management ──

  async adminList(): Promise<SupportOperatorDTO[]> {
    await authorize('admin');
    const rows = await supportAppRepository.listAccounts();
    return rows.map(mapAccount);
  },

  async adminCreate(
    input: {
      username?: unknown;
      password?: unknown;
      displayName?: unknown;
      role?: unknown;
      phone?: unknown;
    },
    meta: RequestMeta,
  ): Promise<SupportOperatorDTO> {
    const admin = await authorize('admin');
    const username = normalizeUsername(input.username);
    if (!USERNAME_RE.test(username)) {
      throw new AppError('INVALID_DATA', {
        message: 'نام کاربری باید ۳ تا ۴۰ کاراکتر شامل حروف انگلیسی کوچک، عدد، نقطه، خط تیره یا زیرخط باشد.',
      });
    }
    const password = typeof input.password === 'string' ? input.password : '';
    if (password.length < 4 || password.length > 128) {
      throw new AppError('INVALID_DATA', { message: 'رمز عبور باید حداقل ۴ کاراکتر باشد.' });
    }
    const displayName = sanitizeChatText(typeof input.displayName === 'string' ? input.displayName : '', 80);
    if (displayName.length < 2) {
      throw new AppError('INVALID_DATA', { message: 'نام نمایشی اپراتور باید حداقل ۲ حرف باشد.' });
    }
    const role: 'admin' | 'support' = input.role === 'admin' ? 'admin' : 'support';
    const rawPhone = typeof input.phone === 'string' ? input.phone.trim() : '';
    const cleanPhone = rawPhone ? normalizeIranMobile(rawPhone) : null;
    if (rawPhone && (!cleanPhone || !/^09\d{9}$/.test(cleanPhone))) {
      throw new AppError('INVALID_DATA', { message: 'شماره موبایل واردشده معتبر نیست.' });
    }

    const existingUsername = await supportAppRepository.findByUsername(username);
    if (existingUsername) {
      throw new AppError('CONFLICT', { message: 'این نام کاربری قبلاً ثبت شده است.' });
    }

    const passwordHash = await hashPassword(password);

    const userId = await withTransaction(async (db) => {
      const phoneToUse = cleanPhone ?? (await supportAppRepository.allocateInternalPhone(db));
      const { user } = await userRepository.findOrCreate(db, phoneToUse);
      const alreadyOp = await supportAppRepository.findByUserId(user.id, db);
      if (alreadyOp) {
        throw new AppError('CONFLICT', { message: 'برای این شماره موبایل قبلاً حساب اپراتور ساخته شده است.' });
      }
      await supportAppRepository.updateUserFullName(user.id, displayName, db);
      await userRepository.grantRole(db, user.id, 'support', admin.id);
      if (role === 'admin') {
        await userRepository.grantRole(db, user.id, 'admin', admin.id);
      }
      await supportAppRepository.createAccount(
        {
          userId: user.id,
          username,
          passwordHash,
          displayName,
          createdBy: admin.id,
        },
        db,
      );
      await auditRepository
        .record(
          {
            actorUserId: admin.id,
            action: 'setting.update',
            entityType: 'support_operator',
            entityId: user.id,
            meta: { op: 'create', username, role },
            ip: meta.ip,
          },
          db,
        )
        .catch(() => {});
      return user.id;
    });

    const created = await supportAppRepository.findByUserId(userId);
    if (!created) throw new AppError('INTERNAL');
    return mapAccount(created);
  },

  async adminUpdate(
    userId: string,
    input: { displayName?: unknown; password?: unknown; isActive?: unknown; role?: unknown },
    meta: RequestMeta,
  ): Promise<SupportOperatorDTO> {
    const admin = await authorize('admin');
    const existing = await supportAppRepository.findByUserId(userId);
    if (!existing) throw new AppError('NOT_FOUND', { message: 'اپراتور یافت نشد.' });

    const patch: { displayName?: string; passwordHash?: string; isActive?: boolean } = {};
    if (input.displayName !== undefined) {
      const name = sanitizeChatText(typeof input.displayName === 'string' ? input.displayName : '', 80);
      if (name.length < 2) throw new AppError('INVALID_DATA', { message: 'نام نمایشی باید حداقل ۲ حرف باشد.' });
      patch.displayName = name;
    }
    if (typeof input.password === 'string' && input.password.length > 0) {
      if (input.password.length < 4 || input.password.length > 128) {
        throw new AppError('INVALID_DATA', { message: 'رمز عبور جدید باید حداقل ۴ کاراکتر باشد.' });
      }
      patch.passwordHash = await hashPassword(input.password);
    }
    if (typeof input.isActive === 'boolean') {
      if (!input.isActive && userId === admin.id) {
        throw new AppError('INVALID_DATA', { message: 'نمی‌توانید حساب خودتان را غیرفعال کنید.' });
      }
      patch.isActive = input.isActive;
    }

    await withTransaction(async (db) => {
      await supportAppRepository.updateAccount(userId, patch, db);
      if (patch.displayName) {
        await supportAppRepository.updateUserFullName(userId, patch.displayName, db);
      }
      if (input.role === 'admin') {
        await userRepository.grantRole(db, userId, 'support', admin.id);
        await userRepository.grantRole(db, userId, 'admin', admin.id);
      } else if (input.role === 'support' && userId !== admin.id) {
        await userRepository.grantRole(db, userId, 'support', admin.id);
        await db.query(`DELETE FROM user_roles WHERE user_id = $1 AND role = 'admin'`, [userId]);
      }
      if (patch.isActive === false || patch.passwordHash) {
        await sessionRepository.revokeAllForUser(db, userId);
      }
      await auditRepository
        .record(
          {
            actorUserId: admin.id,
            action: 'setting.update',
            entityType: 'support_operator',
            entityId: userId,
            meta: {
              op: 'update',
              username: existing.username,
              passwordReset: Boolean(patch.passwordHash),
              isActive: patch.isActive,
            },
            ip: meta.ip,
          },
          db,
        )
        .catch(() => {});
    });

    const refreshed = await supportAppRepository.findByUserId(userId);
    if (!refreshed) throw new AppError('NOT_FOUND');
    return mapAccount(refreshed);
  },

  async adminDelete(userId: string, meta: RequestMeta): Promise<void> {
    const admin = await authorize('admin');
    if (userId === admin.id) {
      throw new AppError('INVALID_DATA', { message: 'نمی‌توانید حساب خودتان را حذف کنید.' });
    }
    const existing = await supportAppRepository.findByUserId(userId);
    if (!existing) throw new AppError('NOT_FOUND', { message: 'اپراتور یافت نشد.' });

    await withTransaction(async (db) => {
      await supportAppRepository.deleteAccount(userId, db);
      await db.query(`DELETE FROM user_roles WHERE user_id = $1 AND role = 'support'`, [userId]);
      await sessionRepository.revokeAllForUser(db, userId);
      await auditRepository
        .record(
          {
            actorUserId: admin.id,
            action: 'setting.update',
            entityType: 'support_operator',
            entityId: userId,
            meta: { op: 'delete', username: existing.username },
            ip: meta.ip,
          },
          db,
        )
        .catch(() => {});
    });
  },
};
