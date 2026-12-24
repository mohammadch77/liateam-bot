import type { Metadata } from 'next';
import { requireRole } from '@/server/auth/guards';
import { walletAdminService } from '@/server/services/wallet-admin.service';
import { Breadcrumb } from '@/ui';
import { WalletsAdminClient } from './WalletsAdminClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'مدیریت کیف پول‌ها | پنل مدیریت',
  robots: { index: false },
};

export default async function AdminWalletsPage() {
  await requireRole('admin', '/admin/wallets');
  const initial = await walletAdminService.overview();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Breadcrumb
        items={[
          { label: 'خانه', href: '/' },
          { label: 'مدیریت', href: '/admin' },
          { label: 'کیف پول‌ها' },
        ]}
      />
      <WalletsAdminClient initial={initial} />
    </div>
  );
}
