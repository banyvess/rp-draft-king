/**
 * RP DRAFT KING — Core game rules (pure JavaScript, no React, no side effects).
 *
 * Board:  8x8 array of rows. board[row][col] is `null` or a piece `{ color, king }`.
 *         Row 0 is the TOP of the screen. Only dark squares ((row + col) % 2 === 1) are used.
 *         Black (Player 2) starts on rows 0-2 and moves DOWN.
 *         Red   (Player 1) starts on rows 5-7 and moves UP. Red moves first.
 *
 * Rules:
 *  - Pawns move 1 step diagonally forward.
 *  - Capturing is mandatory. Multi-jumps are allowed (and must be completed).
 *  - Kings are "flying": they move any distance diagonally (forward/backward)
 *    and capture from a distance, landing on any empty square past the captured piece.
 *  - Captured pieces are removed when the move ends, so a piece can't be jumped twice
 *    in one move and it still blocks the path until then.
 *  - A pawn that reaches the far row becomes a King (this ends its move).
 *  - You win when your opponent has 0 pieces or no legal moves.
 *  - Optional draw: RULES.drawPlyLimit plies of king-only moves with no capture.
 *
 * Move object:
 *  {
 *    from:     [row, col],
 *    to:       [row, col],              // final square
 *    path:     [[row, col], ...],       // every landing square, in order (to === last)
 *    captures: [[row, col], ...],       // squares of captured pieces, in order
 *    piece:    { color, king },         // the piece that moves (before promotion)
 *    promotes: boolean,                 // pawn becomes king at the end of this move
 *  }
 */

export const RED = 'red'; // Player 1
export const BLACK = 'black'; // Player 2
export const BOARD_SIZE = 8;

export const RULES = Object.freeze({
  /** Standard rules here: pawns only capture forward. Set true for "Russian/International" style. */
  pawnsCaptureBackward: true,
  /** Plies (half-moves) with only king moves and no captures before the game is drawn. 0 = never. */
  drawPlyLimit: 80,
});

export const GAME_STATUS = Object.freeze({
  PLAYING: 'playing',
  WON: 'won',
  DRAW: 'draw',
});

export const END_REASON = Object.freeze({
  NO_PIECES: 'no-pieces',
  NO_MOVES: 'no-moves',
  RESIGN: 'resign',
  MOVE_LIMIT: 'move-limit',
});

const DIRECTIONS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

export const opponent = (color) => (color === RED ? BLACK : RED);
export const forwardDir = (color) => (color === RED ? -1 : 1);
export const promotionRow = (color) => (color === RED ? 0 : BOARD_SIZE - 1);
export const inBounds = (r, c) =>
  r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
export const isPlayableSquare = (r, c) => (r + c) % 2 === 1;
export const squareKey = (r, c) => `${r},${c}`;
export const sameSquare = (a, b) =>
  !!a && !!b && a[0] === b[0] && a[1] === b[1];
export const makePiece = (color, king = false) => ({ color, king });
export const playerLabel = (color) => (color === RED ? 'Red' : 'Black');

/** Rows are copied; piece objects are treated as immutable and shared. */
export const cloneBoard = (board) => board.map((row) => row.slice());

/** "a1".."h8" style name for a square (a8 = top-left). */
export const toAlgebraic = ([r, c]) => `${'abcdefgh'[c]}${BOARD_SIZE - r}`;

/* ------------------------------------------------------------------ */
/* Setup                                                               */
/* ------------------------------------------------------------------ */

export function createEmptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
}

export function createInitialBoard() {
  const board = createEmptyBoard();
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!isPlayableSquare(r, c)) continue;
      if (r < 3) board[r][c] = makePiece(BLACK);
      else if (r > 4) board[r][c] = makePiece(RED);
    }
  }
  return board;
}

/**
 * Full game state. Keep a stack of these in React for Undo.
 * `captured[color]` = number of enemy pieces that color has captured.
 */
export function createInitialState({ firstPlayer = RED } = {}) {
  return {
    board: createInitialBoard(),
    turn: firstPlayer,
    captured: { [RED]: 0, [BLACK]: 0 },
    quietPlies: 0,
    moveNumber: 0,
    lastMove: null,
    status: GAME_STATUS.PLAYING,
    winner: null,
    reason: null,
  };
}

/* ------------------------------------------------------------------ */
/* Move generation                                                     */
/* ------------------------------------------------------------------ */

