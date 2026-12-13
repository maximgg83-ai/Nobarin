import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  ArrowLeft, Camera, CameraOff, Check, ChevronRight, Copy, Link2,
  LogOut, MessageCircle, Mic, MicOff, Play, Plus, Radio, Send,
  ShieldCheck, Sparkles, Users, Video, Volume2, VolumeX, Youtube
} from 'lucide-react';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || window.location.origin;
const API_URL = import.meta.env.VITE_SERVER_URL || window.location.origin;
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  ...(import.meta.env.VITE_TURN_URL ? [{
    urls: import.meta.env.VITE_TURN_URL,
    username: import.meta.env.VITE_TURN_USERNAME,
    credential: import.meta.env.VITE_TURN_CREDENTIAL
  }] : [])
];

function extractYouTubeId(value) {
  try {
    const url = new URL(value);
    if (url.hostname.includes('youtu.be')) return url.pathname.slice(1).split('/')[0];
    if (url.hostname.includes('youtube.com')) {
      if (url.pathname === '/watch') return url.searchParams.get('v');
      const parts = url.pathname.split('/');
      if (['embed', 'shorts', 'live'].includes(parts[1])) return parts[2];
    }
  } catch { return null; }
  return null;
}

function App() {
  const [screen, setScreen] = useState('home');
  const [name, setName] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [room, setRoom] = useState(null);
  const [selfId, setSelfId] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoId, setVideoId] = useState('');
  const [notice, setNotice] = useState('');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [remotePresent, setRemotePresent] = useState(false);
  const [remoteName, setRemoteName] = useState('Menunggu teman...');
  const [copied, setCopied] = useState(false);
  const [chat, setChat] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const socketRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const peerRef = useRef(null);
  const playerRef = useRef(null);
  const playerReadyRef = useRef(false);
  const roomRef = useRef(null);
  const selfRef = useRef('');
  const isApplyingRemoteRef = useRef(false);
  const lastSyncRef = useRef(0);

  const showNotice = (message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3500);
  };

  const ensureSocket = useCallback(() => {
    if (socketRef.current?.connected) return socketRef.current;
    const socket = io(API_URL, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;
    return socket;
  }, []);

  const startMedia = useCallback(async () => {
    if (localStreamRef.current) return localStreamRef.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Browser ini tidak mendukung kamera. Gunakan HTTPS atau localhost.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: { echoCancellation: true, noiseSuppression: true }
    });
    localStreamRef.current = stream;
    if (localVideoRef.current) localVideoRef.current.srcObject = stream;
    return stream;
  }, []);

  const sendSignal = useCallback((to, signal) => {
    socketRef.current?.emit('webrtc:signal', { to, signal });
  }, []);

  const createPeer = useCallback((peerId, initiator) => {
    if (peerRef.current) peerRef.current.close();
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    peerRef.current = pc;
    localStreamRef.current?.getTracks().forEach(track => pc.addTrack(track, localStreamRef.current));
    pc.ontrack = (event) => {
      const stream = event.streams?.[0];
      if (stream && remoteVideoRef.current) remoteVideoRef.current.srcObject = stream;
      setRemotePresent(true);
    };
    pc.onicecandidate = (event) => {
      if (event.candidate) sendSignal(peerId, { candidate: event.candidate });
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) {
        setRemotePresent(false);
      }
    };
    if (initiator) {
      pc.createOffer().then(offer => pc.setLocalDescription(offer))
        .then(() => sendSignal(peerId, { description: pc.localDescription }))
        .catch(() => showNotice('Gagal memulai koneksi video. Coba masuk ulang.'));
    }
    return pc;
  }, [sendSignal]);

  const handleSignal = useCallback(async ({ from, signal }) => {
    try {
      let pc = peerRef.current;
      if (!pc) pc = createPeer(from, false);
      if (signal.description) {
        await pc.setRemoteDescription(signal.description);
        if (signal.description.type === 'offer') {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal(from, { description: pc.localDescription });
        }
      } else if (signal.candidate) {
        await pc.addIceCandidate(signal.candidate);
      }
    } catch (error) {
      console.error(error);
      showNotice('Koneksi video belum berhasil. Coba refresh room.');
    }
  }, [createPeer, sendSignal]);

  const setupSocketEvents = useCallback((socket, roomCode) => {
    socket.off('webrtc:signal');
    socket.off('peer:joined');
    socket.off('peer:left');
    socket.off('video:change');
    socket.off('playback:update');
    socket.off('chat:message');
    socket.off('room:updated');
    socket.on('webrtc:signal', handleSignal);
    socket.on('peer:joined', ({ peerId, name: peerName }) => {
      setRemoteName(peerName || 'Teman');
      setRemotePresent(true);
      createPeer(peerId, true);
    });
    socket.on('peer:left', () => {
      peerRef.current?.close();
      peerRef.current = null;
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
      setRemotePresent(false);
      setRemoteName('Menunggu teman...');
    });
    socket.on('video:change', ({ videoId: nextId }) => {
      setVideoId(nextId || '');
      setVideoUrl(nextId ? `https://www.youtube.com/watch?v=${nextId}` : '');
      if (playerReadyRef.current && nextId) playerRef.current?.loadVideoById(nextId);
    });
    socket.on('playback:update', (state) => applyPlayback(state));
    socket.on('chat:message', (item) => setChat(prev => [...prev, item]));
    socket.on('room:updated', (updated) => setRoom(updated));
    roomRef.current = roomCode;
  }, [createPeer, handleSignal]);

  const enterRoom = async (mode) => {
    if (!name.trim()) return showNotice('Masukkan nama kamu dulu.');
    try {
      await startMedia();
      const socket = ensureSocket();
      if (!socket.connected) await new Promise((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
      });
      const result = await new Promise(resolve => {
        if (mode === 'create') socket.emit('room:create', { name }, resolve);
        else socket.emit('room:join', { code: codeInput, name }, resolve);
      });
      if (!result?.ok) throw new Error(result?.error || 'Tidak bisa masuk room.');
      setRoom(result.room);
      roomRef.current = result.room.code;
      setSelfId(result.selfId);
      selfRef.current = result.selfId;
      setVideoId(result.room.videoId || '');
      setVideoUrl(result.room.videoId ? `https://www.youtube.com/watch?v=${result.room.videoId}` : '');
      const peer = result.room.members.find(member => member.id !== result.selfId);
      setRemotePresent(Boolean(peer));
      setRemoteName(peer?.name || 'Menunggu teman...');
      setupSocketEvents(socket, result.room.code);
      if (peer) createPeer(peer.id, false);
      setScreen('room');
    } catch (error) {
      showNotice(error.message || 'Tidak bisa mengakses kamera/mikrofon.');
      localStreamRef.current?.getTracks().forEach(track => track.stop());
      localStreamRef.current = null;
    }
  };

  function applyPlayback(state) {
    if (!state || !playerReadyRef.current || !playerRef.current) return;
    const target = Math.max(0, Number(state.time) || 0) + (state.playing ? (Date.now() - state.updatedAt) / 1000 : 0);
    isApplyingRemoteRef.current = true;
    const current = playerRef.current.getCurrentTime?.() || 0;
    if (Math.abs(current - target) > 1.5) playerRef.current.seekTo(target, true);
    if (state.playing) playerRef.current.playVideo?.();
    else playerRef.current.pauseVideo?.();
    window.setTimeout(() => { isApplyingRemoteRef.current = false; }, 900);
  }

  const publishPlayback = (playing) => {
    if (!roomRef.current || !playerRef.current || isApplyingRemoteRef.current) return;
    const now = Date.now();
    if (now - lastSyncRef.current < 500) return;
    lastSyncRef.current = now;
    socketRef.current?.emit('playback:update', {
      code: roomRef.current,
      playing,
      time: playerRef.current.getCurrentTime?.() || 0
    });
  };

  useEffect(() => {
    if (screen !== 'room' || !videoId) return;
    let cancelled = false;
    const loadApi = () => new Promise((resolve) => {
      if (window.YT?.Player) return resolve();
      if (!document.getElementById('youtube-iframe-api')) {
        const tag = document.createElement('script');
        tag.id = 'youtube-iframe-api';
        tag.src = 'https://www.youtube.com/iframe_api';
        document.body.appendChild(tag);
      }
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { previous?.(); resolve(); };
      const check = window.setInterval(() => {
        if (window.YT?.Player) { window.clearInterval(check); resolve(); }
      }, 200);
      window.setTimeout(() => window.clearInterval(check), 12000);
    });
    loadApi().then(() => {
      if (cancelled || !window.YT?.Player) return;
      if (playerRef.current?.destroy) playerRef.current.destroy();
      playerRef.current = new window.YT.Player('youtube-player', {
        videoId,
        playerVars: { autoplay: 0, controls: 1, rel: 0, modestbranding: 1, playsinline: 1 },
        events: {
          onReady: () => { playerReadyRef.current = true; },
          onStateChange: (event) => {
            if (event.data === window.YT.PlayerState.PLAYING) publishPlayback(true);
            if (event.data === window.YT.PlayerState.PAUSED || event.data === window.YT.PlayerState.ENDED) publishPlayback(false);
          },
          onError: () => showNotice('Video tidak dapat diputar atau dibatasi untuk embed.')
        }
      });
    });
    return () => { cancelled = true; playerReadyRef.current = false; };
  }, [screen, videoId]);

  const addVideo = () => {
    const id = extractYouTubeId(videoUrl);
    if (!id) return showNotice('Masukkan link YouTube yang valid.');
    setVideoId(id);
    socketRef.current?.emit('video:change', { code: room?.code, videoId: id });
    setVideoUrl(`https://www.youtube.com/watch?v=${id}`);
  };

  const toggleMic = () => {
    const next = !micOn;
    localStreamRef.current?.getAudioTracks().forEach(track => { track.enabled = next; });
    setMicOn(next);
  };
  const toggleCam = () => {
    const next = !camOn;
    localStreamRef.current?.getVideoTracks().forEach(track => { track.enabled = next; });
    setCamOn(next);
  };

  const leaveRoom = () => {
    socketRef.current?.emit('room:leave', { code: room?.code });
    peerRef.current?.close();
    peerRef.current = null;
    localStreamRef.current?.getTracks().forEach(track => track.stop());
    localStreamRef.current = null;
    if (playerRef.current?.destroy) playerRef.current.destroy();
    playerRef.current = null;
    playerReadyRef.current = false;
    setRoom(null); setVideoId(''); setRemotePresent(false); setChat([]);
    setScreen('home');
  };

  const copyInvite = async () => {
    const link = `${window.location.origin}/?room=${room?.code}`;
    try { await navigator.clipboard.writeText(`Gabung NOBARIN: ${link} | Kode: ${room?.code}`); }
    catch { showNotice(`Kode room: ${room?.code}`); return; }
    setCopied(true); window.setTimeout(() => setCopied(false), 1800);
  };

  const sendChat = (event) => {
    event.preventDefault();
    if (!chatInput.trim()) return;
    socketRef.current?.emit('chat:message', { code: room?.code, text: chatInput.trim() });
    setChatInput('');
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const invited = params.get('room');
    if (invited) setCodeInput(invited.toUpperCase());
  }, []);

  useEffect(() => () => {
    localStreamRef.current?.getTracks().forEach(track => track.stop());
    peerRef.current?.close();
    socketRef.current?.disconnect();
  }, []);

  useEffect(() => {
    if (screen === 'room' && localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [screen]);

  if (screen === 'room') return (
    <main className="app-shell room-shell">
      <header className="topbar">
        <button className="brand" onClick={() => {}}><span className="brand-icon"><Radio size={19}/></span><span>NOBARIN</span></button>
        <div className="room-meta"><span className="live-dot"/><span>ROOM {room?.code}</span><span className="divider-dot">·</span><span>{(room?.members?.length || 1)}/2 ORANG</span></div>
        <button className="icon-button leave-top" onClick={leaveRoom} title="Keluar"><LogOut size={18}/></button>
      </header>
      <div className="room-content">
        <section className="watch-column">
          <div className="section-heading"><div><span className="eyebrow">WATCH PARTY</span><h1>Waktunya nobar.</h1></div><span className="secure-label"><ShieldCheck size={14}/> PRIVATE ROOM</span></div>
          <div className="player-card">
            {videoId ? <div id="youtube-player" className="youtube-frame"/> : (
              <div className="empty-player"><div className="youtube-mark"><Youtube size={34}/></div><h2>Putar sesuatu bersama</h2><p>Masukkan link YouTube untuk mulai menonton.</p></div>
            )}
          </div>
          <div className="video-input-card">
            <div className="input-label"><Link2 size={15}/> LINK YOUTUBE</div>
            <div className="url-row"><input value={videoUrl} onChange={e => setVideoUrl(e.target.value)} onKeyDown={e => e.key === 'Enter' && addVideo()} placeholder="Tempel link YouTube di sini..." /><button className="primary-button" onClick={addVideo}><Play size={15} fill="currentColor"/> Putar</button></div>
          </div>
          <div className="room-tip"><Sparkles size={16}/><span>Kontrol video akan disinkronkan untuk kalian berdua. Gunakan video YouTube yang mengizinkan pemutaran tertanam.</span></div>
        </section>
        <aside className="side-column">
          <div className="side-heading"><div><span className="eyebrow">TOGETHER</span><h2>Teman nobar</h2></div><span className="count-pill"><Users size={13}/>{(room?.members?.length || 1)}/2</span></div>
          <div className="camera-grid">
            <div className="camera-tile local-tile">
              <video ref={localVideoRef} autoPlay muted playsInline/>
              {!camOn && <div className="camera-off"><CameraOff size={24}/><span>Kamera mati</span></div>}
              <div className="camera-caption"><span className="camera-live"/>{name || 'Kamu'} <span className="you-tag">KAMU</span></div>
            </div>
            <div className="camera-tile remote-tile">
              <video ref={remoteVideoRef} autoPlay playsInline/>
              {!remotePresent && <div className="waiting-state"><div className="avatar">{(remoteName || 'T')[0].toUpperCase()}</div><strong>{remoteName}</strong><span>Bagikan kode room untuk mengundang</span></div>}
              <div className="camera-caption"><span className={remotePresent ? 'camera-live' : 'camera-wait'}/>{remoteName}</div>
            </div>
          </div>
          <div className="call-controls">
            <button className={`control-button ${!micOn ? 'control-off' : ''}`} onClick={toggleMic}><span>{micOn ? <Mic size={18}/> : <MicOff size={18}/>}</span><small>{micOn ? 'Mute' : 'Unmute'}</small></button>
            <button className={`control-button ${!camOn ? 'control-off' : ''}`} onClick={toggleCam}><span>{camOn ? <Camera size={18}/> : <CameraOff size={18}/>}</span><small>{camOn ? 'Kamera' : 'Kamera off'}</small></button>
            <button className="control-button" onClick={copyInvite}><span>{copied ? <Check size={18}/> : <Copy size={18}/>}</span><small>{copied ? 'Tersalin' : 'Undang'}</small></button>
            <button className="control-button hangup" onClick={leaveRoom}><span><LogOut size={18}/></span><small>Keluar</small></button>
          </div>
          <div className="invite-card"><div className="invite-icon"><Users size={18}/></div><div className="invite-copy"><strong>Ajak temanmu</strong><span>Kode room <b>{room?.code}</b></span></div><button className="copy-button" onClick={copyInvite}><Copy size={15}/></button></div>
          <div className="chat-card">
            <div className="chat-title"><div><MessageCircle size={16}/><strong>Obrolan</strong></div><span>ROOM CHAT</span></div>
            <div className="chat-messages">{chat.length ? chat.map(item => <div className="chat-line" key={item.id}><b>{item.name}</b><span>{item.text}</span></div>) : <div className="chat-empty">Belum ada pesan. Sapa temanmu 👋</div>}</div>
            <form className="chat-form" onSubmit={sendChat}><input value={chatInput} onChange={e => setChatInput(e.target.value)} placeholder="Kirim pesan..." /><button aria-label="Kirim"><Send size={16}/></button></form>
          </div>
        </aside>
      </div>
      {notice && <div className="toast">{notice}</div>}
    </main>
  );

  return (
    <main className="app-shell home-shell">
      <header className="topbar"><a className="brand" href="#"><span className="brand-icon"><Radio size={19}/></span><span>NOBARIN</span></a><div className="topbar-note"><span className="live-dot"/> WATCH TOGETHER, FEEL CLOSER</div><span className="topbar-version">BETA</span></header>
      <section className="hero">
        <div className="hero-copy"><div className="hero-badge"><Sparkles size={14}/> YOUR PRIVATE WATCH PARTY</div><h1>Jarak boleh jauh.<br/><span>Nobar tetap dekat.</span></h1><p>Nonton YouTube bareng, ngobrol langsung, dan tetap bisa saling lihat. Semua dalam satu ruang privat.</p><div className="hero-points"><span><Video size={15}/> Video call 1-on-1</span><span><Youtube size={16}/> YouTube sync</span><span><ShieldCheck size={15}/> Room privat</span></div></div>
        <div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="floating-card video-preview"><div className="preview-top"><span className="preview-dot"/> NOW PLAYING <span>12:48</span></div><div className="preview-screen"><div className="play-circle"><Play size={22} fill="currentColor"/></div><span>YOUR NEXT FAVORITE VIDEO</span></div><div className="preview-bottom"><span className="mini-avatar avatar-a">A</span><span className="mini-avatar avatar-b">B</span><div><b>Watching together</b><small>Just the two of you.</small></div></div></div><div className="floating-chip chip-one"><span className="chip-pulse"/> Both connected</div><div className="floating-chip chip-two"><Youtube size={16}/> In sync, always.</div></div>
      </section>
      <section className="entry-section">
        <div className="entry-intro"><span className="eyebrow">LET'S GET STARTED</span><h2>Siap buat momen bareng?</h2><p>Masukkan nama, lalu buat ruang baru atau gabung ke ruang temanmu.</p></div>
        <div className="entry-card">
          <label className="field-label" htmlFor="name">NAMA KAMU</label><input id="name" className="text-field" value={name} onChange={e => setName(e.target.value)} placeholder="Contoh: Alex" maxLength={24}/>
          <button className="create-button" onClick={() => enterRoom('create')}><Plus size={18}/> Buat room baru <ChevronRight size={17}/></button>
          <div className="or-divider"><span/> ATAU <span/></div>
          <label className="field-label" htmlFor="room-code">PUNYA KODE ROOM?</label><div className="join-row"><input id="room-code" className="text-field" value={codeInput} onChange={e => setCodeInput(e.target.value.toUpperCase())} placeholder="CONTOH: A1B2C3" maxLength={6}/><button className="join-button" disabled={codeInput.trim().length < 6 || !name.trim()} onClick={() => enterRoom('join')}>Gabung <ArrowLeft size={16}/></button></div>
          <div className="privacy-note"><ShieldCheck size={15}/> Kamera dan mikrofon hanya aktif setelah kamu mengizinkannya.</div>
        </div>
      </section>
      <footer className="footer"><span>© 2026 NOBARIN</span><span>Made for moments that matter <span className="heart">♥</span></span></footer>
      {notice && <div className="toast">{notice}</div>}
    </main>
  );
}

export default App;
