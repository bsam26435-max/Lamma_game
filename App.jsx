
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

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeRoomCode = () => Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
const cleanUsername = (value) => value.trim().toLowerCase().replace(/^@/, '');
const timeLabel = (timestamp) => {
  if (!timestamp?.toDate) return 'الآن';
  return timestamp.toDate().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
};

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
          setBootError(error.message || 'تعذّر بدء الحساب. تحقق من إعدادات Firebase.');
          setBoot('error');
        }
        return;
      }
      setUser(currentUser);
      try {
        const profileSnap = await getDoc(doc(db, 'profiles', currentUser.uid));
        setProfile(profileSnap.exists() ? { uid: currentUser.uid, ...profileSnap.data() } : null);
        setBoot('ready');
      } catch (error) {
        setBootError(error.message || 'تعذّر تحميل الحساب. تحقق من قواعد قاعدة البيانات.');
        setBoot('error');
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!profile?.uid) return;
    const refreshPresence = async () => {
      try {
        await updateDoc(doc(db, 'profiles', profile.uid), {
          onlineUntil: Timestamp.fromMillis(Date.now() + 90_000),
          lastSeen: serverTimestamp(),
        });
      } catch {}
    };
    refreshPresence();
    const timer = window.setInterval(refreshPresence, 45_000);
    document.addEventListener('visibilitychange', refreshPresence);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshPresence);
    };
  }, [profile?.uid]);

  const finishProfile = async (displayName, username) => {
    const handle = cleanUsername(username);
    if (!/^[a-z0-9_]{3,16}$/.test(handle)) {
      throw new Error('اسم المستخدم يجب أن يكون من 3 إلى 16 حرفًا إنجليزيًا أو رقمًا أو _');
    }
    const name = displayName.trim();
    if (name.length < 2 || name.length > 20) throw new Error('الاسم الظاهر يجب أن يكون بين حرفين و20 حرفًا.');
    const profileRef = doc(db, 'profiles', user.uid);
    const usernameRef = doc(db, 'usernames', handle);
    await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(usernameRef);
      if (existing.exists()) throw new Error('اسم المستخدم مستخدم بالفعل. اختر اسمًا آخر.');
      transaction.set(usernameRef, { uid: user.uid, username: handle, createdAt: serverTimestamp() });
      transaction.set(profileRef, {
        uid: user.uid, username: handle, displayName: name,
        createdAt: serverTimestamp(),
        onlineUntil: Timestamp.fromMillis(Date.now() + 90_000),
        lastSeen: serverTimestamp(),
      });
    });
    setProfile({ uid: user.uid, username: handle, displayName: name });
    notify('أهلًا بك في لَمّة!');
  };

  const openRoom = (code) => {
    setRoomCode(code);
    setPage('room');
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('room', code);
    window.history.replaceState({}, '', nextUrl);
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
      await setDoc(playerRef, {
        uid: user.uid, username: profile.username,
        displayName: profile.displayName, joinedAt: serverTimestamp(),
      });
    }
    openRoom(code);
  };

  useEffect(() => {
    if (!profile || page !== 'home') return;
    const queryCode = new URLSearchParams(window.location.search).get('room');
    if (!queryCode) return;
    enterRoom(queryCode).catch((error) => notify(error.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid]);

  const createRoom = async () => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const code = makeRoomCode();
      const roomRef = doc(db, 'rooms', code);
      const existing = await getDoc(roomRef);
      if (existing.exists()) continue;
      await setDoc(roomRef, {
        code, hostUid: user.uid, hostUsername: profile.username,
        hostName: profile.displayName, gameStatus: 'lobby',
        questionIndex: 0, scores: {}, createdAt: serverTimestamp(), maxPlayers: 8,
      });
      await setDoc(doc(db, 'rooms', code, 'players', user.uid), {
        uid: user.uid, username: profile.username,
        displayName: profile.displayName, joinedAt: serverTimestamp(),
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
        <button className="brand" onClick={() => { setPage('home'); setRoomCode(''); window.history.replaceState({}, '', window.location.pathname); }} aria-label="العودة للرئيسية">
          <span className="brand-mark">ل</span><span>لَمّة</span>
        </button>
        <div className="topbar-right">
          <span className="online-dot" />
          <span className="top-user">{profile.displayName}</span>
          <span className="top-handle">@{profile.username}</span>
        </div>
      </header>

      {page === 'room' && roomCode ? (
        <RoomView key={roomCode} code={roomCode} uid={user.uid} profile={profile} notify={notify}
          onLeave={() => {
            setPage('home'); setRoomCode('');
            window.history.replaceState({}, '', window.location.pathname);
          }}
        />
      ) : (
        <HomeView uid={user.uid} profile={profile} notify={notify} onCreate={createRoom} onJoin={enterRoom} />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
      <footer className="site-footer">لَمّة · العبوا باحترام، وخلي التحديات آمنة وممتعة للجميع.</footer>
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
        <p className="muted">ملفات اللعبة جاهزة، لكن يلزم ربطها بمشروع Firebase مجاني حتى تعمل الحسابات والغرف والدردشة المباشرة على الإنترنت.</p>
        <div className="setup-steps">
          <div><b>1</b><span>أنشئ مشروعًا من <a href="https://console.firebase.google.com/" target="_blank" rel="noreferrer">Firebase Console</a>.</span></div>
          <div><b>2</b><span>فعّل تسجيل الدخول المجهول Anonymous وأنشئ قاعدة Firestore.</span></div>
          <div><b>3</b><span>انسخ مفاتيح تطبيق الويب إلى ملف <code>.env.local</code> ثم انشر الموقع.</span></div>
        </div>
        <p className="small-note">ستجد الخطوات كاملة، مع قواعد حماية قاعدة البيانات، في ملف README داخل المشروع.</p>
      </div>
    </div>
  );
}

function LoadingScreen() {
  return <div className="center-screen"><div className="brand-mark large pulse">ل</div><h2>نجهّز لَمّة...</h2><p className="muted">نتصل بحسابك الآن</p></div>;
}

function ErrorScreen({ message }) {
  return <div className="center-screen"><div className="error-icon">!</div><h2>حدثت مشكلة في الاتصال</h2><p className="muted">{message}</p><button className="primary-btn" onClick={() => window.location.reload()}>إعادة المحاولة</button></div>;
}

function ProfileSetup({ onSubmit }) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onSubmit(name, username); }
    catch (e) { setError(e.message || 'تعذّر إنشاء الملف الشخصي.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="setup-page">
      <form className="profile-card" onSubmit={submit}>
        <div className="brand-mark large">ل</div>
        <p className="eyebrow">خطوة واحدة ونبدأ</p>
        <h1>أنشئ اسمك في لَمّة</h1>
        <p className="muted">أصدقاؤك سيجدونك عن طريق اسم المستخدم الذي تختاره.</p>
        <label>الاسم الظاهر<input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: علي" maxLength={20} required /></label>
        <label>اسم المستخدم<input dir="ltr" value={username} onChange={(e) => setUsername(cleanUsername(e.target.value))} placeholder="ali_2026" maxLength={16} required /></label>
        <p className="hint">3–16 حرفًا إنجليزيًا أو رقمًا أو شرطة سفلية (_)؛ بدون مسافات.</p>
        {error && <p className="error-text">{error}</p>}
        <button className="primary-btn full" disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'ابدأ اللعب'}</button>
        <p className="privacy-note">لا تكتب اسمك الكامل أو رقم هاتفك أو عنوانك. الحساب محفوظ على هذا المتصفح، ولا يحتاج إلى بريد إلكتروني.</p>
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
    const unFrom = onSnapshot(
      query(collection(db, 'friendRequests'), where('fromUid', '==', uid)),
      (snap) => setFriendRequests(snap.docs.map((item) => ({ id: item.id, ...item.data() }))),
      (error) => {
        console.error('Outgoing friend requests listener:', error);
        notify('تعذّر تحميل طلبات الصداقة المرسلة: ' + (error.code || error.message));
      }
    );
    const unTo = onSnapshot(
      query(collection(db, 'friendRequests'), where('toUid', '==', uid)),
      (snap) => setInbox(snap.docs.map((item) => ({ id: item.id, ...item.data() }))),
      (error) => {
        console.error('Incoming friend requests listener:', error);
        notify('تعذّر تحميل طلبات الصداقة الواردة: ' + (error.code || error.message));
      }
    );
    return () => { unFrom(); unTo(); };
  }, [uid, notify]);

  const acceptedIds = useMemo(() => {
    const all = [...friendRequests, ...inbox].filter((item) => item.status === 'accepted');
    return [...new Set(all.map((item) => item.fromUid === uid ? item.toUid : item.fromUid))];
  }, [friendRequests, inbox, uid]);

  useEffect(() => {
    setFriends([]);
    const unsubs = acceptedIds.map((friendUid) =>
      onSnapshot(doc(db, 'profiles', friendUid), (snap) => {
        setFriends((current) => {
          const without = current.filter((item) => item.uid !== friendUid);
          return snap.exists() ? [...without, { uid: friendUid, ...snap.data() }] : without;
        });
      }, (error) => {
        console.error('Friend profile listener:', error);
        notify('تعذّر تحميل بيانات أحد الأصدقاء.');
      })
    );
    return () => unsubs.forEach((unsubscribe) => unsubscribe());
  }, [acceptedIds.join('|')]);

  const findFriend = async (event) => {
    event.preventDefault();
    const handle = cleanUsername(search);
    if (!/^[a-z0-9_]{3,16}$/.test(handle)) {
      setSearchResult({ error: 'اكتب اسم مستخدم صحيحًا.' });
      return;
    }
    setSearching(true);
    setSearchResult(null);
    try {
      const usernameSnap = await getDoc(doc(db, 'usernames', handle));
      if (!usernameSnap.exists()) {
        setSearchResult({ error: 'لم نعثر على اسم المستخدم هذا.' });
        return;
      }
      const targetUid = usernameSnap.data().uid;
      if (targetUid === uid) {
        setSearchResult({ error: 'هذا اسم المستخدم الخاص بك.' });
        return;
      }
      const profileSnap = await getDoc(doc(db, 'profiles', targetUid));
      if (!profileSnap.exists()) {
        setSearchResult({ error: 'هذا الحساب غير متاح حاليًا.' });
        return;
      }
      const outgoing = friendRequests.find((r) => r.toUid === targetUid);
      const incoming = inbox.find((r) => r.fromUid === targetUid);
      const connected = acceptedIds.includes(targetUid);
      setSearchResult({ user: { uid: targetUid, ...profileSnap.data() }, connected, outgoing, incoming });
    } catch (e) {
      console.error('Find friend error:', e);
      setSearchResult({ error: 'تعذّر البحث: ' + (e.code || e.message || 'خطأ غير معروف') });
    } finally {
      setSearching(false);
    }
  };

  const sendRequest = async () => {
    const target = searchResult?.user;
    if (!target?.uid) { notify('لم يتم العثور على المستخدم.'); return; }
    if (sendingRequest) return;
    if (!uid || !db || !profile?.username) { notify('تعذّر الاتصال بالحساب أو قاعدة البيانات.'); return; }
    setSendingRequest(true);
    notify('جارٍ إرسال طلب الصداقة...');
    try {
      const outgoingQuery = query(collection(db, 'friendRequests'), where('fromUid', '==', uid), where('toUid', '==', target.uid), limit(1));
      const incomingQuery = query(collection(db, 'friendRequests'), where('fromUid', '==', target.uid), where('toUid', '==', uid), limit(1));
      const [outgoingSnap, incomingSnap] = await Promise.all([getDocs(outgoingQuery), getDocs(incomingQuery)]);
      if (!outgoingSnap.empty || !incomingSnap.empty) {
        notify('يوجد طلب صداقة سابق بالفعل.');
        return;
      }
      await addDoc(collection(db, 'friendRequests'), {
        fromUid: uid, toUid: target.uid, fromUsername: profile.username,
        toUsername: target.username, status: 'pending', createdAt: serverTimestamp(),
      });
      setSearchResult((previous) => ({ ...previous, outgoing: { status: 'pending' } }));
      notify('تم إرسال طلب الصداقة بنجاح.');
    } catch (error) {
      console.error('Friend request error:', error);
      notify('فشل إرسال الطلب: ' + (error.code || error.message || 'خطأ غير معروف'));
    } finally {
      setSendingRequest(false);
    }
  };

  // قبول طلب الصداقة وإنشاء سجلين متبادلين في Firebase
  const acceptRequest = async (request) => {
    try {
      await updateDoc(doc(db, 'friendRequests', request.id), {
        status: 'accepted',
        acceptedAt: serverTimestamp(),
      });

      const friendshipData = {
        requestId: request.id,
        createdAt: serverTimestamp(),
      };

      await setDoc(
        doc(db, 'friendships', request.fromUid, 'friends', request.toUid),
        {
          ...friendshipData,
          ownerUid: request.fromUid,
          friendUid: request.toUid,
        }
      );

      await setDoc(
        doc(db, 'friendships', request.toUid, 'friends', request.fromUid),
        {
          ...friendshipData,
          ownerUid: request.toUid,
          friendUid: request.fromUid,
        }
      );

      notify('أصبحتما صديقين في لَمّة، ويمكنكما المحادثة الآن.');
    } catch (error) {
      console.error('Accept request error:', error);
      notify('تعذّر قبول الطلب: ' + (error.code || error.message));
    }
  };

  const rejectRequest = async (request) => {
    try {
      await deleteDoc(doc(db, 'friendRequests', request.id));
      notify('تم حذف الطلب.');
    } catch (error) {
      console.error('Reject request error:', error);
      notify('تعذّر حذف الطلب: ' + (error.code || error.message));
    }
  };

  // حذف الصديق من قائمة الصداقات الخاصة بالمستخدم الحالي
  const removeFriend = async (friendUid) => {
    try {
      const friendshipRef = doc(
        db,
        'friendships',
        uid,
        'friends',
        friendUid
      );

      const friendshipSnap = await getDoc(friendshipRef);

      if (friendshipSnap.exists()) {
        await deleteDoc(friendshipRef);
      }

      const item = [...friendRequests, ...inbox].find((request) =>
        request.status === 'accepted' &&
        (
          (request.fromUid === uid && request.toUid === friendUid) ||
          (request.fromUid === friendUid && request.toUid === uid)
        )
      );

      if (item) {
        await deleteDoc(doc(db, 'friendRequests', item.id));
      }

      notify('تم حذف الصديق من قائمتك.');
    } catch (error) {
      console.error('Remove friend error:', error);
      notify('تعذّر حذف الصديق: ' + (error.code || error.message));
    }
  };

  const create = async () => {
    setBusy(true); setError('');
    try { await onCreate(); }
    catch (e) { setError(e.message || 'تعذّر إنشاء الغرفة.'); }
    finally { setBusy(false); }
  };

  const join = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onJoin(joinCode); }
    catch (e) { setError(e.message || 'تعذّر دخول الغرفة.'); }
    finally { setBusy(false); }
  };

  const pendingInbox = inbox.filter((item) => item.status === 'pending');
  const pendingOut = friendRequests.filter((item) => item.status === 'pending');

  return (
    <main className="home-layout">
      <section className="hero-card">
        <div className="hero-copy">
          <p className="eyebrow">وقت اللمة بدأ</p>
          <h1>اجمع أصحابك،<br /><span>والتحدي علينا!</span></h1>
          <p className="hero-sub">غرفة خاصة، أسئلة سريعة، دردشة مباشرة، ونقاط تكشف مين بطل الشلة.</p>
          <div className="hero-actions">
            <button className="primary-btn" onClick={create} disabled={busy}>{busy ? 'جارٍ إنشاء الغرفة...' : '＋ أنشئ غرفة'}</button>
            <form className="join-form" onSubmit={join}>
              <input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="كود الغرفة" maxLength={6} dir="ltr" />
              <button className="secondary-btn" disabled={busy || joinCode.length !== 6}>دخول</button>
            </form>
          </div>
          {error && <p className="error-text">{error}</p>}
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="floating-card card-a">⚡ أسرع إجابة</div>
          <div className="floating-card card-b">🏆 نقاط ومنافسة</div>
          <div className="game-token">ل</div>
          <span className="spark spark-a">✦</span><span className="spark spark-b">✧</span>
        </div>
      </section>

      <div className="content-grid">
        <section className="panel friends-panel">
          <div className="panel-heading"><div><p className="eyebrow">العبوا سوا</p><h2>الأصدقاء <span className="count-pill">{friends.length}</span></h2></div><span className="panel-icon">♧</span></div>
          <form className="search-form" onSubmit={findFriend}>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث باسم المستخدم" dir="ltr" />
            <button className="icon-btn" disabled={searching} aria-label="بحث">⌕</button>
          </form>
          {searchResult?.error && <p className="inline-message">{searchResult.error}</p>}
          {searchResult?.user && (
            <div className="search-result">
              <Avatar name={searchResult.user.displayName} />
              <div className="friend-details"><b>{searchResult.user.displayName}</b><span dir="ltr">@{searchResult.user.username}</span></div>
              {searchResult.connected ? <span className="status-chip">صديق</span>
                : searchResult.incoming?.status === 'pending' ? <span className="status-chip">أرسل لك طلبًا</span>
                : searchResult.outgoing?.status === 'pending' ? <span className="status-chip">تم الإرسال</span>
                : <button className="tiny-primary" onClick={sendRequest} disabled={sendingRequest}>{sendingRequest ? 'جارٍ الإرسال...' : '＋ إضافة'}</button>}
            </div>
          )}
          <div className="subheading"><span>طلبات الصداقة</span>{pendingInbox.length > 0 && <b>{pendingInbox.length}</b>}</div>
          {pendingInbox.length === 0 ? <p className="empty-small">لا توجد طلبات جديدة.</p> : pendingInbox.map((request) => (
            <div className="request-row" key={request.id}>
              <div className="avatar mini">{request.fromUsername?.slice(0, 1)?.toUpperCase() || '؟'}</div>
              <div className="friend-details"><b>@{request.fromUsername}</b><span>طلب إضافتك</span></div>
              <button className="tiny-primary" onClick={() => acceptRequest(request)}>قبول</button>
              <button className="tiny-ghost" onClick={() => rejectRequest(request)}>×</button>
            </div>
          ))}
          <div className="subheading"><span>قائمة أصدقائك</span><span className="live-legend"><i /> متصل الآن</span></div>
          {friends.length === 0 ? <div className="empty-state"><span>👋</span><p>أضف أصدقاءك باسم المستخدم حتى تتمكنوا من اللعب معًا.</p></div> : friends.map((friend) => {
            const online = friend.onlineUntil?.toMillis?.() > Date.now();
            return (
              <div className="friend-row" key={friend.uid}>
                <Avatar name={friend.displayName} online={online} />
                <div className="friend-details"><b>{friend.displayName}</b><span dir="ltr">@{friend.username}</span></div>
                <span className={`friend-status ${online ? 'is-online' : ''}`}>{online ? 'متصل' : 'غير متصل'}</span>
                <button className="tiny-primary" onClick={() => setActiveChat(friend)}>💬 محادثة</button>
                <button className="tiny-ghost" title="حذف الصديق" onClick={() => removeFriend(friend.uid)}>⋯</button>
              </div>
            );
          })}
          {pendingOut.length > 0 && <p className="pending-note">لديك {pendingOut.length} طلب صداقة قيد الانتظار.</p>}
        </section>

        <section className="panel how-panel">
          <div className="panel-heading"><div><p className="eyebrow">ابدأ في ثوانٍ</p><h2>كيف تلعب؟</h2></div><span className="panel-icon">✦</span></div>
          <div className="how-step"><span className="step-number">01</span><div><b>أنشئ غرفة خاصة</b><p>اضغط «أنشئ غرفة» وسيظهر لك كود ورابط دعوة.</p></div></div>
          <div className="how-step"><span className="step-number">02</span><div><b>أرسل الرابط لأصحابك</b><p>يدخل أصدقاؤك بالكود أو الرابط ويظهرون في الغرفة مباشرة.</p></div></div>
          <div className="how-step"><span className="step-number">03</span><div><b>ابدؤوا التحدي</b><p>أجيبوا عن الأسئلة، اجمعوا النقاط، وتابعوا الدردشة في نفس الغرفة.</p></div></div>
          <div className="game-info"><span>🎯</span><div><b>تحدي المعلومات</b><p>10 أسئلة متنوعة · حتى 8 لاعبين · 10 نقاط للإجابة الصحيحة</p></div></div>
        </section>
      </div>
      <div className="safety-strip"><span>🛡️</span><p>الغرف بالدعوة فقط. لا تشارك بياناتك الشخصية، واستخدم الدردشة مع الأشخاص الذين تعرفهم.</p></div>

      {activeChat && <PrivateChat uid={uid} profile={profile} friend={activeChat} notify={notify} onClose={() => setActiveChat(null)} />}
    </main>
  );
}

