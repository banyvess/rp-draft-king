import { useCallback, useEffect, useRef, useState } from 'react';
import Board from '../components/Board.jsx';
import GameChat, { ChatIcon } from '../components/GameChat.jsx';
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorText,
  GameLayout,
  GameOverModal,
  Screen,
  Spinner,
  describeResult,
} from '../components/UI.jsx';
import {
  BLACK,
  GAME_STATUS,
  RED,
  applyMove,
  encodeBoard,
  getLegalMoves,
  hasCapture,
  opponent,
} from '../game/logic.js';
import { sfx } from '../game/sfx.js';
import {
  ONLINE_POINTS,
  TIMEOUT_SECONDS,
  cancelRoom,
  claimTimeout,
  getMyColor,
  getOpponentName,
  getRoom,
  resignRoom,
  secondsSinceLastMove,
  submitMove,
  subscribeToRoom,
  verifyRoomUpdate,
} from '../online/supabase.js';

/** "Capture is mandatory!" when the side to move must capture (defined here so this page has no extra imports). */
function captureNotice(state, show = true) {
  if (!show || state.status !== GAME_STATUS.PLAYING) return '';
  return hasCapture(getLegalMoves(state.board, state.turn)) ? 'Capture is mandatory!' : '';
}

function WaitingRoom({ room, onCancel }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}${window.location.pathname}#/join/${room.code}`;

  async function share() {
    const text = `Play draughts with me on RP DRAFT KING! Room code: ${room.code}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'RP DRAFT KING', text, url: link });
        return;
      }
      await navigator.clipboard.writeText(`${text}\n${link}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* user cancelled the share sheet */
    }
  }

  return (
    <Card className="mt-6 text-center">
      <p className="text-white/60">Share this code with your friend</p>
      <div className="my-4 select-all font-mono text-5xl font-black tracking-[0.25em] text-amber-300">{room.code}</div>
      <Button variant="primary" icon={copied ? 'check' : 'share'} className="w-full" onClick={share}>
        {copied ? 'Copied!' : 'Share Invite'}
      </Button>
      <div className="my-6 flex items-center justify-center gap-3 text-white/70">
        <Spinner /> Waiting for an opponent…
      </div>
      <Button size="md" variant="ghost" onClick={onCancel}>
        Cancel game
      </Button>
    </Card>
  );
}

