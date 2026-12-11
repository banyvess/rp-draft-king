import { memo, useEffect, useRef } from 'react';

/*
 * Premium 3D pieces.
 * The engine still uses 'red' and 'black'. On screen, red is a GOLD coin and black is a SILVER coin.
 * Class strings are written out in full so Tailwind can find them.
 */
const STYLES = {
  red: {
    face: 'bg-gradient-to-br from-yellow-300 via-yellow-500 to-yellow-700',
    edge: 'bg-gradient-to-b from-yellow-700 to-yellow-900',
    ring: 'border-yellow-200/50',
    crown: { fill: '#fff7d6', stroke: '#92400e' },
  },
  black: {
    face: 'bg-gradient-to-br from-gray-100 via-gray-400 to-gray-600',
    edge: 'bg-gradient-to-b from-gray-600 to-gray-800',
    ring: 'border-white/50',
    crown: { fill: '#fde047', stroke: '#854d0e' },
  },
};

function Crown({ fill, stroke }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="absolute inset-[22%] drop-shadow-[0_1px_1px_rgba(0,0,0,0.6)]"
      aria-hidden="true"
    >
      <path
        d="M3 18h18l-1.6-10-4.6 4.2L12 5 9.2 12.2 4.6 8 3 18z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <rect
        x="3"
        y="18.5"
        width="18"
        height="2.5"
        rx="1"
        fill={fill}
        stroke={stroke}
        strokeWidth="0.9"
      />
      <circle
        cx="12"
        cy="4.6"
        r="1.3"
        fill={fill}
        stroke={stroke}
        strokeWidth="0.8"
      />
    </svg>
  );
}

/**
 * A single draughts piece. It fills its parent, so size it with the wrapper.
 *
 * @param {'red'|'black'} color  red = gold coin, black = silver coin
 * @param {boolean} king      crown + glowing ring (pops when a pawn is promoted)
 * @param {boolean} selected  lifted + bright glow ring
 * @param {boolean} lifted    lifted slightly (mouse hover over a piece that can move)
 * @param {boolean} highlight pulsing green ring (e.g. "this piece must capture")
 * @param {boolean} dimmed    faded (piece about to be captured during a multi-jump)
 */
function Piece({
  color,
  king = false,
  selected = false,
  lifted = false,
  highlight = false,
  dimmed = false,
  className = '',
}) {
  const coinRef = useRef(null);
  const wasKing = useRef(king);

  // "Pop" animation when a pawn becomes a king.
  useEffect(() => {
    if (king && !wasKing.current && coinRef.current?.animate) {
      coinRef.current.animate(
        [
          { transform: 'translateY(0) scale(1)' },
          { transform: 'translateY(-12%) scale(1.25)' },
          { transform: 'translateY(0) scale(1)' },
        ],
        { duration: 550, easing: 'cubic-bezier(.3,1.6,.5,1)' }
      );
    }
    wasKing.current = king;
  }, [king]);

  const s = STYLES[color] || STYLES.red;
  const up = selected || lifted;

  return (
    <div
      className={`relative h-full w-full transition-opacity duration-200 ${
        dimmed ? 'opacity-35' : 'opacity-100'
      } ${className}`}
    >
      {/* Shadow on the board. It stays put and gets softer as the coin lifts. */}
      <div
        className={`absolute inset-x-[6%] bottom-[-8%] h-[40%] rounded-full bg-black/60 blur-[3px] transition-all duration-200 ${
          up ? 'scale-90 opacity-50' : 'opacity-90'
        }`}
      />

      {/* The coin (lifts on hover or select) */}
      <div
        ref={coinRef}
        className={`absolute inset-0 transition-transform duration-200 ease-out ${
          selected
            ? '-translate-y-1 scale-105'
            : lifted
            ? '-translate-y-1'
            : 'translate-y-0'
        }`}
      >
        {/* Side of the coin, for thickness */}
        <div
          className={`absolute inset-0 translate-y-[8%] rounded-full ${s.edge} shadow-[0_3px_6px_rgba(0,0,0,0.7)]`}
        />

        {/* Top face */}
        <div
          className={`absolute inset-0 overflow-hidden rounded-full ${s.face} shadow-[inset_0_2px_3px_rgba(255,255,255,0.7),inset_0_-3px_6px_rgba(0,0,0,0.4)]`}
        >
          {/* Raised inner ring */}
          <div
            className={`absolute inset-[17%] rounded-full border-2 ${s.ring} shadow-[inset_0_2px_4px_rgba(0,0,0,0.35),0_1px_1px_rgba(255,255,255,0.35)]`}
          />
          {/* Shine */}
          <div className="absolute left-[14%] top-[8%] h-[30%] w-[50%] -rotate-[25deg] rounded-full bg-white/45 blur-[2px]" />
          {king && <Crown {...s.crown} />}
        </div>

        {/* King: glowing gold ring */}
        {king && (
          <div className="absolute -inset-[3px] rounded-full ring-2 ring-amber-300/90 shadow-[0_0_10px_3px_rgba(252,211,77,0.55)]" />
        )}

        {/* Selected: bright glow */}
        {selected && (
          <div className="absolute -inset-[5px] rounded-full ring-[3px] ring-sky-300 shadow-[0_0_16px_4px_rgba(125,211,252,0.7)]" />
        )}
      </div>

      {highlight && (
        <div className="absolute -inset-1 animate-pulse rounded-full border-[3px] border-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)]" />
      )}
    </div>
  );
}

export default memo(Piece);
