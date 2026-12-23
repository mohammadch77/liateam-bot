import 'server-only';
import { createHash, randomInt } from 'node:crypto';
import { query, queryOne, withTransaction } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { authorize } from '@/server/auth/guards';

const VALID_SETTING_KEYS: Record<string, (v: unknown) => boolean> = {
  excludedCategories: (v) => Array.isArray(v) && v.length <= 500 && v.every((x) => Number.isInteger(x) && Number(x) > 0),
  sellableOverrides: (v) => Array.isArray(v) && v.length <= 2000 && v.every((x) => Number.isInteger(x) && Number(x) > 0),
  priceJumpLimit: (v) => typeof v === 'number' && v > 0 && v <= 10,
  telegramEnabled: (v) => typeof v === 'boolean',
  baleEnabled: (v) => typeof v === 'boolean',
  syncDailyReportOnly: (v) => typeof v === 'boolean',
  ordersDryRun: (v) => typeof v === 'boolean',
  limitedStock: (v) => Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 1000,
};

const INTERVAL_KEYS = new Set([
  'day_catalog_minutes',
  'evening_catalog_minutes',
  'day_hero_minutes',
  'evening_hero_minutes',
  'day_details_minutes',
  'evening_details_minutes',
]);

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export type SyncDashboardData = {
  status: Record<string, { value: Record<string, unknown>; updatedAt: string }>;
  settings: Record<string, unknown>;
  syncSettings: Record<string, unknown>;
  schedule: Array<{
    task: string;
    nextRunAt: string | null;
    lastRunAt: string | null;
    lastStatus: string | null;
  }>;
  catalogStats: {
    total: number;
    sellable: number;
    outOfStock: number;
    lowStock: number;
    heroSlides: number;
  };
  pendingManualRun: boolean;
  runs: Array<{
    id: number;
    startedAt: string;
    finishedAt: string | null;
    status: string;
    fetched: number | null;
    written: number | null;
    sellable: number | null;
    rejected: number | null;
    durationMs: number | null;
    failureKind: string | null;
    message: string | null;
    tasks: string[] | null;
    alerts: string[];
  }>;
  changes: Array<{
    id: string;
    occurredAt: string;
    entityType: string;
    eventType: string;
    summaryFa: string;
  }>;
  chats: Array<{
    id: number;
    platform: string;
    chatId: string;
    displayName: string | null;
    role: string;
    notify: boolean;
    lastSeenAt: string | null;
  }>;
  botOrders: Array<{
    id: number;
    status: string;
    customerName: string;
    itemsTotal: number;
    shippingPrice: number;
    liateamOrderCode: string | null;
    paymentUrl: string | null;
    lastError: string | null;
    createdAt: string;
  }>;
};

