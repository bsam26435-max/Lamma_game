import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  auth, db, firebaseConfigured, onAuthStateChanged, signInAnonymously,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc,
  query, where, orderBy, limit, onSnapshot, runTransaction, serverTimestamp, Timestamp,
} from './firebase.js';

const QUESTIONS = [
  { q: 'ما عاصمة مصر؟', options: ['الإسكندرية', 'القاهرة', 'الأقصر', 'أسوان'], answer: 1, note: 'القاهرة هي عاصمة مصر.' },
  { q: 'كم عدد أضلاع الشكل السداسي؟', options: ['خمسة', 'ستة', 'سبعة', 'ثمانية'], answer: 1, note: 'الشكل السداسي له ستة أضلاع.' },
  { q: 'أي كوكب يُعرف بالكوكب الأحمر؟', options: ['الزهرة', 'المشتري', 'المريخ', 'زحل'], answer: 2, note: 'يُعرف المريخ بلونه الأحمر.' },
  { q: 'ما الحيوان المعروف بسفينة الصحراء؟', options: ['الحصان', 'الجمل', 'الغزال', 'الفيل'], answer: 1, note: 'الجمل مشهور بقدرته على التكيف مع الصحراء.' },
  { q: 'كم دقيقة في ساعتين؟', options: ['60', '90', '100', '120'], answer: 3, note: 'الساعتان تساويان 120 دقيقة.' },
  { q: 'ما أكبر محيط على الأرض؟', options: ['الأطلسي', 'الهندي', 'الهادئ', 'المتجمد الشمالي'], answer: 2, note: 'المحيط الهادئ هو الأكبر.' },
  { q: 'أي مادة تحتاجها النباتات غالبًا لصنع غذائها؟', options: ['ضوء الشمس', 'الملح', 'الرمل فقط', 'الزيت'], answer: 0, note: 'تستخدم النباتات ضوء الشمس في البناء الضوئي.' },
  { q: 'ما اللغة التي كُتب بها كتاب «الأيام» لطه حسين؟', options: ['الإنجليزية', 'العربية', 'الفرنسية', 'الإسبانية'], answer: 1, note: 'كتاب الأيام مكتوب باللغة العربية.' },
  { q: 'كم عدد أيام الأسبوع؟', options: ['خمسة', 'ستة', 'سبعة', 'ثمانية'], answer: 2, note: 'الأسبوع يتكون من سبعة أيام.' },
  { q: 'ما الغاز الذي تمتصه النباتات من الهواء؟', options: ['الأكسجين', 'النيتروجين', 'ثاني أكسيد الكربون', 'الهيليوم'], answer: 2, note: 'تمتص النباتات ثاني أكسيد الكربون في عملية البناء الضوئي.' },
];

const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] };
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeRoomCode = () => Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
const cleanUsername = (value) => value.trim().toLowerCase().replace(/^@/, '');
const timeLabel = (timestamp) => timestamp?.toDate ? timestamp.toDate().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : 'الآن';

function App() {
  const [boot, setBoot] = useState('loading');
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [bootError, setBootError] = useState('');
  const [page, setPage] = useState('home');
  const [roomCode, setRoomCode] = useState('');
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);
  const notify = (message) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3200);
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  auth, db, firebaseConfigured, onAuthStateChanged, signInAnonymously,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc,
  query, where, orderBy, limit, onSnapshot, runTransaction, serverTimestamp, Timestamp,
} from './firebase.js';

const QUESTIONS = [
  { q: 'ما عاصمة مصر؟', options: ['الإسكندرية', 'القاهرة', 'الأقصر', 'أسوان'], answer: 1, note: 'القاهرة هي عاصمة مصر.' },
  { q: 'كم عدد أضلاع الشكل السداسي؟', options: ['خمسة', 'ستة', 'سبعة', 'ثمانية'], answer: 1, note: 'الشكل السداسي له ستة أضلاع.' },
  { q: 'أي كوكب يُعرف بالكوكب الأحمر؟', options: ['الزهرة', 'المشتري', 'المريخ', 'زحل'], answer: 2, note: 'يُعرف المريخ بلونه الأحمر.' },
  { q: 'ما الحيوان المعروف بسفينة الصحراء؟', options: ['الحصان', 'الجمل', 'الغزال', 'الفيل'], answer: 1, note: 'الجمل مشهور بقدرته على التكيف مع الصحراء.' },
  { q: 'كم دقيقة في ساعتين؟', options: ['60', '90', '100', '120'], answer: 3, note: 'الساعتان تساويان 120 دقيقة.' },
  { q: 'ما أكبر محيط على الأرض؟', options: ['الأطلسي', 'الهندي', 'الهادئ', 'المتجمد الشمالي'], answer: 2, note: 'المحيط الهادئ هو الأكبر.' },
  { q: 'أي مادة تحتاجها النباتات غالبًا لصنع غذائها؟', options: ['ضوء الشمس', 'الملح', 'الرمل فقط', 'الزيت'], answer: 0, note: 'تستخدم النباتات ضوء الشمس في البناء الضوئي.' },
  { q: 'ما اللغة التي كُتب بها كتاب «الأيام» لطه حسين؟', options: ['الإنجليزية', 'العربية', 'الفرنسية', 'الإسبانية'], answer: 1, note: 'كتاب الأيام مكتوب باللغة العربية.' },
  { q: 'كم عدد أيام الأسبوع؟', options: ['خمسة', 'ستة', 'سبعة', 'ثمانية'], answer: 2, note: 'الأسبوع يتكون من سبعة أيام.' },
  { q: 'ما الغاز الذي تمتصه النباتات من الهواء؟', options: ['الأكسجين', 'النيتروجين', 'ثاني أكسيد الكربون', 'الهيليوم'], answer: 2, note: 'تمتص النباتات ثاني أكسيد الكربون في عملية البناء الضوئي.' },
];

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ]
};

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeRoomCode = () => Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
const cleanUsername = (value) => value.trim().toLowerCase().replace(/^@/, '');
const timeLabel = (timestamp) => timestamp?.toDate ? timestamp.toDate().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : 'الآن';

function App() {
  const [boot, setBoot] = useState('loading');
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [bootError, setBootError] = useState('');
  const [page, setPage] = useState('home');
  const [roomCode, setRoomCode] = useState('');
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);

  const notify = (message) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3200);
  };

  useEffect(() => {
    if (!firebaseConfigured) return;

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        try {
          await signInAnonymously(auth);
        } catch (error) {
          setBootError(error.message || 'تعذّر بدء الحساب.');
          setBoot('error');
        }
        return;
      }

      setUser(currentUser);

      try {
        const snap = await getDoc(doc(db, 'profiles', currentUser.uid));
        setProfile(snap.exists() ? { uid: currentUser.uid, ...snap.data() } : null);
        setBoot('ready');
      } catch (error) {
        setBootError(error.message || 'تعذّر تحميل الحساب.');
        setBoot('error');
      }
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!profile?.uid) return;

    const refresh = async () => {
      try {
        await updateDoc(doc(db, 'profiles', profile.uid), {
          onlineUntil: Timestamp.fromMillis(Date.now() + 90000),
          lastSeen: serverTimestamp()
        });
      } catch {}
    };

    refresh();

    const timer = window.setInterval(refresh, 45000);
    document.addEventListener('visibilitychange', refresh);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [profile?.uid]);

  const finishProfile = async (displayName, username) => {
    const handle = cleanUsername(username);

    if (!/^[a-z0-9_]{3,16}$/.test(handle)) {
      throw new Error('اسم المستخدم يجب أن يكون من 3 إلى 16 حرفًا إنجليزيًا أو رقمًا أو _.');
    }

    const name = displayName.trim();

    if (name.length < 2 || name.length > 20) {
      throw new Error('الاسم الظاهر يجب أن يكون بين حرفين و20 حرفًا.');
    }

    await runTransaction(db, async (transaction) => {
      const usernameRef = doc(db, 'usernames', handle);
      const existing = await transaction.get(usernameRef);

      if (existing.exists()) {
        throw new Error('اسم المستخدم مستخدم بالفعل. اختر اسمًا آخر.');
      }

      transaction.set(usernameRef, {
        uid: user.uid,
        username: handle,
        createdAt: serverTimestamp()
      });

      transaction.set(doc(db, 'profiles', user.uid), {
        uid: user.uid,
        username: handle,
        displayName: name,
        createdAt: serverTimestamp(),
        onlineUntil: Timestamp.fromMillis(Date.now() + 90000),
        lastSeen: serverTimestamp()
      });
    });

    setProfile({ uid: user.uid, username: handle, displayName: name });
    notify('أهلًا بك في لَمّة!');
  };

  const openRoom = (code) => {
    setRoomCode(code);
    setPage('room');

    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    window.history.replaceState({}, '', url);
  };

  const enterRoom = async (rawCode) => {
    const code = rawCode.trim().toUpperCase();

    if (!/^[A-Z2-9]{6}$/.test(code)) {
      throw new Error('اكتب كود الغرفة المكوّن من 6 أحرف أو أرقام.');
    }

    const roomRef = doc(db, 'rooms', code);
    const roomSnap = await getDoc(roomRef);

    if (!roomSnap.exists()) {
      throw new Error('الغرفة غير موجودة. تأكد من الكود أو الرابط.');
    }

    const playerRef = doc(db, 'rooms', code, 'players', user.uid);
    const playerSnap = await getDoc(playerRef);

    if (!playerSnap.exists()) {
      if (roomSnap.data().gameStatus !== 'lobby') {
        throw new Error('اللعبة بدأت بالفعل، اطلب من صديقك إنشاء غرفة جديدة.');
      }

      const playersSnap = await getDocs(collection(db, 'rooms', code, 'players'));

      if (playersSnap.size >= 8) {
        throw new Error('الغرفة ممتلئة. الحد الأقصى 8 لاعبين.');
      }

      await setDoc(playerRef, {
        uid: user.uid,
        username: profile.username,
        displayName: profile.displayName,
        joinedAt: serverTimestamp()
      });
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
      const code = makeRoomCode();
      const roomRef = doc(db, 'rooms', code);

      if ((await getDoc(roomRef)).exists()) continue;

      await setDoc(roomRef, {
        code,
        hostUid: user.uid,
        hostUsername: profile.username,
        hostName: profile.displayName,
        gameStatus: 'lobby',
        questionIndex: 0,
        scores: {},
        createdAt: serverTimestamp(),
        maxPlayers: 8
      });

      await setDoc(doc(db, 'rooms', code, 'players', user.uid), {
        uid: user.uid,
        username: profile.username,
        displayName: profile.displayName,
        joinedAt: serverTimestamp()
      });

      openRoom(code);
      return;
    }

    throw new Error('تعذّر إنشاء كود غرفة جديد. حاول مرة أخرى.');
  };

  if (!firebaseConfigured) return <SetupScreen />;
  if (boot === 'loading') return <LoadingScreen />;
  if (boot === 'error') return <ErrorScreen message={bootError} />;
  if (!profile) return <ProfileSetup onSubmit={finishProfile} />;

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          className="brand"
          onClick={() => {
            setPage('home');
            setRoomCode('');
            window.history.replaceState({}, '', window.location.pathname);
          }}
          aria-label="العودة للرئيسية"
        >
          <span className="brand-mark">ل</span>
          <span>لَمّة</span>
        </button>

        <div className="topbar-right">
          <span className="online-dot" />
          <span className="top-user">{profile.displayName}</span>
          <span className="top-handle">@{profile.username}</span>
        </div>
      </header>

      {page === 'room' && roomCode
        ? <RoomView
            key={roomCode}
            code={roomCode}
            uid={user.uid}
            profile={profile}
            notify={notify}
            onLeave={() => {
              setPage('home');
              setRoomCode('');
              window.history.replaceState({}, '', window.location.pathname);
            }}
          />
        : <HomeView
            uid={user.uid}
            profile={profile}
            notify={notify}
            onCreate={createRoom}
            onJoin={enterRoom}
          />
      }

      <CallManager uid={user.uid} profile={profile} notify={notify} />

      {toast && <div className="toast" role="status">{toast}</div>}

      <footer className="site-footer">
        لَمّة · العبوا باحترام، وخلي التحديات آمنة وممتعة للجميع.
      </footer>
    </div>
  );
}

