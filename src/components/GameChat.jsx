import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Spinner } from './UI.jsx';
import { useHideMusicBar } from './MusicPlayer.jsx';
import { sfx } from '../game/sfx.js';
import { useTheme } from '../game/themes.js';
import { isSupabaseConfigured, supabase } from '../online/supabase.js';

const MAX_LENGTH = 300;
const HISTORY_LIMIT = 100;
const QUICK_MESSAGES = ['Good luck! 🍀', 'Nice move! 👏', 'Oops 😅', 'Good game! 🤝'];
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

/**
 * How much of the bottom of the screen the on-screen keyboard covers, and how tall the
 * visible area is. Chrome on Android (and iOS Safari) shrink only the *visual* viewport when
 * the keyboard opens, so fixed elements at the bottom would hide behind the keyboard.
 */
function useKeyboard(active) {
  const [kb, setKb] = useState({ inset: 0, height: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) {
      setKb({ inset: 0, height: 0 });
      return undefined;
    }
    const update = () =>
      setKb({
        inset: Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)),
        height: Math.round(vv.height),
      });
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [active]);
  return kb;
}

const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Add messages, skip ones we already have, keep them in order. */
function mergeMessages(list, incoming) {
  const seen = new Set(list.map((m) => m.id));
  const added = incoming.filter((m) => !seen.has(m.id));
  if (!added.length) return list;
  return [...list, ...added].sort((a, b) => a.id - b.id);
}