export const syncAdminService = {
  async dashboard(): Promise<SyncDashboardData> {
    await authorize('admin');

    const [
      statusRows,
      settingsRows,
      syncSettingRows,
      scheduleRows,
      catRow,
      heroRow,
      pendingRunRow,
      runRows,
      alertRows,
      changeRows,
      chatRows,
      botOrderRows,
    ] = await Promise.all([
      query<{ key: string; value: Record<string, unknown>; updated_at: Date }>(
        'sync.status',
        `SELECT key, value, updated_at FROM public.bot_status`,
      ),
      query<{ key: string; value: unknown }>('sync.settings', `SELECT key, value FROM public.settings`),
      query<{ key: string; value: unknown }>('sync.sync_settings', `SELECT key, value FROM public.sync_settings`),
      query<{ task: string; next_run_at: Date | null; last_run_at: Date | null; last_status: string | null }>(
        'sync.schedule',
        `SELECT task, next_run_at, last_run_at, last_status FROM public.sync_schedule ORDER BY task`,
      ),
      queryOne<{ total: number; sellable: number; out_of_stock: number; low_stock: number }>(
        'sync.cat_stats',
        `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE is_sellable AND missing_since IS NULL)::int AS sellable,
                count(*) FILTER (WHERE is_sellable AND missing_since IS NULL AND stock <= 0)::int AS out_of_stock,
                count(*) FILTER (WHERE is_sellable AND missing_since IS NULL AND stock > 0 AND stock <= 5)::int AS low_stock
           FROM public.supplier_products`,
      ),
      queryOne<{ cnt: number }>('sync.hero_cnt', `SELECT count(*)::int AS cnt FROM public.hero_slides`),
      queryOne<{ id: number }>(
        'sync.pending_run',
        `SELECT id FROM public.run_requests WHERE picked_at IS NULL LIMIT 1`,
      ),
      query<{
        id: number;
        started_at: Date;
        finished_at: Date | null;
        status: string;
        fetched: number | null;
        written: number | null;
        sellable: number | null;
        rejected: number | null;
        duration_ms: number | null;
        failure_kind: string | null;
        message: string | null;
        tasks: string[] | null;
      }>(
        'sync.runs',
        `SELECT id, started_at, finished_at, status, fetched, written, sellable, rejected, duration_ms, failure_kind, message, tasks
           FROM public.sync_runs
          ORDER BY id DESC
          LIMIT 25`,
      ),
      query<{ run_id: number; message: string }>(
        'sync.alerts',
        `SELECT run_id, message FROM public.sync_alerts
          WHERE run_id IN (SELECT id FROM public.sync_runs ORDER BY id DESC LIMIT 25)
          ORDER BY id ASC`,
      ),
      query<{ id: string; occurred_at: Date; entity_type: string; event_type: string; summary_fa: string }>(
        'sync.changes',
        `SELECT id::text, occurred_at, entity_type, event_type, summary_fa
           FROM public.change_events
          ORDER BY id DESC
          LIMIT 50`,
      ),
      query<{
        id: number;
        platform: string;
        chat_id: string;
        display_name: string | null;
        role: string;
        notify: boolean;
        last_seen_at: Date | null;
      }>(
        'sync.chats',
        `SELECT id, platform, chat_id::text, display_name, role, notify, last_seen_at
           FROM public.messenger_chats
          ORDER BY linked_at DESC`,
      ),
      query<{
        id: number;
        status: string;
        customer_first_name: string;
        customer_last_name: string;
        items_total: number;
        shipping_price: number;
        liateam_order_code: string | null;
        payment_url: string | null;
        last_error: string | null;
        created_at: Date;
      }>(
        'sync.bot_orders',
        `SELECT id, status, customer_first_name, customer_last_name, items_total, shipping_price,
                liateam_order_code, payment_url, last_error, created_at
           FROM public.shop_orders
          ORDER BY id DESC
          LIMIT 25`,
      ),
    ]);

    const alertsByRun = new Map<number, string[]>();
    for (const a of alertRows) {
      const list = alertsByRun.get(a.run_id) ?? [];
      list.push(a.message);
      alertsByRun.set(a.run_id, list);
    }

    return {
      status: Object.fromEntries(
        statusRows.map((r) => [r.key, { value: r.value ?? {}, updatedAt: r.updated_at.toISOString() }]),
      ),
      settings: Object.fromEntries(settingsRows.map((r) => [r.key, r.value])),
      syncSettings: Object.fromEntries(syncSettingRows.map((r) => [r.key, r.value])),
      schedule: scheduleRows.map((r) => ({
        task: r.task,
        nextRunAt: r.next_run_at ? r.next_run_at.toISOString() : null,
        lastRunAt: r.last_run_at ? r.last_run_at.toISOString() : null,
        lastStatus: r.last_status,
      })),
      catalogStats: {
        total: catRow?.total ?? 0,
        sellable: catRow?.sellable ?? 0,
        outOfStock: catRow?.out_of_stock ?? 0,
        lowStock: catRow?.low_stock ?? 0,
        heroSlides: heroRow?.cnt ?? 0,
      },
      pendingManualRun: Boolean(pendingRunRow),
      runs: runRows.map((r) => ({
        id: r.id,
        startedAt: r.started_at.toISOString(),
        finishedAt: r.finished_at ? r.finished_at.toISOString() : null,
        status: r.status,
        fetched: r.fetched,
        written: r.written,
        sellable: r.sellable,
        rejected: r.rejected,
        durationMs: r.duration_ms,
        failureKind: r.failure_kind,
        message: r.message,
        tasks: r.tasks,
        alerts: alertsByRun.get(r.id) ?? [],
      })),
      changes: changeRows.map((c) => ({
        id: c.id,
        occurredAt: c.occurred_at.toISOString(),
        entityType: c.entity_type,
        eventType: c.event_type,
        summaryFa: c.summary_fa,
      })),
      chats: chatRows.map((c) => ({
        id: c.id,
        platform: c.platform,
        chatId: c.chat_id,
        displayName: c.display_name,
        role: c.role,
        notify: c.notify,
        lastSeenAt: c.last_seen_at ? c.last_seen_at.toISOString() : null,
      })),
      botOrders: botOrderRows.map((o) => ({
        id: o.id,
        status: o.status,
        customerName: `${o.customer_first_name} ${o.customer_last_name}`.trim(),
        itemsTotal: Number(o.items_total) || 0,
        shippingPrice: Number(o.shipping_price) || 0,
        liateamOrderCode: o.liateam_order_code,
        paymentUrl: o.payment_url,
        lastError: o.last_error,
        createdAt: o.created_at.toISOString(),
      })),
    };
  },

  async requestManualRun(): Promise<{ message: string }> {
    const admin = await authorize('admin');
    const actor = `shop-admin:${admin.fullName || admin.phone}`;
    const queued = await withTransaction(async (db) => {
      const existing = await queryOne(
        'sync.check_run',
        `SELECT id FROM public.run_requests WHERE picked_at IS NULL LIMIT 1`,
        [],
        db,
      );
      if (existing) return false;
      await query(
        'sync.enqueue_run',
        `INSERT INTO public.run_requests (requested_by) VALUES ($1)`,
        [actor],
        db,
      );
      await query(
        'sync.audit_run',
        `INSERT INTO public.settings_audit (actor, action) VALUES ($1, 'manual_run')`,
        [actor],
        db,
      );
      return true;
    });
    if (!queued) throw new AppError('CONFLICT', { message: 'یک درخواست اجرای دستی از قبل در صف است.' });
    return { message: 'درخواست اجرای دستی در صف ربات ثبت شد و تا لحظاتی دیگر شروع می‌شود.' };
  },

  async saveSetting(key: string, value: unknown): Promise<void> {
    const admin = await authorize('admin');
    if (!VALID_SETTING_KEYS[key]?.(value)) {
      throw new AppError('INVALID_DATA', { message: `مقدار تنظیم «${key}» معتبر نیست.` });
    }
    const actor = `shop-admin:${admin.fullName || admin.phone}`;
    await withTransaction(async (db) => {
      const prev = await queryOne<{ value: unknown }>(
        'sync.read_setting',
        `SELECT value FROM public.settings WHERE key = $1 FOR UPDATE`,
        [key],
        db,
      );
      await query(
        'sync.upsert_setting',
        `INSERT INTO public.settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [key, JSON.stringify(value)],
        db,
      );
      await query(
        'sync.audit_setting',
        `INSERT INTO public.settings_audit (actor, action, old_value, new_value) VALUES ($1, $2, $3::jsonb, $4::jsonb)`,
        [actor, key, prev?.value == null ? null : JSON.stringify(prev.value), JSON.stringify(value)],
        db,
      );
    });
  },

  async saveSchedule(patch: {
    paused?: boolean;
    windows?: { day_start: string; evening_start: string; night_start: string };
    intervals?: Record<string, number>;
  }): Promise<void> {
    const admin = await authorize('admin');
    const actor = `shop-admin:${admin.fullName || admin.phone}`;
    const updates: Record<string, unknown> = {};

    if (typeof patch.paused === 'boolean') {
      updates.paused = patch.paused;
    }
    if (patch.windows) {
      for (const k of ['day_start', 'evening_start', 'night_start'] as const) {
        const val = String(patch.windows[k] ?? '').trim();
        if (!HHMM_RE.test(val)) {
          throw new AppError('INVALID_DATA', { message: `ساعت «${k}» باید در قالب HH:MM باشد.` });
        }
        updates[k] = val;
      }
    }
    if (patch.intervals) {
      for (const [k, raw] of Object.entries(patch.intervals)) {
        if (!INTERVAL_KEYS.has(k)) continue;
        const mins = Number(raw);
        const minAllowed = k.includes('hero') ? 15 : k.includes('details') ? 60 : 30;
        if (!Number.isInteger(mins) || mins < minAllowed || mins > 1440) {
          throw new AppError('INVALID_DATA', {
            message: `فاصله «${k}» باید عددی بین ${minAllowed} تا ۱۴۴۰ دقیقه باشد.`,
          });
        }
        updates[k] = mins;
      }
    }
    if (!Object.keys(updates).length) {
      throw new AppError('INVALID_DATA', { message: 'تغییری برای ذخیره ارسال نشده است.' });
    }

    await withTransaction(async (db) => {
      for (const [k, v] of Object.entries(updates)) {
        const prev = await queryOne<{ value: unknown }>(
          'sync.read_sched',
          `SELECT value FROM public.sync_settings WHERE key = $1 FOR UPDATE`,
          [k],
          db,
        );
        await query(
          'sync.upsert_sched',
          `INSERT INTO public.sync_settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
          [k, JSON.stringify(v)],
          db,
        );
        await query(
          'sync.audit_sched',
          `INSERT INTO public.settings_audit (actor, action, old_value, new_value) VALUES ($1, $2, $3::jsonb, $4::jsonb)`,
          [actor, `schedule:${k}`, prev?.value == null ? null : JSON.stringify(prev.value), JSON.stringify(v)],
          db,
        );
      }
    });
  },

  async createMessengerInvite(role: 'admin' | 'viewer'): Promise<{ code: string; expiresAt: string }> {
    const admin = await authorize('admin');
    if (role !== 'admin' && role !== 'viewer') {
      throw new AppError('INVALID_DATA', { message: 'نقش نامعتبر است.' });
    }
    const actor = `shop-admin:${admin.fullName || admin.phone}`;
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const codeHash = createHash('sha256').update(code).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60_000);

    await withTransaction(async (db) => {
      await query(
        'sync.create_invite',
        `INSERT INTO public.messenger_invites (code_hash, role, created_by, expires_at) VALUES ($1, $2, $3, $4)`,
        [codeHash, role, actor, expiresAt],
        db,
      );
      await query(
        'sync.audit_invite',
        `INSERT INTO public.settings_audit (actor, action, new_value) VALUES ($1, 'messenger_invite', $2::jsonb)`,
        [actor, JSON.stringify(role)],
        db,
      );
    });
    return { code, expiresAt: expiresAt.toISOString() };
  },

  async setChatRole(chatId: number, role: 'admin' | 'viewer'): Promise<void> {
    const admin = await authorize('admin');
    if (role !== 'admin' && role !== 'viewer') throw new AppError('INVALID_DATA');
    const actor = `shop-admin:${admin.fullName || admin.phone}`;
    await withTransaction(async (db) => {
      const row = await queryOne<{ display_name: string | null; platform: string }>(
        'sync.chat_role',
        `UPDATE public.messenger_chats SET role = $2 WHERE id = $1 RETURNING display_name, platform`,
        [chatId, role],
        db,
      );
      if (row) {
        await query(
          'sync.audit_chat_role',
          `INSERT INTO public.settings_audit (actor, action, new_value) VALUES ($1, 'messenger_role', $2::jsonb)`,
          [actor, JSON.stringify(`${row.platform}:${row.display_name ?? ''} → ${role}`)],
          db,
        );
      }
    });
  },

  async removeChat(chatId: number): Promise<void> {
    const admin = await authorize('admin');
    const actor = `shop-admin:${admin.fullName || admin.phone}`;
    await withTransaction(async (db) => {
      const row = await queryOne<{ display_name: string | null; platform: string }>(
        'sync.remove_chat',
        `DELETE FROM public.messenger_chats WHERE id = $1 RETURNING display_name, platform`,
        [chatId],
        db,
      );
      if (row) {
        await query(
          'sync.audit_chat_rm',
          `INSERT INTO public.settings_audit (actor, action, old_value) VALUES ($1, 'messenger_remove', $2::jsonb)`,
          [actor, JSON.stringify(`${row.platform}:${row.display_name ?? ''}`)],
          db,
        );
      }
    });
  },
};
