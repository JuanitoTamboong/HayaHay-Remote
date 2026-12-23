import { useEffect, useRef, useState } from 'react';
import {
  Wifi, WifiOff, Play, Pause, Square, RefreshCw, SkipForward,
  Volume2, Search, Music2, CheckCircle2, AlertCircle,
  Plus, X, ChevronDown, ChevronRight
} from 'lucide-react';

type RemoteCommand =
  | { type: 'play' } | { type: 'pause' } | { type: 'stop' }
  | { type: 'next' } | { type: 'prev' }
  | { type: 'seek'; time: number }
  | { type: 'reserve'; songId: string }
  | { type: 'clearQueue' }
  | { type: 'toggleAutoNext' }
  | { type: 'setVolume'; value: number }
  | { type: 'startSong'; songId: string };

type RemoteState = {
  playingTitle: string | null;
  playingArtist: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  queue: { id: string; title: string; artist: string }[];
  autoNext: boolean;
  volume?: number;
  library?: { id: string; title: string; artist: string }[];
};

const WS_PORT = 8787;
const HOST_IP_KEY = 'hayahay_remote_host_ip';
const ROOM_KEY = 'hayahay_remote_room_client';

const makeWsUrl = (room: string, hostIp: string) => {
  const host = (hostIp || '').trim() || window.location.hostname || 'localhost';
  return `ws://${host}:${WS_PORT}?room=${encodeURIComponent(room)}`;
};

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const [hostIp, setHostIp] = useState(() => {
    try { return localStorage.getItem(HOST_IP_KEY) || ''; } catch { return ''; }
  });
  const [roomInput, setRoomInput] = useState(() => {
    try { return localStorage.getItem(ROOM_KEY) || ''; } catch { return ''; }
  });
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [hostOnline, setHostOnline] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [state, setState] = useState<RemoteState | null>(null);
  const [search, setSearch] = useState('');
  const [volume, setVolume] = useState(0.85);

  const [songsOpen, setSongsOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<number | null>(null);
  const closedRef = useRef(false);
  const draggingVolumeRef = useRef(false);
  const currentRoomRef = useRef<string>('');

  function cleanup() {
    closedRef.current = true;
    if (reconnectRef.current) {
      window.clearTimeout(reconnectRef.current);
      reconnectRef.current = null;
    }
    try { wsRef.current?.close(); } catch {}
    wsRef.current = null;
  }

  function disconnect() {
    cleanup();
    setConnected(false);
    setConnecting(false);
    setHostOnline(false);
    setState(null);
  }

  function send(payload: any) {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    } else {
      console.warn('[RemoteClient] WS not open — cannot send:', payload);
    }
  }

  function sendCommand(command: RemoteCommand) {
    console.log('[RemoteClient] sending:', command);
    send({ type: 'command', command });
  }

  function openSocket(room: string, ip: string) {
    if (closedRef.current) return;
    setErrorMsg(null);

    let ws: WebSocket;
    try {
      ws = new WebSocket(makeWsUrl(room, ip));
    } catch {
      setErrorMsg('Hindi mabuksan ang WebSocket. Siguraduhing naka-run ang server at tama ang IP.');
      setConnecting(false);
      return;
    }

    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'hello', room, role: 'client' }));
      setConnected(true);
      setConnecting(false);
      setErrorMsg(null);

      setTimeout(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'getState' }));
        }
      }, 150);

      setTimeout(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'getState' }));
        }
      }, 800);

      setTimeout(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'getState' }));
        }
      }, 2000);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'state') {
          setState(msg.state);
          setHostOnline(Boolean(msg.state));
          if (!draggingVolumeRef.current && typeof msg.state?.volume === 'number') {
            setVolume(msg.state.volume);
          }
        } else if (msg.type === 'hello-ok') {
          setHostOnline(true);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'getState' }));
          }
        }
      } catch {}
    };

    ws.onclose = () => {
      setConnected(false);
      setHostOnline(false);
      if (!closedRef.current) {
        setConnecting(true);
        reconnectRef.current = window.setTimeout(() => {
          reconnectRef.current = null;
          openSocket(currentRoomRef.current, ip);
        }, 2000);
      }
    };

    ws.onerror = () => { try { ws.close(); } catch {} };
  }

  function connect() {
    const room = roomInput.trim().toUpperCase();
    const ip = hostIp.trim();

    if (!ip) {
      setErrorMsg('Ilagay ang IP ng Main Device (hal. 192.168.1.5).');
      return;
    }
    if (room.length < 4) {
      setErrorMsg('Ilagay ang Room Code (hal. ABC12).');
      return;
    }

    try {
      localStorage.setItem(HOST_IP_KEY, ip);
      localStorage.setItem(ROOM_KEY, room);
    } catch {}

    cleanup();
    closedRef.current = false;
    currentRoomRef.current = room;
    setConnecting(true);
    openSocket(room, ip);
  }

  useEffect(() => () => cleanup(), []);

  const progress =
    state && state.duration > 0
      ? Math.min(100, (state.currentTime / state.duration) * 100)
      : 0;

  const filteredLibrary = (state?.library || []).filter((s) =>
    `${s.title} ${s.artist}`.toLowerCase().includes(search.toLowerCase())
  );

  const queueList = state?.queue || [];

  /* ==================== CONNECT SCREEN ==================== */
  if (!connected) {
    return (
      <div className="remote-shell connect-shell">
        <div className="remote-card connect-card">
          <div className="connect-logo-wrap">
            <img
              src="/images/HayaHay-logo.png"
              alt="HayaHay OKE"
              className="connect-logo"
            />
          </div>
          <div className="brand-pill">
            <Music2 size={18} /> HAYAHAY OKE REMOTE
          </div>
          <h1>Connect to Main Screen</h1>
          <p className="sub">
            Buksan ang <strong>Settings → Remote Control</strong> sa main HayaHay Oke app
            para makuha ang <strong>IP</strong> at <strong>Room Code</strong>.
          </p>

          {/* IP Input */}
          <div style={{ textAlign: 'left', marginBottom: '6px' }}>
            <label style={{ fontSize: '0.7rem', letterSpacing: '1.4px', color: '#a78bfa', fontWeight: 700 }}>
              MAIN DEVICE IP
            </label>
          </div>
          <input
            className="ip-input"
            value={hostIp}
            onChange={(e) => setHostIp(e.target.value)}
            placeholder="192.168.1.5"
            autoCapitalize="none"
            autoCorrect="off"
            inputMode="decimal"
            spellCheck={false}
          />

          {/* Room Code Input */}
          <div style={{ textAlign: 'left', marginBottom: '6px' }}>
            <label style={{ fontSize: '0.7rem', letterSpacing: '1.4px', color: '#a78bfa', fontWeight: 700 }}>
              ROOM CODE
            </label>
          </div>
          <input
            className="room-input"
            value={roomInput}
            onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
            placeholder="ABC12"
            maxLength={6}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
          />

          <button
            type="button"
            className="btn-primary full"
            onClick={connect}
            disabled={connecting || roomInput.trim().length < 4 || !hostIp.trim()}
          >
            {connecting ? (
              <>
                <span className="spinner" /> CONNECTING TO LOCAL SERVER…
              </>
            ) : (
              <>
                <Wifi size={18} /> CONNECT OFFLINE
              </>
            )}
          </button>

          {errorMsg && (
            <div className="alert-box">
              <AlertCircle size={16} /> {errorMsg}
            </div>
          )}

          <div className="offline-note">
            <CheckCircle2 size={15} />
            <span>
              100% Offline LAN mode — walang internet needed. Siguraduhing parehas
              ng WiFi ang phone at main device.
            </span>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== CONNECTED REMOTE ==================== */
  return (
    <div className="remote-shell">
      <header className="remote-header">
        <div className="header-left">
          <img
            src="/images/HayaHay-logo.png"
            alt="HayaHay OKE"
            className="header-logo"
          />
          <div className={`status-pill ${hostOnline ? 'online' : 'offline'}`}>
            <Wifi size={14} /> {hostOnline ? 'HOST ONLINE' : 'WAITING FOR HOST'}
          </div>
        </div>
        <button type="button" className="btn-ghost" onClick={disconnect}>
          <WifiOff size={14} /> DISCONNECT
        </button>
      </header>

      {!hostOnline && (
        <div className="alert-box" style={{ justifyContent: 'flex-start' }}>
          <AlertCircle size={16} /> Naka-connect ang remote sa server, pero wala pang main HayaHay app na naka-open sa room na ito.
        </div>
      )}

      {/* ===== NOW PLAYING ===== */}
      <section className="remote-card now-playing-card">
        <div className="np-top">
          <span className="eyebrow">NOW PLAYING</span>
          <span className={`play-badge ${state?.isPlaying ? 'playing' : 'paused'}`}>
            {state?.isPlaying ? '● PLAYING' : '❚❚ PAUSED'}
          </span>
        </div>

        <h2>{state?.playingTitle || 'Walang tumutugtog'}</h2>
        <p className="artist">{state?.playingArtist || 'Pumili ng kanta sa library'}</p>

        <div className="progress-wrap">
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
          <input
            type="range"
            className="seek-slider"
            min={0}
            max={Math.max(1, state?.duration || 1)}
            step={0.5}
            value={state?.currentTime || 0}
            onChange={(e) => sendCommand({ type: 'seek', time: Number(e.target.value) })}
          />
          <div className="time-row">
            <span>{formatTime(state?.currentTime || 0)}</span>
            <span>{formatTime(state?.duration || 0)}</span>
          </div>
        </div>

        <div className="control-grid">
          <button type="button" className="ctrl-btn" onClick={() => sendCommand({ type: 'prev' })}>
            <RefreshCw size={22} />
            <span>RESTART</span>
          </button>

          <button
            type="button"
            className="ctrl-btn primary"
            onClick={() => sendCommand({ type: state?.isPlaying ? 'pause' : 'play' })}
          >
            {state?.isPlaying ? <Pause size={28} /> : <Play size={28} />}
            <span>{state?.isPlaying ? 'PAUSE' : 'PLAY'}</span>
          </button>

          <button type="button" className="ctrl-btn danger" onClick={() => sendCommand({ type: 'stop' })}>
            <Square size={20} />
            <span>STOP</span>
          </button>

          <button type="button" className="ctrl-btn" onClick={() => sendCommand({ type: 'next' })}>
            <SkipForward size={22} />
            <span>SKIP NEXT</span>
          </button>
        </div>
      </section>

      {/* ===== QUICK CONTROLS ===== */}
      <section className="remote-card quick-card">
        <div className="volume-row">
          <Volume2 size={18} />
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.01}
            value={volume}
            onMouseDown={() => { draggingVolumeRef.current = true; }}
            onMouseUp={() => { draggingVolumeRef.current = false; }}
            onTouchStart={() => { draggingVolumeRef.current = true; }}
            onTouchEnd={() => { draggingVolumeRef.current = false; }}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVolume(v);
              sendCommand({ type: 'setVolume', value: v });
            }}
          />
          <span className="vol-val">{Math.round(volume * 100)}%</span>
        </div>

        <div className="toggle-row">
          <span>Auto-Next Reserved Queue</span>
          <button
            type="button"
            className={`pill-toggle ${state?.autoNext ? 'on' : 'off'}`}
            onClick={() => sendCommand({ type: 'toggleAutoNext' })}
          >
            {state?.autoNext ? 'ON' : 'OFF'}
          </button>
        </div>
      </section>

      {/* ===== SONGS LIBRARY ===== */}
      <section className="remote-card list-card">
        <div
          role="button"
          tabIndex={0}
          className="section-head clickable"
          onClick={() => setSongsOpen(v => !v)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSongsOpen(v => !v);
            }
          }}
          aria-expanded={songsOpen}
        >
          <div className="section-title">
            {songsOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            <Search size={16} />
            <span>SONGS LIBRARY</span>
            <span className="count-badge">{state?.library?.length || 0}</span>
          </div>
          <span className={`section-toggle ${songsOpen ? 'open' : ''}`}>
            {songsOpen ? 'HIDE' : 'OPEN'}
          </span>
        </div>

        {songsOpen && (
          <>
            <div className="search-box">
              <Search size={16} />
              <input
                placeholder="Maghanap ng kanta o artist..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="clear-search"
                  onClick={() => setSearch('')}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="song-list">
              {filteredLibrary.length === 0 ? (
                <p className="empty-msg">Walang kantang naka-sync mula sa main app.</p>
              ) : (
                filteredLibrary.map((song) => {
                  const inQueue = queueList.some((q) => q.id === song.id);
                  const isPlaying = state?.playingTitle === song.title;
                  return (
                    <div className="song-item" key={song.id}>
                      <div className="song-meta">
                        <strong>{song.title}</strong>
                        <small>{song.artist}</small>
                      </div>
                      <div className="song-actions">
                        {isPlaying ? (
                          <span className="playing-tag">PLAYING</span>
                        ) : (
                          <button
                            type="button"
                            className="btn-play-song"
                            onClick={() => sendCommand({ type: 'startSong', songId: song.id })}
                          >
                            <Play size={14} /> PLAY
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-reserve-song"
                          disabled={inQueue || isPlaying}
                          onClick={() => sendCommand({ type: 'reserve', songId: song.id })}
                        >
                          {inQueue ? 'QUEUED' : <><Plus size={14} /> RESERVE</>}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </section>

      {/* ===== RESERVED QUEUE ===== */}
      <section className="remote-card list-card queue-card">
        <div
          role="button"
          tabIndex={0}
          className="section-head clickable"
          onClick={() => setQueueOpen(v => !v)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setQueueOpen(v => !v);
            }
          }}
          aria-expanded={queueOpen}
        >
          <div className="section-title">
            {queueOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            <Music2 size={16} />
            <span>RESERVED QUEUE</span>
            <span className="count-badge">{queueList.length}</span>
          </div>
          <span className={`section-toggle ${queueOpen ? 'open' : ''}`}>
            {queueOpen ? 'HIDE' : 'OPEN'}
          </span>
        </div>

        {queueOpen && (
          <>
            {queueList.length === 0 ? (
              <p className="empty-msg">Walang naka-reserve na kanta.</p>
            ) : (
              <div className="queue-list">
                {queueList.map((q, idx) => (
                  <div className="queue-item" key={q.id}>
                    <span className="queue-num">{String(idx + 1).padStart(2, '0')}</span>
                    <div className="song-meta">
                      <strong>{q.title}</strong>
                      <small>{q.artist}</small>
                    </div>
                    <button
                      type="button"
                      className="btn-play-song"
                      onClick={() => sendCommand({ type: 'startSong', songId: q.id })}
                    >
                      <Play size={14} /> PLAY NOW
                    </button>
                  </div>
                ))}
              </div>
            )}
            {queueList.length > 0 && (
              <button
                type="button"
                className="btn-clear-queue"
                onClick={() => sendCommand({ type: 'clearQueue' })}
              >
                <X size={14} /> CLEAR QUEUE
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}