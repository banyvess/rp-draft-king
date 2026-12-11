/**
 * RP DRAFT KING — AI Robot.
 *
 * Minimax (negamax form) with alpha-beta pruning, iterative deepening,
 * capture-sequence extension (quiescence) and a time limit, so the UI never freezes for long.
 *
 *   Easy   -> shallow search + frequent random moves
 *   Medium -> depth 4, rare mistakes
 *   Hard   -> iterative deepening up to depth 10 within a time budget
 */

 import {
  RED,
  BOARD_SIZE,
  RULES,
  opponent,
  getLegalMoves,
  applyMoveToBoard,
  GAME_STATUS,
} from './logic.js';

export const DIFFICULTY = Object.freeze({
  EASY: 'easy',
  MEDIUM: 'medium',
  HARD: 'hard',
});

export const DIFFICULTY_CONFIG = Object.freeze({
  [DIFFICULTY.EASY]: { label: 'Easy', maxDepth: 2, timeMs: 300, randomMoveChance: 0.4 },
  [DIFFICULTY.MEDIUM]: { label: 'Medium', maxDepth: 4, timeMs: 800, randomMoveChance: 0.05 },
  [DIFFICULTY.HARD]: { label: 'Hard', maxDepth: 10, timeMs: 1500, randomMoveChance: 0 },
});

/* ------------------------------------------------------------------ */
/* Evaluation                                                          */
/* ------------------------------------------------------------------ */

const WIN_SCORE = 1_000_000;
const PAWN_VALUE = 100;
const KING_VALUE = 300; // Flying kings are very strong.
const MAX_EXTRA_PLIES = 10; // How far capture sequences may extend past the search depth.

const isCenter = (r, c) => r >= 2 && r <= 5 && c >= 2 && c <= 5;
// The long diagonal (a1-h8) — a king on it controls a lot of the board.
const onMainDiagonal = (r, c) => r + c === BOARD_SIZE - 1;

/**
 * Static score of `board` from `player`'s point of view (positive = good for player).
 */
export function evaluate(board, player) {
  let score = 0;
  let myMaterial = 0;
  let oppMaterial = 0;
  let totalPieces = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = board[r][c];
      if (!p) continue;
      totalPieces++;

      let value;
      if (p.king) {
        value = KING_VALUE;
        if (onMainDiagonal(r, c)) value += 15;
        if (isCenter(r, c)) value += 5;
      } else {
        const advance = p.color === RED ? BOARD_SIZE - 1 - r : r; // 0..6
        value = PAWN_VALUE + advance * 5;
        if (advance >= 5) value += 10; // close to promotion
        if (advance === 0) value += 8; // guards own back row against enemy kings
        if (isCenter(r, c)) value += 4;
        if (c === 0 || c === BOARD_SIZE - 1) value -= 3; // edge pawns are less flexible
      }

      if (p.color === player) {
        score += value;
        myMaterial += p.king ? KING_VALUE : PAWN_VALUE;
      } else {
        score -= value;
        oppMaterial += p.king ? KING_VALUE : PAWN_VALUE;
      }
    }
  }

  // When ahead, trading pieces is good: fewer pieces = closer to a won endgame.
  const diff = myMaterial - oppMaterial;
  if (diff !== 0) score += Math.sign(diff) * (24 - totalPieces) * 4;

  return score;
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

const TIMEOUT = Symbol('ai-timeout');

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Captures (longest first) and promotions are tried first => far better pruning. */
function orderMoves(moves) {
  return shuffle(moves).sort(
    (a, b) => b.captures.length - a.captures.length || Number(b.promotes) - Number(a.promotes)
  );
}

