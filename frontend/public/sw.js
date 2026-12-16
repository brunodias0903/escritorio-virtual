self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function safeNotificationUrl(raw) {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/';
  }
  try {
    const parsed = new URL(raw, self.location.origin);
    if (parsed.origin !== self.location.origin) return '/';
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'Nova mensagem', body: 'Você recebeu uma mensagem.' };
  }

  const title = String(payload.title || 'Nova mensagem').slice(0, 80);
  const body = String(payload.body || 'Você recebeu uma mensagem.').slice(
    0,
    280,
  );
  const icon =
    typeof payload.icon === 'string' && payload.icon.startsWith('data:image/')
      ? payload.icon
      : '/icon-192.png';
  const image =
    typeof payload.image === 'string' && payload.image.startsWith('data:image/')
      ? payload.image
      : undefined;
  const data =
    payload.data && typeof payload.data === 'object' ? payload.data : {};

  event.waitUntil(
    self.registration
      .showNotification(title, {
        body,
        icon,
        badge: '/icon-192.png',
        ...(image ? { image } : {}),
        tag: String(payload.tag || 'chat-message').slice(0, 120),
        renotify: false,
        data: {
          serverId: String(data.serverId || ''),
          channelId: String(data.channelId || ''),
          url: safeNotificationUrl(data.url),
        },
      })
      .catch(() =>
        self.registration.showNotification(title, {
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: String(payload.tag || 'chat-message').slice(0, 120),
          renotify: false,
          data,
        }),
      ),
  );
});

self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data || {};
  const url = safeNotificationUrl(data.url);
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clients) => {
        for (const client of clients) {
          if (!('focus' in client)) continue;
          client.postMessage({
            type: 'open-chat-notification',
            serverId: String(data.serverId || ''),
            channelId: String(data.channelId || ''),
          });
          if (
            'navigate' in client &&
            client.url.startsWith(self.location.origin)
          ) {
            await client.navigate(url);
          }
          return client.focus();
        }
        return self.clients.openWindow(url);
      }),
  );
});
