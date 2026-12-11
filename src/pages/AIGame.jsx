import { useEffect, useRef, useState } from 'react';
import Board from '../components/Board.jsx';
import {
  ConfirmDialog,
  GameControls,
  GameLayout,
  GameOverModal,
  Screen,
  Spinner,
  captureNotice,
  describeResult,
} from '../components/UI.jsx';
import { DIFFICULTY, DIFFICULTY_CONFIG, getAIMoveAsync } from '../game/ai.js';
import { BLACK, GAME_STATUS, RED, encodeBoard } from '../game/logic.js';
import { useGame } from '../game/useGame.js';
import { AI_POINTS, awardAIWin } from '../online/supabase.js';

const HUMAN = RED; // Red moves first
const ROBOT = BLACK;

export default function AIGame({ nav, difficulty: requested, settings, user, profile, refreshProfile }) {
  const difficulty = Object.values(DIFFICULTY).includes(requested) ? requested : DIFFICULTY.MEDIUM;
  const config = DIFFICULTY_CONFIG[difficulty];

  const { state, history, canUndo, play, undo, restart, resign } = useGame(`rpdk:game:ai:${difficulty}`);
  const [thinking, setThinking] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [hideResult, setHideResult] = useState(false);
  const [pointsEarned, setPointsEarned] = useState(null);

  const over = state.status !== GAME_STATUS.PLAYING;

  // Robot's turn: think, then move. A state change (undo/restart) cancels it.
  useEffect(() => {
    if (over || state.turn !== ROBOT) return undefined;
    let cancelled = false;
    setThinking(true);
    getAIMoveAsync(state, difficulty)
      .then((move) => {
        if (!cancelled && move) play(move);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setThinking(false);
      });
    return () => {
      cancelled = true;
      setThinking(false);
    };
  }, [state, over, difficulty, play]);

  // Award points once per win.
  const awardedFor = useRef(null);
  useEffect(() => {
    if (!over) {
      setHideResult(false);
      setPointsEarned(null);
      return;
    }
    if (state.winner !== HUMAN) return;
    const key = `${state.moveNumber}:${encodeBoard(state.board)}`;
    if (awardedFor.current === key) return;
    awardedFor.current = key;
    if (!user) return;
    awardAIWin(difficulty).then((points) => {
      setPointsEarned(points);
      if (points) refreshProfile?.();
    });
  }, [over, state, user, difficulty, refreshProfile]);

  // Undo your last move AND the robot's reply.
  const handleUndo = () => {
    const steps = state.turn === HUMAN ? 2 : 1;
    undo(Math.min(steps, history.length));
  };

  const yourName = profile?.username || 'You';
  const robotName = `Robot · ${config.label}`;
  const nameOf = (color) => (color === HUMAN ? yourName : robotName);

  const outcome = state.status === GAME_STATUS.DRAW ? 'draw' : state.winner === HUMAN ? 'win' : 'lose';
  const title = outcome === 'win' ? 'You Win!' : outcome === 'lose' ? 'Robot Wins' : "It's a Draw!";

  return (
    <Screen
      title={`Vs AI · ${config.label}`}
      onBack={() => nav('home')}
      right={thinking && <Spinner className="h-6 w-6" />}
    >
      <GameLayout
        top={{
          color: ROBOT,
          name: robotName,
          captured: state.captured[ROBOT],
          active: !over && state.turn === ROBOT,
          status: thinking ? 'Thinking…' : '',
        }}
        bottom={{
          color: HUMAN,
          name: yourName,
          captured: state.captured[HUMAN],
          active: !over && state.turn === HUMAN,
          status: !over && state.turn === HUMAN ? 'Your turn' : '',
        }}
        board={
          <Board
            state={state}
            onMove={play}
            playerColor={HUMAN}
            interactive={!thinking}
            theme={settings.theme}
            showHints={settings.showHints}
          />
        }
        notice={state.turn === HUMAN ? captureNotice(state, settings.showHints) : ''}
        controls={
          <GameControls
            onUndo={handleUndo}
            canUndo={canUndo}
            onRestart={() => setConfirm('restart')}
            onResign={() => setConfirm('resign')}
            canResign={!over}
          />
        }
      />

      <ConfirmDialog
        open={confirm === 'restart'}
        title="Start a new game?"
        confirmLabel="Restart"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          restart();
          setConfirm(null);
        }}
      />
      <ConfirmDialog
        open={confirm === 'resign'}
        danger
        title="Resign this game?"
        message="The robot will win."
        confirmLabel="Resign"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          resign(HUMAN);
          setConfirm(null);
        }}
      />

      <GameOverModal
        open={over && !hideResult}
        outcome={outcome}
        title={title}
        subtitle={describeResult(state, nameOf)}
        onPlayAgain={restart}
        onHome={() => nav('home')}
        onClose={() => setHideResult(true)}
      >
        {outcome === 'win' &&
          (!user ? (
            <p className="text-sm text-white/60">Sign in to earn +{AI_POINTS[difficulty]} points for wins like this.</p>
          ) : pointsEarned === null ? (
            <p className="text-sm text-white/60">Saving points…</p>
          ) : pointsEarned > 0 ? (
            <p className="text-xl font-black text-amber-300">+{pointsEarned} points!</p>
          ) : (
            <p className="text-sm text-white/60">No points this time (one AI reward every 2 minutes).</p>
          ))}
      </GameOverModal>
    </Screen>
  );
}