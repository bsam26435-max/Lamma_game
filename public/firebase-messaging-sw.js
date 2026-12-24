// Register click handling before importing Firebase Messaging, as recommended by Firebase.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const clientsList = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientsList) {
      if ('focus' in client) {
        await client.focus();
        if ('navigate' in client) await client.navigate(target);
        return;
      }
    }
    if (clients.openWindow) await clients.openWindow(target);
  })());
});

// Keep the service-worker SDK aligned with the app's Firebase 13.x SDK.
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
    // FCM automatically displays notification payloads while the app is in the background.
    // Only create a notification manually for data-only messages to avoid duplicate alerts.
    if (payload.notification) return;

    const data = payload.data || {};
    const title = data.title || 'لَمّة';
    const options = {
      body: data.body || 'لديك إشعار جديد.',
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      data: { ...data, url: data.url || '/' },
      tag: data.kind === 'call' ? 'lamma-incoming-call' : 'lamma-message',
      renotify: true,
    };
    self.registration.showNotification(title, options);
  });
}
