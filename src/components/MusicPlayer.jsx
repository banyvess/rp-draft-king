import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Icon, Modal, Spinner } from './UI.jsx';
import {
  downloadTrackFile,
  getOfflineTrackIds,
  getPlayableSource,
  isOfflineSaveSupported,
  listTracks,
  removeTrackOffline,
  saveTrackOffline,
  subscribeToTracks,
} from '../online/supabase.js';

function formatDuration(seconds) {
  if (!seconds) return '';
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/* ---------- Hiding the mini bar ----------
 * On phones the mini bar must never sit on top of a text box. It slides out of view:
 *   1. while any screen asks for it with useHideMusicBar(true) (e.g. the chat drawer), and
 *   2. while the on-screen keyboard is open (any text box on any screen).
 * The music keeps playing. The request is stored as an attribute on <html>, so it works
 * even if this file ends up bundled twice.
 */
const HIDE_ATTR = 'data-hide-music-bar';
const KEYBOARD_MIN_PX = 150; // the visible area shrank this much: the keyboard is open

function changeHideCount(delta) {
  const root = document.documentElement;
  const next = Math.max(0, (Number(root.getAttribute(HIDE_ATTR)) || 0) + delta);
  if (next) root.setAttribute(HIDE_ATTR, String(next));
  else root.removeAttribute(HIDE_ATTR);
}

/** Hide the music bar while `active` is true. */
export function useHideMusicBar(active) {
  useEffect(() => {
    if (!active) return undefined;
    changeHideCount(1);
    return () => changeHideCount(-1);
  }, [active]);
}

const isTextField = (el) =>
  !!el &&
  (el.isContentEditable ||
    el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && !/^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/i.test(el.type)));

function keyboardOpen() {
  const vv = window.visualViewport;
  if (vv && window.innerHeight - vv.height > KEYBOARD_MIN_PX) return true;
  // Touch screens: a focused text box means the keyboard is (about to be) open.
  return window.matchMedia('(pointer: coarse)').matches && isTextField(document.activeElement);
}

function subscribeHide(listener) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: [HIDE_ATTR] });
  const vv = window.visualViewport;
  vv?.addEventListener('resize', listener);
  document.addEventListener('focusin', listener);
  document.addEventListener('focusout', listener);
  return () => {
    observer.disconnect();
    vv?.removeEventListener('resize', listener);
    document.removeEventListener('focusin', listener);
    document.removeEventListener('focusout', listener);
  };
}

const isBarHidden = () => document.documentElement.hasAttribute(HIDE_ATTR) || keyboardOpen();

function useMusicBarHidden() {
  return useSyncExternalStore(subscribeHide, isBarHidden, () => false);
}

/**
 * Background music for everyone: plays the admin's playlist on a loop.
 * Mounted once in App, so music keeps playing between screens.
 * Songs can be saved inside the app for offline play, or downloaded to the device.
 */
