import type { Metadata } from 'next';
import { requireUser } from '@/server/auth/guards';
import { notificationService } from '@/server/services/notification.service';
import { Breadcrumb } from '@/ui';
import { NotificationsClient } from './NotificationsClient';

export const metadata: Metadata = {
  title: 'اعلان‌ها و خبرم کن | حساب کاربری',
  robots: { index: false },
};

export const dynamic = 'force-dynamic';

export default async function AccountNotificationsPage() {
  await requireUser('/account/notifications');
  const data = await notificationService.inboxForCurrentUser();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Breadcrumb
        items={[
          { label: 'خانه', href: '/' },
          { label: 'حساب کاربری', href: '/account' },
          { label: 'اعلان‌ها' },
        ]}
      />
      <NotificationsClient initialNotifications={data.notifications} initialAlerts={data.alerts} />
    </div>
  );
}
