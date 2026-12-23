import type { Metadata } from 'next';
import { requireRole } from '@/server/auth/guards';
import { syncAdminService } from '@/server/services/sync-admin.service';
import { Breadcrumb } from '@/ui';
import { SyncModuleClient } from './SyncModuleClient';

export const metadata: Metadata = {
  title: 'ربات همگام‌سازی | مدیریت',
  robots: { index: false },
};

export const dynamic = 'force-dynamic';

export default async function AdminSyncPage() {
  await requireRole('admin', '/admin/sync');
  const initial = await syncAdminService.dashboard();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Breadcrumb
        items={[
          { label: 'خانه', href: '/' },
          { label: 'مدیریت', href: '/admin' },
          { label: 'ربات همگام‌سازی' },
        ]}
      />
      <SyncModuleClient initial={initial} />
    </div>
  );
}
