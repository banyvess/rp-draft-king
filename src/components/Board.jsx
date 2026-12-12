import { useEffect, useMemo, useRef, useState } from 'react';
import Piece from './Piece.jsx';
import {
  BOARD_SIZE,
  GAME_STATUS,
  getLegalMoves,
  getMovablePieces,
  getNextSteps,
  hasCapture,
  isPlayableSquare,
  sameSquare,
  squareKey,
  toAlgebraic,
} from '../game/logic.js';
import { sfx, vibrate, unlockAudio } from '../game/sfx.js';
import { THEMES, ThemeContext, getTheme, useTheme } from '../game/themes.js';

/** Kept for older code (Settings) that imports the theme list from here. */
export const BOARD_THEMES = THEMES;

const CELL = 100 / BOARD_SIZE; // % size of one square
const SLIDE_MS = 280;

/* ------------------------------------------------------------------ */
/* Stable piece ids, so pieces slide smoothly between squares          */
/* (works for normal moves, undo, restart and online updates).         */
/* ------------------------------------------------------------------ */

function reconcilePieces(prev, board) {
  const ids = new Map();
  let nextId = prev.nextId;
  const oldLeft = [];
  const newLeft = [];

  // 1) Same piece still on the same square keeps its id.
  if (prev.board) {
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const o = prev.board[r][c];
        if (!o) continue;
        const k = squareKey(r, c);
        const n = board[r][c];
        if (n && n.color === o.color && n.king === o.king) ids.set(k, prev.ids.get(k));
        else oldLeft.push({ r, c, piece: o, id: prev.ids.get(k) });
      }
    }
  }
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const n = board[r][c];
      if (n && !ids.has(squareKey(r, c))) newLeft.push({ r, c, piece: n });
    }
  }

  // 2) Pair moved pieces with the closest vanished piece of the same color.
  const pairs = [];
  newLeft.forEach((n, ni) =>
    oldLeft.forEach((o, oi) => {
      if (o.piece.color !== n.piece.color) return;
      const cost = Math.max(Math.abs(o.r - n.r), Math.abs(o.c - n.c)) + (o.piece.king !== n.piece.king ? 0.5 : 0);
      pairs.push({ ni, oi, cost });
    })
  );
  pairs.sort((a, b) => a.cost - b.cost);
  const usedN = new Set();
  const usedO = new Set();
  for (const { ni, oi } of pairs) {
    if (usedN.has(ni) || usedO.has(oi)) continue;
    usedN.add(ni);
    usedO.add(oi);
    ids.set(squareKey(newLeft[ni].r, newLeft[ni].c), oldLeft[oi].id);
  }

  // 3) Brand-new pieces get new ids; leftover old pieces were captured.
  newLeft.forEach((n, ni) => {
    if (!usedN.has(ni)) ids.set(squareKey(n.r, n.c), nextId++);
  });
  const removed = oldLeft.filter((_, oi) => !usedO.has(oi));

  return { board, ids, nextId, removed };
}

/** A captured piece that fades and shrinks away after the attacker arrives. */
function Ghost({ color, king, style }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.animate?.(
      [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: 'scale(0.3) rotate(25deg)' },
      ],
      { duration: 350, delay: SLIDE_MS - 80, easing: 'ease-in', fill: 'forwards' }
    );
  }, []);
  return (
    <div className="pointer-events-none absolute" style={style}>
      <div ref={ref} className="absolute inset-[10%] top-[6%] bottom-[14%]">
        <Piece color={color} king={king} />
      </div>
    </div>
  );
}

/**
 * The game board.
 *
 * @param {object}   state        game state from logic.js
 * @param {function} onMove       called with the full legal move the player chose
 * @param {boolean}  interactive  false while the AI is thinking / waiting for opponent
 * @param {'red'|'black'|null} playerColor  only this color can be moved (null = whoever's turn, offline)
 * @param {boolean}  flipped      show Black at the bottom (online games as Black)
 * @param {string|object} theme  theme id from themes.js (or a theme object); defaults to the active theme
 * @param {boolean}  showHints    green dots + "must capture" highlights
 */
