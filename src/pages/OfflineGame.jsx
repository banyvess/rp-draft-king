import { useEffect, useState } from 'react';
import Board from '../components/Board.jsx';
import {
  ConfirmDialog,
  GameControls,
  GameLayout,
  GameOverModal,
  Screen,
  captureNotice,
  describeResult,
} from '../components/UI.jsx';
import { BLACK, GAME_STATUS, RED, playerLabel } from '../game/logic.js';
import { useGame } from '../game/useGame.js';

/** Two players on the same phone. */
export default function OfflineGame({ nav, settings }) {
  const { state, canUndo, play, undo, restart, resign } = useGame('rpdk:game:offline');
  const [confirm, setConfirm] = useState(null); // 'restart' | 'resign' | null
  const [hideResult, setHideResult] = useState(false);

  const over = state.status !== GAME_STATUS.PLAYING;
  useEffect(() => {
    if (!over) setHideResult(false);
  }, [over]);

  const name = (color) => `${playerLabel(color)} Player`;
  const bar = (color) => ({
    color,
    name: name(color),
    captured: state.captured[color],
    active: !over && state.turn === color,
    status: !over && state.turn === color ? 'Your turn' : '',
  });

  const title =
    state.status === GAME_STATUS.DRAW ? "It's a Draw!" : `${playerLabel(state.winner || RED)} Wins!`;

  return (
    <Screen title="2 Players" onBack={() => nav('home')}>
      <GameLayout
        top={bar(BLACK)}
        bottom={bar(RED)}
        board={<Board state={state} onMove={play} theme={settings.theme} showHints={settings.showHints} />}
        notice={captureNotice(state, settings.showHints)}
        controls={
          <GameControls
            onUndo={() => undo(1)}
            canUndo={canUndo}
            onRestart={() => setConfirm('restart')}
            onResign={() => setConfirm('resign')}
            canResign={!over}
          />
        }
      />

      <ConfirmDialog
        open={confirm === 'restart'}
        title="Restart the game?"
        message="The current game will be lost."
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
        title={`${playerLabel(state.turn)} resigns?`}
        message={`${playerLabel(state.turn)} gives up and ${name(state.turn === RED ? BLACK : RED)} wins.`}
        confirmLabel="Resign"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          resign(state.turn);
          setConfirm(null);
        }}
      />

      <GameOverModal
        open={over && !hideResult}
        outcome={state.status === GAME_STATUS.DRAW ? 'draw' : 'win'}
        title={title}
        subtitle={describeResult(state, name)}
        onPlayAgain={restart}
        onHome={() => nav('home')}
        onClose={() => setHideResult(true)}
      />
    </Screen>
  );
}