import React, { useEffect, useMemo, useRef, useState } from 'react';
import GroupCall from './GroupCall.jsx';
import {
  app, auth, db, firebaseConfig, firebaseConfigured, onAuthStateChanged, signInAnonymously,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc,
  query, where, orderBy, limit, onSnapshot, runTransaction, serverTimestamp, Timestamp,
} from './firebase.js';
import { getMessaging, isSupported, getToken, onMessage } from 'firebase/messaging';

async function getRtcConfig() {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new Error('يجب تسجيل الانضمام قبل بدء المكالمة.');
  const response = await fetch('https://lamma-turn.bsam26435.workers.dev/turn-credentials', {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
    cache: 'no-store',
  });
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok || !Array.isArray(data.iceServers) || data.iceServers.length === 0) {
    throw new Error(data.error || 'تعذّر تجهيز اتصال المكالمة. حاول مرة أخرى.');
  }
  return { iceServers: data.iceServers, iceCandidatePoolSize: 10 };
}
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeRoomCode = () => Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
const cleanUsername = (value) => value.trim().toLowerCase().replace(/^@/, '');

const STORY_REPLY_PREFIX = '\u2063LAMMA_STATUS_REPLY:';
const parseStoryReplyText = (rawText) => {
  const value = String(rawText || '');
  if (!value.startsWith(STORY_REPLY_PREFIX)) return null;
  const separator = value.indexOf('\u2063', STORY_REPLY_PREFIX.length);
  if (separator < 0) return null;
  const storyId = value.slice(STORY_REPLY_PREFIX.length, separator);
  if (!storyId) return null;
  return { storyId, text: value.slice(separator + 1) };
};
const timeLabel = (timestamp) => timestamp?.toDate ? timestamp.toDate().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : 'الآن';

const FCM_VAPID_KEY = 'BMm65lEyrKG_khUvRe8jTV51kAz5dPVBCVRLnRRQKhA4poU7-5cMTRzaiTwIkm39dWD7I8aFwjDMRIb8zDZdTno';
async function sendLammaPush(toUid, title, body, kind = 'message', extra = {}) {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken || !toUid) return { sent: false, reason: 'تعذّر التحقق من حساب المرسل.' };
    const response = await fetch('https://lamma-turn.bsam26435.workers.dev/send-push', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ toUid, title, body: String(body || '').slice(0, 180), kind, ...extra }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.sent !== true) {
      const reason = result.reason === 'Recipient has no registered device'
        ? 'صديقك لم يفعّل الإشعارات على جهازه بعد.'
        : result.error === 'Recipient is not a friend'
          ? 'تعذّر التحقق من الصداقة لإرسال الإشعار.'
          : result.detail || result.error || 'لم يؤكد الخادم وصول طلب الإشعار.';
      console.warn('Lamma push failed:', response.status, result);
      return { sent: false, reason };
    }
    return { sent: true };
  } catch (error) {
    console.warn('Lamma push unavailable:', error);
    return { sent: false, reason: 'تعذّر الاتصال بخدمة الإشعارات.' };
  }
}

/* نغمات لَمّة: نغمة قصيرة للإشعارات ورنين متكرر للمكالمات */
let lammaAudioContext = null;
function playLammaSound(kind = 'notification') {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    lammaAudioContext ||= new AudioContextClass();
    if (lammaAudioContext.state === 'suspended') lammaAudioContext.resume().catch(() => {});
    const ctx = lammaAudioContext;
    const now = ctx.currentTime;
    const notes = kind === 'ring' ? [660, 880, 660] : [880, 1175];
    notes.forEach((frequency, index) => {
      const start = now + index * (kind === 'ring' ? 0.22 : 0.12);
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(kind === 'ring' ? 0.12 : 0.075, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + (kind === 'ring' ? 0.18 : 0.11));
      oscillator.connect(gain); gain.connect(ctx.destination);
      oscillator.start(start); oscillator.stop(start + (kind === 'ring' ? 0.2 : 0.13));
    });
  } catch (error) { console.warn('Lamma sound unavailable:', error); }
}

function App() {
  useEffect(() => { document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl'; }, []);
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('lamma-theme-v2') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } });
  const [boot, setBoot] = useState('loading');
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [bootError, setBootError] = useState('');
  const [page, setPage] = useState('home');
  const [roomCode, setRoomCode] = useState('');
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);
  const notify = (message) => {
    playLammaSound('notification');
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3200);
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try { localStorage.setItem('lamma-theme-v2', theme); } catch {}
  }, [theme]);

  useEffect(() => {
    const unlockAudio = () => {
      if (lammaAudioContext?.state === 'suspended') lammaAudioContext.resume().catch(() => {});
    };
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  useEffect(() => {
    if (!firebaseConfigured) return;
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        try { await signInAnonymously(auth); }
        catch (error) { setBootError(error.message || 'تعذّر بدء الحساب.'); setBoot('error'); }
        return;
      }
      setUser(currentUser);
      try {
        const snap = await getDoc(doc(db, 'profiles', currentUser.uid));
        setProfile(snap.exists() ? { uid: currentUser.uid, ...snap.data() } : null);
        setBoot('ready');
      } catch (error) { setBootError(error.message || 'تعذّر تحميل الحساب.'); setBoot('error'); }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!profile?.uid) return;
    const refresh = async () => {
      try { await updateDoc(doc(db, 'profiles', profile.uid), { onlineUntil: Timestamp.fromMillis(Date.now() + 90000), lastSeen: serverTimestamp() }); } catch {}
    };
    refresh();
    const timer = window.setInterval(refresh, 45000);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [profile?.uid]);

  const finishProfile = async (displayName, username) => {
    const handle = cleanUsername(username);
    if (!/^[a-z0-9_]{3,16}$/.test(handle)) throw new Error('اسم المستخدم يجب أن يكون من 3 إلى 16 حرفًا إنجليزيًا أو رقمًا أو _.');
    const name = displayName.trim();
    if (name.length < 2 || name.length > 20) throw new Error('الاسم الظاهر يجب أن يكون بين حرفين و20 حرفًا.');
    await runTransaction(db, async (transaction) => {
      const usernameRef = doc(db, 'usernames', handle);
      const existing = await transaction.get(usernameRef);
      if (existing.exists()) throw new Error('اسم المستخدم مستخدم بالفعل. اختر اسمًا آخر.');
      transaction.set(usernameRef, { uid: user.uid, username: handle, createdAt: serverTimestamp() });
      transaction.set(doc(db, 'profiles', user.uid), { uid: user.uid, username: handle, displayName: name, createdAt: serverTimestamp(), onlineUntil: Timestamp.fromMillis(Date.now() + 90000), lastSeen: serverTimestamp() });
    });
    setProfile({ uid: user.uid, username: handle, displayName: name });
    notify('أهلًا بك في لَمّة!');
  };

  const openRoom = (code) => {
    setRoomCode(code); setPage('room');
    const url = new URL(window.location.href); url.searchParams.set('room', code); window.history.replaceState({}, '', url);
  };
  const enterRoom = async (rawCode) => {
    const code = rawCode.trim().toUpperCase();
    if (!/^[A-Z2-9]{6}$/.test(code)) throw new Error('اكتب رمز الغرفة المكوّن من 6 أحرف أو أرقام.');
    const roomRef = doc(db, 'rooms', code);
    const roomSnap = await getDoc(roomRef);
    if (!roomSnap.exists()) throw new Error('الغرفة غير موجودة. تأكد من الكود أو الرابط.');
    const playerRef = doc(db, 'rooms', code, 'players', user.uid);
    const playerSnap = await getDoc(playerRef);
    if (!playerSnap.exists()) {
      if (roomSnap.data().gameStatus !== 'lobby') throw new Error('اللعبة بدأت بالفعل، اطلب من صديقك إنشاء غرفة جديدة.');
      const playersSnap = await getDocs(collection(db, 'rooms', code, 'players'));
      if (playersSnap.size >= 8) throw new Error('الغرفة ممتلئة. الحد الأقصى 8 لاعبين.');
      await setDoc(playerRef, { uid: user.uid, username: profile.username, displayName: profile.displayName, joinedAt: serverTimestamp() });
    }
    openRoom(code);
  };

  useEffect(() => {
    if (!profile || page !== 'home') return;
    const code = new URLSearchParams(window.location.search).get('room');
    if (code) enterRoom(code).catch((error) => notify(error.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid]);

  const createRoom = async () => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = makeRoomCode(), roomRef = doc(db, 'rooms', code);
      if ((await getDoc(roomRef)).exists()) continue;
      await setDoc(roomRef, { code, hostUid: user.uid, hostUsername: profile.username, hostName: profile.displayName, gameStatus: 'lobby', selectedGame: 'draw', scores: {}, createdAt: serverTimestamp(), maxPlayers: 8 });
      await setDoc(doc(db, 'rooms', code, 'players', user.uid), { uid: user.uid, username: profile.username, displayName: profile.displayName, joinedAt: serverTimestamp() });
      openRoom(code); return;
    }
    throw new Error('تعذّر إنشاء كود غرفة جديد. حاول مرة أخرى.');
  };

  if (!firebaseConfigured) return <><SetupScreen /><CreatorCredit /></>;
  if (boot === 'loading') return <><LoadingScreen /><CreatorCredit /></>;
  if (boot === 'error') return <><ErrorScreen message={bootError} /><CreatorCredit /></>;
  if (!profile) return <><ProfileSetup onSubmit={finishProfile} /><CreatorCredit /></>;

  return <div className="app-shell" data-theme={theme}>
    <header className="topbar">
      <button className="brand" onClick={() => { setPage('home'); setRoomCode(''); window.history.replaceState({}, '', window.location.pathname); }} aria-label="العودة للرئيسية"><span className="brand-mark">ل</span><span>لَمّة</span></button>
      <div className="topbar-right"><Avatar name={profile.displayName} photoUrl={profile.profilePhotoUrl} /><PushNotifications uid={user.uid} notify={notify} /><span className="online-dot" /><span className="top-user">{profile.displayName}</span><span className="top-handle">@{profile.username}</span></div>
    </header>
    {page === 'room' && roomCode
      ? <RoomView key={roomCode} code={roomCode} uid={user.uid} profile={profile} notify={notify} onLeave={() => { setPage('home'); setRoomCode(''); window.history.replaceState({}, '', window.location.pathname); }} />
      : <HomeView uid={user.uid} profile={profile} notify={notify} theme={theme} onThemeChange={setTheme} onProfileUpdate={(next) => setProfile((old) => ({ ...old, ...next }))} onCreate={createRoom} onJoin={enterRoom} />}
    <CallManager uid={user.uid} profile={profile} notify={notify} />
    {toast && <div className="toast" role="status">{toast}</div>}
    <footer className="site-footer"><span>لَمّة · العبوا باحترام، واجعلوا التحديات آمنة وممتعة للجميع.</span></footer>
  </div>;
}

function CreatorCredit() {
  return <div className="creator-credit-global" aria-label="Copyright, Designed and Developed by Ali Bassam Al-Tebawi"><span className="copyright-mark">©</span><span>Designed &amp; Developed by Ali Bassam Al-Tebawi</span></div>;
}

function PushNotifications({ uid, notify }) {
  const [status, setStatus] = useState(() => typeof Notification === 'undefined' ? 'unsupported' : (Notification.permission === 'granted' ? 'checking' : Notification.permission));
  const [busy, setBusy] = useState(false);
  const messagingRef = useRef(null);

  const registerPush = async (askPermission) => {
    if (!('serviceWorker' in navigator) || !('Notification' in window)) throw new Error('الإشعارات غير مدعومة في هذا المتصفح.');
    if (!(await isSupported())) throw new Error('هذا المتصفح لا يدعم إشعارات Firebase.');
    let permission = Notification.permission;
    if (askPermission && permission !== 'granted') permission = await Notification.requestPermission();
    if (permission !== 'granted') { setStatus(permission); return false; }

    const params = new URLSearchParams({
      apiKey: firebaseConfig.apiKey || '',
      authDomain: firebaseConfig.authDomain || '',
      projectId: firebaseConfig.projectId || '',
      storageBucket: firebaseConfig.storageBucket || '',
      messagingSenderId: firebaseConfig.messagingSenderId || '',
      appId: firebaseConfig.appId || '',
    });
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js?' + params.toString(), { scope: '/fcm-push/' });
    // Wait for this Firebase worker specifically; navigator.serviceWorker.ready may wait
    // on a different registration that controls the app's root scope.
    const pushWorker = registration.installing || registration.waiting || registration.active;
    if (!pushWorker) throw new Error('تعذّر بدء خدمة إشعارات لَمّة. أعد تحميل الصفحة وحاول مرة أخرى.');
    if (pushWorker.state !== 'activated') {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          pushWorker.removeEventListener('statechange', onStateChange);
          reject(new Error('استغرق تشغيل خدمة الإشعارات وقتًا طويلًا. أعد تحميل الصفحة وحاول مرة أخرى.'));
        }, 15000);
        const onStateChange = () => {
          if (pushWorker.state === 'activated') {
            clearTimeout(timeout);
            pushWorker.removeEventListener('statechange', onStateChange);
            resolve();
          } else if (pushWorker.state === 'redundant') {
            clearTimeout(timeout);
            pushWorker.removeEventListener('statechange', onStateChange);
            reject(new Error('تعذّر تثبيت خدمة إشعارات لَمّة. أعد تحميل الصفحة وحاول مرة أخرى.'));
          }
        };
        pushWorker.addEventListener('statechange', onStateChange);
        onStateChange();
      });
    }
    const messaging = getMessaging(app);
    messagingRef.current = messaging;
    const token = await getToken(messaging, { vapidKey: FCM_VAPID_KEY, serviceWorkerRegistration: registration });
    if (!token) throw new Error('لم يتم إنشاء رمز الإشعارات. تحقق من إعدادات Firebase Web Push.');
    await setDoc(doc(db, 'pushTokens', uid), { token, platform: 'web', updatedAt: serverTimestamp() });
    setStatus('granted');
    return true;
  };

  useEffect(() => {
    let cancelled = false;
    let unsubscribe = null;
    (async () => {
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') await registerPush(false);
        if (!cancelled && messagingRef.current) {
          unsubscribe = onMessage(messagingRef.current, (payload) => {
            const title = payload.notification?.title || 'لَمّة';
            const body = payload.notification?.body || 'لديك إشعار جديد.';
            notify(title + ': ' + body);
          });
        }
      } catch (error) { setStatus('error'); console.warn('Push setup:', error); }
    })();
    return () => { cancelled = true; if (unsubscribe) unsubscribe(); };
  }, [uid]);

  const enable = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await registerPush(true);
      if (ok) notify('تم تفعيل إشعارات لَمّة على هذا الجهاز.');
      else if (Notification.permission === 'denied') notify('الإشعارات محظورة من إعدادات المتصفح. يمكنك السماح بها من إعدادات الموقع.');
    } catch (error) { setStatus('error'); notify(error.message || 'تعذّر تفعيل الإشعارات.'); }
    finally { setBusy(false); }
  };

  return <button type="button" className="tiny-primary" onClick={enable} disabled={busy || status === 'unsupported'} title="استقبال إشعارات الرسائل والمكالمات">
    {busy || status === 'checking' ? 'جارٍ التحقق...' : status === 'granted' ? 'الإشعارات مفعّلة' : status === 'error' ? 'إعادة تفعيل الإشعارات' : 'تفعيل الإشعارات'}
  </button>;
}

function SetupScreen() {
  return <div className="setup-page"><div className="setup-card"><div className="brand-mark large">ل</div><p className="eyebrow">لعبة الأصدقاء أونلاين</p><h1>أهلًا بك في <span>لَمّة</span></h1><p className="muted">ملفات اللعبة جاهزة، لكن يلزم ربطها بمشروع Firebase مجاني حتى تعمل الحسابات والغرف والدردشة المباشرة على الإنترنت.</p><div className="setup-steps"><div><b>1</b><span>أنشئ مشروعًا من <a href="https://console.firebase.google.com/" target="_blank" rel="noreferrer">Firebase Console</a>.</span></div><div><b>2</b><span>فعّل تسجيل الانضمام المجهول Anonymous وأنشئ قاعدة Firestore.</span></div><div><b>3</b><span>انسخ مفاتيح تطبيق الويب إلى ملف <code>.env.local</code> ثم انشر الموقع.</span></div></div><p className="small-note">ستجد الخطوات كاملة، مع قواعد حماية قاعدة البيانات، في ملف README داخل المشروع.</p></div></div>;
}
function LoadingScreen() { return <div className="center-screen"><div className="brand-mark large pulse">ل</div><h2>نجهّز لَمّة...</h2><p className="muted">نتصل بحسابك الآن</p></div>; }
function ErrorScreen({ message }) { return <div className="center-screen"><div className="error-icon">!</div><h2>حدثت مشكلة في الاتصال</h2><p className="muted">{message}</p><button className="primary-btn" onClick={() => window.location.reload()}>إعادة المحاولة</button></div>; }

