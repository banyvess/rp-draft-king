import { useCallback, useEffect, useRef, useState } from 'react';
import MusicPlayer from './components/MusicPlayer.jsx';
import SignIn from './components/SignIn.jsx';
import { IconButton, Modal } from './components/UI.jsx';
import Home from './pages/Home.jsx';
import OfflineGame from './pages/OfflineGame.jsx';
import AIGame from './pages/AIGame.jsx';
import OnlineLobby from './pages/OnlineLobby.jsx';
import OnlineGame from './pages/OnlineGame.jsx';
import Leaderboard from './pages/Leaderboard.jsx';
import Settings from './pages/Settings.jsx';
import { getProfile, onAuthChange } from './online/supabase.js';
import { unlockAudio } from './game/sfx.js';
import { DEFAULT_THEME_ID, ThemeContext, getTheme } from './game/themes.js';

/* ------------------------------------------------------------------ */
/* Settings (saved on the device)                                      */
/* ------------------------------------------------------------------ */

const SETTINGS_KEY = 'rpdk:settings';
const DEFAULT_SETTINGS = { theme: DEFAULT_THEME_ID, showHints: true, musicEnabled: true, musicVolume: 0.4 };

function loadSettings() {
  try {
    const saved = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
    // Turn old theme ids ('wood', 'dark') or unknown ones into a current theme id.
    return { ...saved, theme: getTheme(saved.theme).id };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/* ------------------------------------------------------------------ */
/* Hash routing: #/home, #/offline, #/ai/hard, #/online, #/room/<id>,  */
/* #/join/<code>, #/leaderboard, #/settings.                           */
/* The phone's back button works, and a refresh keeps you in place.    */
/* ------------------------------------------------------------------ */

function parseHash() {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  // Supabase sign-in redirects put tokens in the hash (#access_token=...): treat as home.
  if (!parts.length || parts[0].includes('=')) return { screen: 'home', params: [] };
  return { screen: parts[0], params: parts.slice(1).map(decodeURIComponent) };
}

function useHashRoute() {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const nav = useCallback((screen, ...params) => {
    const hash = `#/${[screen, ...params].map(encodeURIComponent).join('/')}`;
    if (window.location.hash !== hash) window.location.hash = hash;
  }, []);
  return [route, nav];
}

/** Fade/slide each screen in. */
function PageTransition({ children }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.animate?.(
      [
        { opacity: 0, transform: 'translateY(10px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 220, easing: 'ease-out' }
    );
  }, []);
  return <div ref={ref}>{children}</div>;
}

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */

export default function App() {
  const [{ screen, params }, nav] = useHashRoute();
  const [settings, setSettings] = useState(loadSettings);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [tracksVersion, setTracksVersion] = useState(0);
  const [signInOpen, setSignInOpen] = useState(false);
  const openSignIn = useCallback(() => setSignInOpen(true), []);

  const updateSettings = useCallback((changes) => {
    setSettings((prev) => {
      const next = { ...prev, ...changes };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  // Auth: who is signed in?
  useEffect(() => onAuthChange(setUser), []);

  // Close the sign-in popup as soon as sign-in succeeds.
  useEffect(() => {
    if (user) setSignInOpen(false);
  }, [user]);

  const userId = user?.id;
  const refreshProfile = useCallback(async () => {
    if (!userId) {
      setProfile(null);
      return;
    }
    try {
      setProfile(await getProfile(userId));
    } catch {
      /* offline — keep what we have */
    }
  }, [userId]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  // iOS needs a tap before any sound can play.
  useEffect(() => {
    document.addEventListener('pointerdown', unlockAudio, { once: true });
    return () => document.removeEventListener('pointerdown', unlockAudio);
  }, []);

  const shared = { nav, user, profile, refreshProfile, settings, openSignIn };
  const theme = getTheme(settings.theme);

  let page;
  switch (screen) {
    case 'offline':
      page = <OfflineGame {...shared} />;
      break;
    case 'ai':
      page = <AIGame key={params[0]} {...shared} difficulty={params[0]} />;
      break;
    case 'online':
      page = <OnlineLobby {...shared} />;
      break;
    case 'join':
      page = <OnlineLobby key={params[0]} {...shared} joinCode={(params[0] || '').toUpperCase()} />;
      break;
    case 'room':
      page = <OnlineGame key={params[0]} {...shared} roomId={params[0]} />;
      break;
    case 'leaderboard':
      page = <Leaderboard {...shared} />;
      break;
    case 'settings':
      page = (
        <Settings
          {...shared}
          updateSettings={updateSettings}
          onTracksChanged={() => setTracksVersion((v) => v + 1)}
        />
      );
      break;
    default:
      page = <Home {...shared} />;
  }

  return (
    <ThemeContext.Provider value={theme}>
      <div className="min-h-dvh bg-[#071233] bg-[radial-gradient(ellipse_at_top,#1d3d8f_0%,#0b1a45_45%,#050b22_100%)] bg-fixed text-white antialiased">
        <PageTransition key={`${screen}/${params.join('/')}`}>{page}</PageTransition>
        <MusicPlayer
          enabled={settings.musicEnabled}
          volume={settings.musicVolume}
          onVolumeChange={(v) => updateSettings({ musicVolume: v })}
          tracksVersion={tracksVersion}
        />

        {/* Sign-in popup, available from any screen via openSignIn() */}
        <Modal open={signInOpen && !user} onClose={() => setSignInOpen(false)}>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-extrabold">Sign In</h2>
            <IconButton icon="close" label="Close" onClick={() => setSignInOpen(false)} />
          </div>
          <SignIn onDone={() => setSignInOpen(false)} />
        </Modal>
      </div>
    </ThemeContext.Provider>
  );
}
