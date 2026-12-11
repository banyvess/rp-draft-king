import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, Spinner } from './UI.jsx';
import { sfx } from '../game/sfx.js';
import { isSupabaseConfigured, supabase } from '../online/supabase.js';

const MAX_LENGTH = 300;
const HISTORY_LIMIT = 100;
const QUICK_MESSAGES = ['Good luck! 🍀', 'Nice move! 👏', 'Oops 😅', 'Good game! 🤝'];

// Avatar colors follow the pieces: red side = gold, black side = silver.
const AVATAR = {
  red: 'bg-gradient-to-br from-yellow-300 via-yellow-500 to-yellow-700 text-yellow-950',
  black: 'bg-gradient-to-br from-gray-100 via-gray-400 to-gray-600 text-gray-900',
};

const DESKTOP_QUERY = '(min-width: 1024px)';

function useIsDesktop() {
  const [desktop, setDesktop] = useState(() => window.matchMedia(DESKTOP_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => setDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return desktop;
}

const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Add messages, skip ones we already have, keep them in order. */
function mergeMessages(list, incoming) {
  const seen = new Set(list.map((m) => m.id));
  const added = incoming.filter((m) => !seen.has(m.id));
  if (!added.length) return list;
  return [...list, ...added].sort((a, b) => a.id - b.id);
}

function Avatar({ name, color }) {
  return (
    <span
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-black shadow-[inset_0_1px_1px_rgba(255,255,255,0.6),0_2px_4px_rgba(0,0,0,0.5)] ${
        AVATAR[color] || AVATAR.black
      }`}
      aria-hidden="true"
    >
      {(name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * Real-time chat for an online game.
 * Desktop (lg and up): a panel next to the board.
 * Mobile: a floating chat button (with unread count) that opens a bottom drawer.
 *
 * @param {string} roomId        the game's room id (messages.game_id)
 * @param {object} user          signed-in Supabase user
 * @param {'red'|'black'} myColor  your side, used for avatar colors
 * @param {string} opponentName  shown in the header
 */
export default function GameChat({ roomId, user, myColor, opponentName = 'Opponent' }) {
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false); // mobile drawer
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [unread, setUnread] = useState(0);
  const [live, setLive] = useState(false);

  const listRef = useRef(null);
  const inputRef = useRef(null);
  const stickToBottom = useRef(true);
  const visibleRef = useRef(false);
  const visible = isDesktop || open;
  visibleRef.current = visible;

  const theirColor = myColor === 'red' ? 'black' : 'red';

  const loadHistory = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('messages')
      .select('id, game_id, user_id, username, content, created_at')
      .eq('game_id', roomId)
      .order('id', { ascending: false })
      .limit(HISTORY_LIMIT);
    if (err) throw err;
    return (data || []).reverse();
  }, [roomId]);

  // Load the history and listen for new messages.
  useEffect(() => {
    if (!isSupabaseConfigured || !roomId) return undefined;
    let alive = true;
    setMessages([]);
    setLoading(true);

    const refresh = async () => {
      try {
        const history = await loadHistory();
        if (alive) setMessages((list) => mergeMessages(list, history));
      } catch (err) {
        if (alive) setError(err.message);
      } finally {
        if (alive) setLoading(false);
      }
    };
    refresh();

    const channel = supabase
      .channel(`chat-${roomId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `game_id=eq.${roomId}` },
        (payload) => {
          if (!alive) return;
          const msg = payload.new;
          setMessages((list) => mergeMessages(list, [msg]));
          if (msg.user_id !== user?.id) {
            sfx.select();
            if (!visibleRef.current) setUnread((n) => n + 1);
          }
        }
      )
      .subscribe(async (status) => {
        if (!alive) return;
        setLive(status === 'SUBSCRIBED');
        // Reload after every reconnect so nothing sent while offline is missed.
        if (status === 'SUBSCRIBED') refresh();
      });

    return () => {
      alive = false;
      supabase.removeChannel(channel);
    };
  }, [roomId, user?.id, loadHistory]);

  // Clear the unread count when the chat is shown.
  useEffect(() => {
    if (visible) setUnread(0);
  }, [visible]);

  // Focus the input when the mobile drawer opens; close it with Escape.
  useEffect(() => {
    if (!open || isDesktop) return undefined;
    const id = setTimeout(() => inputRef.current?.focus(), 250);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, isDesktop]);

  // Keep the newest message in view (unless the user scrolled up to read).
  useEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, visible]);

  function onScroll() {
    const el = listRef.current;
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  }

  async function send(raw) {
    const content = raw.trim().slice(0, MAX_LENGTH);
    if (!content || sending) return;
    setSending(true);
    setError('');
    try {
      const { data, error: err } = await supabase
        .from('messages')
        .insert({ game_id: roomId, content })
        .select('id, game_id, user_id, username, content, created_at')
        .single();
      if (err) throw err;
      stickToBottom.current = true;
      setMessages((list) => mergeMessages(list, [data]));
      if (raw === text) setText('');
    } catch (err) {
      setError(
        /row-level security/i.test(err.message)
          ? 'You can only chat in games you are playing.'
          : err.message
      );
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }

  if (!isSupabaseConfigured || !user) return null;

  return (
    <>
      {/* Mobile: floating button */}
      {!isDesktop && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={unread ? `Open chat, ${unread} new` : 'Open chat'}
          className="fixed bottom-24 right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_4px_0_#1e3a8a,0_10px_20px_rgba(0,0,0,0.5)] transition-[transform,box-shadow] duration-100 active:translate-y-[3px] active:shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_1px_0_#1e3a8a]"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 12a8 8 0 01-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1121 12z" />
          </svg>
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full bg-rose-500 px-1.5 text-xs font-black ring-2 ring-[#040816]">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
      )}

      {/* Mobile: backdrop */}
      {!isDesktop && open && (
        <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]" onClick={() => setOpen(false)} aria-hidden="true" />
      )}

      {/* The chat panel: bottom drawer on mobile, side panel on desktop */}
      <aside
        aria-label="Game chat"
        inert={!visible}
        className={
          isDesktop
            ? 'sticky top-4 flex h-[min(82dvh,680px)] w-80 shrink-0 flex-col overflow-hidden rounded-3xl bg-gradient-to-b from-[#132350] to-[#0a1433] shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_20px_50px_rgba(0,0,0,0.55)] ring-1 ring-white/10'
            : `fixed inset-x-0 bottom-0 z-50 flex h-[72dvh] flex-col overflow-hidden rounded-t-3xl bg-gradient-to-b from-[#132350] to-[#0a1433] shadow-[0_-20px_50px_rgba(0,0,0,0.6)] ring-1 ring-white/10 transition-transform duration-300 ease-out ${
                open ? 'translate-y-0' : 'translate-y-full'
              }`
        }
      >
        {/* Header */}
        <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          {!isDesktop && <span className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-white/25" />}
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-bold tracking-wider text-amber-100">Chat</h2>
            <p className="flex items-center gap-1.5 truncate text-xs text-white/55">
              <span className={`h-2 w-2 rounded-full ${live ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]' : 'bg-white/30'}`} />
              {live ? `with ${opponentName}` : 'Connecting…'}
            </p>
          </div>
          {!isDesktop && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 hover:bg-white/15"
            >
              <Icon name="down" />
            </button>
          )}
        </header>

        {/* Messages */}
        <div ref={listRef} onScroll={onScroll} className="flex-1 overflow-y-auto overscroll-contain px-3 py-3" aria-live="polite">
          {loading ? (
            <div className="flex h-full items-center justify-center">
              <Spinner className="h-7 w-7" />
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-white/45">
              <span className="text-3xl">💬</span>
              Say hello to {opponentName}!
            </div>
          ) : (
            <ul className="flex flex-col gap-1">
              {messages.map((m, i) => {
                const mine = m.user_id === user.id;
                const firstOfGroup = i === 0 || messages[i - 1].user_id !== m.user_id;
                const name = mine ? 'You' : m.username || opponentName;
                return (
                  <li key={m.id} className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''} ${firstOfGroup ? 'mt-2' : ''}`}>
                    {firstOfGroup ? (
                      <Avatar name={mine ? m.username || 'You' : name} color={mine ? myColor : theirColor} />
                    ) : (
                      <span className="w-8 shrink-0" />
                    )}
                    <div className={`flex max-w-[78%] flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      {firstOfGroup && (
                        <span className="mb-0.5 px-1 text-[11px] font-semibold text-white/50">
                          {name} · {timeOf(m.created_at)}
                        </span>
                      )}
                      <p
                        className={`whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm leading-snug shadow-[0_2px_6px_rgba(0,0,0,0.3)] ${
                          mine
                            ? 'rounded-br-md bg-gradient-to-b from-amber-300 to-amber-500 text-slate-900'
                            : 'rounded-bl-md bg-white/10 text-white ring-1 ring-white/10'
                        }`}
                      >
                        {m.content}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Quick messages */}
        <div className="flex gap-2 overflow-x-auto px-3 pb-2 [scrollbar-width:none]">
          {QUICK_MESSAGES.map((q) => (
            <button
              key={q}
              type="button"
              disabled={sending}
              onClick={() => send(q)}
              className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/85 ring-1 ring-white/10 transition hover:bg-white/15 active:scale-95 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {error && <p className="mx-3 mb-2 rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200">{error}</p>}

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
          className="flex items-center gap-2 border-t border-white/10 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
        >
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, MAX_LENGTH))}
            placeholder="Type a message…"
            maxLength={MAX_LENGTH}
            enterKeyHint="send"
            aria-label="Message"
            className="min-w-0 flex-1 rounded-xl bg-black/30 px-4 py-3 text-base text-white placeholder-white/35 outline-none ring-1 ring-white/15 focus:ring-2 focus:ring-amber-400 lg:text-sm"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            aria-label="Send"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 text-slate-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_4px_0_#b45309] transition-[transform,box-shadow] duration-100 active:translate-y-[3px] active:shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_1px_0_#b45309] disabled:opacity-40"
          >
            {sending ? (
              <Spinner className="h-5 w-5" />
            ) : (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
                <path d="M3.4 20.4l17.5-7.5a1 1 0 000-1.8L3.4 3.6a1 1 0 00-1.4 1.1L4 11l9 1-9 1-2 6.3a1 1 0 001.4 1.1z" />
              </svg>
            )}
          </button>
        </form>
      </aside>
    </>
  );
}