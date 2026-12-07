import type { Metadata } from 'next';
import { requireUser } from '@/server/auth/guards';
import { isAffiliateUser } from '@/server/services/affiliate-panel.service';
import { crmService } from '@/server/services/crm.service';
import { Breadcrumb } from '@/ui';
import { NotAffiliate } from '../_ui/NotAffiliate';
import { AffiliateCrmClient } from './AffiliateCrmClient';

export const metadata: Metadata = {
  title: 'CRM مشتریان من | همکاری در فروش',
  robots: { index: false },
};

export const dynamic = 'force-dynamic';

export default async function AffiliateCrmPage() {
  const user = await requireUser('/account/affiliate/crm');
  const crumbs = [
    { label: 'خانه', href: '/' },
    { label: 'حساب کاربری', href: '/account' },
    { label: 'همکاری در فروش', href: '/account/affiliate' },
    { label: 'CRM مشتریان من' },
  ];

  if (!isAffiliateUser(user)) {
    return (
      <>
        <Breadcrumb items={crumbs} />
        <NotAffiliate />
      </>
    );
  }

  const dashboard = await crmService.affiliateDashboard();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Breadcrumb items={crumbs} />
      <AffiliateCrmClient initial={dashboard} />
    </div>
  );
}