function SetupScreen() {
  return (
    <div className="setup-page">
      <div className="setup-card">
        <div className="brand-mark large">ل</div>
        <p className="eyebrow">لعبة الأصدقاء أونلاين</p>
        <h1>أهلًا بك في <span>لَمّة</span></h1>
        <p className="muted">
          ملفات اللعبة جاهزة، لكن يلزم ربطها بمشروع Firebase مجاني حتى تعمل الحسابات والغرف والدردشة المباشرة على الإنترنت.
        </p>

        <div className="setup-steps">
          <div><b>1</b><span>أنشئ مشروعًا من <a href="https://console.firebase.google.com/" target="_blank" rel="noreferrer">Firebase Console</a>.</span></div>
          <div><b>2</b><span>فعّل تسجيل الدخول المجهول Anonymous وأنشئ قاعدة Firestore.</span></div>
          <div><b>3</b><span>انسخ مفاتيح تطبيق الويب إلى ملف <code>.env.local</code> ثم انشر الموقع.</span></div>
        </div>

        <p className="small-note">
          ستجد الخطوات كاملة، مع قواعد حماية قاعدة البيانات، في ملف README داخل المشروع.
        </p>
      </div>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div className="center-screen">
      <div className="brand-mark large pulse">ل</div>
      <h2>نجهّز لَمّة...</h2>
      <p className="muted">نتصل بحسابك الآن</p>
    </div>
  );
}

function ErrorScreen({ message }) {
  return (
    <div className="center-screen">
      <div className="error-icon">!</div>
      <h2>حدثت مشكلة في الاتصال</h2>
      <p className="muted">{message}</p>
      <button className="primary-btn" onClick={() => window.location.reload()}>
        إعادة المحاولة
      </button>
    </div>
  );
}

function ProfileSetup({ onSubmit }) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');

    try {
      await onSubmit(name, username);
    } catch (x) {
      setError(x.message || 'تعذّر إنشاء الملف الشخصي.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="setup-page">
      <form className="profile-card" onSubmit={submit}>
        <div className="brand-mark large">ل</div>
        <p className="eyebrow">خطوة واحدة ونبدأ</p>
        <h1>أنشئ اسمك في لَمّة</h1>
        <p className="muted">أصدقاؤك سيجدونك عن طريق اسم المستخدم الذي تختاره.</p>

        <label>
          الاسم الظاهر
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: علي" maxLength={20} required />
        </label>

        <label>
          اسم المستخدم
          <input dir="ltr" value={username} onChange={(e) => setUsername(cleanUsername(e.target.value))} placeholder="ali_2026" maxLength={16} required />
        </label>

        <p className="hint">3–16 حرفًا إنجليزيًا أو رقمًا أو شرطة سفلية (_)؛ بدون مسافات.</p>

        {error && <p className="error-text">{error}</p>}

        <button className="primary-btn full" disabled={busy}>
          {busy ? 'جارٍ الحفظ...' : 'ابدأ اللعب'}
        </button>

        <p className="privacy-note">
          لا تكتب اسمك الكامل أو رقم هاتفك أو عنوانك. الحساب محفوظ على هذا المتصفح.
        </p>
      </form>
    </div>
  );
}

