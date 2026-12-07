import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCrmTags, inferCrmStage, isFollowUpDue } from '../../src/lib/crm/types.ts';

test('inferCrmStage classifies lead, active, vip, at_risk, and churned accurately', () => {
  const now = Date.now();
  assert.equal(inferCrmStage({ paidOrdersCount: 0, totalSpentToman: 0, lastOrderAt: null }), 'lead');
  assert.equal(
    inferCrmStage({ paidOrdersCount: 1, totalSpentToman: 1_500_000, lastOrderAt: new Date(now - 5 * 86_400_000) }),
    'active',
  );
  assert.equal(
    inferCrmStage({ paidOrdersCount: 3, totalSpentToman: 4_000_000, lastOrderAt: new Date(now - 10 * 86_400_000) }),
    'vip',
  );
  assert.equal(
    inferCrmStage({ paidOrdersCount: 1, totalSpentToman: 12_000_000, lastOrderAt: new Date(now - 2 * 86_400_000) }),
    'vip',
  );
  assert.equal(
    inferCrmStage({ paidOrdersCount: 2, totalSpentToman: 3_000_000, lastOrderAt: new Date(now - 45 * 86_400_000) }),
    'at_risk',
  );
  assert.equal(
    inferCrmStage({ paidOrdersCount: 2, totalSpentToman: 3_000_000, lastOrderAt: new Date(now - 120 * 86_400_000) }),
    'churned',
  );
});

test('cleanCrmTags deduplicates, trims, and strips control chars', () => {
  assert.deepEqual(cleanCrmTags(['  VIP ', 'پوست چرب', 'vip', '']), ['VIP', 'پوست چرب']);
  assert.deepEqual(cleanCrmTags('پوست خشک، آبرسان, پوست خشک'), ['پوست خشک', 'آبرسان']);
});

test('isFollowUpDue distinguishes overdue, today, and upcoming', () => {
  const now = Date.now();
  assert.equal(isFollowUpDue(null), null);
  assert.equal(isFollowUpDue(new Date(now - 3 * 86_400_000).toISOString()), 'overdue');
  assert.equal(isFollowUpDue(new Date(now + 3 * 86_400_000).toISOString()), 'upcoming');
});