function ProfileSetup({ onSubmit }) {
  const [name, setName] = useState(''), [username, setUsername] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const submit = async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await onSubmit(name, username); } catch (x) { setError(x.message || 'تعذّر إنشاء الملف الشخصي.'); } finally { setBusy(false); } };
  return <div className="setup-page"><form className="profile-card" onSubmit={submit}><div className="brand-mark large">ل</div><p className="eyebrow">خطوة واحدة للبدء</p><h1>أنشئ ملفك الشخصي في لَمّة</h1><p className="muted">يمكن لأصدقائك العثور عليك باستخدام اسم المستخدم الذي تختاره.</p><label>الاسم الظاهر<input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: علي" maxLength={20} required /></label><label>اسم المستخدم<input dir="ltr" value={username} onChange={(e) => setUsername(cleanUsername(e.target.value))} placeholder="ali_2026" maxLength={16} required /></label><p className="hint">3–16 حرفًا إنجليزيًا أو رقمًا أو شرطة سفلية (_)؛ بدون مسافات.</p>{error && <p className="error-text">{error}</p>}<button className="primary-btn full" disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'ابدأ'}</button><p className="privacy-note">لا تكتب اسمك الكامل أو رقم هاتفك أو عنوانك. الحساب محفوظ على هذا المتصفح.</p></form></div>;
}


