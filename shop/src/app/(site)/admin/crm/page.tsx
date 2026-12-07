import type { Metadata } from 'next';
import { requireRole } from '@/server/auth/guards';
import { crmService } from '@/server/services/crm.service';
import { Breadcrumb } from '@/ui';
import { AdminCrmClient } from './AdminCrmClient';

export const metadata: Metadata = {
  title: 'مشتریان و CRM | مدیریت',
  robots: { index: false },
};

export const dynamic = 'force-dynamic';

export default async function AdminCrmPage() {
  await requireRole('admin', '/admin/crm');
  const overview = await crmService.adminOverview();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Breadcrumb
        items={[
          { label: 'خانه', href: '/' },
          { label: 'مدیریت', href: '/admin' },
          { label: 'مشتریان و CRM' },
        ]}
      />
      <AdminCrmClient overview={overview} />
    </div>
  );
}
