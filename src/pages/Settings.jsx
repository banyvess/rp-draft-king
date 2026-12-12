import { useCallback, useEffect, useRef, useState } from 'react';
import SignIn from '../components/SignIn.jsx';
import { BOARD_THEMES } from '../components/Board.jsx';
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorText,
  Icon,
  Screen,
  Spinner,
  Toggle,
} from '../components/UI.jsx';
import { isSoundEnabled, setSoundEnabled, sfx } from '../game/sfx.js';
import {
  MAX_TRACK_BYTES,
  deleteTrack,
  getMyRank,
  isAdmin,
  isSupabaseConfigured,
  listTracks,
  signOut,
  updateTrack,
  updateUsername,
  uploadTrack,
} from '../online/supabase.js';

const inputClass =
  'w-full rounded-xl bg-black/30 px-4 py-3 text-base text-white placeholder-white/40 outline-none ring-1 ring-white/15 focus:ring-2 focus:ring-amber-400';

/* ------------------------------------------------------------------ */
/* Theme picker                                                        */
/* ------------------------------------------------------------------ */

function ThemePreview({ theme }) {
  return (
    <div className="rounded-xl p-1.5" style={{ background: theme.frame }}>
      <div className="grid aspect-square grid-cols-4 overflow-hidden rounded-md">
        {Array.from({ length: 16 }, (_, i) => {
          const r = Math.floor(i / 4);
          const c = i % 4;
          const dark = (r + c) % 2 === 1;
          const piece = dark && (r === 0 ? 'black' : r === 3 ? 'red' : null);
          return (
            <div key={i} className="grid place-items-center" style={{ background: dark ? theme.dark : theme.light }}>
              {piece && (
                <span
                  className="block h-3/4 w-3/4 rounded-full shadow"
                  style={{ background: piece === 'red' ? '#dc2626' : '#1f2937' }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Admin: music manager                                                */
/* ------------------------------------------------------------------ */

function AdminMusicPanel({ onTracksChanged }) {
  const [tracks, setTracks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState(null); // { id, title, artist }
  const [toDelete, setToDelete] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const fileInput = useRef(null);

  const load = useCallback(async () => {
    try {
      setTracks(await listTracks({ includeInactive: true }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function afterChange(successMessage) {
    await load();
    onTracksChanged?.();
    if (successMessage) setMessage(successMessage);
  }

  async function act(id, fn, successMessage) {
    setBusyId(id);
    setError('');
    setMessage('');
    try {
      await fn();
      await afterChange(successMessage);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  function pickFile(e) {
    const f = e.target.files?.[0] || null;
    setFile(f);
    setError('');
    if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120));
    if (f && f.size > MAX_TRACK_BYTES) setError('This file is over 50 MB.');
  }

  async function upload(e) {
    e.preventDefault();
    if (!file) return setError('Choose an audio file first.');
    setUploading(true);
    setError('');
    setMessage('');
    try {
      const track = await uploadTrack(file, { title, artist });
      setFile(null);
      setTitle('');
      setArtist('');
      if (fileInput.current) fileInput.current.value = '';
      await afterChange(`"${track.title}" is now playing for everyone.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  // Swap with the neighbour, then save the whole order as 0..n-1.
  function move(index, dir) {
    const target = index + dir;
    if (target < 0 || target >= tracks.length) return;
    const ordered = [...tracks];
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    act(tracks[index].id, () =>
      Promise.all(ordered.map((t, i) => (t.sort_order !== i ? updateTrack(t.id, { sort_order: i }) : null)))
    );
  }

  return (
    <Card title="Admin · Background Music" className="ring-2 ring-amber-400/50">
      <form onSubmit={upload} className="space-y-3">
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-white/20 bg-black/20 px-4 py-6 text-center hover:border-amber-400/60">
          <Icon name="upload" className="h-8 w-8 text-amber-300" />
          <span className="font-bold">{file ? file.name : 'Choose an audio file'}</span>
          <span className="text-xs text-white/50">
            {file ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : 'MP3, M4A, OGG, WAV · max 50 MB'}
          </span>
          <input ref={fileInput} type="file" accept="audio/*" className="sr-only" onChange={pickFile} />
        </label>
        <input className={inputClass} placeholder="Song title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
        <input className={inputClass} placeholder="Artist (optional)" value={artist} maxLength={120} onChange={(e) => setArtist(e.target.value)} />
        <Button type="submit" variant="primary" icon={uploading ? undefined : 'upload'} className="w-full" disabled={uploading || !file}>
          {uploading ? (
            <>
              <Spinner /> Uploading…
            </>
          ) : (
            'Upload for Everyone'
          )}
        </Button>
      </form>

      <div className="mt-3 space-y-2">
        <ErrorText>{error}</ErrorText>
        {message && <p className="rounded-xl bg-emerald-500/15 px-3 py-2 text-sm font-semibold text-emerald-200">{message}</p>}
      </div>

      <h3 className="mb-2 mt-5 font-bold">Playlist ({tracks.length})</h3>
      {loading ? (
        <div className="flex justify-center py-4">
          <Spinner />
        </div>
      ) : tracks.length === 0 ? (
        <p className="text-sm text-white/50">No songs yet. Upload the first one above.</p>
      ) : (
        <ul className="space-y-2">
          {tracks.map((t, i) => (
            <li key={t.id} className={`rounded-2xl bg-white/5 p-3 ${t.is_active ? '' : 'opacity-60'}`}>
              {editing?.id === t.id ? (
                <form
                  className="space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const { title: newTitle, artist: newArtist } = editing;
                    if (!newTitle.trim()) return;
                    setEditing(null);
                    act(t.id, () => updateTrack(t.id, { title: newTitle.trim(), artist: newArtist.trim() || null }), 'Saved.');
                  }}
                >
                  <input className={inputClass} value={editing.title} maxLength={120} onChange={(e) => setEditing({ ...editing, title: e.target.value })} autoFocus />
                  <input className={inputClass} placeholder="Artist" value={editing.artist} maxLength={120} onChange={(e) => setEditing({ ...editing, artist: e.target.value })} />
                  <div className="grid grid-cols-2 gap-2">
                    <Button size="sm" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                    <Button size="sm" type="submit" variant="primary">
                      Save
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{t.title}</div>
                    <div className="truncate text-xs text-white/50">
                      {t.artist || 'No artist'} · {t.is_active ? 'Playing' : 'Hidden'}
                    </div>
                  </div>
                  {busyId === t.id && <Spinner className="h-4 w-4" />}
                  <div className="flex shrink-0 gap-1">
                    <AdminIcon icon="up" label="Move up" disabled={i === 0 || !!busyId} onClick={() => move(i, -1)} />
                    <AdminIcon icon="down" label="Move down" disabled={i === tracks.length - 1 || !!busyId} onClick={() => move(i, 1)} />
                    <AdminIcon icon="edit" label="Rename" disabled={!!busyId} onClick={() => setEditing({ id: t.id, title: t.title, artist: t.artist || '' })} />
                    <AdminIcon
                      icon={t.is_active ? 'eye' : 'eyeOff'}
                      label={t.is_active ? 'Hide from players' : 'Show to players'}
                      disabled={!!busyId}
                      onClick={() => act(t.id, () => updateTrack(t.id, { is_active: !t.is_active }))}
                    />
                    <AdminIcon icon="trash" label="Delete" danger disabled={!!busyId} onClick={() => setToDelete(t)} />
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!toDelete}
        danger
        title="Delete this song?"
        message={toDelete ? `"${toDelete.title}" will be removed for all players.` : ''}
        confirmLabel="Delete"
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          const track = toDelete;
          setToDelete(null);
          act(track.id, () => deleteTrack(track), 'Song deleted.');
        }}
      />
    </Card>
  );
}

function AdminIcon({ icon, label, danger, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid h-9 w-9 place-items-center rounded-lg transition active:scale-90 disabled:opacity-30 ${
        danger ? 'bg-rose-500/20 text-rose-200' : 'bg-white/10'
      }`}
      {...props}
    >
      <Icon name={icon} className="h-4 w-4" />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Account                                                             */
/* ------------------------------------------------------------------ */

function AccountCard({ user, profile, refreshProfile }) {
  const [name, setName] = useState(profile?.username || '');
  const [rank, setRank] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => setName(profile?.username || ''), [profile?.username]);
  useEffect(() => {
    getMyRank().then(setRank).catch(() => {});
  }, [profile?.points]);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      await updateUsername(user.id, name);
      await refreshProfile?.();
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const admin = isAdmin(user);

  return (
    <Card title="Account">
      <div className="mb-4 flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-sky-500 to-blue-700 text-xl font-black">
          {(profile?.username || user.email || '?').slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 truncate font-bold">
            {profile?.username || 'Player'}
            {admin && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-black text-slate-900">ADMIN</span>}
          </div>
          <div className="truncate text-sm text-white/50">{user.email}</div>
        </div>
      </div>

      {profile && (
        <div className="mb-4 grid grid-cols-4 gap-2 text-center">
          {[
            ['Points', profile.points],
            ['Rank', rank ? `#${rank}` : '–'],
            ['Wins', profile.wins + profile.ai_wins],
            ['Losses', profile.losses],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-black/20 py-2">
              <div className="text-lg font-black text-amber-300">{value}</div>
              <div className="text-xs text-white/50">{label}</div>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={save} className="flex gap-2">
        <input
          className={inputClass}
          value={name}
          maxLength={24}
          onChange={(e) => {
            setName(e.target.value);
            setSaved(false);
          }}
          aria-label="Player name"
        />
        <Button type="submit" size="md" variant="blue" disabled={saving || name.trim() === profile?.username}>
          {saving ? <Spinner /> : saved ? 'Saved' : 'Save'}
        </Button>
      </form>
      <div className="mt-2">
        <ErrorText>{error}</ErrorText>
      </div>

      <Button size="md" variant="ghost" className="mt-3 w-full" onClick={() => signOut().catch(() => {})}>
        Sign Out
      </Button>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function Settings({ nav, user, profile, refreshProfile, settings, updateSettings, onTracksChanged }) {
  const [soundOn, setSoundOn] = useState(isSoundEnabled);

  return (
    <Screen title="Settings" onBack={() => nav('home')} className="gap-4">
      {isSupabaseConfigured &&
        (user ? (
          <AccountCard user={user} profile={profile} refreshProfile={refreshProfile} />
        ) : (
          <Card title="Sign in">
            <p className="mb-4 text-sm text-white/60">Save your points, play online and appear on the leaderboard.</p>
            <SignIn />
          </Card>
        ))}

      <Card title="Board theme">
        <div className="grid grid-cols-2 gap-3">
          {Object.values(BOARD_THEMES).map((theme) => {
            const selected = settings.theme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => updateSettings({ theme: theme.id })}
                aria-pressed={selected}
                className={`rounded-2xl p-2 text-left transition active:scale-95 ${
                  selected ? 'bg-amber-400/15 ring-2 ring-amber-400' : 'bg-white/5 ring-1 ring-white/10'
                }`}
              >
                <ThemePreview theme={theme} />
                <div className="mt-2 flex items-center justify-between px-1 font-bold">
                  {theme.name}
                  {selected && <Icon name="check" className="h-5 w-5 text-amber-300" />}
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      <Card title="Game">
        <Toggle
          checked={settings.showHints}
          onChange={(v) => updateSettings({ showHints: v })}
          label="Move hints"
          description="Green dots for legal moves and must-capture highlights."
        />
      </Card>

      <Card title="Sound">
        <Toggle
          checked={soundOn}
          onChange={(v) => {
            setSoundEnabled(v);
            setSoundOn(v);
            if (v) sfx.capture();
          }}
          label="Sound effects"
          description="Moves, captures and win fanfare."
        />
        <Toggle
          checked={settings.musicEnabled}
          onChange={(v) => updateSettings({ musicEnabled: v })}
          label="Background music"
          description="Songs chosen by the admin. Open the player bar to save songs offline."
        />
        {settings.musicEnabled && (
          <label className="flex items-center gap-3 py-2">
            <Icon name="volume" className="h-5 w-5 shrink-0 text-white/70" />
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={settings.musicVolume}
              onChange={(e) => updateSettings({ musicVolume: Number(e.target.value) })}
              className="w-full accent-amber-400"
              aria-label="Music volume"
            />
          </label>
        )}
      </Card>

      {isAdmin(user) && <AdminMusicPanel onTracksChanged={onTracksChanged} />}

      <p className="pb-4 text-center text-xs text-white/30">RP DRAFT KING</p>
    </Screen>
  );
}
