import { useCallback, useEffect, useReducer } from 'react';
import {
  GAME_STATUS,
  END_REASON,
  applyMove,
  createInitialState,
  deserializeState,
  resign as resignState,
  serializeState,
} from './logic.js';

/**
 * Local game state with undo history (offline + AI modes).
 * The current game is saved to localStorage under `storageKey`, so a refresh resumes it.
 */

function load(storageKey) {
  if (!storageKey) return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const state = deserializeState(JSON.parse(raw));
    return state.status === GAME_STATUS.PLAYING ? state : null;
  } catch {
    return null;
  }
}

function reducer(current, action) {
  switch (action.type) {
    case 'move': {
      try {
        const next = applyMove(current.state, action.move);
        return { state: next, history: [...current.history, current.state].slice(-300) };
      } catch {
        return current; // illegal or game over — ignore
      }
    }
    case 'undo': {
      const steps = Math.min(action.steps, current.history.length);
      if (steps <= 0) return current;
      return {
        state: current.history[current.history.length - steps],
        history: current.history.slice(0, current.history.length - steps),
      };
    }
    case 'resign':
      if (current.state.status !== GAME_STATUS.PLAYING) return current;
      return { ...current, state: resignState(current.state, action.color) };
    case 'restart':
      return { state: createInitialState(), history: [] };
    default:
      return current;
  }
}

export function useGame(storageKey) {
  const [{ state, history }, dispatch] = useReducer(reducer, null, () => ({
    state: load(storageKey) || createInitialState(),
    history: [],
  }));

  useEffect(() => {
    if (!storageKey) return;
    try {
      if (state.status === GAME_STATUS.PLAYING) {
        localStorage.setItem(storageKey, JSON.stringify(serializeState(state)));
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {
      /* storage unavailable */
    }
  }, [state, storageKey]);

  const play = useCallback((move) => dispatch({ type: 'move', move }), []);
  const undo = useCallback((steps = 1) => dispatch({ type: 'undo', steps }), []);
  const restart = useCallback(() => dispatch({ type: 'restart' }), []);
  const resign = useCallback((color) => dispatch({ type: 'resign', color }), []);

  const canUndo = history.length > 0 && state.reason !== END_REASON.RESIGN;

  return { state, history, canUndo, play, undo, restart, resign };
}