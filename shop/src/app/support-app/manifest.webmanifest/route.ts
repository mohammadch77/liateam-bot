import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export function GET() {
  const manifest = {
    id: '/support-app',
    name: 'پشتیبانی آنلاین لومینا',
    short_name: 'پشتیبانی لومینا',
    description: 'اپلیکیشن اختصاصی پاسخ‌گویی آنلاین اپراتورهای لومینا (LuminaCare)',
    start_url: '/support-app',
    scope: '/support-app',
    display: 'standalone',
    orientation: 'portrait',
    dir: 'rtl',
    lang: 'fa',
    background_color: '#FAF7F9',
    theme_color: '#7A1242',
    icons: [
      {
        src: '/icons/support-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any maskable',
      },
      {
        src: '/icons/support-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable',
      },
    ],
  };

  return NextResponse.json(manifest, {
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