function HomeView({ uid, profile, notify, onCreate, onJoin }) {
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState(null);
  const [friendRequests, setFriendRequests] = useState([]);
  const [inbox, setInbox] = useState([]);
  const [friends, setFriends] = useState([]);
  const [sendingRequest, setSendingRequest] = useState(false);
  const [activeChat, setActiveChat] = useState(null);

  useEffect(() => {
    const a = onSnapshot(
      query(collection(db, 'friendRequests'), where('fromUid', '==', uid)),
      (s) => setFriendRequests(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (e) => notify('تعذّر تحميل الطلبات: ' + (e.code || e.message))
    );

    const b = onSnapshot(
      query(collection(db, 'friendRequests'), where('toUid', '==', uid)),
      (s) => setInbox(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (e) => notify('تعذّر تحميل الطلبات: ' + (e.code || e.message))
    );

    return () => { a(); b(); };
  }, [uid]);

  const acceptedIds = useMemo(
    () => [...new Set(
      [...friendRequests, ...inbox]
        .filter((x) => x.status === 'accepted')
        .map((x) => x.fromUid === uid ? x.toUid : x.fromUid)
    )],
    [friendRequests, inbox, uid]
  );

  useEffect(() => {
    setFriends([]);

    const unsubs = acceptedIds.map((friendUid) =>
      onSnapshot(doc(db, 'profiles', friendUid), (s) =>
        setFriends((old) => {
          const rest = old.filter((x) => x.uid !== friendUid);
          return s.exists() ? [...rest, { uid: friendUid, ...s.data() }] : rest;
        })
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [acceptedIds.join('|')]);

  const findFriend = async (e) => {
    e.preventDefault();
    const handle = cleanUsername(search);

    if (!/^[a-z0-9_]{3,16}$/.test(handle)) {
      setSearchResult({ error: 'اكتب اسم مستخدم صحيحًا.' });
      return;
    }

    setSearching(true);
    setSearchResult(null);

    try {
      const us = await getDoc(doc(db, 'usernames', handle));

      if (!us.exists()) {
        setSearchResult({ error: 'لم نعثر على اسم المستخدم هذا.' });
        return;
      }

      const targetUid = us.data().uid;

      if (targetUid === uid) {
        setSearchResult({ error: 'هذا اسم المستخدم الخاص بك.' });
        return;
      }

      const ps = await getDoc(doc(db, 'profiles', targetUid));

      if (!ps.exists()) {
        setSearchResult({ error: 'هذا الحساب غير متاح حاليًا.' });
        return;
      }

      setSearchResult({
        user: { uid: targetUid, ...ps.data() },
        connected: acceptedIds.includes(targetUid),
        outgoing: friendRequests.find((r) => r.toUid === targetUid),
        incoming: inbox.find((r) => r.fromUid === targetUid)
      });
    } catch (x) {
      setSearchResult({ error: 'تعذّر البحث: ' + (x.code || x.message) });
    } finally {
      setSearching(false);
    }
  };

  const sendRequest = async () => {
    const target = searchResult?.user;
    if (!target || sendingRequest) return;

    setSendingRequest(true);

    try {
      const q1 = query(
        collection(db, 'friendRequests'),
        where('fromUid', '==', uid),
        where('toUid', '==', target.uid),
        limit(1)
      );

      const q2 = query(
        collection(db, 'friendRequests'),
        where('fromUid', '==', target.uid),
        where('toUid', '==', uid),
        limit(1)
      );

      const [a, b] = await Promise.all([getDocs(q1), getDocs(q2)]);

      if (!a.empty || !b.empty) {
        notify('يوجد طلب صداقة سابق بالفعل.');
        return;
      }

      await addDoc(collection(db, 'friendRequests'), {
        fromUid: uid,
        toUid: target.uid,
        fromUsername: profile.username,
        toUsername: target.username,
        status: 'pending',
        createdAt: serverTimestamp()
      });

      setSearchResult((p) => ({ ...p, outgoing: { status: 'pending' } }));
      notify('تم إرسال طلب الصداقة.');
    } catch (x) {
      notify('فشل إرسال الطلب: ' + (x.code || x.message));
    } finally {
      setSendingRequest(false);
    }
  };

  const acceptRequest = async (r) => {
    try {
      await updateDoc(doc(db, 'friendRequests', r.id), {
        status: 'accepted',
        acceptedAt: serverTimestamp()
      });

      const common = {
        requestId: r.id,
        createdAt: serverTimestamp()
      };

      await setDoc(doc(db, 'friendships', r.fromUid, 'friends', r.toUid), {
        ...common,
        ownerUid: r.fromUid,
        friendUid: r.toUid
      });

      await setDoc(doc(db, 'friendships', r.toUid, 'friends', r.fromUid), {
        ...common,
        ownerUid: r.toUid,
        friendUid: r.fromUid
      });

      notify('أصبحتما صديقين ويمكنكما المحادثة والاتصال.');
    } catch (x) {
      notify('تعذّر قبول الطلب: ' + (x.code || x.message));
    }
  };

  const rejectRequest = async (r) => {
    try {
      await deleteDoc(doc(db, 'friendRequests', r.id));
      notify('تم حذف الطلب.');
    } catch (x) {
      notify('تعذّر حذف الطلب: ' + (x.code || x.message));
    }
  };

  const removeFriend = async (friendUid) => {
    try {
      const ref = doc(db, 'friendships', uid, 'friends', friendUid);
      if ((await getDoc(ref)).exists()) await deleteDoc(ref);

      const req = [...friendRequests, ...inbox].find((r) =>
        r.status === 'accepted' &&
        (
          (r.fromUid === uid && r.toUid === friendUid) ||
          (r.fromUid === friendUid && r.toUid === uid)
        )
      );

      if (req) await deleteDoc(doc(db, 'friendRequests', req.id));

      notify('تم حذف الصديق من قائمتك.');
    } catch (x) {
      notify('تعذّر حذف الصديق: ' + (x.code || x.message));
    }
  };

  const create = async () => {
    setBusy(true);
    setError('');

    try {
      await onCreate();
    } catch (x) {
      setError(x.message);
    } finally {
      setBusy(false);
    }
  };

  const join = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');

    try {
      await onJoin(joinCode);
    } catch (x) {
      setError(x.message);
    } finally {
      setBusy(false);
    }
  };

  const pendingInbox = inbox.filter((x) => x.status === 'pending');
  const pendingOut = friendRequests.filter((x) => x.status === 'pending');

  return (
    <main className="home-layout">
      <section className="hero-card">
        <div className="hero-copy">
          <p className="eyebrow">وقت اللمة بدأ</p>
          <h1>اجمع أصحابك،<br /><span>والتحدي علينا!</span></h1>
          <p className="hero-sub">
            غرفة خاصة، أسئلة سريعة، دردشة مباشرة، ونقاط تكشف مين بطل الشلة.
          </p>

          <div className="hero-actions">
            <button className="primary-btn" onClick={create} disabled={busy}>
              {busy ? 'جارٍ إنشاء الغرفة...' : '＋ أنشئ غرفة'}
            </button>

            <form className="join-form" onSubmit={join}>
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="كود الغرفة"
                maxLength={6}
                dir="ltr"
              />
              <button className="secondary-btn" disabled={busy || joinCode.length !== 6}>
                دخول
              </button>
            </form>
          </div>

          {error && <p className="error-text">{error}</p>}
        </div>

        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="floating-card card-a">⚡ أسرع إجابة</div>
          <div className="floating-card card-b">🏆 نقاط ومنافسة</div>
          <div className="game-token">ل</div>
          <span className="spark spark-a">✦</span>
          <span className="spark spark-b">✧</span>
        </div>
      </section>

      <div className="content-grid">
        <section className="panel friends-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">العبوا سوا</p>
              <h2>الأصدقاء <span className="count-pill">{friends.length}</span></h2>
            </div>
            <span className="panel-icon">♧</span>
          </div>

          <form className="search-form" onSubmit={findFriend}>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم المستخدم"
              dir="ltr"
            />
            <button className="icon-btn" disabled={searching} aria-label="بحث">⌕</button>
          </form>

          {searchResult?.error && <p className="inline-message">{searchResult.error}</p>}

          {searchResult?.user && (
            <div className="search-result">
              <Avatar name={searchResult.user.displayName} />
              <div className="friend-details">
                <b>{searchResult.user.displayName}</b>
                <span dir="ltr">@{searchResult.user.username}</span>
              </div>

              {searchResult.connected
                ? <span className="status-chip">صديق</span>
                : searchResult.incoming?.status === 'pending'
                  ? <span className="status-chip">أرسل لك طلبًا</span>
                  : searchResult.outgoing?.status === 'pending'
                    ? <span className="status-chip">تم الإرسال</span>
                    : <button className="tiny-primary" onClick={sendRequest} disabled={sendingRequest}>＋ إضافة</button>
              }
            </div>
          )}

          <div className="subheading">
            <span>طلبات الصداقة</span>
            {pendingInbox.length > 0 && <b>{pendingInbox.length}</b>}
          </div>

          {pendingInbox.length === 0
            ? <p className="empty-small">لا توجد طلبات جديدة.</p>
            : pendingInbox.map((r) => (
              <div className="request-row" key={r.id}>
                <div className="avatar mini">{r.fromUsername?.slice(0, 1)?.toUpperCase() || '؟'}</div>
                <div className="friend-details">
                  <b>@{r.fromUsername}</b>
                  <span>طلب إضافتك</span>
                </div>
                <button className="tiny-primary" onClick={() => acceptRequest(r)}>قبول</button>
                <button className="tiny-ghost" onClick={() => rejectRequest(r)}>×</button>
              </div>
            ))
          }

          <div className="subheading">
            <span>قائمة أصدقائك</span>
            <span className="live-legend"><i /> متصل الآن</span>
          </div>

          {friends.length === 0
            ? (
              <div className="empty-state">
                <span>👋</span>
                <p>أضف أصدقاءك باسم المستخدم حتى تتمكنوا من اللعب معًا.</p>
              </div>
            )
            : friends.map((f) => {
              const online = f.onlineUntil?.toMillis?.() > Date.now();

              return (
                <div className="friend-row" key={f.uid}>
                  <Avatar name={f.displayName} online={online} />
                  <div className="friend-details">
                    <b>{f.displayName}</b>
                    <span dir="ltr">@{f.username}</span>
                  </div>
                  <span className={`friend-status ${online ? 'is-online' : ''}`}>
                    {online ? 'متصل' : 'غير متصل'}
                  </span>
                  <button className="tiny-primary" onClick={() => setActiveChat(f)}>💬 محادثة</button>
                  <button className="tiny-ghost" title="حذف الصديق" onClick={() => removeFriend(f.uid)}>⋯</button>
                </div>
              );
            })
          }

          {pendingOut.length > 0 && (
            <p className="pending-note">لديك {pendingOut.length} طلب صداقة قيد الانتظار.</p>
          )}
        </section>

        <section className="panel how-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">ابدأ في ثوانٍ</p>
              <h2>كيف تلعب؟</h2>
            </div>
            <span className="panel-icon">✦</span>
          </div>

          <div className="how-step">
            <span className="step-number">01</span>
            <div>
              <b>أنشئ غرفة خاصة</b>
              <p>اضغط «أنشئ غرفة» وسيظهر لك كود ورابط دعوة.</p>
            </div>
          </div>

          <div className="how-step">
            <span className="step-number">02</span>
            <div>
              <b>أرسل الرابط لأصحابك</b>
              <p>يدخل أصدقاؤك بالكود أو الرابط ويظهرون في الغرفة مباشرة.</p>
            </div>
          </div>

          <div className="how-step">
            <span className="step-number">03</span>
            <div>
              <b>ابدؤوا التحدي</b>
              <p>أجيبوا عن الأسئلة، اجمعوا النقاط، وتابعوا الدردشة في نفس الغرفة.</p>
            </div>
          </div>

          <div className="game-info">
            <span>🎯</span>
            <div>
              <b>تحدي المعلومات</b>
              <p>10 أسئلة متنوعة · حتى 8 لاعبين · 10 نقاط للإجابة الصحيحة</p>
            </div>
          </div>
        </section>
      </div>

      <div className="safety-strip">
        <span>🛡️</span>
        <p>الغرف بالدعوة فقط. لا تشارك بياناتك الشخصية، واستخدم الدردشة مع الأشخاص الذين تعرفهم.</p>
      </div>

      {activeChat && (
        <PrivateChat
          uid={uid}
          profile={profile}
          friend={activeChat}
          notify={notify}
          onClose={() => setActiveChat(null)}
        />
      )}
    </main>
  );
}

/* نافذة المحادثة الخاصة مع أزرار الاتصال */
function PrivateChat({ uid, profile, friend, notify, onClose }) {
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);
  const notifyRef = useRef(notify);

  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  const conversationId = [uid, friend.uid].sort().join('__');

  useEffect(() => {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );

    return onSnapshot(
      q,
      (s) => setMessages(s.docs.map((d) => ({ id: d.id, ...d.data() })).reverse()),
      (e) => notifyRef.current('تعذّر تحميل المحادثة. تحقق من قواعد Firestore.')
    );
  }, [conversationId]);

  const send = async (e) => {
    e.preventDefault();

    const text = messageText.trim();
    if (!text || text.length > 1000 || sending) return;

    setSending(true);

    try {
      await setDoc(
        doc(db, 'conversations', conversationId),
        {
          participants: [uid, friend.uid].sort(),
          updatedAt: serverTimestamp(),
          lastMessage: text,
          lastSenderUid: uid
        },
        { merge: true }
      );

      await addDoc(
        collection(db, 'conversations', conversationId, 'messages'),
        {
          fromUid: uid,
          toUid: friend.uid,
          text,
          createdAt: serverTimestamp()
        }
      );

      setMessageText('');
    } catch (e2) {
      notify('تعذّر إرسال الرسالة: ' + (e2.code || e2.message));
    } finally {
      setSending(false);
    }
  };

  const startCall = (type) => {
    window.dispatchEvent(
      new CustomEvent('lamma-start-call', { detail: { friend, type } })
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`محادثة مع ${friend.displayName}`}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9998,
        background: 'rgba(0,0,0,.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 12
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section style={{
        width: '100%',
        maxWidth: 480,
        height: 'min(650px,90vh)',
        background: 'var(--panel,#fff)',
        color: 'inherit',
        borderRadius: 18,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: '0 15px 50px rgba(0,0,0,.3)'
      }}>
        <header style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: 16,
          borderBottom: '1px solid rgba(128,128,128,.25)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Avatar name={friend.displayName} online={friend.onlineUntil?.toMillis?.() > Date.now()} />
            <div>
              <b>{friend.displayName}</b>
              <div style={{ fontSize: 12, opacity: .7 }} dir="ltr">@{friend.username}</div>
            </div>
          </div>
          <button type="button" className="tiny-ghost" onClick={onClose}>✕</button>
        </header>

        <div style={{
          display: 'flex',
          gap: 8,
          padding: '10px 12px',
          borderBottom: '1px solid rgba(128,128,128,.2)'
        }}>
          <button type="button" className="tiny-primary" onClick={() => startCall('audio')}>📞 اتصال صوتي</button>
          <button type="button" className="tiny-primary" onClick={() => startCall('video')}>🎥 اتصال فيديو</button>
        </div>

        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 10
        }}>
          {messages.length === 0
            ? (
              <div style={{ margin: 'auto', textAlign: 'center', opacity: .7 }}>
                <div style={{ fontSize: 32 }}>💬</div>
                <p>ابدأ محادثة خاصة مع {friend.displayName}.</p>
              </div>
            )
            : messages.map((m) => {
              const mine = m.fromUid === uid;

              return (
                <div
                  key={m.id}
                  style={{
                    alignSelf: mine ? 'flex-end' : 'flex-start',
                    maxWidth: '85%',
                    padding: '10px 13px',
                    borderRadius: 14,
                    background: mine ? 'var(--primary,#6555d9)' : 'rgba(128,128,128,.16)',
                    color: mine ? '#fff' : 'inherit',
                    overflowWrap: 'anywhere'
                  }}
                >
                  <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{m.text}</p>
                  <div style={{
                    fontSize: 10,
                    opacity: .7,
                    textAlign: 'end',
                    marginTop: 5
                  }}>
                    {timeLabel(m.createdAt)}
                  </div>
                </div>
              );
            })
          }
        </div>

        <form
          onSubmit={send}
          style={{
            display: 'flex',
            gap: 8,
            padding: 12,
            borderTop: '1px solid rgba(128,128,128,.25)'
          }}
        >
          <input
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            placeholder="اكتب رسالة خاصة..."
            maxLength={1000}
            style={{ flex: 1, minWidth: 0 }}
          />
          <button className="tiny-primary" type="submit" disabled={!messageText.trim() || sending}>
            {sending ? '...' : 'إرسال'}
          </button>
        </form>

        <p style={{ fontSize: 11, opacity: .65, textAlign: 'center', margin: '0 8px 10px' }}>
          محادثة خاصة بينكما. لا تشارك معلوماتك الشخصية.
        </p>
      </section>
    </div>
  );
}