export default function MusicPlayer({ enabled, volume, onVolumeChange, tracksVersion }) {
  const audioRef = useRef(null);
  const sourceRef = useRef(null);
  const wantPlay = useRef(true); // false once the user presses pause

  const [tracks, setTracks] = useState([]);
  const [currentId, setCurrentId] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [offlineIds, setOfflineIds] = useState(() => new Set());
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState({}); // trackId -> 'saving' | 'downloading'
  const [error, setError] = useState('');
  const barHidden = useMusicBarHidden();

  /* ---------- Playlist ---------- */

  const loadTracks = useCallback(async () => {
    try {
      const list = await listTracks();
      setTracks(list);
      setOfflineIds(await getOfflineTrackIds(list));
    } catch {
      setTracks([]);
    }
  }, []);

  useEffect(() => {
    loadTracks();
  }, [loadTracks, tracksVersion]);

  useEffect(() => subscribeToTracks(loadTracks), [loadTracks]);

  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      loadTracks();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [loadTracks]);

  // Without internet, only songs saved offline can play.
  const playable = useMemo(
    () => (online ? tracks : tracks.filter((t) => offlineIds.has(t.id))),
    [online, tracks, offlineIds]
  );
  const current = playable.find((t) => t.id === currentId) || playable[0] || null;

  const step = useCallback(
    (dir) => {
      if (!playable.length) return;
      const i = Math.max(0, playable.findIndex((t) => t.id === current?.id));
      setCurrentId(playable[(i + dir + playable.length) % playable.length].id);
    },
    [playable, current]
  );

  /* ---------- Audio element ---------- */

  const tryPlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audio.src || !enabled || !wantPlay.current) return;
    audio.play().catch(() => {
      /* autoplay blocked until the user taps — handled below */
    });
  }, [enabled]);

  // Load the current song (saved copy if available, otherwise stream).
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !current) return undefined;
    let cancelled = false;
    getPlayableSource(current).then((source) => {
      if (cancelled) {
        source.release();
        return;
      }
      sourceRef.current?.release();
      sourceRef.current = source;
      audio.src = source.src;
      setError('');
      tryPlay();
    });
    return () => {
      cancelled = true;
    };
    // Reload only when the song itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, current?.url]);

  useEffect(() => () => sourceRef.current?.release(), []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = Math.min(1, Math.max(0, volume));
  }, [volume]);

  useEffect(() => {
    if (enabled) {
      wantPlay.current = true;
      tryPlay();
    } else {
      audioRef.current?.pause();
    }
  }, [enabled, tryPlay]);

  // Browsers block sound until the first tap: start the music then.
  useEffect(() => {
    if (!enabled) return undefined;
    const start = () => {
      if (audioRef.current?.paused) tryPlay();
    };
    document.addEventListener('pointerdown', start, { once: true });
    return () => document.removeEventListener('pointerdown', start);
  }, [enabled, tryPlay, current?.id]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      wantPlay.current = true;
      tryPlay();
    } else {
      wantPlay.current = false;
      audio.pause();
    }
  };

  // Lock-screen / headphone controls.
  useEffect(() => {
    if (!('mediaSession' in navigator) || !current) return;
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: current.title,
        artist: current.artist || 'RP DRAFT KING',
        album: 'RP DRAFT KING',
      });
      navigator.mediaSession.setActionHandler('play', togglePlay);
      navigator.mediaSession.setActionHandler('pause', togglePlay);
      navigator.mediaSession.setActionHandler('nexttrack', () => step(1));
      navigator.mediaSession.setActionHandler('previoustrack', () => step(-1));
    } catch {
      /* not supported */
    }
  });

  /* ---------- Offline + download ---------- */

  async function toggleOffline(track) {
    setBusy((b) => ({ ...b, [track.id]: 'saving' }));
    setError('');
    try {
      if (offlineIds.has(track.id)) await removeTrackOffline(track);
      else await saveTrackOffline(track);
      setOfflineIds(await getOfflineTrackIds(tracks));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy((b) => ({ ...b, [track.id]: null }));
    }
  }

  async function download(track) {
    setBusy((b) => ({ ...b, [track.id]: 'downloading' }));
    try {
      await downloadTrackFile(track);
    } finally {
      setBusy((b) => ({ ...b, [track.id]: null }));
    }
  }

  const audioEl = (
    <audio
      ref={audioRef}
      preload="auto"
      onPlay={() => setPlaying(true)}
      onPause={() => setPlaying(false)}
      onEnded={() => (playable.length > 1 ? step(1) : tryPlay())}
      onError={() => {
        if (!audioRef.current?.src) return;
        setError(online ? 'Could not play this song.' : 'This song is not saved for offline play.');
        if (playable.length > 1) setTimeout(() => step(1), 1500);
      }}
    />
  );

  if (!enabled || !current) return audioEl;

  return (
    <>
      {audioEl}

      {/* Mini player bar */}
      <div
        inert={barHidden}
        aria-hidden={barHidden || undefined}
        className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        style={{
          transform: barHidden ? 'translateY(130%)' : 'translateY(0)',
          opacity: barHidden ? 0 : 1,
          visibility: barHidden ? 'hidden' : 'visible',
          pointerEvents: barHidden ? 'none' : undefined,
          // Slide out, then become invisible; when coming back, become visible first.
          transition: barHidden
            ? 'transform 250ms ease-in, opacity 250ms ease-in, visibility 0s linear 250ms'
            : 'transform 300ms ease-out, opacity 300ms ease-out, visibility 0s',
        }}
      >
        <div className="mx-auto flex max-w-xl items-center gap-2 rounded-2xl bg-[#0d1b44]/95 p-2 shadow-2xl ring-1 ring-white/10 backdrop-blur">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-1 text-left"
            aria-label="Open playlist"
          >
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-400 to-rose-500 text-slate-900 ${
                playing ? 'animate-pulse' : ''
              }`}
            >
              <Icon name="music" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold">{current.title}</span>
              <span className="block truncate text-xs text-white/50">
                {offlineIds.has(current.id) ? 'Saved offline · ' : ''}
                {current.artist || 'Background music'}
              </span>
            </span>
          </button>
          <button type="button" aria-label="Previous song" onClick={() => step(-1)} className="grid h-10 w-9 place-items-center text-white/80 active:scale-90">
            <Icon name="prev" className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label={playing ? 'Pause music' : 'Play music'}
            onClick={togglePlay}
            className="grid h-11 w-11 place-items-center rounded-full bg-white text-slate-900 active:scale-90"
          >
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <button type="button" aria-label="Next song" onClick={() => step(1)} className="grid h-10 w-9 place-items-center text-white/80 active:scale-90">
            <Icon name="next" className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Playlist sheet */}
      <Modal open={open} onClose={() => setOpen(false)}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-extrabold">Music</h2>
          <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="grid h-10 w-10 place-items-center rounded-xl bg-white/10">
            <Icon name="close" />
          </button>
        </div>

        <label className="mb-4 flex items-center gap-3">
          <Icon name="volume" className="h-5 w-5 shrink-0 text-white/70" />
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            className="w-full accent-amber-400"
            aria-label="Music volume"
          />
        </label>

        {!online && (
          <p className="mb-3 rounded-xl bg-sky-500/15 px-3 py-2 text-sm text-sky-100">
            You&apos;re offline — only saved songs can play.
          </p>
        )}
        {error && <p className="mb-3 rounded-xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200">{error}</p>}

        <ul className="space-y-2">
          {tracks.map((t) => {
            const isCurrent = t.id === current.id;
            const saved = offlineIds.has(t.id);
            const canPlay = online || saved;
            return (
              <li
                key={t.id}
                className={`rounded-2xl p-3 ${isCurrent ? 'bg-amber-400/15 ring-1 ring-amber-400/50' : 'bg-white/5'}`}
              >
                <button
                  type="button"
                  disabled={!canPlay}
                  onClick={() => {
                    wantPlay.current = true;
                    setCurrentId(t.id);
                    if (isCurrent) tryPlay();
                  }}
                  className="flex w-full items-center gap-3 text-left disabled:opacity-40"
                >
                  <Icon name={isCurrent && playing ? 'pause' : 'play'} className="h-4 w-4 shrink-0 text-amber-300" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{t.title}</span>
                    <span className="block truncate text-xs text-white/50">
                      {[t.artist, formatDuration(t.duration_seconds)].filter(Boolean).join(' · ') || 'Background music'}
                    </span>
                  </span>
                </button>
                <div className="mt-2 flex gap-2 pl-7">
                  {isOfflineSaveSupported() && (
                    <button
                      type="button"
                      onClick={() => toggleOffline(t)}
                      disabled={!!busy[t.id] || (!online && !saved)}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-40 ${
                        saved ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/10'
                      }`}
                    >
                      {busy[t.id] === 'saving' ? (
                        <Spinner className="h-3.5 w-3.5" />
                      ) : (
                        <Icon name={saved ? 'check' : 'saved'} className="h-3.5 w-3.5" />
                      )}
                      {saved ? 'Saved offline' : 'Save offline'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => download(t)}
                    disabled={!!busy[t.id] || (!online && !saved)}
                    className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold disabled:opacity-40"
                  >
                    {busy[t.id] === 'downloading' ? <Spinner className="h-3.5 w-3.5" /> : <Icon name="download" className="h-3.5 w-3.5" />}
                    Download
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </Modal>
    </>
  );
}
