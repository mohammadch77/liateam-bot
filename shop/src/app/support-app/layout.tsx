import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'پشتیبانی آنلاین لومینا',
  description: 'اپلیکیشن اختصاصی اپراتورهای پشتیبانی آنلاین فروشگاه لومینا (LuminaCare)',
  manifest: '/support-app/manifest.webmanifest',
  robots: { index: false, follow: false },
  appleWebApp: {
    capable: true,
    title: 'پشتیبانی لومینا',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [
      { url: '/icons/support-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/support-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/support-180.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#7A1242',
};

export default function SupportAppLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
