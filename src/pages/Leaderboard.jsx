import { useCallback, useEffect, useState } from 'react';
import { Card, ErrorText, IconButton, Screen, Spinner } from '../components/UI.jsx';
import { getLeaderboard, getMyRank, isSupabaseConfigured } from '../online/supabase.js';

const MEDALS = ['🥇', '🥈', '🥉'];

export default function Leaderboard({ nav, user, profile }) {
  const [rows, setRows] = useState([]);
  const [myRank, setMyRank] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoading(true);
    setError('');
    try {
      const [list, rank] = await Promise.all([getLeaderboard(100), user ? getMyRank() : null]);
      setRows(list);
      setMyRank(rank);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const meInList = user && rows.some((r) => r.id === user.id);

  return (
    <Screen
      title="Top 100 Players"
      onBack={() => nav('home')}
      right={isSupabaseConfigured && <IconButton icon="refresh" label="Refresh" onClick={load} />}
      className="gap-3"
    >
      {!isSupabaseConfigured ? (
        <Card>
          <p className="text-white/70">The leaderboard needs online features (Supabase) to be set up.</p>
        </Card>
      ) : (
        <>
          <ErrorText>{error}</ErrorText>

          {user && profile && !meInList && myRank && (
            <div className="flex items-center gap-3 rounded-2xl bg-amber-400/15 px-4 py-3 ring-1 ring-amber-400/40">
              <span className="w-12 text-center text-lg font-black text-amber-300">#{myRank}</span>
              <span className="flex-1 truncate font-bold">{profile.username} (you)</span>
              <span className="font-black text-amber-300">{profile.points} pts</span>
            </div>
          )}

          {loading && rows.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-10">
              <Spinner className="h-10 w-10" />
            </div>
          ) : rows.length === 0 ? (
            <p className="py-10 text-center text-white/50">No players yet. Win a game to be the first!</p>
          ) : (
            <ol className="space-y-2">
              {rows.map((r) => {
                const isMe = user && r.id === user.id;
                const top3 = r.rank <= 3;
                return (
                  <li
                    key={r.id}
                    className={`flex items-center gap-3 rounded-2xl px-3 py-3 ${
                      isMe
                        ? 'bg-amber-400/15 ring-2 ring-amber-400/60'
                        : top3
                          ? 'bg-white/10 ring-1 ring-white/15'
                          : 'bg-white/5'
                    }`}
                  >
                    <span className={`w-10 shrink-0 text-center font-black ${top3 ? 'text-3xl' : 'text-white/60'}`}>
                      {top3 ? MEDALS[r.rank - 1] : r.rank}
                    </span>
                    {r.avatar_url ? (
                      <img src={r.avatar_url} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky-500 to-blue-700 font-black">
                        {(r.username || '?').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">
                        {r.username}
                        {isMe && <span className="text-amber-300"> (you)</span>}
                      </div>
                      <div className="text-xs text-white/50">
                        {r.wins}W · {r.losses}L · {r.draws}D · {r.ai_wins} AI wins
                      </div>
                    </div>
                    <span className="shrink-0 text-lg font-black text-amber-300">{r.points}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
    </Screen>
  );
}