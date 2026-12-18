import React, { useEffect, useMemo, useRef, useState } from 'react';
import { auth } from './firebase.js';

const TOKEN_ENDPOINT = 'https://lamma-turn.bsam26435.workers.dev/livekit-token';

function ParticipantAudio({ track }) {
  const audioRef = useRef(null);

  useEffect(() => {
    const element = audioRef.current;
    if (!element || !track) return undefined;
    track.attach(element);
    return () => {
      try { track.detach(element); } catch {}
    };
  }, [track]);

  return <audio ref={audioRef} autoPlay playsInline />;
}

function ParticipantTile({ participant, displayName, isLocal }) {
  const videoRef = useRef(null);
  const videoPublication = Array.from(participant.videoTrackPublications?.values?.() || [])
    .find((publication) => publication.track);
  const videoTrack = videoPublication?.track;
  const audioTracks = isLocal ? [] : Array.from(participant.audioTrackPublications?.values?.() || [])
    .map((publication) => publication.track)
    .filter(Boolean);

  useEffect(() => {
    const element = videoRef.current;
    if (!element || !videoTrack) return undefined;
    videoTrack.attach(element);
    return () => {
      try { videoTrack.detach(element); } catch {}
    };
  }, [videoTrack]);

  return (
    <article className="group-call-person">
      <div className="group-call-video">
        {videoTrack
          ? <video ref={videoRef} autoPlay playsInline muted={isLocal} />
          : <div className="group-call-avatar" aria-label={displayName}>{(displayName || '؟').trim().slice(0, 1)}</div>}
        <span className="group-call-name">{displayName}{isLocal ? ' (أنت)' : ''}</span>
      </div>
      {audioTracks.map((track, index) => (
        <ParticipantAudio key={track.sid || index} track={track} />
      ))}
    </article>
  );
}