function buildMove(from, path, captures, piece) {
  const to = path[path.length - 1];
  return {
    from,
    to,
    path,
    captures,
    piece,
    promotes: !piece.king && to[0] === promotionRow(piece.color),
  };
}

const containsSquare = (list, r, c) =>
  list.some((s) => s[0] === r && s[1] === c);

/** All complete capture sequences for the piece at (r, c). */
function getPieceCaptures(board, r, c, rules = RULES) {
  const piece = board[r][c];
  if (!piece) return [];

  // The moving piece leaves its origin square, so kings may pass back through it.
  const work = cloneBoard(board);
  work[r][c] = null;

  const results = [];
  const fwd = forwardDir(piece.color);
  const promoRow = promotionRow(piece.color);
  const from = [r, c];

  const walk = (cr, cc, path, caps) => {
    let extended = false;

    for (const [dr, dc] of DIRECTIONS) {
      if (piece.king) {
        // Flying king: slide over empty squares until we hit something.
        let mr = cr + dr;
        let mc = cc + dc;
        while (inBounds(mr, mc) && !work[mr][mc]) {
          mr += dr;
          mc += dc;
        }
        if (!inBounds(mr, mc)) continue;
        const target = work[mr][mc];
        if (target.color === piece.color || containsSquare(caps, mr, mc))
          continue;

        // Land on ANY empty square beyond the captured piece.
        let lr = mr + dr;
        let lc = mc + dc;
        while (inBounds(lr, lc) && !work[lr][lc]) {
          extended = true;
          walk(lr, lc, [...path, [lr, lc]], [...caps, [mr, mc]]);
          lr += dr;
          lc += dc;
        }
      } else {
        if (dr !== fwd && !rules.pawnsCaptureBackward) continue;
        const mr = cr + dr;
        const mc = cc + dc;
        const lr = cr + 2 * dr;
        const lc = cc + 2 * dc;
        if (!inBounds(lr, lc)) continue;
        const target = work[mr][mc];
        if (!target || target.color === piece.color) continue;
        if (containsSquare(caps, mr, mc) || work[lr][lc]) continue;

        extended = true;
        const nextPath = [...path, [lr, lc]];
        const nextCaps = [...caps, [mr, mc]];
        if (lr === promoRow) {
          // Promotion ends the move.
          results.push(buildMove(from, nextPath, nextCaps, piece));
        } else {
          walk(lr, lc, nextPath, nextCaps);
        }
      }
    }

    if (!extended && caps.length > 0) {
      results.push(buildMove(from, path, caps, piece));
    }
  };

  walk(r, c, [], []);
  return results;
}

/** Non-capturing moves for the piece at (r, c). */
function getPieceQuietMoves(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const moves = [];
  const from = [r, c];

  if (piece.king) {
    for (const [dr, dc] of DIRECTIONS) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc) && !board[nr][nc]) {
        moves.push(buildMove(from, [[nr, nc]], [], piece));
        nr += dr;
        nc += dc;
      }
    }
  } else {
    const nr = r + forwardDir(piece.color);
    for (const dc of [-1, 1]) {
      const nc = c + dc;
      if (inBounds(nr, nc) && !board[nr][nc]) {
        moves.push(buildMove(from, [[nr, nc]], [], piece));
      }
    }
  }
  return moves;
}

/**
 * Every legal move for `player`. If any capture exists, ONLY captures are returned
 * (captures are mandatory).
 */
export function getLegalMoves(board, player, rules = RULES) {
  const captures = [];
  const quiet = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== player) continue;
      const caps = getPieceCaptures(board, r, c, rules);
      if (caps.length) captures.push(...caps);
      else if (!captures.length) quiet.push(...getPieceQuietMoves(board, r, c));
    }
  }
  return captures.length ? captures : quiet;
}

export const hasCapture = (moves) =>
  moves.length > 0 && moves[0].captures.length > 0;

/** Legal moves (from a precomputed list) that start at (r, c). */
export const getMovesFrom = (legalMoves, r, c) =>
  legalMoves.filter((m) => m.from[0] === r && m.from[1] === c);

/** Set of "r,c" keys for pieces that can move — use it to highlight selectable pieces. */
export function getMovablePieces(legalMoves) {
  return new Set(legalMoves.map((m) => squareKey(m.from[0], m.from[1])));
}

