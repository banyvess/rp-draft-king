import { useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import Piece from './Piece.jsx';
import { sfx } from '../game/sfx.js';
import {
  END_REASON,
  GAME_STATUS,
  getLegalMoves,
  hasCapture,
  opponent,
} from '../game/logic.js';

/* ------------------------------------------------------------------ */
/* Icons                                                               */
/* ------------------------------------------------------------------ */

const ICONS = {
  back: { d: 'M15 18l-6-6 6-6' },
  close: { d: 'M18 6L6 18M6 6l12 12' },
  play: { d: 'M7 4v16l13-8z', fill: true },
  pause: { d: 'M6 4h4v16H6zM14 4h4v16h-4z', fill: true },
  next: { d: 'M5 4l10 8-10 8zM17 4h2v16h-2z', fill: true },
  prev: { d: 'M19 20L9 12l10-8zM5 4h2v16H5z', fill: true },
  list: { d: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01' },
  download: { d: 'M12 3v12m0 0l-5-5m5 5l5-5M5 21h14' },
  check: { d: 'M5 13l4 4L19 7' },
  music: { d: 'M9 18V5l12-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z' },
  undo: { d: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3' },
  restart: { d: 'M3 12a9 9 0 0115.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 01-15.5 6.2L3 16M3 21v-5h5' },
  flag: { d: 'M4 22V4m0 0h13l-2.5 4L17 12H4' },
  trash: { d: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14' },
  up: { d: 'M18 15l-6-6-6 6' },
  down: { d: 'M6 9l6 6 6-6' },
  eye: { d: 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12zM12 15a3 3 0 100-6 3 3 0 000 6z' },
  eyeOff: { d: 'M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A10 10 0 0112 5c7 0 11 7 11 7a18 18 0 01-3.2 4.2M6.6 6.6A18 18 0 001 12s4 7 11 7a10 10 0 005.4-1.6' },
  trophy: { d: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3' },
  settings: {
    d: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  },
  users: { d: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8' },
  robot: { d: 'M12 2v3M5 8h14v11H5zM9 13h.01M15 13h.01M9 17h6M2 12v3M22 12v3' },
  globe: { d: 'M12 22a10 10 0 100-20 10 10 0 000 20zM2 12h20M12 2a15 15 0 010 20M12 2a15 15 0 000 20' },
  share: { d: 'M4 12v8h16v-8M16 6l-4-4-4 4M12 2v13' },
  copy: { d: 'M9 9h11v11H9zM5 15H4V4h11v1' },
  upload: { d: 'M12 21V9m0 0l-5 5m5-5l5 5M5 3h14' },
  refresh: { d: 'M21 12a9 9 0 11-2.6-6.4L21 8M21 3v5h-5' },
  volume: { d: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14' },
  clock: { d: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2' },
  edit: { d: 'M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z' },
  user: { d: 'M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z' },
  saved: { d: 'M20 16.6A5 5 0 0018 7h-1.3A8 8 0 104 15.3M8 16l3 3 5-6' },
};

export function Icon({ name, className = 'h-5 w-5' }) {
  const icon = ICONS[name];
  if (!icon) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      fill={icon.fill ? 'currentColor' : 'none'}
      stroke={icon.fill ? 'none' : 'currentColor'}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icon.d} />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Basics                                                              */
/* ------------------------------------------------------------------ */

const VARIANTS = {
  primary:
    'bg-gradient-to-b from-amber-300 to-amber-500 text-slate-900 shadow-lg shadow-amber-500/25 hover:brightness-110',
  blue: 'bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-lg shadow-blue-600/30 hover:brightness-110',
  green: 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-white shadow-lg shadow-emerald-600/30 hover:brightness-110',
  secondary: 'bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/15',
  danger: 'bg-gradient-to-b from-rose-500 to-red-600 text-white shadow-lg shadow-red-600/30 hover:brightness-110',
  ghost: 'bg-transparent text-white/80 hover:bg-white/10',
};

const SIZES = {
  lg: 'min-h-[3.75rem] px-5 text-lg rounded-2xl',
  md: 'min-h-[3rem] px-4 text-base rounded-xl',
  sm: 'min-h-[2.25rem] px-3 text-sm rounded-lg',
};

export function Button({ variant = 'secondary', size = 'lg', icon, children, className = '', ...props }) {
  return (
    <button
      type="button"
      className={`inline-flex select-none items-center justify-center gap-2 font-bold transition duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    >
      {icon && <Icon name={icon} className={size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} />}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, className = '', ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-white transition hover:bg-white/15 active:scale-95 disabled:opacity-40 ${className}`}
      {...props}
    >
      <Icon name={icon} />
    </button>
  );
}

export function Spinner({ className = 'h-5 w-5' }) {
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-white/30 border-t-white ${className}`}
      aria-label="Loading"
    />
  );
}

export function Card({ title, children, className = '' }) {
  return (
    <section className={`rounded-3xl bg-white/[0.06] p-4 ring-1 ring-white/10 ${className}`}>
      {title && <h2 className="mb-3 text-sm font-bold uppercase tracking-widest text-white/50">{title}</h2>}
      {children}
    </section>
  );
}

export function Toggle({ checked, onChange, label, description }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div>
        <div className="font-semibold">{label}</div>
        {description && <div className="text-sm text-white/60">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-8 w-14 shrink-0 rounded-full transition ${checked ? 'bg-emerald-500' : 'bg-white/20'}`}
      >
        <span
          className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? 'left-7' : 'left-1'}`}
        />
      </button>
    </div>
  );
}

export function ErrorText({ children }) {
  if (!children) return null;
  return <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-sm font-semibold text-rose-200">{children}</p>;
}

/* Spotlight (background glow) - Added to make the new Screen wrapper work */
export function Spotlight() {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10 flex items-start justify-center overflow-hidden">
      <div className="mt-[-10%] h-[50vh] w-[80vw] max-w-3xl rounded-full bg-blue-500/20 blur-[100px]"></div>
    </div>
  );
}

/**
 * Page wrapper: spotlight background, header with back button + title, safe areas, room for the music bar.
 * `wide` lets the page grow on big screens (used for the board + chat side panel).
 */
export function Screen({ title, onBack, right, wide = false, children, className = '' }) {
  return (
    <div className="relative isolate min-h-dvh w-full">
      <Spotlight />
      <div
        className={`mx-auto flex min-h-dvh w-full flex-col px-3 pb-28 ${wide ? 'max-w-xl lg:max-w-5xl lg:px-6' : 'max-w-xl'} pt-[max(0.75rem,env(safe-area-inset-top))]`}
      >
        {(title || onBack || right) && (
          <header className="mb-3 flex items-center gap-3">
            {onBack && <IconButton icon="back" label="Back" onClick={onBack} />}
            <h1 className="flex-1 truncate font-display text-xl font-bold tracking-wider text-amber-100">{title}</h1>
            {right}
          </header>
        )}
        <main className={`flex flex-1 flex-col ${className}`}>{children}</main>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dialogs                                                             */
/* ------------------------------------------------------------------ */

export function Modal({ open, onClose, children, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (open) {
      ref.current?.animate?.(
        [
          { opacity: 0, transform: 'translateY(24px) scale(0.96)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 220, easing: 'ease-out' }
      );
    }
  }, [open]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-[#0f1f4a] p-5 shadow-2xl ring-1 ring-white/10 ${className}`}
      >
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Yes', danger = false, onConfirm, onCancel }) {
  return (
    <Modal open={open} onClose={onCancel}>
      <h2 className="mb-2 text-xl font-extrabold">{title}</h2>
      {message && <p className="mb-5 text-white/70">{message}</p>}
      <div className="grid grid-cols-2 gap-3">
        <Button size="md" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="md" variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function fireConfetti() {
  const colors = ['#facc15', '#ef4444', '#38bdf8', '#ffffff', '#34d399'];
  const base = { colors, zIndex: 100, disableForReducedMotion: true };
  confetti({ ...base, particleCount: 140, spread: 90, origin: { y: 0.6 } });
  const end = Date.now() + 1400;
  (function frame() {
    confetti({ ...base, particleCount: 4, angle: 60, spread: 60, origin: { x: 0, y: 0.75 } });
    confetti({ ...base, particleCount: 4, angle: 120, spread: 60, origin: { x: 1, y: 0.75 } });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
}

const OUTCOME_STYLE = {
  win: { emoji: '🏆', color: 'from-amber-300 to-yellow-500' },
  lose: { emoji: '😔', color: 'from-slate-300 to-slate-500' },
  draw: { emoji: '🤝', color: 'from-sky-300 to-blue-500' },
};

export function GameOverModal({
  open,
  outcome = 'win',
  title,
  subtitle,
  children,
  onPlayAgain,
  playAgainLabel = 'Play Again',
  onHome,
  onClose,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const id = setTimeout(() => {
      if (outcome === 'win') {
        sfx.win();
        fireConfetti();
      } else if (outcome === 'lose') {
        sfx.lose();
      }
    }, 350); 
    return () => clearTimeout(id);
  }, [open, outcome]);

  const style = OUTCOME_STYLE[outcome] || OUTCOME_STYLE.win;

  return (
    <Modal open={open} onClose={onClose}>
      <div className="text-center">
        <div className="mb-2 text-6xl">{style.emoji}</div>
        <h2 className={`bg-gradient-to-b ${style.color} bg-clip-text text-3xl font-black text-transparent`}>{title}</h2>
        {subtitle && <p className="mt-2 text-white/70">{subtitle}</p>}
        {children && <div className="mt-3">{children}</div>}
        <div className="mt-6 grid gap-3">
          {onPlayAgain && (
            <Button variant="primary" icon="restart" onClick={onPlayAgain}>
              {playAgainLabel}
            </Button>
          )}
          <div className="grid grid-cols-2 gap-3">
            {onClose && (
              <Button size="md" icon="eye" onClick={onClose}>
                View Board
              </Button>
            )}
            {onHome && (
              <Button size="md" icon="back" onClick={onHome} className={onClose ? '' : 'col-span-2'}>
                Menu
              </Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Game screen pieces                                                  */
/* ------------------------------------------------------------------ */

export function PlayerBar({ color, name, captured = 0, active = false, status }) {
  return (
    <div
      className={`flex items-center gap-3 rounded-2xl px-3 py-2 transition duration-300 ${
        active ? 'bg-white/15 shadow-[0_0_24px_rgba(251,191,36,0.25)] ring-2 ring-amber-400/80' : 'bg-white/5'
      }`}
    >
      <div className="h-9 w-9 shrink-0">
        <Piece color={color} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-bold">{name}</div>
        <div className={`truncate text-xs ${active ? 'text-amber-300' : 'text-white/50'}`}>{status}</div>
      </div>
      <div
        className="flex items-center gap-1.5 rounded-xl bg-black/30 px-2.5 py-1.5 text-sm font-black"
        title="Pieces captured"
      >
        <div className="h-5 w-5">
          <Piece color={opponent(color)} />
        </div>
        <span>× {captured}</span>
      </div>
    </div>
  );
}

export function captureNotice(state, show = true) {
  if (!show || state.status !== GAME_STATUS.PLAYING) return '';
  return hasCapture(getLegalMoves(state.board, state.turn)) ? 'Capture is mandatory!' : '';
}

export function GameControls({ onUndo, canUndo = false, onRestart, onResign, canResign = true, children }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {onUndo && (
        <Button size="md" icon="undo" onClick={onUndo} disabled={!canUndo}>
          Undo
        </Button>
      )}
      {onRestart && (
        <Button size="md" icon="restart" onClick={onRestart}>
          Restart
        </Button>
      )}
      {onResign && (
        <Button size="md" variant="danger" icon="flag" onClick={onResign} disabled={!canResign}>
          Resign
        </Button>
      )}
      {children}
    </div>
  );
}

export function GameLayout({ top, bottom, board, notice, controls }) {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <PlayerBar {...top} />
      {board}
      <PlayerBar {...bottom} />
      <div className="min-h-[1.25rem] text-center text-sm font-bold text-amber-300" aria-live="polite">
        {notice}
      </div>
      {controls}
    </div>
  );
}

export function describeResult(state, nameOf) {
  if (state.status === GAME_STATUS.DRAW) return 'Draw — too many king moves without a capture.';
  if (!state.winner) return '';
  const winner = nameOf(state.winner);
  const loser = nameOf(opponent(state.winner));
  switch (state.reason) {
    case END_REASON.NO_PIECES:
      return `${winner} captured every piece!`;
    case END_REASON.NO_MOVES:
      return `${loser} has no legal moves left.`;
    case END_REASON.RESIGN:
      return `${loser} resigned.`;
    case 'timeout':
      return `${loser} ran out of time.`;
    default:
      return `${winner} wins!`;
  }
}