/* حالات الأصدقاء: عرض ملء الشاشة ورفع عدة وسائط لكل شخص */
function StoryBar({ uid, profile, friends, notify }) {
  const [stories, setStories] = useState([]);
  const [viewer, setViewer] = useState(null);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [showComposer, setShowComposer] = useState(false);
  const [reply, setReply] = useState('');
  const [showStoryMenu, setShowStoryMenu] = useState(false);
  const [storyProgress, setStoryProgress] = useState(0);
  const [flyingReaction, setFlyingReaction] = useState(null);
  const [storyViewers, setStoryViewers] = useState([]);
  const [showViewers, setShowViewers] = useState(false);
  const galleryInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const videoInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const storyAvatarTargetRef = useRef(null);
  const videoRef = useRef(null);
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '';
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '';
  const uploadReady = Boolean(cloudName && uploadPreset);

  useEffect(() => {
    const ownerIds = [...new Set([uid, ...friends.map((f) => f.uid)])];
    setStories((old) => old.filter((s) => ownerIds.includes(s.ownerUid) && s.expiresAt?.toMillis?.() > Date.now()));
    const unsubs = ownerIds.map((ownerUid) => onSnapshot(
      query(collection(db, 'stories'), where('ownerUid', '==', ownerUid)),
      (snap) => {
        const ownerStories = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
          .filter((s) => s.expiresAt?.toMillis?.() > Date.now())
          .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
        setStories((old) => {
          const others = old.filter((s) => s.ownerUid !== ownerUid && ownerIds.includes(s.ownerUid));
          return [...others, ...ownerStories];
        });
      },
      (e) => console.warn('Stories listener:', e)
    ));
    const expiryTimer = window.setInterval(() => {
      setStories((old) => old.filter((s) => s.expiresAt?.toMillis?.() > Date.now()));
    }, 30000);
    return () => {
      unsubs.forEach((unsub) => unsub());
      window.clearInterval(expiryTimer);
    };
  }, [uid, friends.map((f) => f.uid).sort().join('|')]);

  const grouped = useMemo(() => {
    const map = new Map();
    stories.forEach((story) => {
      if (!map.has(story.ownerUid)) {
        const ownerProfile = story.ownerUid === uid ? profile : friends.find((friend) => friend.uid === story.ownerUid);
        map.set(story.ownerUid, {
          ownerUid: story.ownerUid,
          displayName: story.displayName || ownerProfile?.displayName || 'صديق',
          username: story.username || ownerProfile?.username || '',
          photoUrl: ownerProfile?.profilePhotoUrl || '',
          items: [],
        });
      }
      map.get(story.ownerUid).items.push(story);
    });
    return [...map.values()]
      .map((owner) => ({ ...owner, items: [...owner.items].sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0)) }))
      .sort((a, b) => {
        if (a.ownerUid === uid) return -1;
        if (b.ownerUid === uid) return 1;
        const latestA = a.items[a.items.length - 1]?.createdAt?.toMillis?.() || 0;
        const latestB = b.items[b.items.length - 1]?.createdAt?.toMillis?.() || 0;
        return latestB - latestA;
      });
  }, [stories, uid, profile, friends]);

  const myOwner = grouped.find((owner) => owner.ownerUid === uid);
  const activeOwner = viewer ? grouped.find((owner) => owner.ownerUid === viewer.ownerUid) : null;
  const activeStory = activeOwner?.items?.[viewer?.index];
  useEffect(() => {
    if (!viewer || !activeStory || activeOwner?.ownerUid === uid) return undefined;
    setDoc(doc(db, 'stories', activeStory.id, 'views', uid), {
      uid, displayName: profile.displayName || 'عضو لَمّة',
      username: profile.username || '', viewedAt: serverTimestamp(),
    }, { merge: true }).catch((error) => console.warn('Story view record:', error));
    return undefined;
  }, [viewer?.ownerUid, viewer?.index, activeStory?.id, activeOwner?.ownerUid, uid, profile?.displayName, profile?.username]);

  useEffect(() => {
    if (!viewer || !activeStory || activeOwner?.ownerUid !== uid) {
      setStoryViewers([]);
      setShowViewers(false);
      return undefined;
    }
    return onSnapshot(query(collection(db, 'stories', activeStory.id, 'views'), orderBy('viewedAt', 'desc')),
      (snap) => setStoryViewers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (error) => console.warn('Story viewers listener:', error));
  }, [viewer?.ownerUid, viewer?.index, activeStory?.id, activeOwner?.ownerUid, uid]);


  const openOwner = (owner) => {
    setViewer({ ownerUid: owner.ownerUid, index: 0 });
    setStoryProgress(0);
    setShowStoryMenu(false);
  };

  const goNextStory = () => {
    setViewer((current) => {
      if (!current) return null;
      const ownerIndex = grouped.findIndex((owner) => owner.ownerUid === current.ownerUid);
      const owner = grouped[ownerIndex];
      if (!owner) return null;
      if (current.index < owner.items.length - 1) return { ...current, index: current.index + 1 };
      if (ownerIndex >= 0 && ownerIndex < grouped.length - 1) return { ownerUid: grouped[ownerIndex + 1].ownerUid, index: 0 };
      return null;
    });
    setStoryProgress(0);
    setShowStoryMenu(false);
  };

  const goPreviousStory = () => {
    setViewer((current) => {
      if (!current) return null;
      if (current.index > 0) return { ...current, index: current.index - 1 };
      const ownerIndex = grouped.findIndex((owner) => owner.ownerUid === current.ownerUid);
      if (ownerIndex > 0) {
        const previousOwner = grouped[ownerIndex - 1];
        return { ownerUid: previousOwner.ownerUid, index: Math.max(0, previousOwner.items.length - 1) };
      }
      return current;
    });
    setStoryProgress(0);
    setShowStoryMenu(false);
  };

  useEffect(() => {
    setStoryProgress(0);
  }, [viewer?.ownerUid, viewer?.index]);

  useEffect(() => {
    if (!viewer || !activeStory || activeStory.mediaType === 'video') return undefined;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const nextProgress = Math.min(100, ((Date.now() - startedAt) / 5000) * 100);
      setStoryProgress(nextProgress);
      if (nextProgress >= 100) {
        window.clearInterval(timer);
        setViewer((current) => {
          if (!current) return null;
          const ownerIndex = grouped.findIndex((owner) => owner.ownerUid === current.ownerUid);
          const owner = grouped[ownerIndex];
          if (!owner) return null;
          if (current.index < owner.items.length - 1) return { ...current, index: current.index + 1 };
          if (ownerIndex >= 0 && ownerIndex < grouped.length - 1) return { ownerUid: grouped[ownerIndex + 1].ownerUid, index: 0 };
          return null;
        });
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [viewer?.ownerUid, viewer?.index, activeStory?.mediaType, grouped]);

  const storyTimeLabel = (timestamp) => {
    const date = timestamp?.toDate?.();
    if (!date) return 'الآن';
    const today = new Date();
    const sameDay = date.toDateString() === today.toDateString();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const prefix = sameDay ? 'اليوم، ' : date.toDateString() === yesterday.toDateString() ? 'أمس، ' : '';
    return prefix + date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  };

  const uploadStory = async (event) => {
    event.preventDefault();
    if (!selectedFiles.length || uploading) return;
    if (!uploadReady) {
      notify('رفع الحالة لم يكتمل إعداده بعد. نحتاج اسم Cloudinary وUpload Preset.');
      return;
    }
    if (selectedFiles.length > 10) {
      notify('يمكنك نشر حتى 10 صور أو مقاطع فيديو في الدفعة الواحدة.');
      return;
    }
    for (const file of selectedFiles) {
      const isImage = file.type.startsWith('image/');
      const isVideo = file.type.startsWith('video/');
      const maxBytes = isImage ? 10 * 1024 * 1024 : 100 * 1024 * 1024;
      if ((!isImage && !isVideo) || file.size > maxBytes) {
        notify(file.size > maxBytes ? 'أحد الملفات أكبر من الحد المسموح.' : 'اختر صورًا أو فيديوهات مدعومة فقط.');
        return;
      }
    }

    setUploading(true);
    let publishedCount = 0;
    let uploadStep = 'رفع الصور والفيديوهات إلى خدمة التخزين';
    const filesToUpload = [...selectedFiles];
    try {
      for (let index = 0; index < filesToUpload.length; index += 1) {
        const file = filesToUpload[index];
        const isVideo = file.type.startsWith('video/');
        const resourceType = isVideo ? 'video' : 'image';
        setUploadProgress('جارٍ رفع ' + (index + 1) + ' من ' + filesToUpload.length);
        const body = new FormData();
        body.append('file', file);
        body.append('upload_preset', uploadPreset);
        const controller = new AbortController();
        const uploadTimeout = window.setTimeout(() => controller.abort(), 120000);
        let response;
        let result;
        try {
          response = await fetch('https://api.cloudinary.com/v1_1/' + encodeURIComponent(cloudName) + '/' + resourceType + '/upload', {
            method: 'POST', body, signal: controller.signal,
          });
          const responseText = await response.text();
          try { result = JSON.parse(responseText); }
          catch { throw new Error('خادم رفع الوسائط أعاد استجابة غير مفهومة.'); }
        } catch (uploadError) {
          if (uploadError.name === 'AbortError') throw new Error('انتهت مهلة رفع أحد الملفات. تحقق من اتصال الإنترنت ثم جرّب ملفًا أصغر.');
          throw new Error(uploadError.message || 'تعذّر الاتصال بخدمة رفع الصور والفيديو.');
        } finally {
          window.clearTimeout(uploadTimeout);
        }
        if (!response.ok || !result?.secure_url || !result?.public_id) {
          throw new Error(result?.error?.message || 'فشل رفع أحد الملفات إلى Cloudinary.');
        }
        uploadStep = 'حفظ بيانات الحالة في قاعدة البيانات';
        await addDoc(collection(db, 'stories'), {
          ownerUid: uid,
          displayName: profile.displayName || 'عضو لَمّة',
          username: profile.username || '',
          mediaType: isVideo ? 'video' : 'image',
          mediaUrl: result.secure_url,
          publicId: result.public_id,
          bytes: file.size,
          createdAt: serverTimestamp(),
          expiresAt: Timestamp.fromMillis(Date.now() + 48 * 60 * 60 * 1000),
        });
        publishedCount += 1;
      }
      setSelectedFiles([]);
      setShowComposer(false);
      notify('تم نشر ' + publishedCount + ' من عناصر حالتك لمدة 48 ساعة.');
    } catch (error) {
      const rawMessage = String(error?.message || 'حدث خطأ غير متوقع.');
      const lowerMessage = rawMessage.toLowerCase();
      let friendlyMessage = rawMessage;
      if (lowerMessage.includes('upload preset must be whitelisted') || lowerMessage.includes('unsigned')) {
        friendlyMessage = 'إعداد الرفع في Cloudinary غير متوافق. راجع Upload Preset باسم lamma_stories وأن وضعه Unsigned.';
      } else if (lowerMessage.includes('invalid image') || lowerMessage.includes('unsupported image') || lowerMessage.includes('invalid file')) {
        friendlyMessage = 'نوع أحد الملفات غير مدعوم. جرّب JPG أو PNG أو WEBP أو MP4.';
      } else if (lowerMessage.includes('file size') || lowerMessage.includes('too large') || lowerMessage.includes('maximum file')) {
        friendlyMessage = 'حجم أحد الملفات أكبر من الحد المسموح.';
      } else if (lowerMessage.includes('failed to fetch') || lowerMessage.includes('networkerror') || lowerMessage.includes('load failed')) {
        friendlyMessage = 'تعذّر الاتصال بخدمة رفع الملفات. تحقق من الإنترنت ثم جرّب مرة أخرى.';
      } else if (lowerMessage.includes('permission-denied') || lowerMessage.includes('missing or insufficient permissions')) {
        friendlyMessage = 'تم رفع الملف، لكن Firebase رفض حفظ بيانات الحالة بسبب صلاحيات قاعدة البيانات.';
      }
      if (publishedCount > 0) {
        setSelectedFiles(filesToUpload.slice(publishedCount));
        notify('تم نشر ' + publishedCount + ' عناصر، لكن تعذّر إكمال الباقي أثناء ' + uploadStep + ': ' + friendlyMessage);
      } else {
        notify('لم يتم نشر الحالة: ' + friendlyMessage);
      }
    } finally {
      setUploading(false);
      setUploadProgress('');
    }
  };

  const deleteStory = async (story) => {
    if (story.ownerUid !== uid) return;
    try {
      await deleteDoc(doc(db, 'stories', story.id));
      const remaining = (activeOwner?.items || []).filter((item) => item.id !== story.id);
      if (!remaining.length) setViewer(null);
      else setViewer((current) => current ? { ...current, index: Math.min(current.index, remaining.length - 1) } : null);
      setShowStoryMenu(false);
      notify('تم حذف الحالة.');
    } catch (error) { notify('تعذّر حذف الحالة: ' + (error.code || error.message)); }
  };

  const animateStoryReaction = (emoji, sourceElement) => {
    if (flyingReaction || !activeStory || !activeOwner || activeOwner.ownerUid === uid) return;
    const target = storyAvatarTargetRef.current;
    const sourceRect = sourceElement?.getBoundingClientRect?.();
    const targetRect = target?.getBoundingClientRect?.();
    if (!sourceRect || !targetRect || !sourceRect.width || !targetRect.width) {
      sendStoryReply(emoji);
      return;
    }
    const fromX = sourceRect.left + sourceRect.width / 2;
    const fromY = sourceRect.top + sourceRect.height / 2;
    const toX = targetRect.left + targetRect.width / 2;
    const toY = targetRect.top + targetRect.height / 2;
    setFlyingReaction({
      id: Date.now() + Math.random(),
      emoji,
      fromX,
      fromY,
      dx: toX - fromX,
      dy: toY - fromY,
    });
  };

  const finishFlyingReaction = (event) => {
    if (event.target !== event.currentTarget) return;
    const reaction = flyingReaction;
    setFlyingReaction(null);
    if (reaction) sendStoryReply(reaction.emoji);
  };

  const sendStoryReply = async (text) => {
    const message = String(text || '').trim();
    if (!message || !activeOwner || !activeStory || activeOwner.ownerUid === uid) return;
    const conversationId = [uid, activeOwner.ownerUid].sort().join('__');
    try {
      await setDoc(doc(db, 'conversations', conversationId), {
        participants: [uid, activeOwner.ownerUid].sort(),
        updatedAt: serverTimestamp(),
        lastMessage: message,
        lastSenderUid: uid,
      }, { merge: true });
      const storedText = STORY_REPLY_PREFIX + activeStory.id + '\u2063' + message;
      if (storedText.length > 1000) {
        notify('الرد طويل جدًا مع مرجع الحالة. اختصر النص ثم أرسله مرة أخرى.');
        return;
      }
      await addDoc(collection(db, 'conversations', conversationId, 'messages'), {
        fromUid: uid,
        toUid: activeOwner.ownerUid,
        text: storedText,
        createdAt: serverTimestamp(),
      });
      sendLammaPush(activeOwner.ownerUid, 'رد على حالتك من ' + profile.displayName, message, 'message');
      setReply('');
      notify('تم إرسال ردك إلى ' + activeOwner.displayName + '.');
    } catch (error) {
      notify('تعذّر إرسال الرد: ' + (error.code || error.message));
    }
  };

  const shareStory = async () => {
    try {
      const shareData = {
        title: 'حالة على لَمّة',
        text: 'شاهد حالة ' + (activeOwner?.displayName || 'صديق') + ' على لَمّة',
        url: window.location.href,
      };
      if (navigator.share) await navigator.share(shareData);
      else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareData.url);
        notify('تم نسخ رابط لَمّة للمشاركة.');
      } else notify('المشاركة غير متاحة على هذا الجهاز.');
    } catch (error) {
      if (error?.name !== 'AbortError') notify('تعذّرت مشاركة الرابط.');
    }
  };

  const openComposer = () => {
    setSelectedFiles([]);
    setShowComposer(true);
  };
  const selectedFilePreviews = useMemo(
    () => selectedFiles.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [selectedFiles]
  );
  useEffect(() => () => {
    selectedFilePreviews.forEach((item) => URL.revokeObjectURL(item.url));
  }, [selectedFilePreviews]);

  const addFilesFromPicker = (event) => {
    const incoming = Array.from(event.target.files || []);
    event.target.value = '';
    if (!incoming.length) return;
    setSelectedFiles((current) => {
      const unique = new Map();
      [...current, ...incoming].forEach((file) => {
        unique.set([file.name, file.size, file.lastModified].join(':'), file);
      });
      const combined = [...unique.values()];
      if (combined.length > 10) {
        notify('يمكنك اختيار 10 صور أو فيديوهات كحد أقصى في الحالة الواحدة.');
      }
      return combined.slice(0, 10);
    });
  };

  const removeSelectedFile = (fileToRemove) => {
    setSelectedFiles((current) => current.filter((file) =>
      !(file.name === fileToRemove.name && file.size === fileToRemove.size && file.lastModified === fileToRemove.lastModified)
    ));
  };


  const onStoryKeyDown = (event) => {
    if (event.key === 'Escape') setViewer(null);
    if (event.key === 'ArrowRight') goNextStory();
    if (event.key === 'ArrowLeft') goPreviousStory();
  };

  return <>
    <section className="wa-updates-content" aria-label="حالات الأصدقاء">
      <div className="wa-status-heading"><h2>الحالة</h2><span className="wa-lock">♙</span></div>
      <div className="wa-my-status-wrap">
        <button type="button" className="wa-my-status" onClick={() => myOwner?.items?.length ? openOwner(myOwner) : openComposer()}>
          <span className="wa-status-avatar wa-own-status">
            <Avatar name={profile.displayName} photoUrl={profile.profilePhotoUrl} />
            <i>◉</i>
          </span>
          <span className="wa-status-copy"><b>{myOwner?.items?.length ? 'حالتي' : 'إضافة حالة'}</b><small>{myOwner?.items?.length ? myOwner.items.length + ' من عناصر الحالة' : 'شارك صورًا أو مقاطع فيديو'}</small></span>
        </button>
        {myOwner?.items?.length > 0 && <button type="button" className="wa-add-another-status" onClick={openComposer} aria-label="إضافة صور أو فيديوهات أخرى">＋</button>}
      </div>
      <h3 className="wa-update-subtitle">التحديثات الأخيرة</h3>
      <div className="wa-update-list">
        {grouped.filter((owner) => owner.ownerUid !== uid).map((owner) => (
          <button type="button" className="wa-update-row" key={owner.ownerUid} onClick={() => openOwner(owner)}>
            <span className="wa-status-ring"><Avatar name={owner.displayName} photoUrl={owner.photoUrl} /></span>
            <span className="wa-update-copy"><b>{owner.displayName}</b><small>{storyTimeLabel(owner.items[owner.items.length - 1]?.createdAt)} · {owner.items.length} حالة</small></span>
          </button>
        ))}
        {grouped.filter((owner) => owner.ownerUid !== uid).length === 0 && <div className="wa-updates-empty"><span>◉</span><b>لا توجد حالات جديدة</b><p>ستظهر هنا الحالات التي يشاركها أصدقاؤك.</p></div>}
      </div>
      <div className="wa-status-privacy">تظل الحالة متاحة لمدة 48 ساعة، ويمكن لأصدقائك مشاهدتها داخل لَمّة.</div>
    </section>

    {showComposer && <div className="story-overlay story-gallery-overlay" role="dialog" aria-modal="true" aria-label="إضافة حالة" onClick={(event) => { if (event.target === event.currentTarget && !uploading) setShowComposer(false); }}>
      <form className="story-gallery-sheet" onSubmit={uploadStory}>
        <div className="story-gallery-handle"><i /></div>
        <header className="story-gallery-header" dir="rtl">
          <button type="button" onClick={() => setShowComposer(false)} disabled={uploading} aria-label="إغلاق">×</button>
          <h2>إضافة حالة</h2>
          <span />
        </header>

        <div className="story-gallery-tools" dir="rtl">
          <button type="button" onClick={() => imageInputRef.current?.click()}>
            <span className="story-gallery-tool-icon">▧</span><b>صور</b>
          </button>
          <button type="button" onClick={() => videoInputRef.current?.click()}>
            <span className="story-gallery-tool-icon">▶</span><b>فيديو</b>
          </button>
          <button type="button" onClick={() => galleryInputRef.current?.click()}>
            <span className="story-gallery-tool-icon">▦</span><b>متعدد</b>
          </button>
          <button type="button" onClick={() => cameraInputRef.current?.click()}>
            <span className="story-gallery-tool-icon">◎</span><b>كاميرا</b>
          </button>
        </div>

        <button type="button" className="story-gallery-recents" onClick={() => galleryInputRef.current?.click()} dir="rtl">
          <b>الأحدث</b><span>⌄</span>
        </button>

        <div className="story-gallery-grid" dir="rtl">
          <button type="button" className="story-gallery-camera-tile" onClick={() => cameraInputRef.current?.click()}>
            <span>◎</span><b>الكاميرا</b><small>التقط صورة أو فيديو</small>
          </button>
          {selectedFilePreviews.map(({ file, url }, index) => (
            <div className="story-gallery-thumb" key={file.name + '-' + file.size + '-' + file.lastModified}>
              {file.type.startsWith('video/')
                ? <><video src={url} muted playsInline preload="metadata" /><span className="story-gallery-video-mark">▶ فيديو</span></>
                : <img src={url} alt={file.name} />}
              <button type="button" className="story-gallery-remove" onClick={() => removeSelectedFile(file)} aria-label="إزالة الملف">×</button>
              <span className="story-gallery-order">{index + 1}</span>
              <small>{file.name}</small>
            </div>
          ))}
          {selectedFiles.length === 0 && <button type="button" className="story-gallery-empty-tile" onClick={() => galleryInputRef.current?.click()}>
            <span>＋</span><b>فتح صور وفيديوهات الهاتف</b><small>اختر من معرض جهازك</small>
          </button>}
        </div>

        <div className="story-gallery-bottom">
          <div className="story-gallery-selection" dir="rtl">
            <b>{selectedFiles.length} / 10 محدد</b>
            <span>{selectedFiles.length ? 'ستُنشر العناصر بالترتيب المحدد' : 'يمكنك اختيار عدة صور وفيديوهات'}</span>
          </div>
          {uploadProgress && <p className="story-upload-progress">{uploadProgress}...</p>}
          {!uploadReady && <p className="story-setup-note">يلزم إعداد خدمة رفع الوسائط قبل نشر الحالات.</p>}
          <button className="story-gallery-publish" type="submit" disabled={!selectedFiles.length || selectedFiles.length > 10 || uploading || !uploadReady}>
            {uploading ? 'جارٍ النشر...' : 'نشر الحالة'}
          </button>
        </div>

        <input ref={galleryInputRef} className="story-gallery-hidden-input" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" onChange={addFilesFromPicker} />
        <input ref={imageInputRef} className="story-gallery-hidden-input" type="file" multiple accept="image/*" onChange={addFilesFromPicker} />
        <input ref={videoInputRef} className="story-gallery-hidden-input" type="file" multiple accept="video/*" onChange={addFilesFromPicker} />
        <input ref={cameraInputRef} className="story-gallery-hidden-input" type="file" accept="image/*,video/*" capture="environment" onChange={addFilesFromPicker} />
      </form>
    </div>}

    {flyingReaction && <div
      key={flyingReaction.id}
      className="story-emoji-flight"
      style={{
        left: flyingReaction.fromX + 'px',
        top: flyingReaction.fromY + 'px',
        '--story-flight-x': flyingReaction.dx + 'px',
        '--story-flight-y': flyingReaction.dy + 'px',
      }}
      onAnimationEnd={finishFlyingReaction}
      aria-hidden="true"
    >{flyingReaction.emoji}</div>}

    {viewer && activeStory && activeOwner && <div className="story-overlay story-fullscreen-overlay" role="dialog" aria-modal="true" aria-label={'مشاهدة حالة ' + activeOwner.displayName} onKeyDown={onStoryKeyDown}>
      <section className="story-viewer story-viewer-full" dir="ltr">
        <div className="story-progress-row">
          {activeOwner.items.map((item, index) => <span className="story-progress-track" key={item.id}><i style={{ width: index < viewer.index ? '100%' : index === viewer.index ? storyProgress + '%' : '0%' }} /></span>)}
        </div>
        <header className="story-full-header">
          <button type="button" className="story-back-button" onClick={() => setViewer(null)} aria-label="العودة">‹</button>
          <span className="story-avatar-flight-target" ref={storyAvatarTargetRef}>
            <Avatar name={activeOwner.displayName} photoUrl={activeOwner.photoUrl} />
          </span>
          <div className="story-full-person"><b>{activeOwner.displayName}</b><small>{storyTimeLabel(activeStory.createdAt)}</small></div>
          <div className="story-full-spacer" />
          <button type="button" className="story-more-button" onClick={() => setShowStoryMenu((value) => !value)} aria-label="خيارات الحالة">⋮</button>
          {showStoryMenu && <div className="story-options-menu">
            <button type="button" onClick={shareStory}>مشاركة الرابط</button>
            {activeStory.ownerUid === uid && <button type="button" onClick={() => deleteStory(activeStory)}>حذف الحالة</button>}
            <button type="button" onClick={() => setViewer(null)}>إغلاق</button>
          </div>}
        </header>
        <main className="story-full-stage">
          {activeStory.mediaType === 'video'
            ? <video ref={videoRef} src={activeStory.mediaUrl} playsInline controls autoPlay onTimeUpdate={(event) => {
                const video = event.currentTarget;
                if (video.duration > 0) setStoryProgress(Math.min(100, video.currentTime / video.duration * 100));
              }} onEnded={goNextStory} />
            : <img src={activeStory.mediaUrl} alt={'حالة ' + activeOwner.displayName} />}
          <button type="button" className="story-nav-zone story-nav-prev" onClick={goPreviousStory} aria-label="الحالة السابقة" />
          <button type="button" className="story-nav-zone story-nav-next" onClick={goNextStory} aria-label="الحالة التالية" />
        </main>
        <footer className="story-full-footer">
          {activeOwner.ownerUid === uid && <button type="button" className="story-viewers-button" onClick={() => setShowViewers((value) => !value)} aria-expanded={showViewers}>◉ المشاهدات · {storyViewers.length}</button>}
          {activeOwner.ownerUid !== uid && <form className="story-reply-form" onSubmit={(event) => { event.preventDefault(); sendStoryReply(reply); }}>
            <input value={reply} onChange={(event) => setReply(event.target.value)} placeholder="رد..." maxLength={1000} aria-label="اكتب ردًا على الحالة" />
            <div className="story-quick-reactions">
              {['❤️', '👍', '😂'].map((emoji) => <button type="button" key={emoji} onClick={(event) => animateStoryReaction(emoji, event.currentTarget)} disabled={!!flyingReaction} aria-label={'إرسال ' + emoji}>{emoji}</button>)}
            </div>
          </form>}
          <button type="button" className="story-round-action" onClick={shareStory} aria-label="مشاركة الحالة">⇄</button>
          {activeOwner.ownerUid !== uid && <button type="button" className="story-round-action story-heart-action" onClick={(event) => animateStoryReaction('❤️', event.currentTarget)} disabled={!!flyingReaction} aria-label="إعجاب بالحالة">♡</button>}
        </footer>
        {showViewers && activeOwner.ownerUid === uid && <div className="story-viewers-panel" dir="rtl">
          <div className="story-viewers-heading"><b>من شاهد حالتك؟</b><button type="button" onClick={() => setShowViewers(false)}>✕</button></div>
          {storyViewers.length === 0 ? <p className="story-viewers-empty">لم يشاهد أحد هذه الحالة بعد.</p> : storyViewers.map((item) => <div className="story-viewer-person" key={item.id}>
            <span className="story-viewer-avatar">{(item.displayName || '؟').slice(0,1)}</span>
            <span className="story-viewer-name">{item.displayName || 'عضو لَمّة'}</span>
            <time>{item.viewedAt?.toDate ? item.viewedAt.toDate().toLocaleString('ar-EG', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' }) : 'الآن'}</time>
          </div>)}
        </div>}
      </section>
    </div>}
  </>;
}

function HomeView({ uid, profile, notify, onProfileUpdate, onCreate, onJoin, theme, onThemeChange }) {
  const [joinCode, setJoinCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [search, setSearch] = useState(''), [chatSearch, setChatSearch] = useState('');
  const [searching, setSearching] = useState(false), [searchResult, setSearchResult] = useState(null);
  const [friendRequests, setFriendRequests] = useState([]), [inbox, setInbox] = useState([]), [friends, setFriends] = useState([]);
  const [sendingRequest, setSendingRequest] = useState(false), [activeChat, setActiveChat] = useState(null);
  const [section, setSection] = useState('messages'), [showMenu, setShowMenu] = useState(false);
  const [lastMessages, setLastMessages] = useState({}), [readAtByFriend, setReadAtByFriend] = useState({}), [sentCalls, setSentCalls] = useState([]), [receivedCalls, setReceivedCalls] = useState([]);

  useEffect(() => {
    const a = onSnapshot(query(collection(db, 'friendRequests'), where('fromUid', '==', uid)), (s) => setFriendRequests(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => notify('تعذّر تحميل طلبات الصداقة: ' + (e.code || e.message)));
    const b = onSnapshot(query(collection(db, 'friendRequests'), where('toUid', '==', uid)), (s) => setInbox(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => notify('تعذّر تحميل طلبات الصداقة: ' + (e.code || e.message)));
    return () => { a(); b(); };
  }, [uid]);

  const acceptedIds = useMemo(() => [...new Set([...friendRequests, ...inbox].filter((x) => x.status === 'accepted').map((x) => x.fromUid === uid ? x.toUid : x.fromUid))], [friendRequests, inbox, uid]);
  useEffect(() => {
    setFriends([]);
    const unsubs = acceptedIds.map((friendUid) => onSnapshot(doc(db, 'profiles', friendUid), (s) => setFriends((old) => {
      const rest = old.filter((x) => x.uid !== friendUid);
      return s.exists() ? [...rest, { uid: friendUid, ...s.data() }] : rest;
    }), (e) => console.warn('Friend profile listener:', e)));
    return () => unsubs.forEach((u) => u());
  }, [acceptedIds.join('|')]);

  const friendIdsKey = friends.map((friend) => friend.uid).sort().join('|');
  useEffect(() => {
    setLastMessages({});
    setReadAtByFriend({});
    const unsubs = [];
    friends.forEach((friend) => {
      const conversationId = [uid, friend.uid].sort().join('__');
      unsubs.push(onSnapshot(query(collection(db, 'conversations', conversationId, 'messages'), orderBy('createdAt', 'desc'), limit(1)), (snap) => {
        const latest = snap.docs[0];
        setLastMessages((old) => ({ ...old, [friend.uid]: latest ? { id: latest.id, ...latest.data() } : null }));
      }, (e) => console.warn('Conversation preview listener:', e)));
      unsubs.push(onSnapshot(doc(db, 'conversations', conversationId), (snap) => {
        const readAt = snap.exists() ? snap.data().readAt?.[uid] || null : null;
        setReadAtByFriend((old) => ({ ...old, [friend.uid]: readAt }));
      }, (e) => console.warn('Conversation read-state listener:', e)));
    });
    return () => unsubs.forEach((unsubscribe) => unsubscribe());
  }, [friendIdsKey, uid]);

  useEffect(() => {
    const a = onSnapshot(query(collection(db, 'calls'), where('callerUid', '==', uid)), (snap) => setSentCalls(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => console.warn('Outgoing calls history:', e));
    const b = onSnapshot(query(collection(db, 'calls'), where('calleeUid', '==', uid)), (snap) => setReceivedCalls(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => console.warn('Incoming calls history:', e));
    return () => { a(); b(); };
  }, [uid]);

  const callHistory = useMemo(() => {
    const unique = new Map();
    [...sentCalls, ...receivedCalls].forEach((call) => unique.set(call.id, call));
    return [...unique.values()].filter((call) => call.status !== 'ringing')
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  }, [sentCalls, receivedCalls]);

  const findFriend = async (e) => {
    e.preventDefault();
    const handle = cleanUsername(search);
    if (!/^[a-z0-9_]{3,16}$/.test(handle)) { setSearchResult({ error: 'أدخل اسم مستخدم صحيحًا.' }); return; }
    setSearching(true); setSearchResult(null);
    try {
      const us = await getDoc(doc(db, 'usernames', handle));
      if (!us.exists()) { setSearchResult({ error: 'لم يتم العثور على اسم المستخدم.' }); return; }
      const targetUid = us.data().uid;
      if (targetUid === uid) { setSearchResult({ error: 'هذا اسم المستخدم الخاص بك.' }); return; }
      const ps = await getDoc(doc(db, 'profiles', targetUid));
      if (!ps.exists()) { setSearchResult({ error: 'هذا الحساب غير متاح حاليًا.' }); return; }
      setSearchResult({ user: { uid: targetUid, ...ps.data() }, connected: acceptedIds.includes(targetUid), outgoing: friendRequests.find((r) => r.toUid === targetUid), incoming: inbox.find((r) => r.fromUid === targetUid) });
    } catch (x) { setSearchResult({ error: 'تعذّر البحث: ' + (x.code || x.message) }); }
    finally { setSearching(false); }
  };

  const sendRequest = async () => {
    const target = searchResult?.user;
    if (!target || sendingRequest) return;
    setSendingRequest(true);
    try {
      const q1 = query(collection(db, 'friendRequests'), where('fromUid', '==', uid), where('toUid', '==', target.uid), limit(1));
      const q2 = query(collection(db, 'friendRequests'), where('fromUid', '==', target.uid), where('toUid', '==', uid), limit(1));
      const [a, b] = await Promise.all([getDocs(q1), getDocs(q2)]);
      if (!a.empty || !b.empty) { notify('يوجد طلب صداقة سابق بالفعل.'); return; }
      await addDoc(collection(db, 'friendRequests'), { fromUid: uid, toUid: target.uid, fromUsername: profile.username, toUsername: target.username, status: 'pending', createdAt: serverTimestamp() });
      setSearchResult((p) => ({ ...p, outgoing: { status: 'pending' } }));
      notify('تم إرسال طلب الصداقة.');
    } catch (x) { notify('تعذّر إرسال الطلب: ' + (x.code || x.message)); }
    finally { setSendingRequest(false); }
  };

  const acceptRequest = async (r) => {
    try {
      await updateDoc(doc(db, 'friendRequests', r.id), { status: 'accepted', acceptedAt: serverTimestamp() });
      const common = { requestId: r.id, createdAt: serverTimestamp() };
      await setDoc(doc(db, 'friendships', r.fromUid, 'friends', r.toUid), { ...common, ownerUid: r.fromUid, friendUid: r.toUid });
      await setDoc(doc(db, 'friendships', r.toUid, 'friends', r.fromUid), { ...common, ownerUid: r.toUid, friendUid: r.fromUid });
      notify('أصبحتما صديقين، ويمكنكما الآن المراسلة والاتصال.');
    } catch (x) { notify('تعذّر قبول الطلب: ' + (x.code || x.message)); }
  };
  const rejectRequest = async (r) => {
    try { await deleteDoc(doc(db, 'friendRequests', r.id)); notify('تم حذف الطلب.'); }
    catch (x) { notify('تعذّر حذف الطلب: ' + (x.code || x.message)); }
  };
  const removeFriend = async (friendUid) => {
    try {
      const ref = doc(db, 'friendships', uid, 'friends', friendUid);
      if ((await getDoc(ref)).exists()) await deleteDoc(ref);
      const req = [...friendRequests, ...inbox].find((r) => r.status === 'accepted' && ((r.fromUid === uid && r.toUid === friendUid) || (r.fromUid === friendUid && r.toUid === uid)));
      if (req) await deleteDoc(doc(db, 'friendRequests', req.id));
      notify('تم حذف الصديق من قائمتك.');
    } catch (x) { notify('تعذّر حذف الصديق: ' + (x.code || x.message)); }
  };

  const create = async () => {
    setBusy(true); setError('');
    try { await onCreate(); } catch (x) { setError(x.message); }
    finally { setBusy(false); }
  };
  const join = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await onJoin(joinCode); } catch (x) { setError(x.message); }
    finally { setBusy(false); }
  };
  const pendingInbox = inbox.filter((x) => x.status === 'pending');
  const pendingOut = friendRequests.filter((x) => x.status === 'pending');
  const startCall = (friend, type) => window.dispatchEvent(new CustomEvent('lamma-start-call', { detail: { friend, type } }));
  const filteredFriends = [...friends].filter((friend) => {
    const needle = chatSearch.trim().toLocaleLowerCase('ar');
    return !needle || (friend.displayName || '').toLocaleLowerCase('ar').includes(needle) || (friend.username || '').toLowerCase().includes(needle);
  }).sort((a, b) => (lastMessages[b.uid]?.createdAt?.toMillis?.() || 0) - (lastMessages[a.uid]?.createdAt?.toMillis?.() || 0));
  const sectionTitles = { messages: 'الدردشات', updates: 'الحالات', communities: 'المجتمعات', calls: 'المكالمات', friends: 'الأصدقاء', settings: 'الإعدادات' };
  const messagePreview = (friend) => {
    const message = lastMessages[friend.uid];
    if (!message) return 'ابدأ محادثة جديدة';
    if (message.type === 'audio') return '🎤 رسالة صوتية';
    return message.text || 'رسالة';
  };
  const displayCallDate = (call) => call.createdAt?.toDate
    ? call.createdAt.toDate().toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : 'مكالمة سابقة';
  const personForCall = (call) => {
    const otherUid = call.callerUid === uid ? call.calleeUid : call.callerUid;
    return friends.find((friend) => friend.uid === otherUid) || {
      uid: otherUid,
      displayName: call.callerUid === uid ? call.calleeName : call.callerName,
      username: '',
    };
  };

  const headerTitle = sectionTitles[section] || 'لَمّة';
  return <main className="home-layout wa-home-layout" dir="rtl">
    <header className="wa-page-header">
      <div className="wa-header-line">
        {section === 'messages'
          ? <div className="wa-brand-title">لَمّة</div>
          : <div className="wa-section-title">{headerTitle}</div>}
        <div className="wa-header-actions">
          {section === 'messages' && <button type="button" aria-label="الحالات" onClick={() => setSection('updates')}><span>▧</span></button>}
          {(section === 'updates' || section === 'communities' || section === 'calls') && <button type="button" aria-label="بحث عن الأصدقاء" onClick={() => setSection('friends')}><span>⌕</span></button>}
          <button type="button" aria-label="القائمة" onClick={() => setShowMenu((value) => !value)}>⋮</button>
        </div>
      </div>
      {section === 'messages' && <label className="wa-search-box"><span>⌕</span><input value={chatSearch} onChange={(e) => setChatSearch(e.target.value)} placeholder="البحث عن محادثة أو جهة اتصال" /></label>}
      {section === 'friends' && <button className="wa-back-link" type="button" onClick={() => setSection('messages')}>‹ العودة إلى المحادثات</button>}
      {section === 'settings' && <button className="wa-back-link" type="button" onClick={() => setSection('messages')}>‹ العودة إلى المحادثات</button>}
      {showMenu && <div className="wa-menu">
        <button type="button" onClick={() => { setSection('friends'); setShowMenu(false); }}>إضافة صديق</button>
        <button type="button" onClick={() => { setSection('settings'); setShowMenu(false); }}>الإعدادات</button>
        <button type="button" onClick={() => { onThemeChange?.(theme === 'light' ? 'dark' : 'light'); setShowMenu(false); }}>تغيير المظهر</button>
      </div>}
    </header>

    {section === 'messages' && <section className="wa-messages-screen">
      <div className="wa-chat-filters">
        <button className="active" type="button">الكل</button>
        <button type="button" onClick={() => setSection('friends')}>الأصدقاء</button>
        <button type="button" onClick={() => setSection('communities')}>المجموعات</button>
      </div>
      <div className="wa-chat-list">
        {filteredFriends.length === 0
          ? <div className="wa-empty-state"><span>▤</span><b>{chatSearch ? 'لا توجد نتائج' : 'لا توجد محادثات بعد'}</b><p>{chatSearch ? 'جرّب البحث باسم آخر.' : 'أضف أصدقاءك لبدء المحادثة.'}</p><button type="button" onClick={() => setSection('friends')}>＋ إضافة صديق</button></div>
          : filteredFriends.map((friend) => {
            const latest = lastMessages[friend.uid];
            const stamp = latest?.createdAt?.toDate ? latest.createdAt.toDate().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '';
            return <button type="button" className="wa-chat-row" key={friend.uid} onClick={() => { setActiveChat(friend); const conversationId = [uid, friend.uid].sort().join('__'); setReadAtByFriend((state) => ({ ...state, [friend.uid]: Timestamp.now() })); updateDoc(doc(db, 'conversations', conversationId), { [`readAt.${uid}`]: serverTimestamp() }).catch((error) => console.warn('Could not mark chat as read from list:', error)); }}>
              <Avatar name={friend.displayName} online={friend.onlineUntil?.toMillis?.() > Date.now()} photoUrl={friend.profilePhotoUrl} />
              <span className="wa-chat-copy"><b>{friend.displayName}</b><small>{messagePreview(friend)}</small></span>
              <span className="wa-chat-meta"><time>{stamp}</time>{latest && latest.fromUid !== uid && (latest.createdAt?.toMillis?.() || 0) > (readAtByFriend[friend.uid]?.toMillis?.() || 0) && <i className="wa-online-dot" aria-label="رسالة غير مقروءة" title="رسالة غير مقروءة" />}</span>
            </button>;
          })}
      </div>
      <button type="button" className="wa-compose-button" aria-label="بدء محادثة جديدة" onClick={() => setSection('friends')}>＋</button>
    </section>}

    {section === 'updates' && <section className="wa-updates-screen">
      <StoryBar uid={uid} profile={profile} friends={friends} notify={notify} />
    </section>}

    {section === 'communities' && <section className="wa-communities-screen">
      <div className="wa-communities-intro"><div className="wa-community-symbol">♧</div><h2>مجتمعات الأصدقاء</h2><p>اجمع أصدقاءك في غرف مشتركة، وابدأوا الألعاب والتحديات معًا.</p></div>
      <div className="wa-community-action-card">
        <span className="wa-community-action-icon">＋</span><div><b>إنشاء غرفة جماعية</b><small>أنشئ غرفة وشارك رمز الدعوة مع أصدقائك.</small></div>
        <button type="button" onClick={create} disabled={busy}>{busy ? 'جارٍ الإنشاء...' : 'إنشاء'}</button>
      </div>
      <form className="wa-join-community" onSubmit={join}>
        <label>الانضمام إلى غرفة</label>
        <div><input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="أدخل رمز الغرفة" maxLength={6} dir="ltr" /><button type="submit" disabled={busy || joinCode.trim().length !== 6}>انضمام</button></div>
        {error && <p className="error-text">{error}</p>}
      </form>
      <div className="wa-community-note"><b>ماذا يمكنك أن تفعل؟</b><p>يمكنك اللعب مع أصدقائك، والرسم والتخمين، واكتشاف الجاسوس، والتواصل داخل الغرفة.</p></div>
    </section>}

    {section === 'calls' && <section className="wa-calls-screen">
      <div className="wa-call-shortcuts">
        <button type="button" onClick={() => setSection('friends')}><span>☎</span><small>اتصال</small></button>
        <button type="button" onClick={() => setSection('friends')}><span>▦</span><small>جهات الاتصال</small></button>
        <button type="button" onClick={() => setSection('friends')}><span>⌕</span><small>بحث</small></button>
        <button type="button" onClick={() => setSection('friends')}><span>＋</span><small>إضافة</small></button>
      </div>
      <h2 className="wa-list-heading">الأخيرة</h2>
      {callHistory.length === 0
        ? <div className="wa-empty-state"><span>☎</span><b>لا توجد مكالمات بعد</b><p>ستظهر هنا المكالمات التي تجريها مع أصدقائك.</p><button type="button" onClick={() => setSection('friends')}>بدء مكالمة</button></div>
        : <div className="wa-call-list">{callHistory.map((call) => {
          const person = personForCall(call);
          const outgoing = call.callerUid === uid;
          const missed = !outgoing && call.status === 'rejected';
          const friend = friends.find((entry) => entry.uid === person.uid);
          return <div className="wa-call-row" key={call.id}>
            <Avatar name={person.displayName} photoUrl={person.profilePhotoUrl || friend?.profilePhotoUrl} />
            <div className="wa-call-copy"><b className={missed ? 'missed' : ''}>{person.displayName || 'مستخدم لَمّة'}</b><small><span className={outgoing ? 'outgoing' : 'incoming'}>{outgoing ? '↗' : '↙'}</span>{displayCallDate(call)} · {call.type === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية'}</small></div>
            <button type="button" aria-label="إعادة الاتصال" onClick={() => { if (friend) startCall(friend, call.type || 'audio'); else setSection('friends'); }}>☎</button>
          </div>;
        })}</div>}
      <button type="button" className="wa-compose-button" aria-label="بدء مكالمة جديدة" onClick={() => setSection('friends')}>☎</button>
    </section>}

    {section === 'friends' && <section className="wa-friends-screen">
      <div className="panel-heading"><div><p className="eyebrow">إدارة جهات الاتصال</p><h2>الأصدقاء <span className="count-pill">{friends.length}</span></h2></div></div>
      <form className="search-form" onSubmit={findFriend}><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث باسم المستخدم" dir="ltr" /><button className="icon-btn" disabled={searching} aria-label="بحث">⌕</button></form>
      {searchResult?.error && <p className="inline-message">{searchResult.error}</p>}
      {searchResult?.user && <div className="search-result"><Avatar name={searchResult.user.displayName} photoUrl={searchResult.user.profilePhotoUrl} /><div className="friend-details"><b>{searchResult.user.displayName}</b><span dir="ltr">@{searchResult.user.username}</span></div>{searchResult.connected ? <span className="status-chip">صديق</span> : searchResult.incoming?.status === 'pending' ? <span className="status-chip">أرسل إليك طلبًا</span> : searchResult.outgoing?.status === 'pending' ? <span className="status-chip">تم الإرسال</span> : <button className="tiny-primary" onClick={sendRequest} disabled={sendingRequest}>＋ إضافة</button>}</div>}
      <div className="subheading"><span>طلبات الصداقة</span>{pendingInbox.length > 0 && <b>{pendingInbox.length}</b>}</div>
      {pendingInbox.length === 0 ? <p className="empty-small">لا توجد طلبات جديدة.</p> : pendingInbox.map((request) => <div className="request-row" key={request.id}><div className="avatar mini">{request.fromUsername?.slice(0, 1)?.toUpperCase() || '؟'}</div><div className="friend-details"><b>@{request.fromUsername}</b><span>طلب إضافتك</span></div><button className="tiny-primary" onClick={() => acceptRequest(request)}>قبول</button><button className="tiny-ghost" onClick={() => rejectRequest(request)}>×</button></div>)}
      <div className="subheading"><span>قائمة أصدقائك</span><span className="live-legend"><i /> متصل الآن</span></div>
      {friends.length === 0 ? <div className="empty-state"><span>👋</span><p>أضف أصدقاءك باستخدام اسم المستخدم لتتمكنوا من التواصل واللعب معًا.</p></div> : friends.map((friend) => {
        const online = friend.onlineUntil?.toMillis?.() > Date.now();
        return <div className="friend-row" key={friend.uid}><Avatar name={friend.displayName} online={online} photoUrl={friend.profilePhotoUrl} /><div className="friend-details"><b>{friend.displayName}</b><span dir="ltr">@{friend.username}</span></div><span className={`friend-status ${online ? 'is-online' : ''}`}>{online ? 'متصل' : 'غير متصل'}</span><button className="tiny-primary" onClick={() => setActiveChat(friend)}>مراسلة</button><button className="tiny-ghost" title="إزالة الصديق" onClick={() => removeFriend(friend.uid)}>⋯</button></div>;
      })}
      {pendingOut.length > 0 && <p className="pending-note">لديك {pendingOut.length} طلبات صداقة قيد الانتظار.</p>}
    </section>}

    {section === 'settings' && <SettingsView profile={profile} uid={uid} notify={notify} onProfileUpdate={onProfileUpdate} theme={theme} onThemeChange={onThemeChange} />}
    <HomeDock active={section} onChange={(next) => { setSection(next); setShowMenu(false); }} />
    {activeChat && <PrivateChat uid={uid} profile={profile} friend={activeChat} notify={notify} onClose={() => setActiveChat(null)} />}
  </main>;
}

function HomeDock({ active, onChange }) {
  const items = [
    { id: 'messages', icon: '▤', label: 'الدردشات' },
    { id: 'updates', icon: '◉', label: 'الحالات' },
    { id: 'communities', icon: '♧', label: 'المجتمعات' },
    { id: 'calls', icon: '☎', label: 'المكالمات' },
  ];
  return <nav className="home-dock wa-home-dock" aria-label="التنقل الرئيسي في لَمّة">
    {items.map((item) => <button key={item.id} type="button" className={`dock-item ${active === item.id ? 'active' : ''}`} onClick={() => onChange(item.id)} aria-current={active === item.id ? 'page' : undefined} aria-label={item.label}>
      <span className="dock-icon" aria-hidden="true">{item.icon}</span><span className="dock-label">{item.label}</span>
    </button>)}
  </nav>;
}

function SettingsView({ profile, uid, notify, onProfileUpdate, theme, onThemeChange }) {
  const [bio, setBio] = useState(profile.bio || '');
  const [editingBio, setEditingBio] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const photoInput = useRef(null);
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '';
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '';

  const saveBio = async () => {
    try {
      const nextBio = bio.trim().slice(0, 80);
      await updateDoc(doc(db, 'profiles', uid), { bio: nextBio });
      onProfileUpdate?.({ bio: nextBio });
      setEditingBio(false);
      notify('تم حفظ النبذة.');
    } catch (e) { notify('تعذّر حفظ النبذة: ' + (e.code || e.message)); }
  };

  const uploadPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || uploadingPhoto) return;
    if (!file.type.startsWith('image/')) { setPhotoError('اختر صورة بصيغة JPG أو PNG أو WebP.'); return; }
    if (file.size > 5 * 1024 * 1024) { setPhotoError('حجم الصورة يجب ألا يتجاوز 5 ميجابايت.'); return; }
    if (!cloudName || !uploadPreset) { setPhotoError('خدمة رفع الصور غير مهيأة حاليًا.'); return; }
    setUploadingPhoto(true);
    setPhotoError('');
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('upload_preset', uploadPreset);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, { method: 'POST', body });
      const result = await response.json();
      if (!response.ok || !result?.secure_url) throw new Error(result?.error?.message || 'تعذّر رفع الصورة.');
      const profilePhotoUrl = result.secure_url;
      await updateDoc(doc(db, 'profiles', uid), { profilePhotoUrl });
      onProfileUpdate?.({ profilePhotoUrl });
      notify('تم تحديث صورة الملف الشخصي.');
    } catch (e) {
      setPhotoError(e.message || 'تعذّر تحديث الصورة.');
      notify('فشل تحديث صورة الملف الشخصي.');
    } finally { setUploadingPhoto(false); }
  };

  useEffect(() => {
    document.documentElement.classList.add('lamma-settings-active');
    return () => document.documentElement.classList.remove('lamma-settings-active');
  }, []);

  const removePhoto = async () => {
    try {
      await updateDoc(doc(db, 'profiles', uid), { profilePhotoUrl: '' });
      onProfileUpdate?.({ profilePhotoUrl: '' });
      notify('تمت إزالة الصورة.');
    } catch (e) { notify('تعذّرت إزالة الصورة: ' + (e.code || e.message)); }
  };

  return <section className="settings-page" dir="rtl">
    <div className="settings-profile-card">
      <button type="button" className="settings-avatar-button" onClick={() => photoInput.current?.click()} disabled={uploadingPhoto} aria-label="تغيير صورة الملف الشخصي">
        {profile.profilePhotoUrl
          ? <img className="settings-avatar-image" src={profile.profilePhotoUrl} alt="صورة الملف الشخصي" />
          : <span className="settings-avatar">{(profile.displayName || 'ل').trim().slice(0, 1)}</span>}
        <span className="settings-avatar-edit">✎</span>
      </button>
      <div className="settings-profile-copy">
        <span className="settings-kicker">الاسم الظاهر</span>
        <h2>{profile.displayName}</h2>
        <span className="settings-username-label">اسم المستخدم</span>
        <p dir="ltr">@{profile.username}</p>
      </div>
      <input ref={photoInput} className="settings-photo-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={uploadPhoto} />
      <div className="settings-photo-actions">
        <button type="button" className="settings-action" onClick={() => photoInput.current?.click()} disabled={uploadingPhoto}>
          {uploadingPhoto ? 'جارٍ رفع الصورة...' : 'تغيير الصورة'}
        </button>
        {profile.profilePhotoUrl && <button type="button" className="settings-action muted-action" onClick={removePhoto}>إزالة الصورة</button>}
      </div>
    </div>
    <div className="settings-bio-block">
      <div className="settings-bio-copy">
        <span>نبذة شخصية</span>
        {editingBio
          ? <input className="settings-bio-input" value={bio} maxLength={80} onChange={e => setBio(e.target.value)} placeholder="اكتب نبذة قصيرة عن نفسك" />
          : <p>{bio || 'أضف نبذة قصيرة عن نفسك'}</p>}
      </div>
      <button className="settings-bio-edit" type="button" onClick={editingBio ? saveBio : () => setEditingBio(true)}>
        {editingBio ? 'حفظ' : 'تعديل'} <span>✎</span>
      </button>
    </div>
    {photoError && <p className="settings-photo-error" role="alert">{photoError}</p>}

    <h2 className="settings-section-title">الإعدادات</h2>

    <details className="settings-group settings-accordion">
      <summary className="settings-group-head"><span className="settings-head-title"><span className="settings-head-icon">◎</span>الحساب والملف الشخصي</span><i>ACCOUNT</i></summary>
      <div className="settings-group-content">
        <div className="settings-row"><span className="settings-row-copy"><b>الاسم الظاهر</b><small>{profile.displayName}</small></span></div>
        <div className="settings-row"><span className="settings-row-copy"><b>اسم المستخدم</b><small dir="ltr">@{profile.username}</small></span></div>
      </div>
    </details>

    <details className="settings-group settings-accordion" open>
      <summary className="settings-group-head"><span className="settings-head-title"><span className="settings-head-icon">◐</span>المظهر</span><i>APPEARANCE</i></summary>
      <div className="settings-group-content">
        <div className="settings-theme-copy"><b>الوضع الداكن والفاتح</b><small>اختر شكل لَمّة واحفظ تفضيلك على هذا الجهاز.</small></div>
        <div className="theme-choice" role="group" aria-label="اختيار المظهر">
          <button type="button" className={theme === 'light' ? 'selected' : ''} aria-pressed={theme === 'light'} onClick={() => onThemeChange?.('light')}>فاتح　☼</button>
          <button type="button" className={theme === 'dark' ? 'selected' : ''} aria-pressed={theme === 'dark'} onClick={() => onThemeChange?.('dark')}>داكن　☾</button>
        </div>
      </div>
    </details>

    <details className="settings-group settings-accordion">
      <summary className="settings-group-head"><span className="settings-head-title"><span className="settings-head-icon">♙</span>الخصوصية والأمان</span><i>PRIVACY</i></summary>
      <div className="settings-group-content">
        <div className="settings-row"><span className="settings-row-copy"><b>حماية معلوماتك</b><small>لا تشارك بياناتك الشخصية داخل الدردشة.</small></span><span className="settings-row-alert">!</span></div>
      </div>
    </details>

    <details className="settings-group settings-accordion">
      <summary className="settings-group-head"><span className="settings-head-title"><span className="settings-head-icon">♧</span>الإشعارات</span><i>NOTIFICATIONS</i></summary>
      <div className="settings-group-content">
        <div className="settings-row"><span className="settings-row-copy"><b>إشعارات الرسائل والمكالمات</b><small>يمكنك تفعيل الإشعارات من زر أعلى الصفحة.</small></span><span className="settings-row-alert">⌁</span></div>
      </div>
    </details>

    <div className="settings-about"><span className="settings-about-mark">ل</span><div><b>لَمّة</b><small>مساحة للتواصل مع الأصدقاء</small></div><span className="settings-about-version">LAMMA</span></div>
  </section>;
}
/* مشغل المقاطع المكالمة صوتيةة بتصميم قريب من واتساب */
function VoiceMessagePlayer({ message }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(Number(message.audioDuration) || 0);
  const format = (value) => {
    const n = Math.max(0, Math.floor(Number(value) || 0));
    return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  };
  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try { await audio.play(); setPlaying(true); } catch { setPlaying(false); }
    } else { audio.pause(); setPlaying(false); }
  };
  const seek = (event) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    const next = Number(event.target.value);
    audio.currentTime = next;
    setCurrent(next);
  };
  const progress = duration > 0 ? Math.min(100, current / duration * 100) : 0;
  return <div className="private-audio-message">
    <audio ref={audioRef} src={message.audioUrl} preload="metadata"
      onLoadedMetadata={(event) => { if (Number.isFinite(event.currentTarget.duration)) setDuration(event.currentTarget.duration); }}
      onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
      onEnded={() => { setPlaying(false); setCurrent(0); if (audioRef.current) audioRef.current.currentTime = 0; }}
      onPause={() => setPlaying(false)} onPlay={() => setPlaying(true)} />
    <button type="button" className="private-audio-play" onClick={toggle} aria-label={playing ? 'إيقاف المقطع المكالمة صوتية مؤقتًا' : 'تشغيل المقطع المكالمة صوتية'}>
      {playing ? 'Ⅱ' : '▶'}
    </button>
    <div className="private-audio-track">
      <div className="private-audio-wave" aria-hidden="true">{Array.from({length:36},(_,i)=><i key={i} style={{height:(8+((i*19+13)%27))+'px',opacity:(i/36*100)<=progress?1:.55}} />)}</div>
      <input className="private-audio-seek" type="range" min="0" max={duration || 1} step="0.1" value={Math.min(current,duration || 1)} onChange={seek} aria-label="موضع المقطع المكالمة صوتية" />
      <div className="private-audio-meta"><span>{format(playing ? current : duration)}</span><span>🎙 مقطع مكالمة صوتية</span></div>
    </div>
  </div>;
}