export default function Board({
  state,
  onMove,
  interactive = true,
  playerColor = null,
  flipped = false,
  theme,
  showHints = true,
}) {
  const activeTheme = useTheme();
  const t = theme ? getTheme(theme) : activeTheme;
  const pixel = t.shape === 'pixel';
  const outerRadius = `${t.radius}px`;
  const innerRadius = `${Math.round(t.radius * 0.45)}px`;
  const { board, turn, lastMove, status } = state;

  const [selected, setSelected] = useState(null); // [r, c]
  const [steps, setSteps] = useState([]); // landing squares tapped so far (multi-jump)
  const [flash, setFlash] = useState(false); // briefly highlight the pieces that can move
  const [hovered, setHovered] = useState(null); // square key under the mouse (desktop only)

  const legalMoves = useMemo(() => getLegalMoves(board, turn), [board, turn]);
  const movable = useMemo(() => getMovablePieces(legalMoves), [legalMoves]);
  const mustCapture = hasCapture(legalMoves);

  const canInteract =
    interactive && status === GAME_STATUS.PLAYING && (!playerColor || playerColor === turn);

  // Clear the selection whenever the position changes (move, undo, restart, online update).
  useEffect(() => {
    setSelected(null);
    setSteps([]);
  }, [board]);

  useEffect(() => {
    if (!canInteract) {
      setSelected(null);
      setSteps([]);
    }
  }, [canInteract]);

  useEffect(() => {
    if (!flash) return undefined;
    const id = setTimeout(() => setFlash(false), 900);
    return () => clearTimeout(id);
  }, [flash]);

  // Sounds + vibration for every new move (yours, the AI's or the online opponent's).
  const lastMoveNumber = useRef(state.moveNumber);
  useEffect(() => {
    const prev = lastMoveNumber.current;
    lastMoveNumber.current = state.moveNumber;
    if (state.moveNumber <= prev || !lastMove) return; // undo/restart: stay quiet
    if (lastMove.captures.length) {
      sfx.capture(lastMove.captures.length);
      vibrate(lastMove.captures.length > 1 ? [40, 40, 70] : 60);
    } else {
      sfx.move();
    }
    if (lastMove.promotes) setTimeout(() => sfx.king(), SLIDE_MS);
  }, [state.moveNumber, lastMove]);

  // Stable ids for smooth sliding animations.
  const trackRef = useRef({ board: null, ids: new Map(), nextId: 1, removed: [] });
  if (trackRef.current.board !== board) {
    trackRef.current = reconcilePieces(trackRef.current, board);
  }
  const { ids, removed } = trackRef.current;

  const nextSteps = useMemo(
    () => (selected ? getNextSteps(legalMoves, selected, steps) : []),
    [legalMoves, selected, steps]
  );
  const stepMap = useMemo(() => new Map(nextSteps.map((s) => [squareKey(...s.square), s])), [nextSteps]);
  const pendingCaptures = useMemo(() => {
    if (!steps.length || !nextSteps.length) return new Set();
    return new Set(nextSteps[0].moves[0].captures.slice(0, steps.length).map(([r, c]) => squareKey(r, c)));
  }, [nextSteps, steps]);

  // Board <-> screen coordinates (flipping is its own inverse).
  const view = (r, c) => (flipped ? [BOARD_SIZE - 1 - r, BOARD_SIZE - 1 - c] : [r, c]);
  const posStyle = (r, c) => {
    const [vr, vc] = view(r, c);
    return { left: `${vc * CELL}%`, top: `${vr * CELL}%`, width: `${CELL}%`, height: `${CELL}%` };
  };

  const resetSelection = () => {
    setSelected(null);
    setSteps([]);
  };

  function handleSquare(r, c) {
    unlockAudio();
    if (!canInteract) return;

    // Tapping a highlighted landing square.
    const step = stepMap.get(squareKey(r, c));
    if (selected && step) {
      const finished = step.completes || (step.moves.length === 1 ? step.moves[0] : null);
      if (finished) {
        resetSelection();
        onMove?.(finished);
      } else {
        setSteps((s) => [...s, [r, c]]);
        sfx.select();
      }
      return;
    }

    // In the middle of a multi-jump: tap the piece again to start over.
    if (steps.length) {
      if (sameSquare(selected, [r, c])) setSteps([]);
      return;
    }

    const piece = board[r][c];
    if (piece && piece.color === turn) {
      if (movable.has(squareKey(r, c))) {
        if (sameSquare(selected, [r, c])) resetSelection();
        else {
          setSelected([r, c]);
          setSteps([]);
          sfx.select();
        }
      } else {
        // This piece can't move (blocked, or another piece must capture).
        resetSelection();
        setFlash(true);
        sfx.invalid();
        vibrate(20);
      }
      return;
    }

    resetSelection();
  }

  // Piece list, sorted by id so DOM order is stable while pieces slide.
  const pieces = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = board[r][c];
      if (p) pieces.push({ id: ids.get(squareKey(r, c)), r, c, piece: p });
    }
  }
  pieces.sort((a, b) => a.id - b.id);

  const highlightMovable = canInteract && showHints && !selected && (mustCapture || flash);
  const isLast = (r, c) => lastMove && (sameSquare(lastMove.from, [r, c]) || sameSquare(lastMove.to, [r, c]));
  const stepTaken = (r, c) => steps.some((s) => sameSquare(s, [r, c]));

  return (
    <ThemeContext.Provider value={t}>
      <div
        className="relative mx-auto aspect-square w-full max-w-[min(94vw,560px)] select-none p-2.5 sm:p-3.5"
        style={{
          background: t.frame,
          border: t.frameBorder,
          borderRadius: outerRadius,
          boxShadow: t.frameShadow || '0 30px 60px -15px rgba(0,0,0,0.85), 0 12px 24px rgba(0,0,0,0.55)',
        }}
      >
        {/* Frame bevel: light on the top edge, shade on the bottom edge */}
        {!pixel && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              borderRadius: outerRadius,
              boxShadow:
                'inset 0 2px 1px rgba(255,255,255,0.25), inset 0 -3px 4px rgba(0,0,0,0.55), inset 2px 0 2px rgba(255,255,255,0.08)',
            }}
          />
        )}

        <div
          className="relative h-full w-full overflow-hidden ring-1 ring-black/60"
          style={{ borderRadius: innerRadius }}
          onPointerLeave={() => setHovered(null)}
        >
          {/* Squares (handle taps) */}
          <div className="absolute inset-0 grid grid-cols-8 grid-rows-8">
            {Array.from({ length: BOARD_SIZE * BOARD_SIZE }, (_, i) => {
              const [r, c] = view(Math.floor(i / BOARD_SIZE), i % BOARD_SIZE);
              const playable = isPlayableSquare(r, c);
              return (
                <div
                  key={i}
                  role={playable ? 'button' : undefined}
                  aria-label={playable ? toAlgebraic([r, c]) : undefined}
                  onClick={playable ? () => handleSquare(r, c) : undefined}
                  onPointerEnter={
                    playable ? (e) => e.pointerType === 'mouse' && setHovered(squareKey(r, c)) : undefined
                  }
                  className={`relative ${playable && canInteract ? 'cursor-pointer' : ''}`}
                  style={{ background: playable ? t.dark : t.light }}
                >
                  {isLast(r, c) && <div className="absolute inset-0" style={{ background: t.lastMove }} />}
                  {stepTaken(r, c) && <div className="absolute inset-0" style={{ background: t.step }} />}
                </div>
              );
            })}
          </div>

          {/* Theme texture (stars, scanlines, veins…), then the recessed look and a soft sheen.
              All above the squares and below the pieces; none of them block taps. */}
          {t.overlay && <div className="pointer-events-none absolute inset-0" style={{ background: t.overlay }} />}
          <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_22px_rgba(0,0,0,0.6),inset_0_4px_8px_rgba(0,0,0,0.45)]" />
          {t.sheen !== 'none' && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{ background: t.sheen || 'radial-gradient(ellipse at 30% 20%, rgba(255,255,255,0.12), transparent 60%)' }}
            />
          )}

          {/* Pieces */}
          <div className="pointer-events-none absolute inset-0">
            {removed.map((g) => (
              <Ghost
                key={`ghost-${g.id}-${trackRef.current.nextId}`}
                color={g.piece.color}
                king={g.piece.king}
                style={posStyle(g.r, g.c)}
              />
            ))}
            {pieces.map(({ id, r, c, piece }) => {
              const isSel = sameSquare(selected, [r, c]);
              const [pr, pc] = isSel && steps.length ? steps[steps.length - 1] : [r, c];
              const k = squareKey(r, c);
              return (
                <div
                  key={id}
                  className="absolute"
                  style={{
                    ...posStyle(pr, pc),
                    zIndex: isSel ? 20 : 10,
                    transition: `left ${SLIDE_MS}ms ease-in-out, top ${SLIDE_MS}ms ease-in-out`,
                  }}
                >
                  <div className="absolute inset-[10%] top-[6%] bottom-[14%]">
                    <Piece
                      color={piece.color}
                      king={piece.king}
                      selected={isSel}
                      lifted={canInteract && !selected && hovered === k && movable.has(k)}
                      highlight={highlightMovable && movable.has(k)}
                      dimmed={pendingCaptures.has(k)}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Legal-move dots (above the pieces, never block taps) */}
          {showHints && (
            <div className="pointer-events-none absolute inset-0 z-30">
              {nextSteps.map(({ square, moves }) => {
                const isCaptureStep = moves[0].captures.length > 0;
                return (
                  <div
                    key={squareKey(...square)}
                    className="absolute flex items-center justify-center"
                    style={posStyle(square[0], square[1])}
                  >
                    <span
                      className={`block animate-pulse ${pixel ? '' : 'rounded-full'} ${
                        isCaptureStep ? 'h-[42%] w-[42%]' : 'h-[32%] w-[32%]'
                      }`}
                      style={{
                        background: t.hint,
                        boxShadow: isCaptureStep
                          ? `0 0 0 4px ${t.hintGlow}, 0 0 14px ${t.hintGlow}`
                          : `0 0 12px ${t.hintGlow}`,
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </ThemeContext.Provider>
  );
}
