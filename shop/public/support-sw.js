// Service Worker for Avina Support PWA (iOS 16.4+ & Android/Desktop Web Push)
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {
    title: 'پشتیبانی آنلاین لومینا',
    body: 'پیام جدیدی دریافت شد.',
    url: '/support-app',
    tag: 'lumina-support',
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    }
  } catch {
    if (event.data) {
      data.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icons/support-192.png',
      badge: '/icons/support-192.png',
      dir: 'rtl',
      lang: 'fa',
      tag: data.tag || 'avina-support',
      renotify: true,
      vibrate: [200, 100, 200],
      data: { url: data.url || '/support-app', conversationId: data.conversationId || null },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/support-app';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes('/support-app') && 'focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }),
  );
});