/* مدير المكالمات: WebRTC + Firestore signaling */
function CallManager({ uid, profile, notify }) {
  const [incoming, setIncoming] = useState(null);
  const [active, setActive] = useState(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [remoteReady, setRemoteReady] = useState(false);

  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const callUnsubsRef = useRef([]);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const audioRef = useRef(null);

  const activeRef = useRef(null);
  const incomingRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);

  const changeActive = (value) => {
    const next = typeof value === 'function' ? value(activeRef.current) : value;
    activeRef.current = next;
    if (mountedRef.current) setActive(next);
  };

  const changeIncoming = (value) => {
    incomingRef.current = value;
    if (mountedRef.current) setIncoming(value);
  };

  const cleanup = () => {
    callUnsubsRef.current.forEach((u) => {
      try { u(); } catch {}
    });
    callUnsubsRef.current = [];

    if (peerRef.current) {
      try {
        peerRef.current.ontrack = null;
        peerRef.current.onicecandidate = null;
        peerRef.current.close();
      } catch {}
      peerRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }

    remoteStreamRef.current = null;
    pendingCandidatesRef.current = [];
    startingRef.current = false;

    changeActive(null);
    changeIncoming(null);

    if (mountedRef.current) {
      setRemoteReady(false);
      setMuted(false);
      setCameraOff(false);
    }
  };

  const flushCandidates = async (pc) => {
    if (!pc || !pc.remoteDescription) return;

    const queued = [...pendingCandidatesRef.current];
    pendingCandidatesRef.current = [];

    for (const candidate of queued) {
      if (peerRef.current !== pc) return;

      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (e) {
        console.warn('Queued ICE candidate:', e);
      }
    }
  };

  const addOrQueueCandidate = async (pc, data) => {
    if (!pc || peerRef.current !== pc) return;

    if (!pc.remoteDescription) {
      pendingCandidatesRef.current.push(data);
      return;
    }

    try {
      await pc.addIceCandidate(new RTCIceCandidate(data));
    } catch (e) {
      console.warn('ICE candidate:', e);
    }
  };

  const preparePeer = (callId, side) => {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    peerRef.current = pc;

    const remote = new MediaStream();
    remoteStreamRef.current = remote;

    pc.ontrack = (event) => {
      if (peerRef.current !== pc) return;

      const track = event.track;

      if (!remote.getTracks().some((t) => t.id === track.id)) {
        remote.addTrack(track);
      }

      setRemoteReady(true);
    };

    pc.onicecandidate = async (event) => {
      if (!event.candidate || peerRef.current !== pc) return;

      try {
        const candidatesPath = side === 'caller'
          ? 'callerCandidates'
          : 'calleeCandidates';

        await addDoc(
          collection(db, 'calls', callId, candidatesPath),
          event.candidate.toJSON()
        );
      } catch (e) {
        console.error('ICE candidate write:', e);
      }
    };

    return pc;
  };

  const listenForCandidates = (callId, collectionName, pc) => {
    const unsub = onSnapshot(
      collection(db, 'calls', callId, collectionName),
      (snap) => {
        snap.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          addOrQueueCandidate(pc, change.doc.data());
        });
      },
      (e) => console.error('ICE listener:', e)
    );

    callUnsubsRef.current.push(unsub);
  };

  useEffect(() => {
    mountedRef.current = true;

    const q = query(
      collection(db, 'calls'),
      where('calleeUid', '==', uid)
    );

    const unsub = onSnapshot(q, (snap) => {
      if (activeRef.current) return;

      const ringing = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((c) => c.status === 'ringing')
        .sort(
          (a, b) =>
            (b.createdAt?.toMillis?.() || 0) -
            (a.createdAt?.toMillis?.() || 0)
        );

      if (ringing.length && !incomingRef.current) {
        changeIncoming(ringing[0]);
      }

      if (
        incomingRef.current &&
        !ringing.some((c) => c.id === incomingRef.current.id)
      ) {
        changeIncoming(null);
      }
    }, (e) => console.error('Incoming calls listener:', e));

    return () => {
      mountedRef.current = false;
      unsub();
      cleanup();
    };
  }, [uid]);

  useEffect(() => {
    const handler = (event) => {
      beginOutgoing(event.detail.friend, event.detail.type);
    };

    window.addEventListener('lamma-start-call', handler);

    return () => window.removeEventListener('lamma-start-call', handler);
  }, [uid, profile]);

  useEffect(() => {
    if (!active?.id) return;

    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }

    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }

    if (
      active.type === 'audio' &&
      audioRef.current &&
      remoteStreamRef.current
    ) {
      audioRef.current.srcObject = remoteStreamRef.current;
    }
  }, [active, remoteReady]);

  const beginOutgoing = async (friend, type) => {
    if (startingRef.current || activeRef.current || incomingRef.current) {
      notify('لديك مكالمة أخرى قيد الاستخدام.');
      return;
    }

    if (!friend?.uid || friend.uid === uid) return;

    startingRef.current = true;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('المتصفح لا يدعم المكالمات أو يجب فتح الموقع عبر HTTPS.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === 'video'
      });

      localStreamRef.current = stream;

      const callRef = doc(collection(db, 'calls'));
      const pc = preparePeer(callRef.id, 'caller');

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      const offer = await pc.createOffer();

      await setDoc(callRef, {
        callerUid: uid,
        calleeUid: friend.uid,
        callerName: profile.displayName,
        calleeName: friend.displayName,
        type,
        status: 'ringing',
        offer: { type: offer.type, sdp: offer.sdp },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      await pc.setLocalDescription(offer);

      changeActive({
        id: callRef.id,
        type,
        peerName: friend.displayName,
        direction: 'outgoing',
        status: 'ringing'
      });

      listenForCandidates(callRef.id, 'calleeCandidates', pc);

      const unsub = onSnapshot(doc(db, 'calls', callRef.id), async (snap) => {
        if (peerRef.current !== pc) return;

        if (!snap.exists()) {
          cleanup();
          return;
        }

        const data = snap.data();

        if (
          data.status === 'accepted' &&
          data.answer &&
          !pc.currentRemoteDescription
        ) {
          try {
            await pc.setRemoteDescription(
              new RTCSessionDescription(data.answer)
            );

            await flushCandidates(pc);

            changeActive((current) =>
              current ? { ...current, status: 'connected' } : null
            );
          } catch (e) {
            notify('تعذّر إكمال الاتصال: ' + e.message);
            cleanup();
          }
        }

        if (['rejected', 'ended'].includes(data.status)) {
          notify(data.status === 'rejected' ? 'تم رفض المكالمة.' : 'انتهت المكالمة.');
          cleanup();
        }
      });

      callUnsubsRef.current.push(unsub);
    } catch (e) {
      cleanup();

      notify(
        e.name === 'NotAllowedError'
          ? 'لم تسمح باستخدام الميكروفون أو الكاميرا.'
          : (e.message || 'تعذّر بدء المكالمة.')
      );
    }
  };

  const acceptCall = async () => {
    const call = incomingRef.current;

    if (!call || startingRef.current || activeRef.current) return;

    startingRef.current = true;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('يجب فتح الموقع عبر HTTPS ومتصفح يدعم المكالمات.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.type === 'video'
      });

      localStreamRef.current = stream;

      const pc = preparePeer(call.id, 'callee');

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      await pc.setRemoteDescription(
        new RTCSessionDescription(call.offer)
      );

      await flushCandidates(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await updateDoc(doc(db, 'calls', call.id), {
        answer: { type: answer.type, sdp: answer.sdp },
        status: 'accepted',
        updatedAt: serverTimestamp()
      });

      changeActive({
        id: call.id,
        type: call.type,
        peerName: call.callerName,
        direction: 'incoming',
        status: 'connected'
      });

      changeIncoming(null);

      listenForCandidates(call.id, 'callerCandidates', pc);

      const unsub = onSnapshot(doc(db, 'calls', call.id), (snap) => {
        if (peerRef.current !== pc) return;

        if (
          !snap.exists() ||
          ['ended', 'rejected'].includes(snap.data().status)
        ) {
          notify('انتهت المكالمة.');
          cleanup();
        }
      });

      callUnsubsRef.current.push(unsub);
    } catch (e) {
      cleanup();

      notify(
        e.name === 'NotAllowedError'
          ? 'لم تسمح باستخدام الميكروفون أو الكاميرا.'
          : (e.message || 'تعذّر قبول المكالمة.')
      );
    }
  };

  const rejectCall = async () => {
    const call = incomingRef.current;
    if (!call) return;

    try {
      await updateDoc(doc(db, 'calls', call.id), {
        status: 'rejected',
        updatedAt: serverTimestamp()
      });
    } catch (e) {
      notify('تعذّر رفض المكالمة: ' + (e.code || e.message));
    }

    changeIncoming(null);
  };

  const endCall = async () => {
    const callId = activeRef.current?.id;

    if (callId) {
      try {
        await updateDoc(doc(db, 'calls', callId), {
          status: 'ended',
          updatedAt: serverTimestamp()
        });
      } catch (e) {
        console.error('End call:', e);
      }
    }

    cleanup();
  };

  const toggleMute = () => {
    const next = !muted;

    localStreamRef.current
      ?.getAudioTracks()
      .forEach((track) => { track.enabled = !next; });

    setMuted(next);
  };

  const toggleCamera = () => {
    const next = !cameraOff;

    localStreamRef.current
      ?.getVideoTracks()
      .forEach((track) => { track.enabled = !next; });

    setCameraOff(next);
  };

  return (
    <>
      {incoming && !active && (
        <div style={overlayStyle}>
          <section style={callCardStyle}>
            <div style={{ fontSize: 38 }}>
              {incoming.type === 'video' ? '🎥' : '📞'}
            </div>

            <h2>
              مكالمة {incoming.type === 'video' ? 'مرئية' : 'صوتية'} واردة
            </h2>

            <p>{incoming.callerName || 'صديقك'} يتصل بك</p>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button className="tiny-primary" onClick={acceptCall}>قبول</button>
              <button className="tiny-ghost" onClick={rejectCall}>رفض</button>
            </div>

            <p style={{ fontSize: 11, opacity: .65 }}>
              لن يعمل الميكروفون أو الكاميرا إلا بعد الضغط على قبول.
            </p>
          </section>
        </div>
      )}

      {active && (
        <div style={overlayStyle}>
          <section style={{ ...callCardStyle, width: 'min(94vw,520px)' }}>
            <h2>{active.type === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية'}</h2>
            <p>{active.peerName}</p>

            {active.type === 'video' && (
              <div style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8
              }}>
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  style={{
                    width: '100%',
                    background: '#111',
                    borderRadius: 12,
                    minHeight: 130
                  }}
                />

                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  style={{
                    width: '100%',
                    background: '#222',
                    borderRadius: 12,
                    minHeight: 130
                  }}
                />
              </div>
            )}

            {active.type === 'audio' && <audio ref={audioRef} autoPlay />}

            {active.status === 'ringing' && <p>جارٍ الاتصال… انتظر رد صديقك.</p>}
            {active.status === 'connected' && <p>المكالمة متصلة</p>}

            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              justifyContent: 'center',
              marginTop: 12
            }}>
              <button className="tiny-ghost" onClick={toggleMute}>
                {muted ? 'تشغيل الميكروفون' : 'كتم الميكروفون'}
              </button>

              {active.type === 'video' && (
                <button className="tiny-ghost" onClick={toggleCamera}>
                  {cameraOff ? 'تشغيل الكاميرا' : 'إيقاف الكاميرا'}
                </button>
              )}

              <button className="tiny-primary" onClick={endCall}>
                إنهاء المكالمة
              </button>
            </div>

            <p style={{ fontSize: 11, opacity: .65 }}>
              لا يتم تسجيل المكالمة. قد لا تتصل بعض الشبكات دون إعداد TURN إضافي.
            </p>
          </section>
        </div>
      )}
    </>
  );
}

const overlayStyle = {
  position: 'fixed',
  inset: 0,
  zIndex: 10001,
  background: 'rgba(0,0,0,.78)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 14
};

const callCardStyle = {
  background: 'var(--panel,#fff)',
  color: 'inherit',
  borderRadius: 18,
  padding: 22,
  textAlign: 'center',
  width: 'min(92vw,400px)',
  boxShadow: '0 15px 50px rgba(0,0,0,.35)'
};

