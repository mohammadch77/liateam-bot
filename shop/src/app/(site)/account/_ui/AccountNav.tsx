'use client';

import { PanelNav, type PanelNavItem } from './PanelNav';

export function AccountNav({ unreadNotifications = 0 }: { unreadNotifications?: number }) {
  const items: readonly PanelNavItem[] = [
    { href: '/account', label: 'داشبورد', icon: 'home', exact: true },
    { href: '/account/notifications', label: 'اعلان‌ها', icon: 'notifications', count: unreadNotifications },
    { href: '/account/orders', label: 'سفارش‌ها', icon: 'shopping_bag' },
    { href: '/account/addresses', label: 'آدرس‌ها', icon: 'location_on' },
    { href: '/account/wallet', label: 'کیف پول', icon: 'account_balance_wallet' },
    { href: '/account/favorites', label: 'علاقه‌مندی‌ها', icon: 'favorite' },
    { href: '/account/affiliate', label: 'همکاری در فروش', icon: 'verified' },
    { href: '/account/profile', label: 'پروفایل', icon: 'person' },
  ];

  return (
    <PanelNav
      title="حساب کاربری"
      items={items}
      dataAttr="data-account-nav"
      backToSiteHref="/"
      backToSiteLabel="بازگشت به فروشگاه"
    />
  );
}
