import { useCallback, useEffect, useRef, useState } from 'react';
import SignIn from '../components/SignIn.jsx';
import { Button, Card, ErrorText, IconButton, Screen, Spinner, Toggle } from '../components/UI.jsx';
import {
  createRoom,
  getMyColor,
  isSupabaseConfigured,
  joinRoom,
  listOpenRooms,
  subscribeToOpenRooms,
  supabase,
} from '../online/supabase.js';

function timeAgo(iso) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ago`;
}

async function listMyGames(userId) {
  const { data, error } = await supabase
    .from('rooms')
    .select('id, code, status, red_id, black_id, red_name, black_name, state, updated_at')
    .or(`red_id.eq.${userId},black_id.eq.${userId}`)
    .in('status', ['waiting', 'playing'])
    .order('updated_at', { ascending: false })
    .limit(10);
  if (error) throw new Error(error.message);
  return data;
}

export default function OnlineLobby({ nav, user, joinCode }) {
  const [code, setCode] = useState(joinCode || '');
  const [isPublic, setIsPublic] = useState(true);
  const [busy, setBusy] = useState(null); // 'create' | 'join' | null
  const [error, setError] = useState('');
  const [openRooms, setOpenRooms] = useState([]);
  const [myGames, setMyGames] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const [rooms, mine] = await Promise.all([listOpenRooms(), listMyGames(user.id)]);
      setOpenRooms(rooms.filter((r) => r.red_id !== user.id));
      setMyGames(mine);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user || !isSupabaseConfigured) return undefined;
    load();
    return subscribeToOpenRooms(load);
  }, [user, load]);

  const join = useCallback(
    async (roomCode) => {
      setBusy('join');
      setError('');
      try {
        const room = await joinRoom(roomCode);
        nav('room', room.id);
      } catch (err) {
        setError(err.message);
      } finally {
        setBusy(null);
      }
    },
    [nav]
  );

  // Opened from a shared link (#/join/CODE): join automatically once signed in.
  const autoJoined = useRef(false);
  useEffect(() => {
    if (user && joinCode && !autoJoined.current) {
      autoJoined.current = true;
      join(joinCode);
    }
  }, [user, joinCode, join]);

  async function create() {
    setBusy('create');
    setError('');
    try {
      const room = await createRoom({ isPublic });
      nav('room', room.id);
    } catch (err) {
      setError(err.message);
      setBusy(null);
    }
  }

  if (!isSupabaseConfigured) {
    return (
      <Screen title="Play Online" onBack={() => nav('home')}>
        <Card>
          <p className="text-white/70">
            Online play isn&apos;t set up yet. Add your Supabase URL and key to the <code>.env</code> file (see README).
            Offline and AI modes work without it.
          </p>
        </Card>
      </Screen>
    );
  }

  if (!user) {
    return (
      <Screen title="Play Online" onBack={() => nav('home')}>
        <Card title="Sign in to play online">
          <SignIn />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      title="Play Online"
      onBack={() => nav('home')}
      right={<IconButton icon="refresh" label="Refresh" onClick={load} />}
      className="gap-4"
    >
      <ErrorText>{error}</ErrorText>

      {myGames.length > 0 && (
        <Card title="Your games">
          <ul className="space-y-2">
            {myGames.map((g) => {
              const myColor = getMyColor(g, user.id);
              const yourTurn = g.status === 'playing' && g.state?.turn === myColor;
              const opponentName = myColor === 'red' ? g.black_name : g.red_name;
              return (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => nav('room', g.id)}
                    className="flex w-full items-center justify-between rounded-2xl bg-white/5 px-4 py-3 text-left ring-1 ring-white/10 active:scale-[0.98]"
                  >
                    <span>
                      <span className="block font-bold">
                        {g.status === 'waiting' ? `Room ${g.code}` : `vs ${opponentName || 'Opponent'}`}
                      </span>
                      <span className="text-xs text-white/50">{timeAgo(g.updated_at)}</span>
                    </span>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-black ${
                        g.status === 'waiting'
                          ? 'bg-sky-500/20 text-sky-200'
                          : yourTurn
                            ? 'bg-amber-400 text-slate-900'
                            : 'bg-white/10 text-white/70'
                      }`}
                    >
                      {g.status === 'waiting' ? 'Waiting' : yourTurn ? 'Your turn' : 'Their turn'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card title="New game">
        <Toggle
          checked={isPublic}
          onChange={setIsPublic}
          label="Show in public lobby"
          description={isPublic ? 'Anyone can join.' : 'Only people with the code can join.'}
        />
        <Button variant="primary" icon="globe" className="mt-3 w-full" onClick={create} disabled={!!busy}>
          {busy === 'create' ? 'Creating…' : 'Create Game'}
        </Button>
      </Card>

      <Card title="Join with a code">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            join(code);
          }}
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            placeholder="ABC123"
            aria-label="Room code"
            autoCapitalize="characters"
            autoComplete="off"
            className="min-w-0 flex-1 rounded-xl bg-black/30 px-4 text-center font-mono text-2xl font-black tracking-[0.3em] text-white placeholder-white/25 outline-none ring-1 ring-white/15 focus:ring-2 focus:ring-amber-400"
          />
          <Button type="submit" variant="blue" disabled={code.length !== 6 || !!busy}>
            {busy === 'join' ? <Spinner /> : 'Join'}
          </Button>
        </form>
      </Card>

      <Card title="Open games">
        {loading ? (
          <div className="flex justify-center py-6">
            <Spinner className="h-8 w-8" />
          </div>
        ) : openRooms.length === 0 ? (
          <p className="py-4 text-center text-white/50">No open games right now. Create one!</p>
        ) : (
          <ul className="space-y-2">
            {openRooms.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 rounded-2xl bg-white/5 px-4 py-3">
                <div className="min-w-0">
                  <div className="truncate font-bold">{r.red_name || 'Player'}</div>
                  <div className="text-xs text-white/50">
                    {r.code} · {timeAgo(r.created_at)}
                  </div>
                </div>
                <Button size="sm" variant="green" onClick={() => join(r.code)} disabled={!!busy}>
                  Join
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </Screen>
  );
}