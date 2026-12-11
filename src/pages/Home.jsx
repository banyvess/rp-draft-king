import { useState } from 'react';
import Piece from '../components/Piece.jsx';
import { Button, Icon } from '../components/UI.jsx';
import { DIFFICULTY, DIFFICULTY_CONFIG } from '../game/ai.js';
import { AI_POINTS } from '../online/supabase.js';

const DIFFICULTY_STYLE = {
  [DIFFICULTY.EASY]: 'from-emerald-400 to-emerald-600',
  [DIFFICULTY.MEDIUM]: 'from-amber-400 to-orange-500',
  [DIFFICULTY.HARD]: 'from-rose-500 to-red-700',
};

function Logo() {
  return (
    <div className="flex flex-col items-center pb-2 pt-6">
      <div className="relative mb-4 h-24 w-40">
        <div className="absolute left-2 top-4 h-20 w-20 -rotate-12 drop-shadow-xl">
          <Piece color="black" />
        </div>
        <div className="absolute right-2 top-0 h-24 w-24 rotate-6 drop-shadow-2xl">
          <Piece color="red" king />
        </div>
      </div>
      <h1 className="bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 bg-clip-text text-center text-5xl font-black tracking-tight text-transparent drop-shadow">
        RP DRAFT KING
      </h1>
      <p className="mt-1 text-sm font-semibold uppercase tracking-[0.3em] text-sky-200/70">Draughts · Flying Kings</p>
    </div>
  );
}

export default function Home({ nav, user, profile, openSignIn }) {
  const [showAI, setShowAI] = useState(false);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-28 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => (user ? nav('settings') : openSignIn())}
          className="flex max-w-[70%] items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-sm font-bold ring-1 ring-white/10 active:scale-95"
        >
          <Icon name="user" className="h-4 w-4" />
          {user ? (
            <span className="truncate">
              {profile?.username || 'Player'}
              {profile && <span className="ml-1 text-amber-300">· {profile.points} pts</span>}
            </span>
          ) : (
            <span>Sign in</span>
          )}
        </button>
      </div>

      <Logo />

      <div className="mt-6 flex flex-col gap-3">
        <Button variant="primary" icon="users" onClick={() => nav('offline')}>
          2 Players (Same Phone)
        </Button>

        <Button variant="blue" icon="robot" onClick={() => setShowAI((s) => !s)} aria-expanded={showAI}>
          Vs AI Robot
        </Button>
        {showAI && (
          <div className="grid grid-cols-3 gap-2">
            {Object.values(DIFFICULTY).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => nav('ai', level)}
                className={`flex min-h-[4.5rem] flex-col items-center justify-center rounded-2xl bg-gradient-to-b ${DIFFICULTY_STYLE[level]} font-black shadow-lg transition active:scale-95`}
              >
                <span className="text-lg">{DIFFICULTY_CONFIG[level].label}</span>
                <span className="text-xs font-bold opacity-80">+{AI_POINTS[level]} pts</span>
              </button>
            ))}
          </div>
        )}

        <Button variant="green" icon="globe" onClick={() => nav('online')}>
          Play Online
        </Button>

        <div className="grid grid-cols-2 gap-3">
          <Button icon="trophy" onClick={() => nav('leaderboard')}>
            Top 100
          </Button>
          <Button icon="settings" onClick={() => nav('settings')}>
            Settings
          </Button>
        </div>
      </div>

      {!user && (
        <button type="button" onClick={openSignIn} className="mt-6 text-center text-sm text-white/50 underline-offset-4 hover:underline">
          Sign in to earn points and climb the leaderboard.
        </button>
      )}
    </div>
  );
}