/* نافذة المحادثة الخاصة بين صديقين */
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
    const messagesQuery = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );

    const unsubscribe = onSnapshot(messagesQuery, (snap) => {
      setMessages(snap.docs.map((item) => ({ id: item.id, ...item.data() })).reverse());
    }, (error) => {
      console.error('Private chat listener error:', error);
      notifyRef.current('تعذّر تحميل المحادثة. تحقق من قواعد Firestore.');
    });

    return () => unsubscribe();
  }, [conversationId]);

  const sendPrivateMessage = async (event) => {
    event.preventDefault();
    const text = messageText.trim();
    if (!text || text.length > 1000 || sending) return;

    setSending(true);
    try {
      const conversationRef = doc(db, 'conversations', conversationId);

      await setDoc(conversationRef, {
        participants: [uid, friend.uid].sort(),
        updatedAt: serverTimestamp(),
        lastMessage: text,
        lastSenderUid: uid,
      }, { merge: true });

      await addDoc(collection(db, 'conversations', conversationId, 'messages'), {
        fromUid: uid,
        toUid: friend.uid,
        text,
        createdAt: serverTimestamp(),
      });

      setMessageText('');
    } catch (error) {
      console.error('Private message send error:', error);
      notify('تعذّر إرسال الرسالة: ' + (error.code || error.message || 'خطأ غير معروف'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`محادثة مع ${friend.displayName}`}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(0,0,0,.65)', display: 'flex',
        alignItems: 'center', justifyContent: 'center', padding: 12,
      }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section style={{
        width: '100%', maxWidth: 480, height: 'min(650px, 90vh)',
        background: 'var(--panel, #fff)', color: 'inherit',
        borderRadius: 18, display: 'flex', flexDirection: 'column',
        overflow: 'hidden', boxShadow: '0 15px 50px rgba(0,0,0,.3)',
      }}>
        <header style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          gap: 12, padding: 16, borderBottom: '1px solid rgba(128,128,128,.25)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Avatar name={friend.displayName} online={friend.onlineUntil?.toMillis?.() > Date.now()} />
            <div>
              <b>{friend.displayName}</b>
              <div style={{ fontSize: 12, opacity: .7 }} dir="ltr">@{friend.username}</div>
            </div>
          </div>
          <button type="button" className="tiny-ghost" onClick={onClose} aria-label="إغلاق المحادثة">✕</button>
        </header>

        <div style={{
          flex: 1, overflowY: 'auto', padding: 14,
          display: 'flex', flexDirection: 'column', gap: 10,
        }}>
          {messages.length === 0 ? (
            <div style={{ margin: 'auto', textAlign: 'center', opacity: .7 }}>
              <div style={{ fontSize: 32 }}>💬</div>
              <p>ابدأ محادثة خاصة مع {friend.displayName}.</p>
            </div>
          ) : messages.map((message) => {
            const mine = message.fromUid === uid;
            return (
              <div key={message.id} style={{
                alignSelf: mine ? 'flex-end' : 'flex-start',
                maxWidth: '85%', padding: '10px 13px',
                borderRadius: 14,
                background: mine ? 'var(--primary, #6555d9)' : 'rgba(128,128,128,.16)',
                color: mine ? '#fff' : 'inherit',
                overflowWrap: 'anywhere',
              }}>
                <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{message.text}</p>
                <div style={{ fontSize: 10, opacity: .7, textAlign: 'end', marginTop: 5 }}>
                  {timeLabel(message.createdAt)}
                </div>
              </div>
            );
          })}
        </div>

        <form onSubmit={sendPrivateMessage} style={{
          display: 'flex', gap: 8, padding: 12,
          borderTop: '1px solid rgba(128,128,128,.25)',
        }}>
          <input
            value={messageText}
            onChange={(event) => setMessageText(event.target.value)}
            placeholder="اكتب رسالة خاصة..."
            maxLength={1000}
            style={{ flex: 1, minWidth: 0 }}
          />
          <button className="tiny-primary" type="submit" disabled={!messageText.trim() || sending}>
            {sending ? '...' : 'إرسال'}
          </button>
        </form>
        <p style={{ fontSize: 11, opacity: .65, textAlign: 'center', margin: '0 8px 10px' }}>
          محادثة نصية خاصة بينكما. لا تشارك معلوماتك الشخصية.
        </p>
      </section>
    </div>
  );
}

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
    const unRoom = onSnapshot(doc(db, 'rooms', code), (snap) => {
      if (!snap.exists()) {
        setRoomError('تم إغلاق هذه الغرفة.');
        setRoom(null);
        setLoading(false);
        return;
      }
      setRoom({ id: snap.id, ...snap.data() });
      setLoading(false);
    }, (error) => { setRoomError(error.message); setLoading(false); });

    const unPlayers = onSnapshot(collection(db, 'rooms', code, 'players'), (snap) => {
      setPlayers(snap.docs.map((item) => ({ id: item.id, ...item.data() })));
    });

    const unMessages = onSnapshot(query(collection(db, 'rooms', code, 'messages'), orderBy('createdAt', 'desc'), limit(80)), (snap) => {
      setMessages(snap.docs.map((item) => ({ id: item.id, ...item.data() })).reverse());
    });

    const unAnswers = onSnapshot(collection(db, 'rooms', code, 'answers'), (snap) => {
      setAnswers(snap.docs.map((item) => ({ id: item.id, ...item.data() })));
    });

    return () => { unRoom(); unPlayers(); unMessages(); unAnswers(); };
  }, [code]);

  useEffect(() => { setSelected(null); }, [room?.questionIndex]);

  const isHost = room?.hostUid === uid;
  const question = room?.gameStatus === 'running' ? QUESTIONS[room.questionIndex] : null;
  const currentAnswers = answers.filter((item) => Number(item.questionIndex) === room?.questionIndex);
  const myAnswer = currentAnswers.find((item) => item.uid === uid);
  const sortedPlayers = [...players].sort((a, b) => (room?.scores?.[b.uid] || 0) - (room?.scores?.[a.uid] || 0));

  const copyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      notify('تم نسخ رابط الدعوة. أرسله لأصدقائك!');
    } catch { notify(`كود الغرفة: ${code}`); }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    const text = chatText.trim();
    if (!text || text.length > 300) return;
    setChatText('');
    try {
      await addDoc(collection(db, 'rooms', code, 'messages'), {
        uid, username: profile.username, displayName: profile.displayName,
        text, createdAt: serverTimestamp(),
      });
    } catch (error) {
      notify(error.message || 'تعذّر إرسال الرسالة.');
      setChatText(text);
    }
  };

  const startGame = async () => {
    setActionBusy(true);
    try {
      const scores = Object.fromEntries(players.map((player) => [player.uid, 0]));
      await updateDoc(doc(db, 'rooms', code), {
        gameStatus: 'running', questionIndex: 0, scores, startedAt: serverTimestamp(),
      });
    } catch (error) { notify(error.message || 'تعذّر بدء اللعبة.'); }
    finally { setActionBusy(false); }
  };

  const submitAnswer = async (index) => {
    if (myAnswer || !question) return;
    setSelected(index);
    try {
      await setDoc(doc(db, 'rooms', code, 'answers', `${room.questionIndex}_${uid}`), {
        uid, questionIndex: String(room.questionIndex),
        selectedIndex: index, createdAt: serverTimestamp(),
      });
    } catch (error) {
      setSelected(null);
      notify(error.message || 'تعذّر تسجيل إجابتك.');
    }
  };

  const nextQuestion = async () => {
    if (!isHost || !room) return;
    setActionBusy(true);
    try {
      const nextScores = { ...(room.scores || {}) };
      currentAnswers.forEach((answer) => {
        if (answer.selectedIndex === QUESTIONS[room.questionIndex].answer) {
          nextScores[answer.uid] = (nextScores[answer.uid] || 0) + 10;
        }
      });
      const nextIndex = room.questionIndex + 1;
      if (nextIndex >= QUESTIONS.length) {
        await updateDoc(doc(db, 'rooms', code), {
          gameStatus: 'finished', scores: nextScores, finishedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'rooms', code), { questionIndex: nextIndex, scores: nextScores });
      }
    } catch (error) { notify(error.message || 'تعذّر الانتقال للسؤال التالي.'); }
    finally { setActionBusy(false); }
  };

  const backToLobby = async () => {
    if (!isHost) return;
    setActionBusy(true);
    try {
      const answersSnap = await getDocs(collection(db, 'rooms', code, 'answers'));
      await Promise.all(answersSnap.docs.map((item) => deleteDoc(item.ref)));
      await updateDoc(doc(db, 'rooms', code), { gameStatus: 'lobby', questionIndex: 0, scores: {} });
    } catch (error) { notify(error.message || 'تعذّر إعادة الغرفة.'); }
    finally { setActionBusy(false); }
  };

  const leave = async () => {
    if (!room) { onLeave(); return; }
    setActionBusy(true);
    try {
      const others = players.filter((player) => player.uid !== uid);
      if (isHost && others.length > 0) {
        await updateDoc(doc(db, 'rooms', code), {
          hostUid: others[0].uid, hostUsername: others[0].username, hostName: others[0].displayName,
        });
      }
      await deleteDoc(doc(db, 'rooms', code, 'players', uid));
      if (isHost && others.length === 0) await deleteDoc(doc(db, 'rooms', code));
      onLeave();
    } catch (error) {
      notify(error.message || 'تعذّر مغادرة الغرفة.');
      setActionBusy(false);
    }
  };

  if (loading) return <div className="center-screen compact"><div className="brand-mark large pulse">ل</div><h2>ندخل الغرفة...</h2></div>;
  if (roomError || !room) return <div className="center-screen compact"><div className="error-icon">!</div><h2>{roomError || 'الغرفة غير متاحة'}</h2><button className="primary-btn" onClick={onLeave}>العودة للرئيسية</button></div>;

  return (
    <main className="room-layout">
      <div className="room-topline">
        <button className="back-btn" onClick={leave} disabled={actionBusy}>← مغادرة الغرفة</button>
        <div className="room-code"><span>كود الغرفة</span><b dir="ltr">{code}</b><button onClick={copyInvite} title="نسخ رابط الدعوة">⧉</button></div>
      </div>

      <div className="room-grid">
        <section className="game-panel">
          <div className="game-panel-head">
            <div><p className="eyebrow">غرفة خاصة</p><h1>{room.gameStatus === 'lobby' ? 'استعدوا للتحدي!' : room.gameStatus === 'finished' ? 'انتهت اللعبة!' : 'تحدي المعلومات'}</h1></div>
            <span className="game-badge">{room.gameStatus === 'lobby' ? 'بانتظار البداية' : room.gameStatus === 'finished' ? 'النتائج النهائية' : `السؤال ${room.questionIndex + 1} / ${QUESTIONS.length}`}</span>
          </div>

          {room.gameStatus === 'lobby' && (
            <div className="lobby-content">
              <div className="lobby-illustration"><span>✦</span><div className="big-cup">🏆</div><span>✧</span></div>
              <h2>كل أصحابك وصلوا؟</h2>
              <p className="muted">شارك كود الغرفة مع أصدقائك. عندما يصبح الجميع جاهزًا، يبدأ المضيف التحدي.</p>
              <div className="room-player-chips">{players.map((player) => <span key={player.uid} className="player-chip"><i />{player.displayName}{player.uid === room.hostUid && ' · المضيف'}</span>)}</div>
              {isHost ? <button className="primary-btn start-btn" onClick={startGame} disabled={actionBusy || players.length < 1}>{actionBusy ? 'جارٍ البدء...' : 'ابدأ التحدي ←'}</button> : <p className="waiting-note"><span className="loading-dot" /> ننتظر المضيف ليبدأ اللعبة...</p>}
              <p className="small-note">يمكن أن تضم الغرفة حتى 8 لاعبين.</p>
            </div>
          )}

          {room.gameStatus === 'running' && question && (
            <div className="question-area">
              <div className="question-progress">{QUESTIONS.map((_, index) => <span key={index} className={index <= room.questionIndex ? 'done' : ''} />)}</div>
              <div className="question-number">السؤال {room.questionIndex + 1}</div>
              <h2 className="question-title">{question.q}</h2>
              <div className="answers-grid">
                {question.options.map((option, index) => (
                  <button key={option} className={`answer-option ${myAnswer?.selectedIndex === index || selected === index ? 'chosen' : ''}`}
                    disabled={Boolean(myAnswer) || selected !== null} onClick={() => submitAnswer(index)}>
                    <span className="answer-letter">{['أ', 'ب', 'ج', 'د'][index]}</span>{option}
                  </button>
                ))}
              </div>
              {myAnswer ? <p className="answer-feedback">✓ تم تسجيل إجابتك. ننتظر بقية اللاعبين.</p> : <p className="muted small-center">اختر إجابة واحدة فقط؛ لن تستطيع تغييرها بعد الإرسال.</p>}
              <div className="round-footer">
                <span>أجاب {currentAnswers.length} من {players.length}</span>
                {isHost && <button className="secondary-btn" onClick={nextQuestion} disabled={actionBusy}>{actionBusy ? '...' : room.questionIndex === QUESTIONS.length - 1 ? 'إنهاء وعرض النتائج' : 'السؤال التالي ←'}</button>}
              </div>
            </div>
          )}

          {room.gameStatus === 'finished' && (
            <div className="results-area">
              <div className="winner-cup">🏆</div>
              <h2>أحسنتم يا أبطال!</h2>
              <p className="muted">هذه نتيجة الجولة. صاحب أعلى نقاط هو الفائز.</p>
              <div className="leaderboard">
                {sortedPlayers.map((player, index) => (
                  <div className={`leader-row ${index === 0 ? 'winner-row' : ''}`} key={player.uid}>
                    <span className="rank">{index === 0 ? '👑' : `#${index + 1}`}</span>
                    <Avatar name={player.displayName} />
                    <b>{player.displayName}{player.uid === uid ? ' (أنت)' : ''}</b>
                    <strong>{room.scores?.[player.uid] || 0} <small>نقطة</small></strong>
                  </div>
                ))}
              </div>
              {isHost && <button className="primary-btn start-btn" onClick={backToLobby} disabled={actionBusy}>{actionBusy ? 'جارٍ التجهيز...' : 'العبوا مرة أخرى ↻'}</button>}
              {!isHost && <p className="waiting-note">المضيف يمكنه بدء جولة جديدة.</p>}
            </div>
          )}
        </section>

        <aside className="room-side">
          <section className="side-card players-card">
            <div className="side-heading"><h3>اللاعبون</h3><span>{players.length}/8</span></div>
            {sortedPlayers.map((player) => (
              <div className="player-line" key={player.uid}>
                <Avatar name={player.displayName} online />
                <div className="friend-details"><b>{player.displayName}{player.uid === uid ? ' (أنت)' : ''}</b><span>{player.uid === room.hostUid ? 'المضيف' : 'لاعب'}</span></div>
                <strong className="player-score">{room.scores?.[player.uid] || 0}</strong>
              </div>
            ))}
          </section>

          <section className="side-card chat-card">
            <div className="side-heading"><h3>دردشة الغرفة</h3><span className="live-legend"><i /> مباشرة</span></div>
            <div className="chat-messages">
              {messages.length === 0 ? <div className="chat-empty"><span>💬</span><p>ابدأوا الكلام، رسائلكم تظهر هنا للجميع داخل الغرفة.</p></div>
                : messages.map((message) => (
                  <div className={`chat-message ${message.uid === uid ? 'mine' : ''}`} key={message.id}>
                    <div className="chat-meta"><b>{message.uid === uid ? 'أنت' : message.displayName || `@${message.username}`}</b><time>{timeLabel(message.createdAt)}</time></div>
                    <p>{message.text}</p>
                  </div>
                ))}
            </div>
            <form className="chat-form" onSubmit={sendMessage}>
              <input value={chatText} onChange={(e) => setChatText(e.target.value)} placeholder="اكتب رسالة..." maxLength={300} />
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
