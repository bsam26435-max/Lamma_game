// إشعارات لَمّة: نعرض الإشعار من Service Worker حتى نتحكم بالاسم والأيقونة.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL('/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.focus();
        if ('navigate' in client) await client.navigate(target);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});

importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js');

const params = new URL(self.location.href).searchParams;
const firebaseConfig = {
  apiKey: params.get('apiKey'),
  authDomain: params.get('authDomain'),
  projectId: params.get('projectId'),
  storageBucket: params.get('storageBucket'),
  messagingSenderId: params.get('messagingSenderId'),
  appId: params.get('appId'),
};

if (firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.messagingSenderId && firebaseConfig.appId) {
  firebase.initializeApp(firebaseConfig);
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const data = payload.data || {};
    const title = 'لَمّة';
    const body = data.body || payload.notification?.body || 'لديك إشعار جديد.';
    const options = {
      body,
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      image: undefined,
      data: { url: '/' },
      tag: data.kind === 'call' ? 'lamma-incoming-call' : 'lamma-message',
      renotify: true,
      dir: 'rtl',
      lang: 'ar',
    };
    self.registration.showNotification(title, options);
  });
}