/** Round avatar in the colors of that player's pieces in the current theme. */
function Avatar({ name, piece }) {
  return (
    <span
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-black shadow-[inset_0_1px_1px_rgba(255,255,255,0.6),inset_0_-2px_3px_rgba(0,0,0,0.3),0_2px_4px_rgba(0,0,0,0.5)]"
      style={{ background: piece.face, color: piece.ink }}
      aria-hidden="true"
    >
      {(name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function ChatIcon({ className = 'h-6 w-6' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a8 8 0 01-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1121 12z" />
    </svg>
  );
}

/**
 * Real-time chat for an online game.
 *
 * Desktop (lg and up): a panel next to the board, always open.
 * Mobile: a bottom drawer. It is drawn on top of the whole app (portal), hides the music
 * bar while open, and moves up with the on-screen keyboard.
 *
 * The mobile drawer can be controlled by the page (`open` + `onOpenChange`, used by
 * OnlineGame's Chat button). Without those props it shows its own floating button.
 *
 * @param {string} roomId          the game's room id (messages.game_id)
 * @param {object} user            signed-in Supabase user
 * @param {'red'|'black'} myColor  your side (avatar colors follow the theme's pieces)
 * @param {string} opponentName    shown in the header
 * @param {boolean} [open]         mobile drawer open (controlled)
 * @param {function} [onOpenChange]  called with true/false to open/close the drawer
 * @param {function} [onUnreadChange]  called with the number of unread messages
 */
export default function GameChat({
  roomId,
  user,
  myColor,
  opponentName = 'Opponent',
  open: openProp,
  onOpenChange,
  onUnreadChange,
}) {
  const theme = useTheme();
  const isDesktop = useIsDesktop();
  const controlled = typeof openProp === 'boolean';
  const [openState, setOpenState] = useState(false);
  const open = controlled ? openProp : openState;
  const setOpen = useCallback(
    (value) => {
      if (!controlled) setOpenState(value);
      onOpenChange?.(value);
    },
    [controlled, onOpenChange]
  );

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

  const drawerOpen = !isDesktop && open;
  useHideMusicBar(drawerOpen); // the music bar would cover the drawer's input
  const kb = useKeyboard(drawerOpen);

  const theirColor = myColor === 'red' ? 'black' : 'red';

  useEffect(() => {
    onUnreadChange?.(unread);
  }, [unread, onUnreadChange]);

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
      .subscribe((status) => {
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

  // Mobile drawer open: focus the input, close it with Escape, and stop the page behind it
  // from scrolling.
  const setOpenRef = useRef(setOpen);
  setOpenRef.current = setOpen;
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const id = setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 300);
    const onKey = (e) => e.key === 'Escape' && setOpenRef.current(false);
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(id);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen]);

  // Android back button / back gesture closes the drawer instead of leaving the game.
  useEffect(() => {
    if (!drawerOpen) return undefined;
    window.history.pushState({ rpdkChat: true }, '');
    let closedByBack = false;
    const onPop = () => {
      closedByBack = true;
      setOpenRef.current(false);
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (!closedByBack && window.history.state?.rpdkChat) window.history.back();
    };
  }, [drawerOpen]);

  // Keep the newest message in view (unless the user scrolled up to read).
  useEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, visible, kb.inset]);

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
      setError(/row-level security/i.test(err.message) ? 'You can only chat in games you are playing.' : err.message);
    } finally {
      setSending(false);
      inputRef.current?.focus({ preventScroll: true });
    }
  }

  if (!isSupabaseConfigured || !user) return null;

  /* ---------- the chat panel (same content on desktop and mobile) ---------- */

  const keyboardUp = kb.inset > 0;
  const mobileStyle = {
    bottom: kb.inset,
    // Fill most of the screen, but never more than what's visible above the keyboard.
    height: keyboardUp ? Math.max(220, kb.height - 12) : 'min(78dvh, 640px)',
    transition: 'translate 300ms ease-out, bottom 150ms ease-out',
  };

  const panel = (
    <aside
      aria-label="Game chat"
      inert={!visible}
      style={isDesktop ? undefined : mobileStyle}
      className={
        isDesktop
          ? 'sticky top-4 flex h-[min(82dvh,680px)] w-80 shrink-0 flex-col overflow-hidden rounded-3xl bg-gradient-to-b from-[#132350] to-[#0a1433] shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_20px_50px_rgba(0,0,0,0.55)] ring-1 ring-white/10'
          : `fixed inset-x-0 z-[70] mx-auto flex max-w-xl flex-col overflow-hidden rounded-t-3xl bg-gradient-to-b from-[#132350] to-[#0a1433] shadow-[0_-20px_50px_rgba(0,0,0,0.6)] ring-1 ring-white/10 ${
              open ? 'translate-y-0' : 'translate-y-[110%]'
            }`
      }
    >
      {/* Header */}
      <header className="relative flex items-center gap-3 border-b border-white/10 px-4 pb-3 pt-4">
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
            className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 hover:bg-white/15 active:scale-95"
          >
            <Icon name="down" />
          </button>
        )}
      </header>

      {/* Messages */}
      <div ref={listRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3" aria-live="polite">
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
                    <Avatar name={mine ? m.username || 'You' : name} piece={theme.pieces[mine ? myColor : theirColor]} />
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
      <div className="flex shrink-0 gap-2 overflow-x-auto px-3 pb-2 [scrollbar-width:none]">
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

      {error && <p className="mx-3 mb-2 shrink-0 rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200">{error}</p>}

      {/* Input: above the home bar, or right on top of the keyboard when it's open */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className={`flex shrink-0 items-center gap-2 border-t border-white/10 px-3 pt-3 ${
          keyboardUp ? 'pb-3' : 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'
        }`}
      >
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, MAX_LENGTH))}
          placeholder="Type a message…"
          maxLength={MAX_LENGTH}
          enterKeyHint="send"
          autoComplete="off"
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
  );

  // Desktop: the panel sits in the page, next to the board.
  if (isDesktop) return panel;

  // Mobile: draw the drawer on top of everything (outside the page's stacking context).
  return (
    <>
      {!controlled && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={unread ? `Open chat, ${unread} new` : 'Open chat'}
          className="fixed bottom-24 right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_4px_0_#1e3a8a,0_10px_20px_rgba(0,0,0,0.5)] active:translate-y-[3px]"
        >
          <ChatIcon />
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full bg-rose-500 px-1.5 text-xs font-black ring-2 ring-[#040816]">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
      )}
      {createPortal(
        <>
          {open && (
            <div className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-[2px]" onClick={() => setOpen(false)} aria-hidden="true" />
          )}
          {panel}
        </>,
        document.body
      )}
    </>
  );
}