export default function GroupCall({ code, uid, profile, players, notify }) {
  const [callRoom, setCallRoom] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [micEnabled, setMicEnabled] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [participantsVersion, setParticipantsVersion] = useState(0);
  const [connectionError, setConnectionError] = useState('');
  const roomRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const room = roomRef.current;
      roomRef.current = null;
      if (room) {
        room.removeAllListeners();
        room.disconnect().catch(() => {});
      }
    };
  }, []);

  const updateParticipants = () => {
    if (mountedRef.current) setParticipantsVersion((value) => value + 1);
  };

  const connectToCall = async () => {
    if (connecting || roomRef.current) return;
    setConnecting(true);
    setConnectionError('');
    let room = null;

    try {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error('الحساب غير متصل. حدّث الصفحة ثم حاول مرة أخرى.');

      const idToken = await currentUser.getIdToken();
      const response = await fetch(TOKEN_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ roomName: code }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 403) throw new Error('تعذّر التحقق من عضويتك في الغرفة. اخرج من الغرفة وادخلها مرة أخرى.');
        if (response.status === 401) throw new Error('انتهت جلسة الحساب. حدّث الصفحة ثم حاول مرة أخرى.');
        throw new Error(result.error || 'تعذّر تجهيز المكالمة الجماعية.');
      }
      if (!result.token || !result.serverUrl) throw new Error('استجابة خدمة المكالمات غير مكتملة.');

      const { Room, RoomEvent } = await import('livekit-client');
      room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;
      const refresh = () => updateParticipants();
      room.on(RoomEvent.ParticipantConnected, refresh);
      room.on(RoomEvent.ParticipantDisconnected, refresh);
      room.on(RoomEvent.TrackSubscribed, refresh);
      room.on(RoomEvent.TrackUnsubscribed, refresh);
      room.on(RoomEvent.TrackPublished, refresh);
      room.on(RoomEvent.TrackUnpublished, refresh);
      room.on(RoomEvent.TrackMuted, refresh);
      room.on(RoomEvent.TrackUnmuted, refresh);
      room.on(RoomEvent.LocalTrackPublished, refresh);
      room.on(RoomEvent.LocalTrackUnpublished, refresh);
      room.on(RoomEvent.Reconnected, refresh);
      room.on(RoomEvent.ConnectionStateChanged, refresh);
      room.on(RoomEvent.Disconnected, () => {
        if (roomRef.current !== room) return;
        roomRef.current = null;
        if (mountedRef.current) {
          setCallRoom(null);
          setMicEnabled(false);
          setCameraEnabled(false);
          setConnectionError('انقطع الاتصال بالمكالمة. يمكنك المحاولة مرة أخرى.');
        }
      });

      // الاتصال لا يطلب الميكروفون أو الكاميرا؛ تشغيل كل جهاز يحتاج ضغطًا منفصلًا.
      await room.connect(result.serverUrl, result.token);
      if (!mountedRef.current || roomRef.current !== room) {
        room.removeAllListeners();
        await room.disconnect();
        return;
      }
      setCallRoom(room);
      updateParticipants();
    } catch (error) {
      if (room) {
        room.removeAllListeners();
        try { await room.disconnect(); } catch {}
      }
      if (roomRef.current === room) roomRef.current = null;
      const message = error?.name === 'NotAllowedError'
        ? 'لم يسمح المتصفح بالوصول إلى الوسائط.'
        : (error?.message || 'تعذّر الانضمام إلى المكالمة.');
      if (mountedRef.current) setConnectionError(message);
    } finally {
      if (mountedRef.current) setConnecting(false);
    }
  };

  const leaveCall = async () => {
    const room = roomRef.current;
    roomRef.current = null;
    if (room) {
      room.removeAllListeners();
      try { await room.disconnect(); } catch {}
    }
    setCallRoom(null);
    setMicEnabled(false);
    setCameraEnabled(false);
    setParticipantsVersion((value) => value + 1);
  };

  const toggleMicrophone = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !micEnabled;
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      setMicEnabled(next);
    } catch (error) {
      setConnectionError(error?.name === 'NotAllowedError'
        ? 'لم تسمح باستخدام الميكروفون. راجع إذن المتصفح ثم حاول مرة أخرى.'
        : (error?.message || 'تعذّر تشغيل الميكروفون.'));
    }
  };

  const toggleCamera = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !cameraEnabled;
    try {
      await room.localParticipant.setCameraEnabled(next);
      setCameraEnabled(next);
      updateParticipants();
    } catch (error) {
      setConnectionError(error?.name === 'NotAllowedError'
        ? 'لم تسمح باستخدام الكاميرا. راجع إذن المتصفح ثم حاول مرة أخرى.'
        : (error?.message || 'تعذّر تشغيل الكاميرا.'));
    }
  };

  const participants = useMemo(() => {
    if (!callRoom) return [];
    return [callRoom.localParticipant, ...callRoom.remoteParticipants.values()];
  }, [callRoom, participantsVersion]);

  return (
    <section className="group-call-panel" aria-label="المكالمة الجماعية">
      <div className="group-call-heading">
        <div>
          <p className="eyebrow">صوت وصورة للأصدقاء</p>
          <h2>المكالمة الجماعية</h2>
          <p className="group-call-caption">
            انضم أولًا، ثم شغّل الميكروفون أو الكاميرا بنفسك. كلاهما مغلق افتراضيًا.
          </p>
        </div>
        <span className={callRoom ? 'group-call-status is-live' : 'group-call-status'}>
          {callRoom ? 'متصل' : connecting ? 'جارٍ الاتصال' : 'غير متصل'}
        </span>
      </div>

      {!callRoom ? (
        <div className="group-call-join">
          <button className="primary-btn" type="button" onClick={connectToCall} disabled={connecting}>
            {connecting ? 'جارٍ الانضمام...' : 'انضم للمكالمة الجماعية'}
          </button>
          <span>لا يتم تشغيل الميكروفون أو الكاميرا عند الانضمام.</span>
        </div>
      ) : (
        <>
          <div className="group-call-controls">
            <button className={micEnabled ? 'tiny-primary' : 'tiny-ghost'} type="button" onClick={toggleMicrophone}>
              {micEnabled ? '🎙️ إيقاف الميكروفون' : '🎙️ تشغيل الميكروفون'}
            </button>
            <button className={cameraEnabled ? 'tiny-primary' : 'tiny-ghost'} type="button" onClick={toggleCamera}>
              {cameraEnabled ? '📷 إيقاف الكاميرا' : '📷 تشغيل الكاميرا'}
            </button>
            <button className="group-call-leave" type="button" onClick={leaveCall}>مغادرة المكالمة</button>
          </div>
          <div className="group-call-people">
            {participants.map((participant) => {
              const isLocal = participant.identity === uid;
              const player = players.find((item) => item.uid === participant.identity);
              const displayName = isLocal
                ? profile.displayName
                : (player?.displayName || participant.name || 'لاعب');
              return (
                <ParticipantTile
                  key={participant.identity}
                  participant={participant}
                  displayName={displayName}
                  isLocal={isLocal}
                />
              );
            })}
          </div>
          <p className="group-call-caption">الموجودون في المكالمة: {participants.length}</p>
        </>
      )}

      {connectionError && <p className="group-call-error" role="status">{connectionError}</p>}
    </section>
  );
}