function negamax(board, player, depth, alpha, beta, ply, ctx) {
  if ((++ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) throw TIMEOUT;

  const moves = getLegalMoves(board, player, ctx.rules);
  // No moves (or no pieces) = loss. Prefer quicker wins / slower losses.
  if (moves.length === 0) return -(WIN_SCORE - ply);

  const isCapture = moves[0].captures.length > 0;
  if (depth <= 0) {
    // Quiescence: don't stop in the middle of a capture exchange.
    if (!isCapture || ply >= ctx.maxPly) return evaluate(board, player);
  }

  let best = -Infinity;
  for (const move of orderMoves(moves)) {
    const score = -negamax(
      applyMoveToBoard(board, move),
      opponent(player),
      depth - 1,
      -beta,
      -alpha,
      ply + 1,
      ctx
    );
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break; // prune
  }
  return best;
}

function searchRoot(board, player, depth, moves, ctx, previousBest) {
  let ordered = orderMoves(moves);
  if (previousBest) {
    ordered = [previousBest, ...ordered.filter((m) => m !== previousBest)];
  }

  let alpha = -Infinity;
  let bestMove = ordered[0];
  for (const move of ordered) {
    const score = -negamax(
      applyMoveToBoard(board, move),
      opponent(player),
      depth - 1,
      -Infinity,
      -alpha,
      1,
      ctx
    );
    if (score > alpha) {
      alpha = score;
      bestMove = move;
    }
  }
  return { move: bestMove, score: alpha };
}

/**
 * Pick a move for `player`.
 *
 * @param {Array} board
 * @param {'red'|'black'} player
 * @param {'easy'|'medium'|'hard'} difficulty
 * @param {{ rules?: object, timeMs?: number }} [options]
 * @returns {{ move: object|null, score: number, depth: number, nodes: number }}
 */
export function getBestMove(board, player, difficulty = DIFFICULTY.MEDIUM, options = {}) {
  const config = DIFFICULTY_CONFIG[difficulty] || DIFFICULTY_CONFIG[DIFFICULTY.MEDIUM];
  const rules = options.rules || RULES;
  const moves = getLegalMoves(board, player, rules);

  if (moves.length === 0) return { move: null, score: -WIN_SCORE, depth: 0, nodes: 0 };
  if (moves.length === 1) return { move: moves[0], score: 0, depth: 0, nodes: 0 };

  if (Math.random() < config.randomMoveChance) {
    const move = moves[Math.floor(Math.random() * moves.length)];
    return { move, score: 0, depth: 0, nodes: 0 };
  }

  const ctx = {
    rules,
    nodes: 0,
    deadline: Date.now() + (options.timeMs ?? config.timeMs),
    maxPly: config.maxDepth + MAX_EXTRA_PLIES,
  };

  let best = { move: orderMoves(moves)[0], score: 0, depth: 0 };
  for (let depth = 1; depth <= config.maxDepth; depth++) {
    ctx.maxPly = depth + MAX_EXTRA_PLIES;
    try {
      const result = searchRoot(board, player, depth, moves, ctx, best.move);
      best = { ...result, depth };
      if (Math.abs(result.score) > WIN_SCORE - 1000) break; // forced win/loss found
    } catch (err) {
      if (err !== TIMEOUT) throw err;
      break; // out of time: keep the best move from the last finished depth
    }
  }

  return { ...best, nodes: ctx.nodes };
}

/** Convenience: pick a move for whoever's turn it is in a game state. */
export function getAIMove(state, difficulty = DIFFICULTY.MEDIUM, options = {}) {
  if (state.status !== GAME_STATUS.PLAYING) return null;
  return getBestMove(state.board, state.turn, difficulty, options).move;
}

/**
 * Async version for React: yields to the browser first so a "Robot is thinking…"
 * indicator can render, and waits at least `minDelayMs` so the move doesn't feel instant.
 *
 * @returns {Promise<object|null>} the chosen move
 */
export function getAIMoveAsync(state, difficulty = DIFFICULTY.MEDIUM, { minDelayMs = 450, ...options } = {}) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    setTimeout(() => {
      try {
        const move = getAIMove(state, difficulty, options);
        const wait = Math.max(0, minDelayMs - (Date.now() - started));
        setTimeout(() => resolve(move), wait);
      } catch (err) {
        reject(err);
      }
    }, 30);
  });
}