/** Final destinations for a selected piece — use these for the green dots. */
export function getDestinations(legalMoves, r, c) {
  const seen = new Map();
  for (const m of getMovesFrom(legalMoves, r, c)) {
    const k = squareKey(m.to[0], m.to[1]);
    if (!seen.has(k)) seen.set(k, m.to);
  }
  return [...seen.values()];
}

/**
 * Step-by-step selection for multi-jumps (tap one landing square at a time).
 * Given the squares tapped so far, returns the possible next squares and
 * the moves that are finished if the player stops at each of them.
 *
 * @returns {Array<{ square: [r,c], moves: Move[], completes: Move | null }>}
 */
export function getNextSteps(legalMoves, from, stepsTaken = []) {
  const candidates = getMovesFrom(legalMoves, from[0], from[1]).filter((m) =>
    stepsTaken.every((s, i) => sameSquare(m.path[i], s))
  );
  const steps = new Map();
  for (const m of candidates) {
    if (m.path.length <= stepsTaken.length) continue;
    const sq = m.path[stepsTaken.length];
    const k = squareKey(sq[0], sq[1]);
    if (!steps.has(k)) steps.set(k, { square: sq, moves: [], completes: null });
    const entry = steps.get(k);
    entry.moves.push(m);
    if (m.path.length === stepsTaken.length + 1) entry.completes = m;
  }
  return [...steps.values()];
}

/**
 * Find the legal move matching a partial description `{ from, to }` or `{ from, path }`.
 * Use it to validate moves (e.g. moves received from the online opponent).
 */
export function findMatchingMove(legalMoves, { from, to, path }) {
  return (
    legalMoves.find((m) => {
      if (!sameSquare(m.from, from)) return false;
      if (path) {
        return (
          m.path.length === path.length &&
          m.path.every((s, i) => sameSquare(s, path[i]))
        );
      }
      return sameSquare(m.to, to);
    }) || null
  );
}

/* ------------------------------------------------------------------ */
/* Applying moves                                                      */
/* ------------------------------------------------------------------ */

/** Returns a NEW board with the move played (no validation — fast, used by the AI). */
export function applyMoveToBoard(board, move) {
  const next = cloneBoard(board);
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  const piece = next[fr][fc];
  next[fr][fc] = null;
  for (const [cr, cc] of move.captures) next[cr][cc] = null;
  next[tr][tc] = move.promotes ? makePiece(piece.color, true) : piece;
  return next;
}

export function countPieces(board) {
  const counts = {
    [RED]: { pawns: 0, kings: 0, total: 0 },
    [BLACK]: { pawns: 0, kings: 0, total: 0 },
  };
  for (const row of board) {
    for (const p of row) {
      if (!p) continue;
      counts[p.color][p.king ? 'kings' : 'pawns']++;
      counts[p.color].total++;
    }
  }
  return counts;
}

/**
 * Who has won, given the board and whose turn it is? Returns
 * `{ winner, reason }` or `null` if the game goes on.
 */
export function checkWinner(board, playerToMove, rules = RULES) {
  const counts = countPieces(board);
  if (counts[playerToMove].total === 0) {
    return { winner: opponent(playerToMove), reason: END_REASON.NO_PIECES };
  }
  if (getLegalMoves(board, playerToMove, rules).length === 0) {
    return { winner: opponent(playerToMove), reason: END_REASON.NO_MOVES };
  }
  return null;
}

/**
 * Play a move on a full game state. Returns a NEW state (the old one is
 * untouched, so you can push it onto an undo stack).
 * Throws if the move is not legal.
 */
export function applyMove(state, move, rules = RULES) {
  if (state.status !== GAME_STATUS.PLAYING) {
    throw new Error('Game is already over');
  }
  const legal = findMatchingMove(
    getLegalMoves(state.board, state.turn, rules),
    move
  );
  if (!legal) throw new Error('Illegal move');

  const mover = state.turn;
  const next = opponent(mover);
  const board = applyMoveToBoard(state.board, legal);

  const isProgress = legal.captures.length > 0 || !legal.piece.king;
  const quietPlies = isProgress ? 0 : state.quietPlies + 1;

  let status = GAME_STATUS.PLAYING;
  let winner = null;
  let reason = null;

  const result = checkWinner(board, next, rules);
  if (result) {
    status = GAME_STATUS.WON;
    winner = result.winner;
    reason = result.reason;
  } else if (rules.drawPlyLimit > 0 && quietPlies >= rules.drawPlyLimit) {
    status = GAME_STATUS.DRAW;
    reason = END_REASON.MOVE_LIMIT;
  }

  return {
    ...state,
    board,
    turn: next,
    captured: {
      ...state.captured,
      [mover]: state.captured[mover] + legal.captures.length,
    },
    quietPlies,
    moveNumber: state.moveNumber + 1,
    lastMove: legal,
    status,
    winner,
    reason,
  };
}

