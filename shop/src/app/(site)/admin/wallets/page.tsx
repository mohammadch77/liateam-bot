import type { Metadata } from 'next';
import { walletAdminService } from '@/server/services/wallet-admin.service';
import { WalletsAdminClient } from './WalletsAdminClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'مدیریت کیف پول‌ها | پنل مدیریت',
};

export default async function AdminWalletsPage() {
  const initial = await walletAdminService.overview();
  return <WalletsAdminClient initial={initial} />;
}