function RoomView({ code, uid, profile, notify, onLeave }) {
  const [room, setRoom] = useState(null);
  const [players, setPlayers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [chatText, setChatText] = useState('');
  const [selected, setSelected] = useState(null);
  const [roomError, setRoomError] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    const a = onSnapshot(
      doc(db, 'rooms', code),
      (s) => {
        if (!s.exists()) {
          setRoomError('تم إغلاق هذه الغرفة.');
          setRoom(null);
          setLoading(false);
          return;
        }

        setRoom({ id: s.id, ...s.data() });
        setLoading(false);
      },
      (e) => {
        setRoomError(e.message);
        setLoading(false);
      }
    );

    const b = onSnapshot(
      collection(db, 'rooms', code, 'players'),
      (s) => setPlayers(s.docs.map((d) => ({ id: d.id, ...d.data() })))
    );

    const c = onSnapshot(
      query(
        collection(db, 'rooms', code, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(80)
      ),
      (s) => setMessages(s.docs.map((d) => ({ id: d.id, ...d.data() })).reverse())
    );

    const d = onSnapshot(
      collection(db, 'rooms', code, 'answers'),
      (s) => setAnswers(s.docs.map((x) => ({ id: x.id, ...x.data() })))
    );

    return () => { a(); b(); c(); d(); };
  }, [code]);

  useEffect(() => {
    setSelected(null);
  }, [room?.questionIndex]);

  const isHost = room?.hostUid === uid;
  const question = room?.gameStatus === 'running'
    ? QUESTIONS[room.questionIndex]
    : null;

  const currentAnswers = answers.filter(
    (x) => Number(x.questionIndex) === room?.questionIndex
  );

  const myAnswer = currentAnswers.find((x) => x.uid === uid);

  const sortedPlayers = [...players].sort(
    (a, b) => (room?.scores?.[b.uid] || 0) - (room?.scores?.[a.uid] || 0)
  );

  const copyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${code}`;

    try {
      await navigator.clipboard.writeText(url);
      notify('تم نسخ رابط الدعوة.');
    } catch {
      notify(`كود الغرفة: ${code}`);
    }
  };

  const sendMessage = async (e) => {
    e.preventDefault();

    const text = chatText.trim();
    if (!text || text.length > 300) return;

    setChatText('');

    try {
      await addDoc(collection(db, 'rooms', code, 'messages'), {
        uid,
        username: profile.username,
        displayName: profile.displayName,
        text,
        createdAt: serverTimestamp()
      });
    } catch (x) {
      notify(x.message || 'تعذّر إرسال الرسالة.');
      setChatText(text);
    }
  };

  const startGame = async () => {
    setActionBusy(true);

    try {
      const scores = Object.fromEntries(players.map((p) => [p.uid, 0]));

      await updateDoc(doc(db, 'rooms', code), {
        gameStatus: 'running',
        questionIndex: 0,
        scores,
        startedAt: serverTimestamp()
      });
    } catch (x) {
      notify(x.message || 'تعذّر بدء اللعبة.');
    } finally {
      setActionBusy(false);
    }
  };

  const submitAnswer = async (index) => {
    if (myAnswer || !question) return;

    setSelected(index);

    try {
      await setDoc(
        doc(db, 'rooms', code, 'answers', `${room.questionIndex}_${uid}`),
        {
          uid,
          questionIndex: String(room.questionIndex),
          selectedIndex: index,
          createdAt: serverTimestamp()
        }
      );
    } catch (x) {
      setSelected(null);
      notify(x.message || 'تعذّر تسجيل إجابتك.');
    }
  };

  const nextQuestion = async () => {
    if (!isHost || !room) return;

    setActionBusy(true);

    try {
      const scores = { ...(room.scores || {}) };

      currentAnswers.forEach((a) => {
        if (a.selectedIndex === QUESTIONS[room.questionIndex].answer) {
          scores[a.uid] = (scores[a.uid] || 0) + 10;
        }
      });

      const next = room.questionIndex + 1;

      if (next >= QUESTIONS.length) {
        await updateDoc(doc(db, 'rooms', code), {
          gameStatus: 'finished',
          scores,
          finishedAt: serverTimestamp()
        });
      } else {
        await updateDoc(doc(db, 'rooms', code), {
          questionIndex: next,
          scores
        });
      }
    } catch (x) {
      notify(x.message || 'تعذّر الانتقال للسؤال التالي.');
    } finally {
      setActionBusy(false);
    }
  };

  const backToLobby = async () => {
    if (!isHost) return;

    setActionBusy(true);

    try {
      const s = await getDocs(collection(db, 'rooms', code, 'answers'));

      await Promise.all(s.docs.map((d) => deleteDoc(d.ref)));

      await updateDoc(doc(db, 'rooms', code), {
        gameStatus: 'lobby',
        questionIndex: 0,
        scores: {}
      });
    } catch (x) {
      notify(x.message || 'تعذّر إعادة الغرفة.');
    } finally {
      setActionBusy(false);
    }
  };

  const leave = async () => {
    if (!room) {
      onLeave();
      return;
    }

    setActionBusy(true);

    try {
      const others = players.filter((p) => p.uid !== uid);

      if (isHost && others.length) {
        await updateDoc(doc(db, 'rooms', code), {
          hostUid: others[0].uid,
          hostUsername: others[0].username,
          hostName: others[0].displayName
        });
      }

      await deleteDoc(doc(db, 'rooms', code, 'players', uid));

      if (isHost && !others.length) {
        await deleteDoc(doc(db, 'rooms', code));
      }

      onLeave();
    } catch (x) {
      notify(x.message || 'تعذّر مغادرة الغرفة.');
      setActionBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="center-screen compact">
        <div className="brand-mark large pulse">ل</div>
        <h2>ندخل الغرفة...</h2>
      </div>
    );
  }

  if (roomError || !room) {
    return (
      <div className="center-screen compact">
        <div className="error-icon">!</div>
        <h2>{roomError || 'الغرفة غير متاحة'}</h2>
        <button className="primary-btn" onClick={onLeave}>العودة للرئيسية</button>
      </div>
    );
  }

  return (
    <main className="room-layout">
      <div className="room-topline">
        <button className="back-btn" onClick={leave} disabled={actionBusy}>← مغادرة الغرفة</button>

        <div className="room-code">
          <span>كود الغرفة</span>
          <b dir="ltr">{code}</b>
          <button onClick={copyInvite}>⧉</button>
        </div>
      </div>

      <div className="room-grid">
        <section className="game-panel">
          <div className="game-panel-head">
            <div>
              <p className="eyebrow">غرفة خاصة</p>
              <h1>
                {room.gameStatus === 'lobby'
                  ? 'استعدوا للتحدي!'
                  : room.gameStatus === 'finished'
                    ? 'انتهت اللعبة!'
                    : 'تحدي المعلومات'}
              </h1>
            </div>

            <span className="game-badge">
              {room.gameStatus === 'lobby'
                ? 'بانتظار البداية'
                : room.gameStatus === 'finished'
                  ? 'النتائج النهائية'
                  : `السؤال ${room.questionIndex + 1} / ${QUESTIONS.length}`}
            </span>
          </div>

          {room.gameStatus === 'lobby' && (
            <div className="lobby-content">
              <div className="lobby-illustration">
                <span>✦</span>
                <div className="big-cup">🏆</div>
                <span>✧</span>
              </div>

              <h2>كل أصحابك وصلوا؟</h2>
              <p className="muted">
                شارك كود الغرفة مع أصدقائك. عندما يصبح الجميع جاهزًا، يبدأ المضيف التحدي.
              </p>

              <div className="room-player-chips">
                {players.map((p) => (
                  <span key={p.uid} className="player-chip">
                    <i />
                    {p.displayName}
                    {p.uid === room.hostUid && ' · المضيف'}
                  </span>
                ))}
              </div>

              {isHost
                ? (
                  <button
                    className="primary-btn start-btn"
                    onClick={startGame}
                    disabled={actionBusy || !players.length}
                  >
                    {actionBusy ? 'جارٍ البدء...' : 'ابدأ التحدي ←'}
                  </button>
                )
                : (
                  <p className="waiting-note">
                    <span className="loading-dot" />
                    ننتظر المضيف ليبدأ اللعبة...
                  </p>
                )
              }

              <p className="small-note">يمكن أن تضم الغرفة حتى 8 لاعبين.</p>
            </div>
          )}

          {room.gameStatus === 'running' && question && (
            <div className="question-area">
              <div className="question-progress">
                {QUESTIONS.map((_, i) => (
                  <span key={i} className={i <= room.questionIndex ? 'done' : ''} />
                ))}
              </div>

              <div className="question-number">السؤال {room.questionIndex + 1}</div>
              <h2 className="question-title">{question.q}</h2>

              <div className="answers-grid">
                {question.options.map((option, i) => (
                  <button
                    key={option}
                    className={`answer-option ${myAnswer?.selectedIndex === i || selected === i ? 'chosen' : ''}`}
                    disabled={Boolean(myAnswer) || selected !== null}
                    onClick={() => submitAnswer(i)}
                  >
                    <span className="answer-letter">{['أ', 'ب', 'ج', 'د'][i]}</span>
                    {option}
                  </button>
                ))}
              </div>

              {myAnswer
                ? <p className="answer-feedback">✓ تم تسجيل إجابتك. ننتظر بقية اللاعبين.</p>
                : <p className="muted small-center">اختر إجابة واحدة فقط؛ لن تستطيع تغييرها بعد الإرسال.</p>
              }

              <div className="round-footer">
                <span>أجاب {currentAnswers.length} من {players.length}</span>

                {isHost && (
                  <button
                    className="secondary-btn"
                    onClick={nextQuestion}
                    disabled={actionBusy}
                  >
                    {actionBusy
                      ? '...'
                      : room.questionIndex === QUESTIONS.length - 1
                        ? 'إنهاء وعرض النتائج'
                        : 'السؤال التالي ←'}
                  </button>
                )}
              </div>
            </div>
          )}

          {room.gameStatus === 'finished' && (
            <div className="results-area">
              <div className="winner-cup">🏆</div>
              <h2>أحسنتم يا أبطال!</h2>
              <p className="muted">هذه نتيجة الجولة. صاحب أعلى نقاط هو الفائز.</p>

              <div className="leaderboard">
                {sortedPlayers.map((p, i) => (
                  <div className={`leader-row ${i === 0 ? 'winner-row' : ''}`} key={p.uid}>
                    <span className="rank">{i === 0 ? '👑' : `#${i + 1}`}</span>
                    <Avatar name={p.displayName} />
                    <b>{p.displayName}{p.uid === uid ? ' (أنت)' : ''}</b>
                    <strong>{room.scores?.[p.uid] || 0} <small>نقطة</small></strong>
                  </div>
                ))}
              </div>

              {isHost
                ? (
                  <button
                    className="primary-btn start-btn"
                    onClick={backToLobby}
                    disabled={actionBusy}
                  >
                    {actionBusy ? 'جارٍ التجهيز...' : 'العبوا مرة أخرى ↻'}
                  </button>
                )
                : <p className="waiting-note">المضيف يمكنه بدء جولة جديدة.</p>
              }
            </div>
          )}
        </section>

        <aside className="room-side">
          <section className="side-card players-card">
            <div className="side-heading">
              <h3>اللاعبون</h3>
              <span>{players.length}/8</span>
            </div>

            {sortedPlayers.map((p) => (
              <div className="player-line" key={p.uid}>
                <Avatar name={p.displayName} online />
                <div className="friend-details">
                  <b>{p.displayName}{p.uid === uid ? ' (أنت)' : ''}</b>
                  <span>{p.uid === room.hostUid ? 'المضيف' : 'لاعب'}</span>
                </div>
                <strong className="player-score">{room.scores?.[p.uid] || 0}</strong>
              </div>
            ))}
          </section>

          <section className="side-card chat-card">
            <div className="side-heading">
              <h3>دردشة الغرفة</h3>
              <span className="live-legend"><i /> مباشرة</span>
            </div>

            <div className="chat-messages">
              {messages.length === 0
                ? (
                  <div className="chat-empty">
                    <span>💬</span>
                    <p>ابدأوا الكلام، رسائلكم تظهر هنا للجميع داخل الغرفة.</p>
                  </div>
                )
                : messages.map((m) => (
                  <div className={`chat-message ${m.uid === uid ? 'mine' : ''}`} key={m.id}>
                    <div className="chat-meta">
                      <b>{m.uid === uid ? 'أنت' : m.displayName || `@${m.username}`}</b>
                      <time>{timeLabel(m.createdAt)}</time>
                    </div>
                    <p>{m.text}</p>
                  </div>
                ))
              }
            </div>

            <form className="chat-form" onSubmit={sendMessage}>
              <input
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="اكتب رسالة..."
                maxLength={300}
              />
              <button disabled={!chatText.trim()} aria-label="إرسال">➤</button>
            </form>

            <p className="chat-warning">رسائل نصية فقط · لا تشارك معلوماتك الخاصة.</p>
          </section>
        </aside>
      </div>
    </main>
  );
}

