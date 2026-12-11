/**
 * RP DRAFT KING — Supabase backend.
 *
 *   1. Auth          Google / email+password / magic link, admin detection
 *   2. Profiles      usernames, points, Top 100 leaderboard, AI-win points
 *   3. Music         admin upload/edit/delete, live track list, offline save + download
 *   4. Online rooms  create/join by code, public lobby, realtime moves, resign, timeout
 *
 * Setup (details in README):
 *   npm i @supabase/supabase-js
 *   .env  ->  VITE_SUPABASE_URL=...   VITE_SUPABASE_ANON_KEY=...
 *   Run supabase/schema.sql in the Supabase SQL editor.
 *
 * Every function throws an Error with a readable message on failure — show `err.message` to the user.
 */

 import { createClient } from '@supabase/supabase-js';
 import {
   RED,
   BLACK,
   applyMove,
   decodeMove,
   deserializeState,
   encodeBoard,
   findMatchingMove,
   getLegalMoves,
   serializeState,
 } from '../game/logic.js';
 
 export const ADMIN_EMAIL = 'banyvess@gmail.com';
 export const MUSIC_BUCKET = 'music';
 export const MAX_TRACK_BYTES = 50 * 1024 * 1024; // matches the bucket limit in schema.sql
 export const TIMEOUT_SECONDS = 120; // opponent idle time before you can claim the win
 export const AI_POINTS = { easy: 3, medium: 8, hard: 15 };
 export const ONLINE_POINTS = { win: 25, draw: 5, loss: -5 };
 
 const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
 const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
 
 /** False when the .env values are missing: offline + AI modes still work. */
 export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);
 
 export const supabase = isSupabaseConfigured
   ? createClient(SUPABASE_URL, SUPABASE_KEY, {
       auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
     })
   : null;
 
 function client() {
   if (!supabase) {
     throw new Error(
       'Online features are not set up yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.'
     );
   }
   return supabase;
 }
 
 function friendlyMessage(error) {
   const msg = error?.message || String(error);
   if (/failed to fetch|networkerror|load failed/i.test(msg)) {
     return 'No internet connection. Check your network and try again.';
   }
   if (/row-level security|permission denied/i.test(msg)) {
     return 'You do not have permission to do that.';
   }
   if (/invalid login credentials/i.test(msg)) return 'Wrong email or password.';
   return msg;
 }
 
 function unwrap({ data, error }) {
   if (error) throw new Error(friendlyMessage(error));
   return data;
 }
 
 const siteUrl = () => (typeof window !== 'undefined' ? window.location.origin : undefined);
 
 /* ==================================================================== */
 /* 1. AUTH                                                              */
 /* ==================================================================== */
 
 export async function signInWithGoogle() {
   unwrap(await client().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: siteUrl() } }));
 }
 
 export async function signInWithEmail(email, password) {
   return unwrap(await client().auth.signInWithPassword({ email: email.trim(), password }));
 }
 
 /** New account. If email confirmation is on (recommended), the user must click the email link first. */
 export async function signUpWithEmail(email, password, username) {
   return unwrap(
     await client().auth.signUp({
       email: email.trim(),
       password,
       options: { data: { username: username?.trim() || undefined }, emailRedirectTo: siteUrl() },
     })
   );
 }
 
 /** Passwordless sign-in link by email. */
 export async function sendMagicLink(email) {
   return unwrap(
     await client().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: siteUrl() } })
   );
 }
 
 export async function signOut() {
   if (!supabase) return;
   unwrap(await supabase.auth.signOut());
 }
 
 export async function getCurrentUser() {
   if (!supabase) return null;
   const { data } = await supabase.auth.getSession();
   return data.session?.user ?? null;
 }
 
 /**
  * Listen for sign-in / sign-out. Fires immediately with the current user.
  * Keep the callback simple (e.g. setUser) — don't await other Supabase calls inside it.
  * @returns {function} unsubscribe
  */
 export function onAuthChange(callback) {
   if (!supabase) {
     callback(null);
     return () => {};
   }
   const { data } = supabase.auth.onAuthStateChange((_event, session) => callback(session?.user ?? null));
   return () => data.subscription.unsubscribe();
 }
 
 /**
  * Is this user the admin? Used to SHOW the admin tools. The database checks it
  * again on every upload/edit, so faking this in the browser gains nothing.
  */
 export function isAdmin(user) {
   return (
     !!user &&
     (user.email || '').toLowerCase() === ADMIN_EMAIL &&
     Boolean(user.email_confirmed_at || user.confirmed_at)
   );
 }
 
 /* ==================================================================== */
 /* 2. PROFILES + LEADERBOARD                                            */
 /* ==================================================================== */
 
 const PROFILE_COLUMNS = 'id, username, avatar_url, points, wins, losses, draws, games_played, ai_wins, created_at';
 
 export async function getProfile(userId) {
   return unwrap(await client().from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle());
 }
 
 export async function updateUsername(userId, username) {
   const name = (username || '').trim();
   if (name.length < 2 || name.length > 24) throw new Error('Name must be 2–24 characters.');
   return unwrap(
     await client().from('profiles').update({ username: name }).eq('id', userId).select(PROFILE_COLUMNS).single()
   );
 }
 
 /** Top players by points (max 100). Each row gets a `rank` (1-based). */
 export async function getLeaderboard(limit = 100) {
   const rows = unwrap(
     await client()
       .from('profiles')
       .select(PROFILE_COLUMNS)
       .order('points', { ascending: false })
       .order('wins', { ascending: false })
       .order('created_at', { ascending: true })
       .limit(Math.min(Math.max(limit, 1), 100))
   );
   return rows.map((row, i) => ({ ...row, rank: i + 1 }));
 }
 
 /** Rank of the signed-in user, even outside the Top 100 (null if signed out). */
 export async function getMyRank() {
   if (!(await getCurrentUser())) return null;
   return unwrap(await client().rpc('get_my_rank'));
 }
 
 /**
  * Call after the player beats the AI. Returns points awarded (0 if signed out,
  * offline, or rate-limited — the server allows one award per 2 minutes).
  */
 export async function awardAIWin(difficulty) {
   if (!supabase || !(await getCurrentUser())) return 0;
   try {
     return unwrap(await supabase.rpc('award_ai_win', { p_difficulty: difficulty })) ?? 0;
   } catch {
     return 0; // never interrupt the win screen over points
   }
 }
 
 /* ==================================================================== */
 /* 3. MUSIC (admin uploads, everyone listens, offline downloads)        */
 /* ==================================================================== */
 
 const TRACK_INDEX_KEY = 'rpdk:tracks';
 const OFFLINE_CACHE = 'rpdk-music-v1';
 
 function withUrl(track) {
   const { data } = client().storage.from(MUSIC_BUCKET).getPublicUrl(track.storage_path);
   return { ...track, url: data.publicUrl };
 }
 
 function saveTrackIndex(tracks) {
   try {
     localStorage.setItem(TRACK_INDEX_KEY, JSON.stringify(tracks));
   } catch {
     /* storage full/unavailable */
   }
 }
 
 function loadTrackIndex() {
   try {
     return JSON.parse(localStorage.getItem(TRACK_INDEX_KEY) || '[]');
   } catch {
     return [];
   }
 }
 
 /**
  * Playlist for the background music player (each track has a `url`).
  * When offline, falls back to the last list seen online.
  */
 export async function listTracks({ includeInactive = false } = {}) {
   try {
     let query = client()
       .from('tracks')
       .select('*')
       .order('sort_order', { ascending: true })
       .order('created_at', { ascending: false });
     if (!includeInactive) query = query.eq('is_active', true);
     const tracks = unwrap(await query).map(withUrl);
     if (!includeInactive) saveTrackIndex(tracks);
     return tracks;
   } catch (err) {
     const cached = loadTrackIndex();
     if (cached.length) return cached;
     throw err;
   }
 }
 
 /** Re-run `onChange` whenever the admin adds/edits/removes a track. @returns unsubscribe */
 export function subscribeToTracks(onChange) {
   if (!supabase) return () => {};
   const channel = supabase
     .channel('tracks-changes')
     .on('postgres_changes', { event: '*', schema: 'public', table: 'tracks' }, () => onChange())
     .subscribe();
   return () => {
     supabase.removeChannel(channel);
   };
 }
 
 function readAudioDuration(file) {
   return new Promise((resolve) => {
     const url = URL.createObjectURL(file);
     const audio = new Audio();
     const done = (value) => {
       URL.revokeObjectURL(url);
       resolve(value);
     };
     audio.preload = 'metadata';
     audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? Math.round(audio.duration) : null);
     audio.onerror = () => done(null);
     setTimeout(() => done(null), 5000);
     audio.src = url;
   });
 }
 
 /** ADMIN: upload an audio file and add it to everyone's playlist. */
 export async function uploadTrack(file, { title, artist } = {}) {
   const sb = client();
   const user = await getCurrentUser();
   if (!isAdmin(user)) throw new Error('Only the admin can upload music.');
   if (!file) throw new Error('Choose an audio file first.');
   if (!file.type.startsWith('audio/')) throw new Error('Please choose an audio file (MP3, M4A, OGG, WAV…).');
   if (file.size > MAX_TRACK_BYTES) throw new Error('File is too big (max 50 MB).');
 
   const ext = (file.name.split('.').pop() || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
   const niceTitle = (title || '').trim() || file.name.replace(/\.[^.]+$/, '');
   const slug =
     niceTitle
       .toLowerCase()
       .replace(/[^a-z0-9]+/g, '-')
       .replace(/^-+|-+$/g, '')
       .slice(0, 40) || 'track';
   const path = `${Date.now()}-${slug}.${ext}`;
 
   unwrap(
     await sb.storage
       .from(MUSIC_BUCKET)
       .upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false })
   );
 
   const duration = await readAudioDuration(file);
   try {
     const row = unwrap(
       await sb
         .from('tracks')
         .insert({
           title: niceTitle.slice(0, 120),
           artist: (artist || '').trim().slice(0, 120) || null,
           storage_path: path,
           duration_seconds: duration,
           uploaded_by: user.id,
         })
         .select()
         .single()
     );
     return withUrl(row);
   } catch (err) {
     await sb.storage.from(MUSIC_BUCKET).remove([path]); // don't leave an orphan file
     throw err;
   }
 }
 
 /** ADMIN: edit title/artist, hide/show (is_active) or reorder (sort_order). */
 export async function updateTrack(id, changes) {
   const allowed = {};
   for (const key of ['title', 'artist', 'is_active', 'sort_order']) {
     if (key in changes) allowed[key] = changes[key];
   }
   return withUrl(unwrap(await client().from('tracks').update(allowed).eq('id', id).select().single()));
 }
 
 /** ADMIN: delete a track and its file. */
 export async function deleteTrack(track) {
   const sb = client();
   unwrap(await sb.from('tracks').delete().eq('id', track.id));
   await sb.storage.from(MUSIC_BUCKET).remove([track.storage_path]);
   await removeTrackOffline(track).catch(() => {});
 }
 
 /* ---- Offline play (saved inside the app with the Cache API) ---- */
 
 export const isOfflineSaveSupported = () => typeof window !== 'undefined' && 'caches' in window;
 
 /** Save a track inside the app so it plays without internet. */
 export async function saveTrackOffline(track) {
   if (!isOfflineSaveSupported()) throw new Error('Offline saving is not supported in this browser.');
   const response = await fetch(track.url);
   if (!response.ok) throw new Error('Could not download the song. Try again.');
   const cache = await caches.open(OFFLINE_CACHE);
   await cache.put(track.url, response);
   // Ask the browser not to clear our saved songs when space runs low.
   navigator.storage?.persist?.().catch(() => {});
   return true;
 }
 
 export async function removeTrackOffline(track) {
   if (!isOfflineSaveSupported()) return;
   const cache = await caches.open(OFFLINE_CACHE);
   await cache.delete(track.url);
 }
 
 export async function isTrackOffline(track) {
   if (!isOfflineSaveSupported()) return false;
   const cache = await caches.open(OFFLINE_CACHE);
   return Boolean(await cache.match(track.url));
 }
 
 /** Set of track ids that are saved for offline play. */
 export async function getOfflineTrackIds(tracks) {
   const ids = new Set();
   if (!isOfflineSaveSupported()) return ids;
   const cache = await caches.open(OFFLINE_CACHE);
   await Promise.all(
     tracks.map(async (t) => {
       if (await cache.match(t.url)) ids.add(t.id);
     })
   );
   return ids;
 }
 
 /**
  * The best source for an <audio> element: the saved copy if there is one,
  * otherwise the online URL. Call `release()` when switching tracks.
  */
 export async function getPlayableSource(track) {
   if (isOfflineSaveSupported()) {
     try {
       const cache = await caches.open(OFFLINE_CACHE);
       const hit = await cache.match(track.url);
       if (hit) {
         const src = URL.createObjectURL(await hit.blob());
         return { src, offline: true, release: () => URL.revokeObjectURL(src) };
       }
     } catch {
       /* fall through to streaming */
     }
   }
   return { src: track.url, offline: false, release: () => {} };
 }
 
 /** Save the song file to the device's Downloads folder. */
 export async function downloadTrackFile(track) {
   const ext = (track.storage_path?.split('.').pop() || 'mp3').toLowerCase();
   const fileName = `${(track.title || 'track').replace(/[\\/:*?"<>|]+/g, '')}.${ext}`;
   try {
     let response = isOfflineSaveSupported() ? await (await caches.open(OFFLINE_CACHE)).match(track.url) : null;
     if (!response) response = await fetch(track.url);
     if (!response.ok) throw new Error('download failed');
     const url = URL.createObjectURL(await response.blob());
     const a = document.createElement('a');
     a.href = url;
     a.download = fileName;
     document.body.appendChild(a);
     a.click();
     a.remove();
     setTimeout(() => URL.revokeObjectURL(url), 10_000);
   } catch {
     window.open(`${track.url}?download=${encodeURIComponent(fileName)}`, '_blank', 'noopener');
   }
 }
 
 /* ==================================================================== */
 /* 4. ONLINE ROOMS                                                      */
 /* ==================================================================== */
 
 /** Create a room (you play Red). Share `room.code` with a friend. */
 export async function createRoom({ isPublic = true } = {}) {
   return unwrap(await client().rpc('create_room', { p_public: isPublic }));
 }
 
 /** Join by 6-letter code (you play Black). Re-joining your own game is allowed. */
 export async function joinRoom(code) {
   const clean = (code || '').trim().toUpperCase();
   if (clean.length !== 6) throw new Error('Room codes have 6 characters.');
   return unwrap(await client().rpc('join_room', { p_code: clean }));
 }
 
 export async function getRoom(roomId) {
   return unwrap(await client().from('rooms').select('*').eq('id', roomId).maybeSingle());
 }
 
 /** Public rooms waiting for an opponent (last 30 minutes). */
 export async function listOpenRooms() {
   const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
   return unwrap(
     await client()
       .from('rooms')
       .select('id, code, red_id, red_name, created_at')
       .eq('status', 'waiting')
       .eq('is_public', true)
       .gte('created_at', since)
       .order('created_at', { ascending: false })
       .limit(30)
   );
 }
 
 /** Live lobby updates (debounced). @returns unsubscribe */
 export function subscribeToOpenRooms(onChange) {
   if (!supabase) return () => {};
   let timer = null;
   const channel = supabase
     .channel('lobby-rooms')
     .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, () => {
       clearTimeout(timer);
       timer = setTimeout(onChange, 300);
     })
     .subscribe();
   return () => {
     clearTimeout(timer);
     supabase.removeChannel(channel);
   };
 }
 
 /** Host cancels their waiting room. */
 export async function cancelRoom(roomId) {
   unwrap(await client().from('rooms').delete().eq('id', roomId));
 }
 
 /**
  * Send your move. `nextState` = applyMove(currentState, move).
  * Returns the updated room. Throws "out of sync" if someone else moved first — reload the room.
  */
 export async function submitMove(room, nextState) {
   return unwrap(
     await client().rpc('submit_move', {
       p_room: room.id,
       p_state: serializeState(nextState),
       p_expected: room.move_number,
     })
   );
 }
 
 export async function resignRoom(roomId) {
   return unwrap(await client().rpc('resign_room', { p_room: roomId }));
 }
 
 /** Claim the win after the opponent has been idle TIMEOUT_SECONDS. */
 export async function claimTimeout(roomId) {
   return unwrap(await client().rpc('claim_timeout', { p_room: roomId }));
 }
 
 /**
  * Live updates for one room. `onRoom(room)` fires on every change and also
  * right after (re)connecting, so you never miss a move after the phone sleeps.
  * @returns unsubscribe
  */
 export function subscribeToRoom(roomId, onRoom) {
   const sb = client();
   const channel = sb
     .channel(`room-${roomId}`)
     .on(
       'postgres_changes',
       { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
       (payload) => onRoom(payload.new)
     )
     .subscribe(async (status) => {
       if (status === 'SUBSCRIBED') {
         const fresh = await getRoom(roomId).catch(() => null);
         if (fresh) onRoom(fresh);
       }
     });
   return () => {
     sb.removeChannel(channel);
   };
 }
 
 /* ---- Room helpers ---- */
 
 export function getMyColor(room, userId) {
   if (!room || !userId) return null;
   if (room.red_id === userId) return RED;
   if (room.black_id === userId) return BLACK;
   return null;
 }
 
 export function getOpponentName(room, myColor) {
   if (!room) return '';
   return (myColor === RED ? room.black_name : room.red_name) || 'Opponent';
 }
 
 export const roomToState = (room) => deserializeState(room.state);
 
 export function secondsSinceLastMove(room) {
   return room ? Math.max(0, (Date.now() - new Date(room.updated_at).getTime()) / 1000) : 0;
 }
 
 /**
  * Check an incoming room update against the rules.
  * Replays the opponent's move on our copy of the game; if it doesn't match,
  * `suspicious` is true (show a warning / offer to leave).
  *
  * @returns {{ state, verified: boolean, suspicious: boolean }}
  */
 export function verifyRoomUpdate(prevState, room) {
   const incoming = roomToState(room);
   const isNextMove =
     prevState && incoming.moveNumber === prevState.moveNumber + 1 && Boolean(room.state?.lastMove);
   if (!isNextMove) return { state: incoming, verified: false, suspicious: false };
 
   try {
     const legal = getLegalMoves(prevState.board, prevState.turn);
     const move = findMatchingMove(legal, decodeMove(room.state.lastMove));
     if (!move) return { state: incoming, verified: false, suspicious: true };
     const expected = applyMove(prevState, move);
     const same = encodeBoard(expected.board) === room.state.board && expected.status === incoming.status;
     // Our replayed state keeps full move details (e.g. promotion), so prefer it when valid.
     return { state: same ? expected : incoming, verified: same, suspicious: !same };
   } catch {
     return { state: incoming, verified: false, suspicious: true };
   }
 }
 