/** The given player resigns; the opponent wins. */
export function resign(state, player) {
  return {
    ...state,
    status: GAME_STATUS.WON,
    winner: opponent(player),
    reason: END_REASON.RESIGN,
  };
}

/** Short text for a move, e.g. "c3-d4" or "c3xe5xg7". */
export function moveToNotation(move) {
  const sep = move.captures.length ? 'x' : '-';
  return [move.from, ...move.path].map(toAlgebraic).join(sep);
}

/* ------------------------------------------------------------------ */
/* Serialization (Firebase Realtime DB drops nulls and empty arrays,   */
/* so everything is stored as plain strings/numbers.)                  */
/* ------------------------------------------------------------------ */

const PIECE_CHARS = {
  r: [RED, false],
  R: [RED, true],
  b: [BLACK, false],
  B: [BLACK, true],
};

/** Board -> 64-character string ('.', 'r', 'R', 'b', 'B'). */
export function encodeBoard(board) {
  return board
    .map((row) =>
      row
        .map((p) => {
          if (!p) return '.';
          const ch = p.color === RED ? 'r' : 'b';
          return p.king ? ch.toUpperCase() : ch;
        })
        .join('')
    )
    .join('');
}

export function decodeBoard(str) {
  if (typeof str !== 'string' || str.length !== BOARD_SIZE * BOARD_SIZE) {
    throw new Error('Invalid board string');
  }
  const board = createEmptyBoard();
  for (let i = 0; i < str.length; i++) {
    const def = PIECE_CHARS[str[i]];
    if (def)
      board[Math.floor(i / BOARD_SIZE)][i % BOARD_SIZE] = makePiece(
        def[0],
        def[1]
      );
  }
  return board;
}

const encodeSquares = (list) => list.map(([r, c]) => `${r}${c}`).join(' ');
const decodeSquares = (str) =>
  str
    ? str
        .split(' ')
        .filter(Boolean)
        .map((s) => [Number(s[0]), Number(s[1])])
    : [];

/** Move -> compact string "52>43" or "52>34>16" (from > each landing square). */
export function encodeMove(move) {
  return [move.from, ...move.path].map(([r, c]) => `${r}${c}`).join('>');
}

/** String -> `{ from, path, to }`. Pass to findMatchingMove() to get the full, validated move. */
export function decodeMove(str) {
  const squares = String(str)
    .split('>')
    .map((s) => [Number(s[0]), Number(s[1])]);
  const [from, ...path] = squares;
  return { from, path, to: path[path.length - 1] };
}

/** Full state -> plain object safe for Firebase. */
export function serializeState(state) {
  return {
    board: encodeBoard(state.board),
    turn: state.turn,
    capturedRed: state.captured[RED],
    capturedBlack: state.captured[BLACK],
    quietPlies: state.quietPlies,
    moveNumber: state.moveNumber,
    lastMove: state.lastMove ? encodeMove(state.lastMove) : '',
    lastCaptures: state.lastMove ? encodeSquares(state.lastMove.captures) : '',
    status: state.status,
    winner: state.winner || '',
    reason: state.reason || '',
  };
}

/** Plain object (from Firebase) -> full state. Missing fields get safe defaults. */
export function deserializeState(data) {
  const board = decodeBoard(data.board);
  let lastMove = null;
  if (data.lastMove) {
    const { from, path, to } = decodeMove(data.lastMove);
    const piece = board[to[0]][to[1]] || makePiece(opponent(data.turn));
    lastMove = {
      from,
      to,
      path,
      captures: decodeSquares(data.lastCaptures),
      piece,
      promotes: false,
    };
  }
  return {
    board,
    turn: data.turn || RED,
    captured: {
      [RED]: data.capturedRed || 0,
      [BLACK]: data.capturedBlack || 0,
    },
    quietPlies: data.quietPlies || 0,
    moveNumber: data.moveNumber || 0,
    lastMove,
    status: data.status || GAME_STATUS.PLAYING,
    winner: data.winner || null,
    reason: data.reason || null,
  };
}