/* نافذة المراسلة الخاصة مع أزرار الاتصال */
function PrivateChat({ uid, profile, friend, notify, onClose }) {
  const [messages, setMessages] = useState([]), [messageText, setMessageText] = useState(''), [sending, setSending] = useState(false), [friendReadAt, setFriendReadAt] = useState(null);
  const [recording, setRecording] = useState(false), [audioSending, setAudioSending] = useState(false);
  const recorderRef = useRef(null), audioChunksRef = useRef([]), recordingStartedRef = useRef(0);
  const notifyRef = useRef(notify);
  useEffect(() => { notifyRef.current = notify; }, [notify]);
  const conversationId = [uid, friend.uid].sort().join('__');
  useEffect(() => {
    const conversationRef = doc(db, 'conversations', conversationId);
    const stopConversation = onSnapshot(conversationRef, (snap) => {
      setFriendReadAt(snap.exists() ? snap.data().readAt?.[friend.uid] || null : null);
    }, (error) => console.warn('Could not load read receipts:', error));
    let active = true;
    const q = query(collection(db, 'conversations', conversationId, 'messages'), orderBy('createdAt', 'desc'), limit(100));
    const stopMessages = onSnapshot(q, (s) => {
      const loadedMessages = s.docs.map((d) => ({ id: d.id, ...d.data() })).reverse();
      const hydratedMessages = loadedMessages.map((message) => {
        const reply = parseStoryReplyText(message.text);
        return reply ? { ...message, text: reply.text, type: 'story_reply', storyReplyId: reply.storyId } : message;
      });
      setMessages(hydratedMessages);
      const storyIds = [...new Set(hydratedMessages.map((message) => message.storyReplyId).filter(Boolean))];
      if (storyIds.length) {
        Promise.all(storyIds.map(async (storyId) => {
          try {
            const storySnap = await getDoc(doc(db, 'stories', storyId));
            return [storyId, storySnap.exists() ? { id: storySnap.id, ...storySnap.data() } : null];
          } catch (error) {
            console.warn('Could not load quoted story:', error);
            return [storyId, null];
          }
        })).then((entries) => {
          if (!active) return;
          const storyMap = new Map(entries);
          setMessages((current) => current.map((message) => {
            if (!message.storyReplyId) return message;
            const story = storyMap.get(message.storyReplyId);
            if (!story) return message;
            return {
              ...message,
              storyReply: {
                storyId: story.id,
                ownerName: story.displayName || friend.displayName,
                mediaType: story.mediaType,
                mediaUrl: story.mediaUrl,
              },
            };
          }));
        });
      }
      if (loadedMessages.length > 0) {
        updateDoc(conversationRef, { [`readAt.${uid}`]: serverTimestamp() })
          .catch((error) => console.warn('Could not mark conversation as read:', error));
      }
    }, (e) => notifyRef.current('تعذّر تحميل المراسلة. تحقق من قواعد Firestore.'));
    return () => { active = false; stopConversation(); stopMessages(); };
  }, [conversationId, uid, friend.uid]);
  const send = async (e) => {
    e.preventDefault(); const text = messageText.trim(); if (!text || text.length > 1000 || sending) return; setSending(true);
    try {
      await setDoc(doc(db, 'conversations', conversationId), { participants: [uid, friend.uid].sort(), updatedAt: serverTimestamp(), lastMessage: text, lastSenderUid: uid }, { merge: true });
      await addDoc(collection(db, 'conversations', conversationId, 'messages'), { fromUid: uid, toUid: friend.uid, text, createdAt: serverTimestamp() });
      sendLammaPush(friend.uid, 'رسالة من ' + profile.displayName, text, 'message').then((result) => { if (!result.sent) notifyRef.current('لم يُرسل الإشعار: ' + result.reason); });
      setMessageText('');
    } catch (e2) { notify('تعذّر إرسال الرسالة: ' + (e2.code || e2.message)); } finally { setSending(false); }
  };
  const startVoiceRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      notify('تسجيل الصوت غير مدعوم في هذا المتصفح. حدّث المتصفح أو جرّب Chrome.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recordingStartedRef.current = Date.now();
      recorder.ondataavailable = (event) => { if (event.data?.size) audioChunksRef.current.push(event.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const duration = Math.min(120, Math.max(1, Math.round((Date.now() - recordingStartedRef.current) / 1000)));
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        audioChunksRef.current = [];
        if (!blob.size) { setRecording(false); return; }
        if (blob.size > 10 * 1024 * 1024) {
          notify('المقطع أكبر من 10 ميجابايت. سجّل مقطعًا أقصر.');
          setRecording(false);
          return;
        }
        const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '';
        const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '';
        if (!cloudName || !uploadPreset) {
          notify('رفع المقاطع المكالمة صوتيةة غير مهيأ. تحقق من إعدادات Cloudinary.');
          setRecording(false);
          return;
        }
        setAudioSending(true);
        try {
          const extension = blob.type.includes('mp4') ? 'm4a' : 'webm';
          const body = new FormData();
          body.append('file', blob, 'lamma-voice-' + Date.now() + '.' + extension);
          body.append('upload_preset', uploadPreset);
          const response = await fetch('https://api.cloudinary.com/v1_1/' + encodeURIComponent(cloudName) + '/video/upload', { method: 'POST', body });
          const result = await response.json().catch(() => ({}));
          if (!response.ok || !result.secure_url) throw new Error(result?.error?.message || 'فشل رفع المقطع المكالمة صوتية.');
          await setDoc(doc(db, 'conversations', conversationId), {
            participants: [uid, friend.uid].sort(), updatedAt: serverTimestamp(),
            lastMessage: '🎤 مقطع مكالمة صوتية', lastSenderUid: uid,
          }, { merge: true });
          await addDoc(collection(db, 'conversations', conversationId, 'messages'), {
            fromUid: uid, toUid: friend.uid, type: 'audio', audioUrl: result.secure_url,
            audioDuration: duration, text: '', createdAt: serverTimestamp(),
          });
          sendLammaPush(friend.uid, 'رسالة مكالمة صوتيةة من ' + profile.displayName, '🎤 مقطع مكالمة صوتية', 'message').then((result) => { if (!result.sent) notify('لم يُرسل الإشعار: ' + result.reason); });
        } catch (error) {
          notify('تعذّر إرسال المقطع المكالمة صوتية: ' + (error.message || 'حاول مرة أخرى.'));
        } finally {
          setAudioSending(false);
          setRecording(false);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      window.setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 120000);
    } catch (error) {
      notify(error.name === 'NotAllowedError' ? 'اسمح للموقع باستخدام الميكروفون لإرسال مقطع مكالمة صوتية.' : 'تعذّر تشغيل الميكروفون: ' + (error.message || ''));
    }
  };
  const stopVoiceRecording = () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  };
  useEffect(() => () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  }, []);
  const startCall = (type) => window.dispatchEvent(new CustomEvent('lamma-start-call', { detail: { friend, type } }));
  return <div className="private-chat-overlay" role="dialog" aria-modal="true" aria-label={`مراسلة مع ${friend.displayName}`}>
    <section className="private-chat-screen" dir="rtl">
      <header className="private-chat-header">
        <button type="button" className="private-chat-back" onClick={onClose} aria-label="العودة إلى الرسائل">‹</button>
        <Avatar name={friend.displayName} online={friend.onlineUntil?.toMillis?.() > Date.now()} photoUrl={friend.profilePhotoUrl} />
        <div className="private-chat-person"><b>{friend.displayName}</b><small>{friend.onlineUntil?.toMillis?.() > Date.now() ? 'متصل الآن' : `@${friend.username}`}</small></div>
        <div className="private-chat-actions">
          <button type="button" onClick={() => startCall('audio')} aria-label="اتصال مكالمة صوتية">☎</button>
          <button type="button" onClick={() => startCall('video')} aria-label="اتصال فيديو">▣</button>
        </div>
      </header>
      <div className="private-chat-messages">
        {messages.length === 0 ? <div className="private-chat-empty"><span>💬</span><p>ابدأ مراسلة خاصة مع {friend.displayName}.</p></div> : messages.map((m) => {
          const mine = m.fromUid === uid;
          const emojiOnly = typeof m.text === 'string' && /^[\p{Extended_Pictographic}\uFE0F\u200D\s]+$/u.test(m.text.trim());
          return <div key={m.id} className={`private-chat-bubble ${mine ? 'mine' : 'theirs'} ${m.type === 'story_reply' ? 'has-story-reply' : ''}`}>
            {m.type === 'audio' && m.audioUrl
              ? <VoiceMessagePlayer message={m} />
              : m.type === 'story_reply' && m.storyReply
                ? <>
                    <div className="story-reply-quote" dir="rtl">
                      <span className="story-reply-quote-accent" />
                      <div className="story-reply-quote-content">
                        <b>{m.storyReply.ownerName || friend.displayName} • الحالة</b>
                        <div className="story-reply-quote-media">
                          {m.storyReply.mediaType === 'image'
                            ? <img src={m.storyReply.mediaUrl} alt="الحالة التي تم الرد عليها" loading="lazy" />
                            : <span className="story-reply-video-mark">▶ <small>حالة فيديو</small></span>}
                        </div>
                      </div>
                    </div>
                    <div className={`story-reply-message ${emojiOnly ? 'emoji-only' : ''}`}>
                      {emojiOnly ? <span>{m.text}</span> : <p>{m.text}</p>}
                    </div>
                  </>
                : <p>{m.text}</p>}
            <time>{timeLabel(m.createdAt)}{mine && <span className={friendReadAt?.toMillis?.() != null && m.createdAt?.toMillis?.() != null && friendReadAt.toMillis() >= m.createdAt.toMillis() ? 'wa-message-checks is-read' : 'wa-message-checks'} aria-label={friendReadAt?.toMillis?.() != null && m.createdAt?.toMillis?.() != null && friendReadAt.toMillis() >= m.createdAt.toMillis() ? 'قرأ الصديق الرسالة' : 'تم إرسال الرسالة ولم تُقرأ بعد'}>✓✓</span>}</time>
          </div>;
        })}
      </div>
      <form className="private-chat-composer" onSubmit={send}>
        <button type="button" className={`private-chat-mic ${recording ? 'recording' : ''}`} onClick={recording ? stopVoiceRecording : startVoiceRecording} disabled={audioSending} aria-label={recording ? 'إيقاف التسجيل وإرساله' : 'تسجيل مقطع مكالمة صوتية'}>{recording ? '■' : '🎙'}</button>
        <input value={messageText} onChange={(e) => setMessageText(e.target.value)} placeholder="اكتب رسالة خاصة..." maxLength={1000} />
        <button className="private-chat-send" type="submit" disabled={!messageText.trim() || sending || recording || audioSending}>{sending ? '...' : 'إرسال'}</button>
      </form>
      {(audioSending || recording) && <div className="private-chat-recording-note">{audioSending ? 'جارٍ إرسال المقطع المكالمة صوتية...' : 'التسجيل جارٍ — اضغط ■ لإيقافه وإرساله'}</div>}
    </section>
  </div>;
}

