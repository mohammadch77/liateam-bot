import type { Metadata } from 'next';
import { requireRole } from '@/server/auth/guards';
import { cmsService } from '@/server/services/cms.service';
import { Breadcrumb } from '@/ui';
import { PagesEditorClient } from './PagesEditorClient';

export const metadata: Metadata = {
  title: 'صفحات و متون سایت | مدیریت',
  robots: { index: false },
};

export const dynamic = 'force-dynamic';

export default async function AdminPagesEditorPage() {
  await requireRole('admin', '/admin/pages');
  const pages = await cmsService.listAll();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Breadcrumb
        items={[
          { label: 'خانه', href: '/' },
          { label: 'مدیریت', href: '/admin' },
          { label: 'صفحات و متون سایت' },
        ]}
      />
      <PagesEditorClient initialPages={pages} />
    </div>
  );
}
