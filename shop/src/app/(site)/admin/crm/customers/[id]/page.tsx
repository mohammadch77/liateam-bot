import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireRole } from '@/server/auth/guards';
import { crmService } from '@/server/services/crm.service';
import { Breadcrumb } from '@/ui';
import { CustomerDetailClient } from './CustomerDetailClient';

export const metadata: Metadata = {
  title: 'پروفایل CRM مشتری | مدیریت',
  robots: { index: false },
};

export const dynamic = 'force-dynamic';

export default async function AdminCrmCustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole('admin', '/admin/crm');
  const { id } = await params;
  const detail = await crmService.adminCustomerDetail(id).catch(() => null);
  if (!detail) notFound();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Breadcrumb
        items={[
          { label: 'خانه', href: '/' },
          { label: 'مدیریت', href: '/admin' },
          { label: 'مشتریان و CRM', href: '/admin/crm' },
          { label: detail.customer.fullName || detail.customer.phone },
        ]}
      />
      <CustomerDetailClient detail={detail} />
    </div>
  );
}