function Avatar({ name, online = false }) {
  const letter = (name || '?').trim().slice(0, 1);
  return <span className={`avatar ${online ? 'avatar-online' : ''}`}>{letter}</span>;
}

export default App;

  };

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
    if (!/^[A-Z2-9]{6}$/.test(code)) throw new Error('اكتب كود الغرفة المكوّن من 6 أحرف أو أرقام.');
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
      await setDoc(roomRef, { code, hostUid: user.uid, hostUsername: profile.username, hostName: profile.displayName, gameStatus: 'lobby', questionIndex: 0, scores: {}, createdAt: serverTimestamp(), maxPlayers: 8 });
      await setDoc(doc(db, 'rooms', code, 'players', user.uid), { uid: user.uid, username: profile.username, displayName: profile.displayName, joinedAt: serverTimestamp() });
      openRoom(code); return;
    }
    throw new Error('تعذّر إنشاء كود غرفة جديد. حاول مرة أخرى.');
  };

  if (!firebaseConfigured) return <SetupScreen />;
  if (boot === 'loading') return <LoadingScreen />;
  if (boot === 'error') return <ErrorScreen message={bootError} />;
  if (!profile) return <ProfileSetup onSubmit={finishProfile} />;

  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={() => { setPage('home'); setRoomCode(''); window.history.replaceState({}, '', window.location.pathname); }} aria-label="العودة للرئيسية"><span className="brand-mark">ل</span><span>لَمّة</span></button>
      <div className="topbar-right"><span className="online-dot" /><span className="top-user">{profile.displayName}</span><span className="top-handle">@{profile.username}</span></div>
    </header>
    {page === 'room' && roomCode
      ? <RoomView key={roomCode} code={roomCode} uid={user.uid} profile={profile} notify={notify} onLeave={() => { setPage('home'); setRoomCode(''); window.history.replaceState({}, '', window.location.pathname); }} />
      : <HomeView uid={user.uid} profile={profile} notify={notify} onCreate={createRoom} onJoin={enterRoom} />}
    <CallManager uid={user.uid} profile={profile} notify={notify} />
    {toast && <div className="toast" role="status">{toast}</div>}
    <footer className="site-footer">لَمّة · العبوا باحترام، وخلي التحديات آمنة وممتعة للجميع.</footer>
  </div>;
}

function SetupScreen() {
  return <div className="setup-page"><div className="setup-card"><div className="brand-mark large">ل</div><p className="eyebrow">لعبة الأصدقاء أونلاين</p><h1>أهلًا بك في <span>لَمّة</span></h1><p className="muted">ملفات اللعبة جاهزة، لكن يلزم ربطها بمشروع Firebase مجاني حتى تعمل الحسابات والغرف والدردشة المباشرة على الإنترنت.</p><div className="setup-steps"><div><b>1</b><span>أنشئ مشروعًا من <a href="https://console.firebase.google.com/" target="_blank" rel="noreferrer">Firebase Console</a>.</span></div><div><b>2</b><span>فعّل تسجيل الدخول المجهول Anonymous وأنشئ قاعدة Firestore.</span></div><div><b>3</b><span>انسخ مفاتيح تطبيق الويب إلى ملف <code>.env.local</code> ثم انشر الموقع.</span></div></div><p className="small-note">ستجد الخطوات كاملة، مع قواعد حماية قاعدة البيانات، في ملف README داخل المشروع.</p></div></div>;
}
function LoadingScreen() { return <div className="center-screen"><div className="brand-mark large pulse">ل</div><h2>نجهّز لَمّة...</h2><p className="muted">نتصل بحسابك الآن</p></div>; }
function ErrorScreen({ message }) { return <div className="center-screen"><div className="error-icon">!</div><h2>حدثت مشكلة في الاتصال</h2><p className="muted">{message}</p><button className="primary-btn" onClick={() => window.location.reload()}>إعادة المحاولة</button></div>; }

function ProfileSetup({ onSubmit }) {
  const [name, setName] = useState(''), [username, setUsername] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const submit = async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await onSubmit(name, username); } catch (x) { setError(x.message || 'تعذّر إنشاء الملف الشخصي.'); } finally { setBusy(false); } };
  return <div className="setup-page"><form className="profile-card" onSubmit={submit}><div className="brand-mark large">ل</div><p className="eyebrow">خطوة واحدة ونبدأ</p><h1>أنشئ اسمك في لَمّة</h1><p className="muted">أصدقاؤك سيجدونك عن طريق اسم المستخدم الذي تختاره.</p><label>الاسم الظاهر<input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: علي" maxLength={20} required /></label><label>اسم المستخدم<input dir="ltr" value={username} onChange={(e) => setUsername(cleanUsername(e.target.value))} placeholder="ali_2026" maxLength={16} required /></label><p className="hint">3–16 حرفًا إنجليزيًا أو رقمًا أو شرطة سفلية (_)؛ بدون مسافات.</p>{error && <p className="error-text">{error}</p>}<button className="primary-btn full" disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'ابدأ اللعب'}</button><p className="privacy-note">لا تكتب اسمك الكامل أو رقم هاتفك أو عنوانك. الحساب محفوظ على هذا المتصفح.</p></form></div>;
}