export default function OnlineGame({ nav, roomId, user, settings, refreshProfile }) {
  const [room, setRoom] = useState(null);
  const [game, setGame] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [hideResult, setHideResult] = useState(false);
  const [, setTick] = useState(0);
  const [chatOpen, setChatOpen] = useState(false); // mobile chat drawer
  const [chatUnread, setChatUnread] = useState(0);

  const roomRef = useRef(null);
  const gameRef = useRef(null);

  /** Accept a room row from the server (initial load, realtime, or our own submit). */
  const applyRoom = useCallback((r) => {
    if (!r) return;
    const current = roomRef.current;
    if (current && new Date(r.updated_at) < new Date(current.updated_at)) return; // stale

    if (current?.status === 'waiting' && r.status === 'playing') sfx.king(); // opponent joined

    const prev = gameRef.current;
    let next;
    if (
      prev &&
      prev.moveNumber === r.state.moveNumber &&
      prev.status === r.state.status &&
      encodeBoard(prev.board) === r.state.board
    ) {
      next = prev; // our own move echoed back — keep the local state
    } else {
      const result = verifyRoomUpdate(prev, r);
      next = result.state;
      if (result.suspicious) setWarning('Your opponent made a move that breaks the rules.');
    }

    roomRef.current = r;
    gameRef.current = next;
    setRoom(r);
    setGame(next);
  }, []);

  const resync = useCallback(async () => {
    const fresh = await getRoom(roomId).catch(() => null);
    if (fresh) {
      roomRef.current = null;
      gameRef.current = null;
      applyRoom(fresh);
    }
  }, [roomId, applyRoom]);

  useEffect(() => {
    let alive = true;
    roomRef.current = null;
    gameRef.current = null;
    getRoom(roomId)
      .then((r) => {
        if (!alive) return;
        if (!r) setLoadError('This game no longer exists.');
        else applyRoom(r);
      })
      .catch((err) => alive && setLoadError(err.message));
    const unsubscribe = subscribeToRoom(roomId, (r) => alive && applyRoom(r));
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [roomId, applyRoom]);

  // Re-render every second for the opponent's idle timer.
  const playing = room?.status === 'playing';
  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [playing]);

  // Refresh points once the game finishes, and close the mobile chat so the result shows.
  const finished = room?.status === 'finished';
  useEffect(() => {
    if (!finished) return;
    refreshProfile?.();
    setChatOpen(false);
  }, [finished, refreshProfile]);

  const myColor = getMyColor(room, user?.id);

  async function handleMove(move) {
    const currentRoom = roomRef.current;
    const prev = gameRef.current;
    let next;
    try {
      next = applyMove(prev, move);
    } catch {
      return;
    }
    // Show the move instantly, then confirm with the server.
    gameRef.current = next;
    setGame(next);
    setSending(true);
    setError('');
    try {
      applyRoom(await submitMove(currentRoom, next));
    } catch (err) {
      setError(err.message);
      await resync();
    } finally {
      setSending(false);
    }
  }

  async function run(fn) {
    setError('');
    try {
      applyRoom(await fn());
    } catch (err) {
      setError(err.message);
    }
  }

  /* ---------- Render ---------- */

  if (loadError) {
    return (
      <Screen title="Online Game" onBack={() => nav('online')}>
        <ErrorText>{loadError}</ErrorText>
        <Button className="mt-4" onClick={() => nav('online')}>
          Back to Lobby
        </Button>
      </Screen>
    );
  }

  if (!room || !game) {
    return (
      <Screen title="Online Game" onBack={() => nav('online')}>
        <div className="flex flex-1 items-center justify-center">
          <Spinner className="h-10 w-10" />
        </div>
      </Screen>
    );
  }

  if (room.status === 'waiting') {
    return (
      <Screen title="Waiting Room" onBack={() => nav('online')}>
        {myColor ? (
          <WaitingRoom
            room={room}
            onCancel={async () => {
              await cancelRoom(room.id).catch(() => {});
              nav('online');
            }}
          />
        ) : (
          <Card className="mt-6 text-center">
            <p className="mb-4 text-white/70">This game hasn&apos;t started yet.</p>
            <Button variant="primary" onClick={() => nav('join', room.code)}>
              Join Game
            </Button>
          </Card>
        )}
      </Screen>
    );
  }

  const isPlayer = Boolean(myColor);
  const me = myColor || RED;
  const them = opponent(me);
  const over = game.status !== GAME_STATUS.PLAYING || room.status === 'finished';
  const myTurn = !over && game.turn === me;
  const idle = secondsSinceLastMove(room);
  const canClaim = isPlayer && !over && !myTurn && !sending && idle >= TIMEOUT_SECONDS;

  const nameOf = (color) => {
    if (!isPlayer) return (color === RED ? room.red_name : room.black_name) || 'Player';
    return color === me ? 'You' : getOpponentName(room, me);
  };

  const outcome = !game.winner ? 'draw' : game.winner === me ? 'win' : 'lose';
  const title = !isPlayer
    ? `${nameOf(game.winner)} Wins`
    : outcome === 'win'
      ? 'You Win!'
      : outcome === 'lose'
        ? 'You Lost'
        : "It's a Draw!";
  const earnedPoints = room.move_number >= 6;

  const theirStatus = !over && game.turn === them ? `Thinking… ${Math.floor(idle)}s` : '';

  return (
    <Screen
      title={`Online · ${room.code}`}
      onBack={() => nav('online')}
      right={sending && <Spinner className="h-6 w-6" />}
      wide={isPlayer}
    >
      {warning && <ErrorText>{warning}</ErrorText>}

      {/* Board on the left, chat on the right (desktop). On mobile the chat is a button + bottom drawer. */}
      <div className="flex flex-1 items-start gap-6">
        <div className="flex min-w-0 flex-1 flex-col self-stretch">
          <GameLayout
            top={{
              color: them,
              name: nameOf(them),
              captured: game.captured[them],
              active: !over && game.turn === them,
              status: theirStatus,
            }}
            bottom={{
              color: me,
              name: nameOf(me),
              captured: game.captured[me],
              active: !over && game.turn === me,
              status: myTurn ? 'Your turn' : '',
            }}
            board={
              <Board
                state={game}
                onMove={handleMove}
                playerColor={me}
                interactive={isPlayer && !sending && room.status === 'playing'}
                flipped={me === BLACK}
                theme={settings.theme}
                showHints={settings.showHints}
              />
            }
            notice={error || (myTurn ? captureNotice(game, settings.showHints) : '')}
            controls={
              isPlayer && (
                <div className="grid grid-cols-[1fr_auto_1fr] gap-2 lg:grid-cols-2">
                  <Button
                    size="md"
                    variant="green"
                    icon="clock"
                    disabled={!canClaim}
                    onClick={() => run(() => claimTimeout(room.id))}
                  >
                    {canClaim ? (
                      'Claim Win'
                    ) : (
                      <span className="whitespace-nowrap">
                        <span className="hidden sm:inline">Timeout </span>
                        {Math.max(0, Math.ceil(TIMEOUT_SECONDS - idle))}s
                      </span>
                    )}
                  </Button>
                  {/* Mobile only: opens the chat drawer (on desktop the chat is always beside the board) */}
                  <Button
                    size="md"
                    variant="blue"
                    className="relative !px-4 lg:hidden"
                    onClick={() => setChatOpen(true)}
                    aria-label={chatUnread ? `Open chat, ${chatUnread} new` : 'Open chat'}
                  >
                    <ChatIcon className="h-5 w-5" />
                    <span className="hidden min-[400px]:inline">Chat</span>
                    {chatUnread > 0 && (
                      <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[11px] font-black text-white ring-2 ring-[#040816]">
                        {chatUnread > 9 ? '9+' : chatUnread}
                      </span>
                    )}
                  </Button>
                  <Button size="md" variant="danger" icon="flag" disabled={over} onClick={() => setConfirmResign(true)}>
                    Resign
                  </Button>
                </div>
              )
            }
          />
        </div>

        {isPlayer && (
          <GameChat
            roomId={room.id}
            user={user}
            myColor={me}
            opponentName={getOpponentName(room, me)}
            open={chatOpen}
            onOpenChange={setChatOpen}
            onUnreadChange={setChatUnread}
          />
        )}
      </div>

      <ConfirmDialog
        open={confirmResign}
        danger
        title="Resign this game?"
        message={`${getOpponentName(room, me)} will win.`}
        confirmLabel="Resign"
        onCancel={() => setConfirmResign(false)}
        onConfirm={() => {
          setConfirmResign(false);
          run(() => resignRoom(room.id));
        }}
      />

      <GameOverModal
        open={over && !hideResult}
        outcome={isPlayer ? outcome : 'draw'}
        title={title}
        subtitle={describeResult(game, nameOf)}
        onPlayAgain={() => nav('online')}
        playAgainLabel="Back to Lobby"
        onHome={() => nav('home')}
        onClose={() => setHideResult(true)}
      >
        {isPlayer &&
          (earnedPoints ? (
            <p className={`text-xl font-black ${outcome === 'lose' ? 'text-rose-300' : 'text-amber-300'}`}>
              {outcome === 'win'
                ? `+${ONLINE_POINTS.win} points!`
                : outcome === 'lose'
                  ? `${ONLINE_POINTS.loss} points`
                  : `+${ONLINE_POINTS.draw} points`}
            </p>
          ) : (
            <p className="text-sm text-white/60">No points — the game ended in under 6 moves.</p>
          ))}
      </GameOverModal>
    </Screen>
  );
}
