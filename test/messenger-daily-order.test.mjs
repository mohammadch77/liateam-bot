import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDailyReport } from '../src/messenger-text.mjs';
import { fa2en, formatOrderCustomerSummary } from '../src/order-guard.mjs';
import { SETTING_KEYS } from '../src/db.mjs';

test('fa2en converts Persian and Arabic digits to ASCII', () => {
  assert.equal(fa2en('۰۹۳۷۹۴۲۵۸۳۰'), '09379425830');
  assert.equal(fa2en('١٢٣٤٥٦٧٨٩٠'), '1234567890');
  assert.equal(fa2en('پلاک ۱۲ - واحد ۳'), 'پلاک 12 - واحد 3');
});

test('formatOrderCustomerSummary includes full customer and address info', () => {
  const txt = formatOrderCustomerSummary({
    customer_first_name: 'محمد',
    customer_last_name: 'چوگانیان',
    customer_mobile: '09379425830',
    address: 'تهران، خیابان ولیعصر، کوچه بهار',
    plate: '14',
    unit: '3',
    postal_code: '1234567890',
  });
  assert.match(txt, /محمد چوگانیان/);
  assert.match(txt, /09379425830/);
  assert.match(txt, /پلاک 14، واحد 3/);
  assert.match(txt, /1234567890/);
});

test('formatDailyReport summarizes sync health, catalog changes, and 24h shop orders', () => {
  const report = formatDailyReport({
    runs: { ok: 12, warning: 1, failed: 0 },
    kinds: [{ kind: 'price', n: 3 }, { kind: 'out_of_stock', n: 2 }],
    cat: { sellable: 210, total: 230, out: 5, low: 8 },
    orders: {
      total_count: 4,
      total_amount: 5_400_000,
      awaiting_payment: 1,
      supplier_paid: 2,
      sent: 1,
      needs_review: 0,
      queued: 0,
    },
    st: { session: { ok: true } },
    good: { started_at: new Date('2026-12-19T05:00:00Z') },
    stale: false,
    now: new Date('2026-12-19T05:30:00Z'),
  });
  assert.match(report, /گزارش روزانه‌ی سامانه/);
  assert.match(report, /همگام‌سازی سالم و منظم است/);
  assert.match(report, /سفارش‌های ۲۴ ساعت گذشته/);
  assert.match(report, /تغییرات ۲۴ ساعت محصولات/);
});

test('SETTING_KEYS validates syncDailyReportOnly boolean', () => {
  assert.equal(SETTING_KEYS.syncDailyReportOnly(true), true);
  assert.equal(SETTING_KEYS.syncDailyReportOnly(false), true);
  assert.equal(SETTING_KEYS.syncDailyReportOnly('yes'), false);
});
