importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js');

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
    const title = payload.notification?.title || 'لَمّة';
    const callId = payload.data?.callId || '';
    const isCall = payload.data?.kind === 'call' && callId;
    const options = {
      body: payload.notification?.body || 'لديك إشعار جديد.',
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      data: { ...(payload.data || {}), url: isCall ? '/?incomingCall=' + encodeURIComponent(callId) : '/' },
      tag: isCall ? 'lamma-incoming-call' : 'lamma-message',
      renotify: true,
      ...(isCall ? { actions: [
        { action: 'answer', title: 'فتح للرد' },
        { action: 'reject', title: 'رفض' },
      ] } : {}),
    };
    self.registration.showNotification(title, options);
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const callId = data.callId || '';
  const isCall = data.kind === 'call' && callId;
  const route = isCall
    ? (event.action === 'reject' ? '/?rejectCall=' : '/?incomingCall=') + encodeURIComponent(callId)
    : (data.url || '/');
  const target = new URL(route, self.location.origin).href;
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
