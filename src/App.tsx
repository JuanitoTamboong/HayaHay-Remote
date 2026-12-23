import { useEffect, useRef, useState } from 'react';
import {
  Wifi, WifiOff, Play, Pause, Square, RefreshCw, SkipForward,
  Trash2, Volume2, ListMusic, Search, Music2, CheckCircle2, AlertCircle,
  Sparkles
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
const makeWsUrl = (room: string) => {
  const host = window.location.hostname || 'localhost';
  return `ws://${host}:${WS_PORT}?room=${encodeURIComponent(room)}`;
};

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const [roomInput, setRoomInput] = useState('');
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [hostOnline, setHostOnline] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [state, setState] = useState<RemoteState | null>(null);
  const [search, setSearch] = useState('');
  const [volume, setVolume] = useState(0.85);
  const [activeTab, setActiveTab] = useState<'songs' | 'queue'>('songs');

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<number | null>(null);
  const closedRef = useRef(false);
  const draggingVolumeRef = useRef(false);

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

  function openSocket(room: string) {
    if (closedRef.current) return;
    setErrorMsg(null);

    let ws: WebSocket;
    try {
      ws = new WebSocket(makeWsUrl(room));
    } catch {
      setErrorMsg('Hindi mabuksan ang WebSocket. Siguraduhing naka-run ang server.');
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
          openSocket(room);
        }, 2000);
      }
    };

    ws.onerror = () => { try { ws.close(); } catch {} };
  }

  function connect() {
    const room = roomInput.trim().toUpperCase();
    if (room.length < 4) {
      setErrorMsg('Ilagay ang Room Code (hal. ABC12).');
      return;
    }
    cleanup();
    closedRef.current = false;
    setConnecting(true);
    openSocket(room);
  }

  useEffect(() => () => cleanup(), []);

  const progress =
    state && state.duration > 0
      ? Math.min(100, (state.currentTime / state.duration) * 100)
      : 0;

  const filteredLibrary = (state?.library || []).filter((s) =>
    `${s.title} ${s.artist}`.toLowerCase().includes(search.toLowerCase())
  );

  /* ==================== CONNECT SCREEN ==================== */
  if (!connected) {
    return (
      <div className="remote-shell connect-shell">
        <div className="remote-card connect-card">
          <div className="brand-pill">
            <Music2 size={18} /> HAYAHAY OKE REMOTE
          </div>
          <h1>Connect to Main Screen</h1>
          <p className="sub">
            Buksan ang <strong>Settings → Remote Control</strong> sa main HayaHay Oke app
            para makuha ang 5-character Room Code.
          </p>

          <input
            className="room-input"
            value={roomInput}
            onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
            placeholder="ABC12"
            maxLength={6}
            autoCapitalize="characters"
            autoCorrect="off"
          />

          <button
            type="button"
            className="btn-primary full"
            onClick={connect}
            disabled={connecting || roomInput.trim().length < 4}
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
        <div className={`status-pill ${hostOnline ? 'online' : 'offline'}`}>
          <Wifi size={14} /> {hostOnline ? 'HOST ONLINE' : 'WAITING FOR HOST'}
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

      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'songs' ? 'active' : ''}`}
          onClick={() => setActiveTab('songs')}
        >
          <Search size={15} /> SONGS ({state?.library?.length || 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'queue' ? 'active' : ''}`}
          onClick={() => setActiveTab('queue')}
        >
          <ListMusic size={15} /> QUEUE ({state?.queue?.length || 0})
        </button>
      </div>

      {activeTab === 'songs' && (
        <section className="remote-card list-card">
          <div className="search-box">
            <Search size={16} />
            <input
              placeholder="Maghanap ng kanta o artist..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="song-list">
            {filteredLibrary.length === 0 ? (
              <p className="empty-msg">Walang kantang naka-sync mula sa main app.</p>
            ) : (
              filteredLibrary.map((song) => {
                const inQueue = state?.queue.some((q) => q.id === song.id);
                const isPlaying = state?.playingTitle === song.title;
                return (
                  <div className="song-item" key={song.id}>
                    <div className="song-meta">
                      <strong>{song.title}</strong>
                      <small>{song.artist}</small>
                    </div>
                    <div className="song-actions">
                      <button
                        type="button"
                        className="mini-btn"
                        disabled={inQueue || isPlaying}
                        onClick={() => sendCommand({ type: 'reserve', songId: song.id })}
                      >
                        {isPlaying ? 'PLAYING' : inQueue ? 'QUEUED' : '+ RESERVE'}
                      </button>
                      <button
                        type="button"
                        className="mini-btn play"
                        onClick={() => sendCommand({ type: 'startSong', songId: song.id })}
                      >
                        <Play size={13} /> PLAY
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {activeTab === 'queue' && (
        <section className="remote-card list-card">
          {state?.queue.length ? (
            <>
              <div className="queue-list">
                {state.queue.map((q, i) => (
                  <div className="song-item" key={q.id}>
                    <span className="queue-num">#{i + 1}</span>
                    <div className="song-meta">
                      <strong>{q.title}</strong>
                      <small>{q.artist}</small>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="btn-danger full"
                onClick={() => sendCommand({ type: 'clearQueue' })}
              >
                <Trash2 size={16} /> CLEAR ALL QUEUE
              </button>
            </>
          ) : (
            <p className="empty-msg">Walang naka-reserve na kanta.</p>
          )}
        </section>
      )}

      <footer className="remote-footer">
        <Sparkles size={13} /> HAYAHAY OKE · OFFLINE LAN REMOTE
      </footer>
    </div>
  );
}