function CallGlyph({ name }) {
  const base = { width: '1em', height: '1em', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  const icons = {
    back: <path d="M15 18 9 12l6-6" />,
    mic: <><rect x="9" y="2.5" width="6" height="12" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M9 21.5h6" /></>,
    micOff: <><path d="M9 9v-3a3 3 0 0 1 5.8-1M15 10v2.5a3 3 0 0 1-5.8 1M5.5 11.5a6.5 6.5 0 0 0 11 4.6M12 18v3.5M9 21.5h6M3 3l18 18" /></>,
    phone: <path d="M6.6 3.5 9.2 3a1.6 1.6 0 0 1 1.8 1.1l1 3a1.6 1.6 0 0 1-.4 1.7l-1.5 1.4a14.2 14.2 0 0 0 3.7 3.7l1.4-1.5a1.6 1.6 0 0 1 1.7-.4l3 1a1.6 1.6 0 0 1 1.1 1.8l-.5 2.6a2 2 0 0 1-2 1.6A16.5 16.5 0 0 1 4.9 5.5a2 2 0 0 1 1.7-2Z" />,
    speaker: <><path d="M3 9v6h4l5 4V5L7 9H3Z" /><path d="M16 9a5 5 0 0 1 0 6M18.5 6a9 9 0 0 1 0 12" /></>,
    speakerOff: <><path d="M3 9v6h4l5 4V5L7 9H3Z" /><path d="m17 9 5 6m0-6-5 6" /></>,
    camera: <><rect x="3" y="6.5" width="13" height="11" rx="2" /><path d="m16 10 5-3v10l-5-3" /></>,
    cameraOff: <><rect x="3" y="6.5" width="13" height="11" rx="2" /><path d="m16 10 5-3v10l-5-3M3 3l18 18" /></>,
    flip: <><path d="M7 7h10l-3-3M17 17H7l3 3" /><path d="M17 7 20 4M7 17l-3 3" /><path d="M4 10V7h3M20 14v3h-3" /></>,
    lockPhone: <><path d="M7 3.5a2 2 0 0 1 2-1h2a2 2 0 0 1 2 2v3" /><path d="M6 5v2.5c0 6 4.5 10.5 10.5 10.5H18" /><rect x="15" y="3" width="7" height="7" rx="1.5" /><path d="M17 3V2a1.5 1.5 0 0 1 3 0v1" /></>,
  };
  const rotatePhone = name === 'phone' ? { transform: 'rotate(135deg)' } : undefined;
  return <svg {...base} style={rotatePhone}>{icons[name] || icons.phone}</svg>;
}

/* مدير المكالمات: WebRTC + Firestore signaling */
function CallManager({ uid, profile, notify }) {
  const [incoming, setIncoming] = useState(null), [active, setActive] = useState(null), [muted, setMuted] = useState(false), [cameraOff, setCameraOff] = useState(false), [cameraSwitching, setCameraSwitching] = useState(false), [speakerOn, setSpeakerOn] = useState(true), [remoteReady, setRemoteReady] = useState(false);
  const peerRef = useRef(null), localStreamRef = useRef(null), remoteStreamRef = useRef(null), callUnsubsRef = useRef([]), localVideoRef = useRef(null), remoteVideoRef = useRef(null), audioRef = useRef(null), mountedCallRef = useRef(null), cameraFacingRef = useRef('user');
  const cleanup = () => {
    callUnsubsRef.current.forEach((u) => { try { u(); } catch {} }); callUnsubsRef.current = [];
    if (peerRef.current) { try { peerRef.current.ontrack = null; peerRef.current.onicecandidate = null; peerRef.current.close(); } catch {} peerRef.current = null; }
    if (localStreamRef.current) { localStreamRef.current.getTracks().forEach((t) => t.stop()); localStreamRef.current = null; }
    remoteStreamRef.current = null; setRemoteReady(false); setActive(null); setIncoming(null); setMuted(false); setCameraOff(false); setSpeakerOn(true);
  };
  useEffect(() => {
    if (!incoming || active) return;
    playLammaSound('ring');
    const timer = window.setInterval(() => playLammaSound('ring'), 1900);
    return () => window.clearInterval(timer);
  }, [incoming?.id, active?.id]);

  useEffect(() => {
    if (active?.direction !== 'outgoing' || active?.status !== 'ringing') return;
    playLammaSound('ring');
    const timer = window.setInterval(() => playLammaSound('ring'), 1900);
    return () => window.clearInterval(timer);
  }, [active?.id, active?.direction, active?.status]);

  useEffect(() => {
    const q = query(collection(db, 'calls'), where('calleeUid', '==', uid));
    const unsub = onSnapshot(q, (snap) => {
      const ringing = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => c.status === 'ringing').sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      if (!active && ringing.length) setIncoming(ringing[0]);
    }, (e) => console.error('Incoming calls listener:', e));
    return () => { unsub(); cleanup(); };
  }, [uid]);

  useEffect(() => {
    const handler = (event) => beginOutgoing(event.detail.friend, event.detail.type);
    window.addEventListener('lamma-start-call', handler);
    return () => window.removeEventListener('lamma-start-call', handler);
  }, [uid, profile]);

  useEffect(() => {
    if (!active?.id) return;
    if (localVideoRef.current && localStreamRef.current) localVideoRef.current.srcObject = localStreamRef.current;
    if (remoteVideoRef.current && remoteStreamRef.current) remoteVideoRef.current.srcObject = remoteStreamRef.current;
    if (audioRef.current && remoteStreamRef.current) audioRef.current.srcObject = remoteStreamRef.current;
  }, [active, remoteReady]);

  const preparePeer = async (callId, side) => {
    const rtcConfig = await getRtcConfig();
    const pc = new RTCPeerConnection(rtcConfig); peerRef.current = pc;
    const remote = new MediaStream(); remoteStreamRef.current = remote;
    pc.ontrack = (event) => { event.streams[0]?.getTracks().forEach((track) => remote.addTrack(track)); setRemoteReady(true); };
    pc.onicecandidate = async (event) => {
      if (!event.candidate) return;
      try { await addDoc(collection(db, 'calls', callId, side === 'caller' ? 'callerCandidates' : 'calleeCandidates'), event.candidate.toJSON()); }
      catch (e) { console.error('ICE candidate write:', e); }
    };
    return pc;
  };
  const listenForCandidates = (callId, collectionName) => {
    const unsub = onSnapshot(collection(db, 'calls', callId, collectionName), (snap) => {
      snap.docChanges().forEach(async (change) => {
        if (change.type !== 'added' || !peerRef.current) return;
        try { await peerRef.current.addIceCandidate(new RTCIceCandidate(change.doc.data())); } catch (e) { console.warn('ICE candidate:', e); }
      });
    }, (e) => console.error('ICE listener:', e));
    callUnsubsRef.current.push(unsub);
  };
  const beginOutgoing = async (friend, type) => {
    if (active || incoming) { notify('لديك مكالمة أخرى قيد الاستخدام.'); return; }
    if (!friend?.uid || friend.uid === uid) return;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('المتصفح لا يدعم المكالمات أو يجب فتح الموقع عبر HTTPS.');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: type === 'video' });
      localStreamRef.current = stream;
      cameraFacingRef.current = stream.getVideoTracks()[0]?.getSettings?.().facingMode || 'user';
      const pc = await preparePeer('pending', 'caller');
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      const offer = await pc.createOffer();
      const callRef = await addDoc(collection(db, 'calls'), {
        callerUid: uid, calleeUid: friend.uid, callerName: profile.displayName, calleeName: friend.displayName,
        type, status: 'ringing', offer: { type: offer.type, sdp: offer.sdp }, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      sendLammaPush(friend.uid, 'مكالمة واردة من ' + profile.displayName, type === 'video' ? 'مكالمة فيديو واردة' : 'مكالمة مكالمة صوتيةة واردة', 'call', { callId: callRef.id }).then((result) => { if (!result.sent) notify('لم يُرسل إشعار المكالمة: ' + result.reason); });
      /* نبدأ جمع ICE بعد إنشاء سجل المكالمة حتى تُحفظ المرشحات في المسار الصحيح. */
      pc.onicecandidate = async (event) => {
        if (event.candidate) try { await addDoc(collection(db, 'calls', callRef.id, 'callerCandidates'), event.candidate.toJSON()); } catch (e) { console.error(e); }
      };
      await pc.setLocalDescription(offer);
      setActive({ id: callRef.id, type, peerName: friend.displayName, direction: 'outgoing', status: 'ringing' });
      listenForCandidates(callRef.id, 'calleeCandidates');
      const unsub = onSnapshot(doc(db, 'calls', callRef.id), async (snap) => {
        if (!snap.exists()) { cleanup(); return; }
        const data = snap.data();
        if (data.status === 'accepted' && data.answer && !pc.remoteDescription) {
          try { await pc.setRemoteDescription(new RTCSessionDescription(data.answer)); setActive((a) => a ? { ...a, status: 'connected' } : a); }
          catch (e) { notify('تعذّر إكمال الاتصال: ' + e.message); }
        }
        if (['rejected', 'ended'].includes(data.status)) { notify(data.status === 'rejected' ? 'تم رفض المكالمة.' : 'انتهت المكالمة.'); cleanup(); }
      });
      callUnsubsRef.current.push(unsub);
    } catch (e) {
      cleanup();
      notify(e.name === 'NotAllowedError' ? 'لم تسمح باستخدام الميكروفون أو الكاميرا.' : (e.message || 'تعذّر بدء المكالمة.'));
    }
  };
  useEffect(() => {
    const incomingId = new URLSearchParams(window.location.search).get('incomingCall');
    if (!incomingId) return;
    const unsub = onSnapshot(doc(db, 'calls', incomingId), (snap) => {
      if (!snap.exists()) return;
      const call = { id: snap.id, ...snap.data() };
      if (call.calleeUid === uid && call.status === 'ringing') setIncoming(call);
      const url = new URL(window.location.href);
      url.searchParams.delete('incomingCall');
      window.history.replaceState({}, '', url);
    }, (error) => notify('تعذّر فتح المكالمة الواردة: ' + (error.code || error.message)));
    return () => unsub();
  }, [uid]);

  useEffect(() => {
    const rejectId = new URLSearchParams(window.location.search).get('rejectCall');
    if (!rejectId || incoming?.id !== rejectId || incoming.calleeUid !== uid) return;
    let cancelled = false;
    updateDoc(doc(db, 'calls', rejectId), { status: 'rejected', updatedAt: serverTimestamp() })
      .then(() => { if (!cancelled) setIncoming(null); })
      .catch((error) => { if (!cancelled) notify('تعذّر رفض المكالمة: ' + (error.code || error.message)); })
      .finally(() => {
        if (cancelled) return;
        const url = new URL(window.location.href);
        url.searchParams.delete('rejectCall');
        window.history.replaceState({}, '', url);
      });
    return () => { cancelled = true; };
  }, [incoming?.id, incoming?.calleeUid, uid]);

  const acceptCall = async () => {
    const call = incoming; if (!call) return;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('يجب فتح الموقع عبر HTTPS ومتصفح يدعم المكالمات.');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: call.type === 'video' });
      localStreamRef.current = stream;
      cameraFacingRef.current = stream.getVideoTracks()[0]?.getSettings?.().facingMode || 'user';
      const pc = await preparePeer(call.id, 'callee'); stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      await pc.setRemoteDescription(new RTCSessionDescription(call.offer));
      const answer = await pc.createAnswer(); await pc.setLocalDescription(answer);
      await updateDoc(doc(db, 'calls', call.id), { answer: { type: answer.type, sdp: answer.sdp }, status: 'accepted', updatedAt: serverTimestamp() });
      setActive({ id: call.id, type: call.type, peerName: call.callerName, direction: 'incoming', status: 'connected' }); setIncoming(null);
      listenForCandidates(call.id, 'callerCandidates');
      const unsub = onSnapshot(doc(db, 'calls', call.id), (snap) => {
        if (!snap.exists() || ['ended', 'rejected'].includes(snap.data().status)) { notify('انتهت المكالمة.'); cleanup(); }
      });
      callUnsubsRef.current.push(unsub);
    } catch (e) { cleanup(); notify(e.name === 'NotAllowedError' ? 'لم تسمح باستخدام الميكروفون أو الكاميرا.' : (e.message || 'تعذّر قبول المكالمة.')); }
  };
  const rejectCall = async () => { if (!incoming) return; try { await updateDoc(doc(db, 'calls', incoming.id), { status: 'rejected', updatedAt: serverTimestamp() }); } catch (e) { notify('تعذّر رفض المكالمة: ' + (e.code || e.message)); } setIncoming(null); };
  const endCall = async () => {
    const callId = active?.id;
    if (callId) try { await updateDoc(doc(db, 'calls', callId), { status: 'ended', updatedAt: serverTimestamp() }); } catch (e) { console.error('End call:', e); }
    cleanup();
  };
  const toggleMute = () => { const next = !muted; localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = !next; }); setMuted(next); };
  const toggleCamera = () => { const next = !cameraOff; localStreamRef.current?.getVideoTracks().forEach((t) => { t.enabled = !next; }); setCameraOff(next); };
  const flipCamera = async () => {
    if (cameraSwitching) return;
    const stream = localStreamRef.current;
    const oldTrack = stream?.getVideoTracks?.()[0];
    if (!stream || !oldTrack || !navigator.mediaDevices?.getUserMedia) {
      notify('الكاميرا غير جاهزة للتبديل الآن.');
      return;
    }

    setCameraSwitching(true);
    notify('جارٍ تبديل الكاميرا...');
    const oldSettings = oldTrack.getSettings?.() || {};
    const oldDeviceId = oldSettings.deviceId || '';
    const currentFacing = oldSettings.facingMode || cameraFacingRef.current || 'user';
    const nextFacing = currentFacing === 'environment' ? 'user' : 'environment';
    let nextStream = null;
    let nextTrack = null;
    let oldTrackStopped = false;

    try {
      // بعض هواتف أندرويد تدعم قلب الكاميرا على نفس المسار مباشرةً.
      if (typeof oldTrack.applyConstraints === 'function') {
        try {
          await oldTrack.applyConstraints({ facingMode: { exact: nextFacing } });
          const facing = oldTrack.getSettings?.().facingMode;
          if (!facing || facing === nextFacing) {
            cameraFacingRef.current = facing || nextFacing;
            if (localVideoRef.current) {
              localVideoRef.current.srcObject = stream;
              try { await localVideoRef.current.play(); } catch {}
            }
            setCameraOff(false);
            return;
          }
        } catch {}
      }

      // اجمع معرّفات الكاميرات قبل إيقاف المسار الحالي.
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter((d) => d.kind === 'videoinput' && d.deviceId && d.deviceId !== oldDeviceId);
      const matches = cameras.filter((d) => {
        const label = (d.label || '').toLowerCase();
        return nextFacing === 'environment'
          ? /back|rear|environment|خلف|رئيسية/.test(label)
          : /front|user|أمامي|امامية|أمامية/.test(label);
      });
      const candidates = [...matches, ...cameras.filter((d) => !matches.includes(d))];

      // على بعض أجهزة أندرويد لا يمكن فتح كاميرتين في الوقت نفسه.
      oldTrack.stop();
      oldTrackStopped = true;

      for (const device of candidates) {
        try {
          const candidate = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { deviceId: { exact: device.deviceId } },
          });
          const track = candidate.getVideoTracks()[0];
          if (track) {
            nextStream = candidate;
            nextTrack = track;
            break;
          }
          candidate.getTracks().forEach((t) => t.stop());
        } catch {}
      }

      // كخيار أخير اطلب الكاميرا بالاتجاه المطلوب دون معرّف محدد.
      if (!nextTrack) {
        try {
          nextStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: { ideal: nextFacing } },
          });
          nextTrack = nextStream.getVideoTracks()[0] || null;
        } catch {}
      }

      if (!nextTrack || !nextStream) {
        throw new Error('لم يتمكن الهاتف من تشغيل الكاميرا الأخرى. جرّب إغلاق المكالمة وإعادة فتحها.');
      }

      const sender = peerRef.current?.getSenders?.().find((item) => item.track?.kind === 'video')
        || peerRef.current?.getTransceivers?.().find((item) => item.receiver?.track?.kind === 'video')?.sender;
      if (!sender) throw new Error('تعذّر العثور على مسار الفيديو في المكالمة.');

      await sender.replaceTrack(nextTrack);
      stream.removeTrack(oldTrack);
      stream.addTrack(nextTrack);
      const facing = nextTrack.getSettings?.().facingMode;
      cameraFacingRef.current = facing || nextFacing;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        try { await localVideoRef.current.play(); } catch {}
      }
      setCameraOff(false);
    } catch (e) {
      if (nextTrack) nextTrack.stop();
      if (nextStream) nextStream.getTracks().forEach((t) => { if (t !== nextTrack) t.stop(); });
      // إذا تعذّر تشغيل الكاميرا الجديدة، حاول إعادة تشغيل الكاميرا السابقة.
      if (oldTrackStopped) {
        try {
          const restore = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: oldDeviceId ? { deviceId: { exact: oldDeviceId } } : { facingMode: { ideal: currentFacing } },
          });
          const restoredTrack = restore.getVideoTracks()[0];
          const sender = peerRef.current?.getSenders?.().find((item) => item.track?.kind === 'video')
            || peerRef.current?.getTransceivers?.().find((item) => item.receiver?.track?.kind === 'video')?.sender;
          if (restoredTrack && sender) {
            await sender.replaceTrack(restoredTrack);
            stream.removeTrack(oldTrack);
            stream.addTrack(restoredTrack);
            if (localVideoRef.current) localVideoRef.current.srcObject = stream;
          } else {
            restore.getTracks().forEach((t) => t.stop());
          }
        } catch {}
      }
      notify(e.name === 'NotAllowedError'
        ? 'اسمح للمتصفح باستخدام الكاميرا من إعدادات الموقع.'
        : (e.message || 'تعذّر قلب الكاميرا. حاول مرة أخرى.'));
    } finally {
      setCameraSwitching(false);
    }
  };

  const peerName = active?.peerName || incoming?.callerName || 'صديقك';
  const callStatus = incoming && !active
    ? 'يتصل بك الآن'
    : active?.status === 'ringing' ? 'جارٍ الاتصال... انتظر رد صديقك.'
    : active?.status === 'connected' ? 'المكالمة متصلة' : '';
  const toggleSpeaker = () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    if (audioRef.current) audioRef.current.muted = !next;
  };

  return <>
    {incoming && !active && <div className="lamma-call-screen" dir="rtl">
      <div className="lamma-call-top">
        <div className="lamma-call-top-leading"><button type="button" className="lamma-call-back" onClick={rejectCall} aria-label="رفض المكالمة"><CallGlyph name="back" /></button><span className="lamma-call-lock" aria-label="اتصال آمن"><CallGlyph name="lockPhone" /></span></div>
        <span className="lamma-call-top-label">لَمّة · مكالمة واردة</span>
      </div>
      <div className="lamma-call-center">
        <div className="lamma-call-avatar-wrap"><span className="lamma-call-orbit orbit-a"/><span className="lamma-call-orbit orbit-b"/><span className="lamma-call-orbit orbit-c"/><span className="lamma-call-avatar">{(peerName || 'ص').trim().slice(0,1)}</span></div>
        <h1>{peerName}</h1><p>{incoming.type === 'video' ? 'مكالمة فيديو واردة' : 'مكالمة مكالمة صوتيةة واردة'}</p>
        <span className="lamma-call-state">يتصل بك الآن...</span>
      </div>
      <div className="lamma-call-actions lamma-incoming-actions">
        <button type="button" className="lamma-call-action decline" onClick={rejectCall}><span><CallGlyph name="phone" /></span><small>رفض</small></button>
        <button type="button" className="lamma-call-action accept" onClick={acceptCall}><span><CallGlyph name="phone" /></span><small>قبول</small></button>
      </div>
    </div>}
    {active && <div className="lamma-call-screen" dir="rtl">
      <div className="lamma-call-top">
        <div className="lamma-call-top-leading"><button type="button" className="lamma-call-back" onClick={endCall} aria-label="إنهاء والعودة"><CallGlyph name="back" /></button><span className="lamma-call-lock" aria-label="اتصال آمن"><CallGlyph name="lockPhone" /></span></div>
        <span className="lamma-call-top-label">{active.type === 'video' ? 'مكالمة فيديو' : 'مكالمة مكالمة صوتيةة'}</span>
      </div>
      {active.type === 'video' && <div className="lamma-call-video-stage">
        <video ref={remoteVideoRef} autoPlay playsInline className="lamma-call-remote-video"/>
        <video ref={localVideoRef} autoPlay muted playsInline className="lamma-call-local-video"/>
        {!remoteReady && <div className="lamma-call-video-placeholder"><span className="lamma-call-avatar">{(peerName || 'ص').trim().slice(0,1)}</span></div>}
      </div>}
      <div className={`lamma-call-center ${active.type === 'video' ? 'video-call-center' : ''}`}>
        {active.type === 'audio' && <div className="lamma-call-avatar-wrap"><span className="lamma-call-orbit orbit-a"/><span className="lamma-call-orbit orbit-b"/><span className="lamma-call-orbit orbit-c"/><span className="lamma-call-avatar">{(peerName || 'ص').trim().slice(0,1)}</span></div>}
        <h1>{peerName}</h1>
        <p>{callStatus || (active.type === 'video' ? 'مكالمة فيديو' : 'مكالمة مكالمة صوتيةة')}</p>
      </div>
      <audio ref={audioRef} autoPlay />
      <div className={`lamma-call-actions ${active.type === 'video' ? 'video-call-actions' : ''}`}>
        <button type="button" className={`lamma-call-action ${muted ? 'selected' : ''}`} onClick={toggleMute} aria-label={muted ? 'تشغيل الميكروفون' : 'كتم الميكروفون'}><span><CallGlyph name={muted ? 'micOff' : 'mic'} /></span><small>{muted ? 'تشغيل الميكروفون' : 'كتم الميكروفون'}</small></button>
        <button type="button" className="lamma-call-action end" onClick={endCall} aria-label="إنهاء المكالمة"><span><CallGlyph name="phone" /></span><small>إنهاء المكالمة</small></button>
        <button type="button" className={`lamma-call-action ${!speakerOn ? 'selected' : ''}`} onClick={toggleSpeaker} aria-label={speakerOn ? 'إيقاف مكبر الصوت' : 'تشغيل مكبر الصوت'}><span><CallGlyph name={speakerOn ? 'speaker' : 'speakerOff'} /></span><small>{speakerOn ? 'مكبر الصوت' : 'تشغيل مكبر الصوت'}</small></button>
        {active.type === 'video' && <button type="button" className={`lamma-call-action camera ${cameraOff ? 'selected' : ''}`} onClick={toggleCamera} aria-label={cameraOff ? 'تشغيل الكاميرا' : 'إيقاف الكاميرا'}><span><CallGlyph name={cameraOff ? 'cameraOff' : 'camera'} /></span><small>{cameraOff ? 'تشغيل الكاميرا' : 'إيقاف الكاميرا'}</small></button>}
        {active.type === 'video' && <button type="button" className="lamma-call-action camera-flip" onClick={flipCamera} disabled={cameraSwitching} aria-label="قلب الكاميرا"><span><CallGlyph name="flip" /></span><small>{cameraSwitching ? 'جارٍ التبديل...' : 'قلب الكاميرا'}</small></button>}
      </div>
    </div>}
  </>;
}
const overlayStyle = { position: 'fixed', inset: 0, zIndex: 10001, background: 'rgba(0,0,0,.78)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 };
const callCardStyle = { background: 'var(--panel,#fff)', color: 'inherit', borderRadius: 18, padding: 22, textAlign: 'center', width: 'min(92vw,400px)', boxShadow: '0 15px 50px rgba(0,0,0,.35)' };

const DRAW_WORDS = ['تفاحة','منطاد','قطة','مظلة','سيارة','قمر','سمكة','قلعة','بيتزا','شجرة','ساعة','فراشة','طائرة','نظارة','كرة'];
const SPY_WORDS = ['شاطئ','مدرسة','مطار','مستشفى','مكتبة','حديقة','سينما','مطعم','سفينة','ملعب','متحف','سوق','محطة قطار','مخبز'];

function RoomView({ code, uid, profile, notify, onLeave }) {
  const [room, setRoom] = useState(null), [players, setPlayers] = useState([]), [messages, setMessages] = useState([]);
  const [role, setRole] = useState(null), [strokes, setStrokes] = useState([]), [votes, setVotes] = useState([]), [drawGuesses, setDrawGuesses] = useState([]);
  const [chatText, setChatText] = useState(''), [guess, setGuess] = useState(''), [drawColor, setDrawColor] = useState('#222222'), [drawWidth, setDrawWidth] = useState(5);
  const [roomError, setRoomError] = useState(''), [loading, setLoading] = useState(true), [actionBusy, setActionBusy] = useState(false);
  const canvasRef = useRef(null), drawingRef = useRef(false), lastPointRef = useRef(null), lastWriteRef = useRef(0);
  useEffect(() => {
    const unsubs = [
      onSnapshot(doc(db,'rooms',code), s => { if (!s.exists()) { setRoomError('تم إغلاق هذه الغرفة.'); setRoom(null); setLoading(false); return; } setRoom({id:s.id,...s.data()}); setLoading(false); }, e => { setRoomError(e.message); setLoading(false); }),
      onSnapshot(collection(db,'rooms',code,'players'), s => setPlayers(s.docs.map(d=>({id:d.id,...d.data()})))),
      onSnapshot(query(collection(db,'rooms',code,'messages'),orderBy('createdAt','desc'),limit(80)), s => setMessages(s.docs.map(d=>({id:d.id,...d.data()})).reverse())),
      onSnapshot(doc(db,'rooms',code,'privateRoles',uid), s => setRole(s.exists()?s.data():null), e => notify('تعذّر تحميل دورك الخاص: '+e.message)),
      onSnapshot(query(collection(db,'rooms',code,'drawStrokes'),orderBy('createdAt')), s => setStrokes(s.docs.map(d=>({id:d.id,...d.data()})))),
      onSnapshot(collection(db,'rooms',code,'spyVotes'), s => setVotes(s.docs.map(d=>({id:d.id,...d.data()})))),
      onSnapshot(query(collection(db,'rooms',code,'drawGuesses'),orderBy('createdAt','desc'),limit(30)), s => setDrawGuesses(s.docs.map(d=>({id:d.id,...d.data()}))))
    ];
    return () => unsubs.forEach(u=>u());
  },[code,uid]);
  const isHost = room?.hostUid === uid;
  const sortedPlayers = [...players].sort((a,b)=>(room?.scores?.[b.uid]||0)-(room?.scores?.[a.uid]||0));
  const myVote = votes.find(v=>v.uid===uid);
  const copyInvite = async () => { const url=`${window.location.origin}${window.location.pathname}?room=${code}`; try { await navigator.clipboard.writeText(url); notify('تم نسخ رابط الدعوة.'); } catch { notify(`رمز الغرفة: ${code}`); } };
  const sendMessage = async e => { e.preventDefault(); const text=chatText.trim(); if(!text||text.length>300)return; setChatText(''); try { await addDoc(collection(db,'rooms',code,'messages'),{uid,username:profile.username,displayName:profile.displayName,text,createdAt:serverTimestamp()}); } catch(x){notify(x.message||'تعذّر إرسال الرسالة.');setChatText(text);} };
  const clearSubcollection = async name => { const snap=await getDocs(collection(db,'rooms',code,name)); await Promise.all(snap.docs.map(d=>deleteDoc(d.ref))); };
  const startGame = async () => {
    if(!isHost||players.length<2||players.length>8||actionBusy)return;
    setActionBusy(true);
    try {
      await Promise.all(['drawStrokes','drawGuesses','spyVotes','privateRoles','roundControl'].map(clearSubcollection));
      const type=room?.selectedGame||'draw', round=(room?.round||0)+1, scores={...(room?.scores||{})};
      players.forEach(p=>{if(scores[p.uid]==null)scores[p.uid]=0;});
      if(type==='spy'){
        const spy=players[Math.floor(Math.random()*players.length)], word=SPY_WORDS[Math.floor(Math.random()*SPY_WORDS.length)];
        await Promise.all(players.map(p=>setDoc(doc(db,'rooms',code,'privateRoles',p.uid),p.uid===spy.uid?{kind:'spy',round}:{kind:'citizen',word,round})));
        await setDoc(doc(db,'rooms',code,'roundControl','current'),{spyUid:spy.uid,word,round});
        await updateDoc(doc(db,'rooms',code),{gameType:'spy',gameStatus:'spy_describe',round,spyUid:null,revealed:false,scores,startedAt:serverTimestamp()});
      } else {
        // The room host is the drawer so only the host needs permission to verify guesses and update scores.
        const drawer=players.find(p=>p.uid===uid)||players[0], word=DRAW_WORDS[Math.floor(Math.random()*DRAW_WORDS.length)];
        await Promise.all(players.map(p=>setDoc(doc(db,'rooms',code,'privateRoles',p.uid),p.uid===drawer.uid?{kind:'drawer',word,round}:{kind:'guesser',round})));
        await updateDoc(doc(db,'rooms',code),{gameType:'draw',gameStatus:'draw_running',drawerUid:drawer.uid,round,revealed:false,scores,startedAt:serverTimestamp()});
      }
    }catch(x){notify('تعذّر بدء اللعبة: '+(x.message||x.code));}finally{setActionBusy(false);}
  };
  const sendGuess = async e => { e.preventDefault(); const text=guess.trim(); if(!text||text.length>40||role?.kind!=='guesser')return; try { await addDoc(collection(db,'rooms',code,'drawGuesses'),{uid,displayName:profile.displayName,text,createdAt:serverTimestamp()}); setGuess(''); notify('تم إرسال تخمينك للرسام.'); } catch(x){notify('تعذّر إرسال التخمين: '+x.message);} };
  const acceptGuess = async item => {
    if(!isHost||room?.gameStatus!=='draw_running'||uid!==room.drawerUid)return;
    setActionBusy(true);
    try { await runTransaction(db,async tx=>{const ref=doc(db,'rooms',code),snap=await tx.get(ref);if(!snap.exists()||snap.data().gameStatus!=='draw_running')throw new Error('انتهت الجولة.');const scores={...(snap.data().scores||{})};scores[item.uid]=(scores[item.uid]||0)+10;scores[uid]=(scores[uid]||0)+5;tx.update(ref,{gameStatus:'finished',scores,drawWinnerUid:item.uid,revealed:true,finishedAt:serverTimestamp()});}); notify('تم اعتماد التخمين وإضافة النقاط.'); }
    catch(x){notify(x.message||'تعذّر اعتماد التخمين.');}finally{setActionBusy(false);}
  };
  const finishDraw = async () => { if(!isHost)return; try{await updateDoc(doc(db,'rooms',code),{gameStatus:'finished',revealed:true,finishedAt:serverTimestamp()});}catch(x){notify(x.message);} };
  const castVote = async targetUid => { if(myVote||targetUid===uid||room?.gameStatus!=='spy_vote')return; try{await setDoc(doc(db,'rooms',code,'spyVotes',uid),{uid,targetUid,createdAt:serverTimestamp()});}catch(x){notify('تعذّر تسجيل التصويت: '+(x.message||x.code));} };
  const revealSpy = async () => {
    if(!isHost||votes.length<players.length){notify('انتظر تصويت جميع اللاعبين.');return;}
    setActionBusy(true);
    try {
      const control=await getDoc(doc(db,'rooms',code,'roundControl','current')); if(!control.exists())throw new Error('بيانات الجولة غير موجودة.');
      const spyUid=control.data().spyUid, counts={}; votes.forEach(v=>counts[v.targetUid]=(counts[v.targetUid]||0)+1);
      const max=Math.max(...Object.values(counts)), tied=Object.keys(counts).filter(k=>counts[k]===max), chosen=tied.length===1?tied[0]:null;
      const scores={...(room.scores||{})};
      if(chosen===spyUid) votes.filter(v=>v.targetUid===spyUid).forEach(v=>scores[v.uid]=(scores[v.uid]||0)+5);
      else scores[spyUid]=(scores[spyUid]||0)+10;
      await updateDoc(doc(db,'rooms',code),{gameStatus:'finished',spyUid,revealed:true,votedUid:chosen,scores,finishedAt:serverTimestamp()});
    }catch(x){notify('تعذّر كشف النتيجة: '+x.message);}finally{setActionBusy(false);}
  };
  const backToLobby = async () => { if(!isHost)return; setActionBusy(true); try{await Promise.all(['drawStrokes','drawGuesses','spyVotes','privateRoles','roundControl'].map(clearSubcollection));await updateDoc(doc(db,'rooms',code),{gameStatus:'lobby',gameType:null,selectedGame:room.selectedGame||'draw',drawerUid:null,spyUid:null,votedUid:null,revealed:false});}catch(x){notify('تعذّر إعادة الغرفة: '+x.message);}finally{setActionBusy(false);} };
  const leave = async () => { if(!room){onLeave();return;} setActionBusy(true); try{const others=players.filter(p=>p.uid!==uid);if(isHost&&others.length)await updateDoc(doc(db,'rooms',code),{hostUid:others[0].uid,hostUsername:others[0].username,hostName:others[0].displayName});await deleteDoc(doc(db,'rooms',code,'players',uid));if(isHost&&!others.length)await deleteDoc(doc(db,'rooms',code));onLeave();}catch(x){notify(x.message||'تعذّر مغادرة الغرفة.');setActionBusy(false);} };
  const pointFromEvent = ev => {const canvas=canvasRef.current,rect=canvas.getBoundingClientRect();return{x:(ev.clientX-rect.left)/rect.width,y:(ev.clientY-rect.top)/rect.height};};
  const drawPointerDown = ev => {if(uid!==room?.drawerUid||room?.gameStatus!=='draw_running')return;drawingRef.current=true;lastPointRef.current=pointFromEvent(ev);ev.currentTarget.setPointerCapture(ev.pointerId);};
  const drawPointerMove = async ev => {if(!drawingRef.current||!lastPointRef.current)return;const now=Date.now();if(now-lastWriteRef.current<35)return;lastWriteRef.current=now;const next=pointFromEvent(ev),prev=lastPointRef.current;lastPointRef.current=next;try{await addDoc(collection(db,'rooms',code,'drawStrokes'),{x1:prev.x,y1:prev.y,x2:next.x,y2:next.y,color:drawColor,width:drawWidth,uid,createdAt:serverTimestamp()});}catch{}};
  const drawPointerUp = () => {drawingRef.current=false;lastPointRef.current=null;};
  useEffect(()=>{const canvas=canvasRef.current;if(!canvas||room?.gameStatus!=='draw_running')return;const ctx=canvas.getContext('2d'),rect=canvas.getBoundingClientRect(),dpr=window.devicePixelRatio||1;canvas.width=Math.max(1,Math.floor(rect.width*dpr));canvas.height=Math.max(1,Math.floor(rect.height*dpr));ctx.scale(dpr,dpr);ctx.lineCap='round';ctx.lineJoin='round';strokes.forEach(s=>{ctx.beginPath();ctx.strokeStyle=s.color||'#222';ctx.lineWidth=s.width||5;ctx.moveTo(s.x1*rect.width,s.y1*rect.height);ctx.lineTo(s.x2*rect.width,s.y2*rect.height);ctx.stroke();});},[strokes,room?.gameStatus]);
  const clearDrawing = async () => {if(!isHost)return;try{await clearSubcollection('drawStrokes');}catch(x){notify(x.message);}};
  if(loading)return <div className="center-screen compact"><div className="brand-mark large pulse">ل</div><h2>ندخل الغرفة...</h2></div>;
  if(roomError||!room)return <div className="center-screen compact"><div className="error-icon">!</div><h2>{roomError||'الغرفة غير متاحة'}</h2><button className="primary-btn" onClick={onLeave}>العودة للرئيسية</button></div>;
  return <main className="room-layout">
    <div className="room-topline"><button className="back-btn" onClick={leave} disabled={actionBusy}>← مغادرة الغرفة</button><div className="room-code"><span>رمز الغرفة</span><b dir="ltr">{code}</b><button onClick={copyInvite}>⧉</button></div></div>
    <GroupCall code={code} uid={uid} profile={profile} players={players} notify={notify} />
    <div className="room-grid"><section className="game-panel">
      <div className="game-panel-head"><div><p className="eyebrow">غرفة خاصة · حتى 8 لاعبين</p><h1>{room.gameStatus==='lobby'?'اختيار اللعبة':room.gameType==='spy'?'اكتشف من الجاسوس':'الرسم والتخمين'}</h1></div><span className="game-badge">{room.gameStatus==='lobby'?'بانتظار البداية':room.gameStatus==='finished'?'النتائج النهائية':'جولة مباشرة'}</span></div>
      {room.gameStatus==='lobby'&&<div className="lobby-content"><div className="lobby-illustration"><span>✦</span><div className="big-cup">🎮</div><span>✧</span></div><h2>كل أصدقاؤك وصلوا؟</h2><p className="muted">المضيف يختار اللعبة ويبدأ الجولة عندما ينضم الأصدقاء.</p><div className="room-player-chips">{players.map(p=><span key={p.uid} className="player-chip"><i/>{p.displayName}{p.uid===room.hostUid?' · المضيف':''}</span>)}</div>{isHost&&<div className="game-picker"><label>اختيار اللعبة <select value={room.selectedGame||'draw'} onChange={e=>updateDoc(doc(db,'rooms',code),{selectedGame:e.target.value})}><option value="draw">🎨 الرسم والتخمين</option><option value="spy">🕵️ اكتشف من الجاسوس</option></select></label><button className="primary-btn start-btn" onClick={startGame} disabled={actionBusy||players.length<2}>{actionBusy?'جارٍ البدء...':'ابدأة ←'}</button></div>}{!isHost&&<p className="waiting-note"><span className="loading-dot"/> بانتظار بدء اللعبة من المضيف...</p>}<p className="small-note">يلزم لاعبان على الأقل، والحد الأقصى 8 لاعبين.</p></div>}
      {room.gameStatus==='draw_running'&&<div className="draw-game"><div className="draw-status">{role?.kind==='drawer'?<>أنت الرسام! ارسم الكلمة: <strong>{role.word||'جارٍ التحميل...'}</strong></>:<>الرسام: <strong>{players.find(p=>p.uid===room.drawerUid)?.displayName||'لاعب'}</strong> · حاول تخمين الرسم</>}</div><canvas ref={canvasRef} className="draw-canvas" onPointerDown={drawPointerDown} onPointerMove={drawPointerMove} onPointerUp={drawPointerUp} onPointerCancel={drawPointerUp}/>{role?.kind==='drawer'&&<div className="draw-tools"><input aria-label="لون القلم" type="color" value={drawColor} onChange={e=>setDrawColor(e.target.value)}/><input aria-label="سمك القلم" type="range" min="2" max="18" value={drawWidth} onChange={e=>setDrawWidth(Number(e.target.value))}/><button className="tiny-ghost" onClick={clearDrawing}>مسح اللوحة</button><button className="tiny-primary" onClick={finishDraw}>إنهاء الجولة</button><div className="draw-guess-list"><b>تخمينات اللاعبين</b>{drawGuesses.map(g=><div key={g.id}><span>{g.displayName}: {g.text}</span><button className="tiny-primary" onClick={()=>acceptGuess(g)}>صحيح ✓</button></div>)}</div></div>}{role?.kind==='guesser'&&<form className="guess-form" onSubmit={sendGuess}><input value={guess} onChange={e=>setGuess(e.target.value)} placeholder="أدخل تخمينك..." maxLength={40}/><button className="tiny-primary" disabled={!guess.trim()}>إرسال التخمين</button></form>}</div>}
      {room.gameStatus==='spy_describe'&&<div className="spy-game"><div className="spy-role">{role?.kind==='spy'?<><span>🕵️</span><h2>أنت الجاسوس!</h2><p>حاول اكتشاف الكلمة من وصف أصدقائك دون أن تكشف نفسك.</p></>:<><span>🔐</span><h2>الكلمة السرية: {role?.word||'جارٍ التحميل...'}</h2><p>صف الكلمة بطريقة غير مباشرة، ولا تكتبها كما هي في الدردشة.</p></>}</div><div className="spy-actions">{isHost?<button className="primary-btn" onClick={()=>updateDoc(doc(db,'rooms',code),{gameStatus:'spy_vote'})}>ابدأ التصويت</button>:<p className="waiting-note">تبادلوا الأوصاف، ثم يبدأ المضيف التصويت.</p>}</div></div>}
      {room.gameStatus==='spy_vote'&&<div className="spy-game"><h2>من تعتقد أنه الجاسوس؟</h2><p className="muted">صوّت لشخص واحد فقط. لا يمكنك التصويت لنفسك.</p><div className="spy-vote-list">{players.filter(p=>p.uid!==uid).map(p=><button key={p.uid} className={`answer-option ${myVote?.targetUid===p.uid?'chosen':''}`} disabled={!!myVote} onClick={()=>castVote(p.uid)}>{p.displayName}</button>)}</div><p className="small-center">صوّت {votes.length} من {players.length}</p>{isHost&&<button className="primary-btn" onClick={revealSpy} disabled={votes.length<players.length||actionBusy}>كشف النتيجة</button>}</div>}
      {room.gameStatus==='finished'&&<div className="results-area"><div className="winner-cup">🏆</div><h2>{room.gameType==='spy'?'انتهت جولة الجاسوس':'انتهت جولة الرسم'}</h2>{room.gameType==='spy'&&<p className="muted">الجاسوس هو: <strong>{players.find(p=>p.uid===room.spyUid)?.displayName||'غير معروف'}</strong>{room.votedUid?` · التصويت كان على ${players.find(p=>p.uid===room.votedUid)?.displayName||'لاعب'}`:' · تعادل التصويت'}</p>}{room.gameType==='draw'&&<p className="muted">{room.drawWinnerUid?`خمّن ${players.find(p=>p.uid===room.drawWinnerUid)?.displayName||'لاعب'} الكلمة الصحيحة!`:'انتهت الجولة.'}</p>}<div className="leaderboard">{sortedPlayers.map((p,i)=><div className={`leader-row ${i===0?'winner-row':''}`} key={p.uid}><span className="rank">{i===0?'👑':`#${i+1}`}</span><Avatar name={p.displayName}/><b>{p.displayName}{p.uid===uid?' (أنت)':''}</b><strong>{room.scores?.[p.uid]||0} <small>نقطة</small></strong></div>)}</div>{isHost&&<button className="primary-btn start-btn" onClick={backToLobby} disabled={actionBusy}>العودة لاختيار لعبة أخرى ↻</button>}</div>}
    </section>
    <aside className="room-side"><section className="side-card players-card"><div className="side-heading"><h3>اللاعبون</h3><span>{players.length}/8</span></div>{sortedPlayers.map(p=><div className="player-line" key={p.uid}><Avatar name={p.displayName} online/><div className="friend-details"><b>{p.displayName}{p.uid===uid?' (أنت)':''}</b><span>{p.uid===room.hostUid?'المضيف':'لاعب'}</span></div><strong className="player-score">{room.scores?.[p.uid]||0}</strong></div>)}</section>
      <section className="side-card chat-card"><div className="side-heading"><h3>دردشة الغرفة</h3><span className="live-legend"><i/> مباشرة</span></div><div className="chat-messages">{messages.length===0?<div className="chat-empty"><span>💬</span><p>تبادلوا الرسائل داخل الغرفة.</p></div>:messages.map(m=><div className={`chat-message ${m.uid===uid?'mine':''}`} key={m.id}><div className="chat-meta"><b>{m.uid===uid?'أنت':m.displayName||`@${m.username}`}</b><time>{timeLabel(m.createdAt)}</time></div><p>{m.text}</p></div>)}</div><form className="chat-form" onSubmit={sendMessage}><input value={chatText} onChange={e=>setChatText(e.target.value)} placeholder="اكتب رسالة أو وصفًا..." maxLength={300}/><button disabled={!chatText.trim()} aria-label="إرسال">➤</button></form><p className="chat-warning">رسائل نصية فقط · لا تشارك معلوماتك الخاصة.</p></section></aside></div>
  </main>;
}
function Avatar({ name, online = false, photoUrl = '' }) { const letter = (name || '?').trim().slice(0, 1); return <span className={`avatar ${online ? 'avatar-online' : ''}`}>{photoUrl ? <img src={photoUrl} alt="" /> : letter}</span>; }

export default App;