function HomeView({ uid, profile, notify, onCreate, onJoin }) {
  const [joinCode, setJoinCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [search, setSearch] = useState(''), [searching, setSearching] = useState(false), [searchResult, setSearchResult] = useState(null);
  const [friendRequests, setFriendRequests] = useState([]), [inbox, setInbox] = useState([]), [friends, setFriends] = useState([]);
  const [sendingRequest, setSendingRequest] = useState(false), [activeChat, setActiveChat] = useState(null);
  useEffect(() => {
    const a = onSnapshot(query(collection(db, 'friendRequests'), where('fromUid', '==', uid)), (s) => setFriendRequests(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => notify('تعذّر تحميل الطلبات: ' + (e.code || e.message)));
    const b = onSnapshot(query(collection(db, 'friendRequests'), where('toUid', '==', uid)), (s) => setInbox(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => notify('تعذّر تحميل الطلبات: ' + (e.code || e.message)));
    return () => { a(); b(); };
  }, [uid]);
  const acceptedIds = useMemo(() => [...new Set([...friendRequests, ...inbox].filter((x) => x.status === 'accepted').map((x) => x.fromUid === uid ? x.toUid : x.fromUid))], [friendRequests, inbox, uid]);
  useEffect(() => {
    setFriends([]);
    const unsubs = acceptedIds.map((friendUid) => onSnapshot(doc(db, 'profiles', friendUid), (s) => setFriends((old) => { const rest = old.filter((x) => x.uid !== friendUid); return s.exists() ? [...rest, { uid: friendUid, ...s.data() }] : rest; })));
    return () => unsubs.forEach((u) => u());
  }, [acceptedIds.join('|')]);

  const findFriend = async (e) => {
    e.preventDefault(); const handle = cleanUsername(search);
    if (!/^[a-z0-9_]{3,16}$/.test(handle)) { setSearchResult({ error: 'اكتب اسم مستخدم صحيحًا.' }); return; }
    setSearching(true); setSearchResult(null);
    try {
      const us = await getDoc(doc(db, 'usernames', handle));
      if (!us.exists()) { setSearchResult({ error: 'لم نعثر على اسم المستخدم هذا.' }); return; }
      const targetUid = us.data().uid;
      if (targetUid === uid) { setSearchResult({ error: 'هذا اسم المستخدم الخاص بك.' }); return; }
      const ps = await getDoc(doc(db, 'profiles', targetUid));
      if (!ps.exists()) { setSearchResult({ error: 'هذا الحساب غير متاح حاليًا.' }); return; }
      setSearchResult({ user: { uid: targetUid, ...ps.data() }, connected: acceptedIds.includes(targetUid), outgoing: friendRequests.find((r) => r.toUid === targetUid), incoming: inbox.find((r) => r.fromUid === targetUid) });
    } catch (x) { setSearchResult({ error: 'تعذّر البحث: ' + (x.code || x.message) }); } finally { setSearching(false); }
  };
  const sendRequest = async () => {
    const target = searchResult?.user; if (!target || sendingRequest) return; setSendingRequest(true);
    try {
      const q1 = query(collection(db, 'friendRequests'), where('fromUid', '==', uid), where('toUid', '==', target.uid), limit(1));
      const q2 = query(collection(db, 'friendRequests'), where('fromUid', '==', target.uid), where('toUid', '==', uid), limit(1));
      const [a, b] = await Promise.all([getDocs(q1), getDocs(q2)]);
      if (!a.empty || !b.empty) { notify('يوجد طلب صداقة سابق بالفعل.'); return; }
      await addDoc(collection(db, 'friendRequests'), { fromUid: uid, toUid: target.uid, fromUsername: profile.username, toUsername: target.username, status: 'pending', createdAt: serverTimestamp() });
      setSearchResult((p) => ({ ...p, outgoing: { status: 'pending' } })); notify('تم إرسال طلب الصداقة.');
    } catch (x) { notify('فشل إرسال الطلب: ' + (x.code || x.message)); } finally { setSendingRequest(false); }
  };
  const acceptRequest = async (r) => {
    try {
      await updateDoc(doc(db, 'friendRequests', r.id), { status: 'accepted', acceptedAt: serverTimestamp() });
      const common = { requestId: r.id, createdAt: serverTimestamp() };
      await setDoc(doc(db, 'friendships', r.fromUid, 'friends', r.toUid), { ...common, ownerUid: r.fromUid, friendUid: r.toUid });
      await setDoc(doc(db, 'friendships', r.toUid, 'friends', r.fromUid), { ...common, ownerUid: r.toUid, friendUid: r.fromUid });
      notify('أصبحتما صديقين ويمكنكما المحادثة والاتصال.');
    } catch (x) { notify('تعذّر قبول الطلب: ' + (x.code || x.message)); }
  };
  const rejectRequest = async (r) => { try { await deleteDoc(doc(db, 'friendRequests', r.id)); notify('تم حذف الطلب.'); } catch (x) { notify('تعذّر حذف الطلب: ' + (x.code || x.message)); } };
  const removeFriend = async (friendUid) => {
    try {
      const ref = doc(db, 'friendships', uid, 'friends', friendUid); if ((await getDoc(ref)).exists()) await deleteDoc(ref);
      const req = [...friendRequests, ...inbox].find((r) => r.status === 'accepted' && ((r.fromUid === uid && r.toUid === friendUid) || (r.fromUid === friendUid && r.toUid === uid)));
      if (req) await deleteDoc(doc(db, 'friendRequests', req.id));
      notify('تم حذف الصديق من قائمتك.');
    } catch (x) { notify('تعذّر حذف الصديق: ' + (x.code || x.message)); }
  };
  const create = async () => { setBusy(true); setError(''); try { await onCreate(); } catch (x) { setError(x.message); } finally { setBusy(false); } };
  const join = async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await onJoin(joinCode); } catch (x) { setError(x.message); } finally { setBusy(false); } };
  const pendingInbox = inbox.filter((x) => x.status === 'pending'), pendingOut = friendRequests.filter((x) => x.status === 'pending');

  return <main className="home-layout">
    <section className="hero-card"><div className="hero-copy"><p className="eyebrow">وقت اللمة بدأ</p><h1>اجمع أصحابك،<br /><span>والتحدي علينا!</span></h1><p className="hero-sub">غرفة خاصة، أسئلة سريعة، دردشة مباشرة، ونقاط تكشف مين بطل الشلة.</p><div className="hero-actions"><button className="primary-btn" onClick={create} disabled={busy}>{busy ? 'جارٍ إنشاء الغرفة...' : '＋ أنشئ غرفة'}</button><form className="join-form" onSubmit={join}><input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="كود الغرفة" maxLength={6} dir="ltr" /><button className="secondary-btn" disabled={busy || joinCode.length !== 6}>دخول</button></form></div>{error && <p className="error-text">{error}</p>}</div><div className="hero-art" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="floating-card card-a">⚡ أسرع إجابة</div><div className="floating-card card-b">🏆 نقاط ومنافسة</div><div className="game-token">ل</div><span className="spark spark-a">✦</span><span className="spark spark-b">✧</span></div></section>
    <div className="content-grid">
      <section className="panel friends-panel"><div className="panel-heading"><div><p className="eyebrow">العبوا سوا</p><h2>الأصدقاء <span className="count-pill">{friends.length}</span></h2></div><span className="panel-icon">♧</span></div>
        <form className="search-form" onSubmit={findFriend}><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث باسم المستخدم" dir="ltr" /><button className="icon-btn" disabled={searching} aria-label="بحث">⌕</button></form>
        {searchResult?.error && <p className="inline-message">{searchResult.error}</p>}
        {searchResult?.user && <div className="search-result"><Avatar name={searchResult.user.displayName} /><div className="friend-details"><b>{searchResult.user.displayName}</b><span dir="ltr">@{searchResult.user.username}</span></div>{searchResult.connected ? <span className="status-chip">صديق</span> : searchResult.incoming?.status === 'pending' ? <span className="status-chip">أرسل لك طلبًا</span> : searchResult.outgoing?.status === 'pending' ? <span className="status-chip">تم الإرسال</span> : <button className="tiny-primary" onClick={sendRequest} disabled={sendingRequest}>＋ إضافة</button>}</div>}
        <div className="subheading"><span>طلبات الصداقة</span>{pendingInbox.length > 0 && <b>{pendingInbox.length}</b>}</div>
        {pendingInbox.length === 0 ? <p className="empty-small">لا توجد طلبات جديدة.</p> : pendingInbox.map((r) => <div className="request-row" key={r.id}><div className="avatar mini">{r.fromUsername?.slice(0, 1)?.toUpperCase() || '؟'}</div><div className="friend-details"><b>@{r.fromUsername}</b><span>طلب إضافتك</span></div><button className="tiny-primary" onClick={() => acceptRequest(r)}>قبول</button><button className="tiny-ghost" onClick={() => rejectRequest(r)}>×</button></div>)}
        <div className="subheading"><span>قائمة أصدقائك</span><span className="live-legend"><i /> متصل الآن</span></div>
        {friends.length === 0 ? <div className="empty-state"><span>👋</span><p>أضف أصدقاءك باسم المستخدم حتى تتمكنوا من اللعب معًا.</p></div> : friends.map((f) => { const online = f.onlineUntil?.toMillis?.() > Date.now(); return <div className="friend-row" key={f.uid}><Avatar name={f.displayName} online={online} /><div className="friend-details"><b>{f.displayName}</b><span dir="ltr">@{f.username}</span></div><span className={`friend-status ${online ? 'is-online' : ''}`}>{online ? 'متصل' : 'غير متصل'}</span><button className="tiny-primary" onClick={() => setActiveChat(f)}>💬 محادثة</button><button className="tiny-ghost" title="حذف الصديق" onClick={() => removeFriend(f.uid)}>⋯</button></div>; })}
        {pendingOut.length > 0 && <p className="pending-note">لديك {pendingOut.length} طلب صداقة قيد الانتظار.</p>}
      </section>
      <section className="panel how-panel"><div className="panel-heading"><div><p className="eyebrow">ابدأ في ثوانٍ</p><h2>كيف تلعب؟</h2></div><span className="panel-icon">✦</span></div><div className="how-step"><span className="step-number">01</span><div><b>أنشئ غرفة خاصة</b><p>اضغط «أنشئ غرفة» وسيظهر لك كود ورابط دعوة.</p></div></div><div className="how-step"><span className="step-number">02</span><div><b>أرسل الرابط لأصحابك</b><p>يدخل أصدقاؤك بالكود أو الرابط ويظهرون في الغرفة مباشرة.</p></div></div><div className="how-step"><span className="step-number">03</span><div><b>ابدؤوا التحدي</b><p>أجيبوا عن الأسئلة، اجمعوا النقاط، وتابعوا الدردشة في نفس الغرفة.</p></div></div><div className="game-info"><span>🎯</span><div><b>تحدي المعلومات</b><p>10 أسئلة متنوعة · حتى 8 لاعبين · 10 نقاط للإجابة الصحيحة</p></div></div></section>
    </div>
    <div className="safety-strip"><span>🛡️</span><p>الغرف بالدعوة فقط. لا تشارك بياناتك الشخصية، واستخدم الدردشة مع الأشخاص الذين تعرفهم.</p></div>
    {activeChat && <PrivateChat uid={uid} profile={profile} friend={activeChat} notify={notify} onClose={() => setActiveChat(null)} />}
  </main>;
}

/* نافذة المحادثة الخاصة مع أزرار الاتصال */
function PrivateChat({ uid, profile, friend, notify, onClose }) {
  const [messages, setMessages] = useState([]), [messageText, setMessageText] = useState(''), [sending, setSending] = useState(false);
  const notifyRef = useRef(notify);
  useEffect(() => { notifyRef.current = notify; }, [notify]);
  const conversationId = [uid, friend.uid].sort().join('__');
  useEffect(() => {
    const q = query(collection(db, 'conversations', conversationId, 'messages'), orderBy('createdAt', 'desc'), limit(100));
    return onSnapshot(q, (s) => setMessages(s.docs.map((d) => ({ id: d.id, ...d.data() })).reverse()), (e) => notifyRef.current('تعذّر تحميل المحادثة. تحقق من قواعد Firestore.'));
  }, [conversationId]);
  const send = async (e) => {
    e.preventDefault(); const text = messageText.trim(); if (!text || text.length > 1000 || sending) return; setSending(true);
    try {
      await setDoc(doc(db, 'conversations', conversationId), { participants: [uid, friend.uid].sort(), updatedAt: serverTimestamp(), lastMessage: text, lastSenderUid: uid }, { merge: true });
      await addDoc(collection(db, 'conversations', conversationId, 'messages'), { fromUid: uid, toUid: friend.uid, text, createdAt: serverTimestamp() }); setMessageText('');
    } catch (e2) { notify('تعذّر إرسال الرسالة: ' + (e2.code || e2.message)); } finally { setSending(false); }
  };
  const startCall = (type) => window.dispatchEvent(new CustomEvent('lamma-start-call', { detail: { friend, type } }));
  return <div role="dialog" aria-modal="true" aria-label={`محادثة مع ${friend.displayName}`} style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'rgba(0,0,0,.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <section style={{ width: '100%', maxWidth: 480, height: 'min(650px,90vh)', background: 'var(--panel,#fff)', color: 'inherit', borderRadius: 18, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 15px 50px rgba(0,0,0,.3)' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 16, borderBottom: '1px solid rgba(128,128,128,.25)' }}><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Avatar name={friend.displayName} online={friend.onlineUntil?.toMillis?.() > Date.now()} /><div><b>{friend.displayName}</b><div style={{ fontSize: 12, opacity: .7 }} dir="ltr">@{friend.username}</div></div></div><button type="button" className="tiny-ghost" onClick={onClose}>✕</button></header>
      <div style={{ display: 'flex', gap: 8, padding: '10px 12px', borderBottom: '1px solid rgba(128,128,128,.2)' }}><button type="button" className="tiny-primary" onClick={() => startCall('audio')}>📞 اتصال صوتي</button><button type="button" className="tiny-primary" onClick={() => startCall('video')}>🎥 اتصال فيديو</button></div>
      <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {messages.length === 0 ? <div style={{ margin: 'auto', textAlign: 'center', opacity: .7 }}><div style={{ fontSize: 32 }}>💬</div><p>ابدأ محادثة خاصة مع {friend.displayName}.</p></div> : messages.map((m) => { const mine = m.fromUid === uid; return <div key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', padding: '10px 13px', borderRadius: 14, background: mine ? 'var(--primary,#6555d9)' : 'rgba(128,128,128,.16)', color: mine ? '#fff' : 'inherit', overflowWrap: 'anywhere' }}><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{m.text}</p><div style={{ fontSize: 10, opacity: .7, textAlign: 'end', marginTop: 5 }}>{timeLabel(m.createdAt)}</div></div>; })}
      </div>
      <form onSubmit={send} style={{ display: 'flex', gap: 8, padding: 12, borderTop: '1px solid rgba(128,128,128,.25)' }}><input value={messageText} onChange={(e) => setMessageText(e.target.value)} placeholder="اكتب رسالة خاصة..." maxLength={1000} style={{ flex: 1, minWidth: 0 }} /><button className="tiny-primary" type="submit" disabled={!messageText.trim() || sending}>{sending ? '...' : 'إرسال'}</button></form>
      <p style={{ fontSize: 11, opacity: .65, textAlign: 'center', margin: '0 8px 10px' }}>محادثة خاصة بينكما. لا تشارك معلوماتك الشخصية.</p>
    </section>
  </div>;
}

/* مدير المكالمات: WebRTC + Firestore signaling */
function CallManager({ uid, profile, notify }) {
  const [incoming, setIncoming] = useState(null), [active, setActive] = useState(null), [muted, setMuted] = useState(false), [cameraOff, setCameraOff] = useState(false), [remoteReady, setRemoteReady] = useState(false);
  const peerRef = useRef(null), localStreamRef = useRef(null), remoteStreamRef = useRef(null), callUnsubsRef = useRef([]), localVideoRef = useRef(null), remoteVideoRef = useRef(null), audioRef = useRef(null), mountedCallRef = useRef(null);
  const cleanup = () => {
    callUnsubsRef.current.forEach((u) => { try { u(); } catch {} }); callUnsubsRef.current = [];
    if (peerRef.current) { try { peerRef.current.ontrack = null; peerRef.current.onicecandidate = null; peerRef.current.close(); } catch {} peerRef.current = null; }
    if (localStreamRef.current) { localStreamRef.current.getTracks().forEach((t) => t.stop()); localStreamRef.current = null; }
    remoteStreamRef.current = null; setRemoteReady(false); setActive(null); setIncoming(null); setMuted(false); setCameraOff(false);
  };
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

  const preparePeer = (callId, side) => {
    const pc = new RTCPeerConnection(RTC_CONFIG); peerRef.current = pc;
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
      const pc = preparePeer('pending', 'caller');
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      const offer = await pc.createOffer();
      const callRef = await addDoc(collection(db, 'calls'), {
        callerUid: uid, calleeUid: friend.uid, callerName: profile.displayName, calleeName: friend.displayName,
        type, status: 'ringing', offer: { type: offer.type, sdp: offer.sdp }, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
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
        if (data.status === 'accepted' && data.answer && !pc.currentRemoteDescription) {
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
  const acceptCall = async () => {
    const call = incoming; if (!call) return;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('يجب فتح الموقع عبر HTTPS ومتصفح يدعم المكالمات.');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: call.type === 'video' });
      localStreamRef.current = stream;
      const pc = preparePeer(call.id, 'callee'); stream.getTracks().forEach((t) => pc.addTrack(t, stream));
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

  return <>
    {incoming && !active && <div style={overlayStyle}><section style={callCardStyle}><div style={{ fontSize: 38 }}>{incoming.type === 'video' ? '🎥' : '📞'}</div><h2>مكالمة {incoming.type === 'video' ? 'مرئية' : 'صوتية'} واردة</h2><p>{incoming.callerName || 'صديقك'} يتصل بك</p><div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}><button className="tiny-primary" onClick={acceptCall}>قبول</button><button className="tiny-ghost" onClick={rejectCall}>رفض</button></div><p style={{ fontSize: 11, opacity: .65 }}>لن يعمل الميكروفون أو الكاميرا إلا بعد الضغط على قبول.</p></section></div>}
    {active && <div style={overlayStyle}><section style={{ ...callCardStyle, width: 'min(94vw,520px)' }}><h2>{active.type === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية'}</h2><p>{active.peerName}</p>{active.type === 'video' && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}><video ref={remoteVideoRef} autoPlay playsInline style={{ width: '100%', background: '#111', borderRadius: 12, minHeight: 130 }} /><video ref={localVideoRef} autoPlay muted playsInline style={{ width: '100%', background: '#222', borderRadius: 12, minHeight: 130 }} /></div>}<audio ref={audioRef} autoPlay />{active.status === 'ringing' && <p>جارٍ الاتصال… انتظر رد صديقك.</p>}{active.status === 'connected' && <p>المكالمة متصلة</p>}<div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 12 }}><button className="tiny-ghost" onClick={toggleMute}>{muted ? 'تشغيل الميكروفون' : 'كتم الميكروفون'}</button>{active.type === 'video' && <button className="tiny-ghost" onClick={toggleCamera}>{cameraOff ? 'تشغيل الكاميرا' : 'إيقاف الكاميرا'}</button>}<button className="tiny-primary" onClick={endCall}>إنهاء المكالمة</button></div><p style={{ fontSize: 11, opacity: .65 }}>لا يتم تسجيل المكالمة. قد لا تتصل بعض الشبكات دون إعداد TURN إضافي.</p></section></div>}
  </>;
}
const overlayStyle = { position: 'fixed', inset: 0, zIndex: 10001, background: 'rgba(0,0,0,.78)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 };
const callCardStyle = { background: 'var(--panel,#fff)', color: 'inherit', borderRadius: 18, padding: 22, textAlign: 'center', width: 'min(92vw,400px)', boxShadow: '0 15px 50px rgba(0,0,0,.35)' };

function RoomView({ code, uid, profile, notify, onLeave }) {
  const [room, setRoom] = useState(null), [players, setPlayers] = useState([]), [messages, setMessages] = useState([]), [answers, setAnswers] = useState([]);
  const [chatText, setChatText] = useState(''), [selected, setSelected] = useState(null), [roomError, setRoomError] = useState(''), [loading, setLoading] = useState(true), [actionBusy, setActionBusy] = useState(false);
  useEffect(() => {
    const a = onSnapshot(doc(db, 'rooms', code), (s) => { if (!s.exists()) { setRoomError('تم إغلاق هذه الغرفة.'); setRoom(null); setLoading(false); return; } setRoom({ id: s.id, ...s.data() }); setLoading(false); }, (e) => { setRoomError(e.message); setLoading(false); });
    const b = onSnapshot(collection(db, 'rooms', code, 'players'), (s) => setPlayers(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
    const c = onSnapshot(query(collection(db, 'rooms', code, 'messages'), orderBy('createdAt', 'desc'), limit(80)), (s) => setMessages(s.docs.map((d) => ({ id: d.id, ...d.data() })).reverse()));
    const d = onSnapshot(collection(db, 'rooms', code, 'answers'), (s) => setAnswers(s.docs.map((x) => ({ id: x.id, ...x.data() }))));
    return () => { a(); b(); c(); d(); };
  }, [code]);
  useEffect(() => { setSelected(null); }, [room?.questionIndex]);
  const isHost = room?.hostUid === uid, question = room?.gameStatus === 'running' ? QUESTIONS[room.questionIndex] : null;
  const currentAnswers = answers.filter((x) => Number(x.questionIndex) === room?.questionIndex), myAnswer = currentAnswers.find((x) => x.uid === uid);
  const sortedPlayers = [...players].sort((a, b) => (room?.scores?.[b.uid] || 0) - (room?.scores?.[a.uid] || 0));
  const copyInvite = async () => { const url = `${window.location.origin}${window.location.pathname}?room=${code}`; try { await navigator.clipboard.writeText(url); notify('تم نسخ رابط الدعوة.'); } catch { notify(`كود الغرفة: ${code}`); } };
  const sendMessage = async (e) => { e.preventDefault(); const text = chatText.trim(); if (!text || text.length > 300) return; setChatText(''); try { await addDoc(collection(db, 'rooms', code, 'messages'), { uid, username: profile.username, displayName: profile.displayName, text, createdAt: serverTimestamp() }); } catch (x) { notify(x.message || 'تعذّر إرسال الرسالة.'); setChatText(text); } };
  const startGame = async () => { setActionBusy(true); try { const scores = Object.fromEntries(players.map((p) => [p.uid, 0])); await updateDoc(doc(db, 'rooms', code), { gameStatus: 'running', questionIndex: 0, scores, startedAt: serverTimestamp() }); } catch (x) { notify(x.message || 'تعذّر بدء اللعبة.'); } finally { setActionBusy(false); } };
  const submitAnswer = async (index) => { if (myAnswer || !question) return; setSelected(index); try { await setDoc(doc(db, 'rooms', code, 'answers', `${room.questionIndex}_${uid}`), { uid, questionIndex: String(room.questionIndex), selectedIndex: index, createdAt: serverTimestamp() }); } catch (x) { setSelected(null); notify(x.message || 'تعذّر تسجيل إجابتك.'); } };
  const nextQuestion = async () => { if (!isHost || !room) return; setActionBusy(true); try { const scores = { ...(room.scores || {}) }; currentAnswers.forEach((a) => { if (a.selectedIndex === QUESTIONS[room.questionIndex].answer) scores[a.uid] = (scores[a.uid] || 0) + 10; }); const next = room.questionIndex + 1; if (next >= QUESTIONS.length) await updateDoc(doc(db, 'rooms', code), { gameStatus: 'finished', scores, finishedAt: serverTimestamp() }); else await updateDoc(doc(db, 'rooms', code), { questionIndex: next, scores }); } catch (x) { notify(x.message || 'تعذّر الانتقال للسؤال التالي.'); } finally { setActionBusy(false); } };
  const backToLobby = async () => { if (!isHost) return; setActionBusy(true); try { const s = await getDocs(collection(db, 'rooms', code, 'answers')); await Promise.all(s.docs.map((d) => deleteDoc(d.ref))); await updateDoc(doc(db, 'rooms', code), { gameStatus: 'lobby', questionIndex: 0, scores: {} }); } catch (x) { notify(x.message || 'تعذّر إعادة الغرفة.'); } finally { setActionBusy(false); } };
  const leave = async () => { if (!room) { onLeave(); return; } setActionBusy(true); try { const others = players.filter((p) => p.uid !== uid); if (isHost && others.length) await updateDoc(doc(db, 'rooms', code), { hostUid: others[0].uid, hostUsername: others[0].username, hostName: others[0].displayName }); await deleteDoc(doc(db, 'rooms', code, 'players', uid)); if (isHost && !others.length) await deleteDoc(doc(db, 'rooms', code)); onLeave(); } catch (x) { notify(x.message || 'تعذّر مغادرة الغرفة.'); setActionBusy(false); } };
  if (loading) return <div className="center-screen compact"><div className="brand-mark large pulse">ل</div><h2>ندخل الغرفة...</h2></div>;
  if (roomError || !room) return <div className="center-screen compact"><div className="error-icon">!</div><h2>{roomError || 'الغرفة غير متاحة'}</h2><button className="primary-btn" onClick={onLeave}>العودة للرئيسية</button></div>;
  return <main className="room-layout">
    <div className="room-topline"><button className="back-btn" onClick={leave} disabled={actionBusy}>← مغادرة الغرفة</button><div className="room-code"><span>كود الغرفة</span><b dir="ltr">{code}</b><button onClick={copyInvite}>⧉</button></div></div>
    <div className="room-grid"><section className="game-panel"><div className="game-panel-head"><div><p className="eyebrow">غرفة خاصة</p><h1>{room.gameStatus === 'lobby' ? 'استعدوا للتحدي!' : room.gameStatus === 'finished' ? 'انتهت اللعبة!' : 'تحدي المعلومات'}</h1></div><span className="game-badge">{room.gameStatus === 'lobby' ? 'بانتظار البداية' : room.gameStatus === 'finished' ? 'النتائج النهائية' : `السؤال ${room.questionIndex + 1} / ${QUESTIONS.length}`}</span></div>
      {room.gameStatus === 'lobby' && <div className="lobby-content"><div className="lobby-illustration"><span>✦</span><div className="big-cup">🏆</div><span>✧</span></div><h2>كل أصحابك وصلوا؟</h2><p className="muted">شارك كود الغرفة مع أصدقائك. عندما يصبح الجميع جاهزًا، يبدأ المضيف التحدي.</p><div className="room-player-chips">{players.map((p) => <span key={p.uid} className="player-chip"><i />{p.displayName}{p.uid === room.hostUid && ' · المضيف'}</span>)}</div>{isHost ? <button className="primary-btn start-btn" onClick={startGame} disabled={actionBusy || !players.length}>{actionBusy ? 'جارٍ البدء...' : 'ابدأ التحدي ←'}</button> : <p className="waiting-note"><span className="loading-dot" /> ننتظر المضيف ليبدأ اللعبة...</p>}<p className="small-note">يمكن أن تضم الغرفة حتى 8 لاعبين.</p></div>}
      {room.gameStatus === 'running' && question && <div className="question-area"><div className="question-progress">{QUESTIONS.map((_, i) => <span key={i} className={i <= room.questionIndex ? 'done' : ''} />)}</div><div className="question-number">السؤال {room.questionIndex + 1}</div><h2 className="question-title">{question.q}</h2><div className="answers-grid">{question.options.map((option, i) => <button key={option} className={`answer-option ${myAnswer?.selectedIndex === i || selected === i ? 'chosen' : ''}`} disabled={Boolean(myAnswer) || selected !== null} onClick={() => submitAnswer(i)}><span className="answer-letter">{['أ', 'ب', 'ج', 'د'][i]}</span>{option}</button>)}</div>{myAnswer ? <p className="answer-feedback">✓ تم تسجيل إجابتك. ننتظر بقية اللاعبين.</p> : <p className="muted small-center">اختر إجابة واحدة فقط؛ لن تستطيع تغييرها بعد الإرسال.</p>}<div className="round-footer"><span>أجاب {currentAnswers.length} من {players.length}</span>{isHost && <button className="secondary-btn" onClick={nextQuestion} disabled={actionBusy}>{actionBusy ? '...' : room.questionIndex === QUESTIONS.length - 1 ? 'إنهاء وعرض النتائج' : 'السؤال التالي ←'}</button>}</div></div>}
      {room.gameStatus === 'finished' && <div className="results-area"><div className="winner-cup">🏆</div><h2>أحسنتم يا أبطال!</h2><p className="muted">هذه نتيجة الجولة. صاحب أعلى نقاط هو الفائز.</p><div className="leaderboard">{sortedPlayers.map((p, i) => <div className={`leader-row ${i === 0 ? 'winner-row' : ''}`} key={p.uid}><span className="rank">{i === 0 ? '👑' : `#${i + 1}`}</span><Avatar name={p.displayName} /><b>{p.displayName}{p.uid === uid ? ' (أنت)' 
