import { memo, useEffect, useRef } from 'react';
import { getTheme, useTheme } from '../game/themes.js';

/*
 * Hyper-realistic 3D pieces, drawn only with CSS.
 *
 * Layers, bottom to top:
 *   1. Shadows on the board: a sharp contact shadow + a soft ambient one. They stay on the
 *      board while the piece lifts, so the piece looks like it is floating above them.
 *   2. Edge: the side of the piece, shifted down to give it thickness.
 *   3. Face: the theme's gradient (lit from the top-left), with a soft inner shadow on the
 *      bottom edge and a bevel highlight on the top edge.
 *   4. Material details: raised inner ring, brushed metal, wood rings, casino chip marks.
 *   5. Reflections: a white specular highlight at the top-left, a sharp glint, and a faint
 *      bounce light at the bottom-right (strength depends on the material).
 *   6. Crown, king ring and selection ring.
 *
 * Colors come from the active theme (React context), or from the `theme` prop.
 */

const MATERIALS = {
  metal: { spec: 0.95, specBlur: 1.2, glint: 0.95, bounce: 0.28, faceShade: 0.45, bevel: 0.7, brushed: true },
  glass: { spec: 0.9, specBlur: 1.5, glint: 1, bounce: 0.4, faceShade: 0.4, bevel: 0.55 },
  neon: { spec: 0.85, specBlur: 1.5, glint: 1, bounce: 0.35, faceShade: 0.35, bevel: 0.5 },
  resin: { spec: 0.75, specBlur: 2, glint: 0.8, bounce: 0.22, faceShade: 0.38, bevel: 0.5 },
  wood: { spec: 0.35, specBlur: 4, glint: 0, bounce: 0.1, faceShade: 0.4, bevel: 0.35, rings: true },
  matte: { spec: 0.28, specBlur: 5, glint: 0, bounce: 0.08, faceShade: 0.3, bevel: 0.4 },
  pixel: { spec: 0, specBlur: 0, glint: 0, bounce: 0, faceShade: 0, bevel: 0 },
};

// 8-bit "circle" made of steps, for the Retro Arcade theme.
const PIXEL_CLIP =
  'polygon(25% 0,75% 0,75% 8%,88% 8%,88% 12%,92% 12%,92% 25%,100% 25%,100% 75%,92% 75%,92% 88%,88% 88%,88% 92%,75% 92%,75% 100%,25% 100%,25% 92%,12% 92%,12% 88%,8% 88%,8% 75%,0 75%,0 25%,8% 25%,8% 12%,12% 12%,12% 8%,25% 8%)';

const EASE = 'cubic-bezier(.2,.8,.2,1)';

function Crown({ color, pixel }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="absolute inset-[22%]"
      style={{ filter: pixel ? 'none' : 'drop-shadow(0 1px 1px rgba(0,0,0,0.55))' }}
      shapeRendering={pixel ? 'crispEdges' : 'auto'}
      aria-hidden="true"
    >
      {pixel ? (
        <path d="M3 19h18v-3H3zM3 15h18V7h-3v4h-3V5h-6v6H6V7H3z" fill={color} />
      ) : (
        <>
          <path
            d="M3 18h18l-1.6-10-4.6 4.2L12 5 9.2 12.2 4.6 8 3 18z"
            fill={color}
            stroke="rgba(0,0,0,0.35)"
            strokeWidth="0.8"
            strokeLinejoin="round"
          />
          <rect x="3" y="18.5" width="18" height="2.5" rx="1" fill={color} stroke="rgba(0,0,0,0.35)" strokeWidth="0.6" />
          <circle cx="12" cy="4.6" r="1.3" fill={color} />
        </>
      )}
    </svg>
  );
}

/**
 * A single draughts piece. It fills its parent, so size it with the wrapper.
 *
 * @param {'red'|'black'} color  engine side (its look comes from the theme)
 * @param {boolean} king      crown + glowing ring (pops when a pawn is promoted)
 * @param {boolean} selected  lifted high + glowing selection ring
 * @param {boolean} lifted    lifted a little (mouse hover over a piece that can move)
 * @param {boolean} highlight pulsing ring (e.g. "this piece must capture")
 * @param {boolean} dimmed    faded (piece about to be captured during a multi-jump)
 * @param {object|string} theme  optional theme (object or id); defaults to the active theme
 */
function Piece({
  color,
  king = false,
  selected = false,
  lifted = false,
  highlight = false,
  dimmed = false,
  theme: themeProp,
  className = '',
}) {
  const contextTheme = useTheme();
  const theme = themeProp ? getTheme(themeProp) : contextTheme;
  const p = theme.pieces[color] || theme.pieces.red;
  const pixel = theme.shape === 'pixel';
  const m = MATERIALS[pixel ? 'pixel' : p.material] || MATERIALS.resin;

  const coinRef = useRef(null);
  const wasKing = useRef(king);

  // "Pop" animation when a pawn becomes a king.
  useEffect(() => {
    if (king && !wasKing.current && coinRef.current?.animate) {
      coinRef.current.animate(
        [
          { transform: 'translateY(0) scale(1)' },
          { transform: 'translateY(-18%) scale(1.25)' },
          { transform: 'translateY(0) scale(1)' },
        ],
        { duration: 550, easing: 'cubic-bezier(.3,1.6,.5,1)' }
      );
    }
    wasKing.current = king;
  }, [king]);

  const up = selected || lifted;
  const rise = selected ? 16 : lifted ? 10 : 0; // % of the piece's height
  const shape = pixel ? { clipPath: PIXEL_CLIP } : { borderRadius: '9999px' };

  /* ---------- shadows on the board ---------- */
  const contactShadow = pixel
    ? {
        ...shape,
        inset: 0,
        background: 'rgba(0,0,0,0.6)',
        transform: `translate(${up ? 14 : 8}%, ${up ? 16 : 11}%)`,
        opacity: up ? 0.7 : 1,
      }
    : {
        left: '9%',
        right: '9%',
        bottom: '-7%',
        height: '34%',
        borderRadius: '9999px',
        background: 'rgba(0,0,0,0.85)',
        filter: `blur(${up ? 3.5 : 1.2}px)`,
        transform: `scale(${up ? 0.82 : 1})`,
        opacity: up ? 0.45 : 0.95,
      };
  const ambientShadow = {
    left: '-4%',
    right: '-4%',
    bottom: '-14%',
    height: '50%',
    borderRadius: '9999px',
    background: 'rgba(0,0,0,0.45)',
    filter: `blur(${up ? 9 : 6}px)`,
    opacity: up ? 0.6 : 0.8,
  };

  /* ---------- face lighting ---------- */
  const faceShadow = pixel
    ? 'none'
    : [
        `inset 0 2px 2px rgba(255,255,255,${m.bevel})`, // bevel highlight on the top edge
        `inset 0 -5px 8px rgba(0,0,0,${m.faceShade})`, // soft inner shadow on the bottom edge
        `inset 0 0 0 1px rgba(0,0,0,0.18)`,
        p.glow ? `0 0 14px 2px ${p.glow}` : null,
      ]
        .filter(Boolean)
        .join(', ');

  return (
    <div className={`relative h-full w-full ${className}`} style={{ opacity: dimmed ? 0.35 : 1, transition: 'opacity 200ms' }}>
      {/* 1. Shadows (stay on the board) */}
      {!pixel && <div className="absolute" style={{ ...ambientShadow, transition: `all 220ms ${EASE}` }} />}
      <div className="absolute" style={{ ...contactShadow, transition: `all 220ms ${EASE}` }} />

      {/* The piece itself (lifts) */}
      <div
        ref={coinRef}
        className="absolute inset-0"
        style={{
          transform: `translateY(-${rise}%) scale(${selected ? 1.06 : 1})`,
          transition: `transform 220ms ${EASE}`,
        }}
      >
        {/* 2. Edge (thickness) */}
        <div
          className="absolute inset-0"
          style={{
            ...shape,
            background:
              p.pattern === 'chip'
                ? `repeating-conic-gradient(from 0deg, rgba(255,255,255,0.75) 0 8deg, transparent 8deg 30deg), ${p.edge}`
                : p.edge,
            transform: `translateY(${pixel ? 10 : 8}%)`,
            boxShadow: pixel ? 'none' : 'inset 0 -3px 4px rgba(0,0,0,0.55), inset 0 1px 1px rgba(255,255,255,0.18)',
          }}
        />

        {/* 3. Face */}
        <div className="absolute inset-0 overflow-hidden" style={{ ...shape, background: p.face, boxShadow: faceShadow }}>
          {/* Wood rings */}
          {m.rings && (
            <div
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  'repeating-radial-gradient(circle at 42% 46%, rgba(70,40,10,0.13) 0 1.5px, transparent 1.5px 5px)',
              }}
            />
          )}

          {/* Brushed metal */}
          {m.brushed && (
            <div
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  'conic-gradient(from 20deg, rgba(255,255,255,0) 0deg, rgba(255,255,255,0.22) 40deg, rgba(255,255,255,0) 90deg, rgba(255,255,255,0.16) 200deg, rgba(255,255,255,0) 250deg, rgba(255,255,255,0.2) 330deg, rgba(255,255,255,0) 360deg)',
                mixBlendMode: 'overlay',
              }}
            />
          )}

          {/* Casino chip marks */}
          {p.pattern === 'chip' && (
            <div
              className="absolute inset-[3%] rounded-full"
              style={{
                background: 'repeating-conic-gradient(from 0deg, rgba(255,255,255,0.85) 0 10deg, transparent 10deg 30deg)',
                WebkitMask: 'radial-gradient(circle, transparent 68%, #000 69%, #000 82%, transparent 83%)',
                mask: 'radial-gradient(circle, transparent 68%, #000 69%, #000 82%, transparent 83%)',
              }}
            />
          )}

          {/* 4. Raised inner ring / pixel inner square */}
          {pixel ? (
            <>
              <div className="absolute left-[22%] top-[18%] h-[14%] w-[14%]" style={{ background: p.rim }} />
              <div className="absolute left-[36%] top-[18%] h-[7%] w-[10%]" style={{ background: p.rim, opacity: 0.7 }} />
              <div className="absolute left-[22%] top-[32%] h-[10%] w-[7%]" style={{ background: p.rim, opacity: 0.7 }} />
            </>
          ) : (
            <div
              className="absolute inset-[16%] rounded-full"
              style={{
                border: `1.5px solid ${p.rim}`,
                boxShadow: 'inset 0 2px 3px rgba(0,0,0,0.3), 0 1px 0 rgba(255,255,255,0.35), 0 -1px 0 rgba(0,0,0,0.15)',
              }}
            />
          )}

          {/* 5. Reflections */}
          {m.spec > 0 && (
            <div
              className="absolute left-[11%] top-[7%] h-[32%] w-[48%] rounded-full"
              style={{
                background: `radial-gradient(ellipse at 50% 45%, rgba(255,255,255,${m.spec}) 0%, rgba(255,255,255,${m.spec * 0.35}) 45%, transparent 72%)`,
                filter: `blur(${m.specBlur}px)`,
                transform: 'rotate(-28deg)',
              }}
            />
          )}
          {m.glint > 0 && (
            <div
              className="absolute left-[21%] top-[15%] h-[9%] w-[9%] rounded-full"
              style={{ background: `rgba(255,255,255,${m.glint})`, filter: 'blur(0.6px)' }}
            />
          )}
          {m.bounce > 0 && (
            <div
              className="absolute inset-0 rounded-full"
              style={{ background: `radial-gradient(circle at 72% 86%, rgba(255,255,255,${m.bounce}), transparent 38%)` }}
            />
          )}

          {king && <Crown color={p.ink} pixel={pixel} />}
        </div>

        {/* 6. King: glowing ring */}
        {king &&
          (pixel ? (
            <div className="absolute -inset-[6%]" style={{ border: `3px solid ${theme.accent}` }} />
          ) : (
            <div
              className="absolute -inset-[3px] rounded-full"
              style={{ boxShadow: `0 0 0 2px ${theme.accent}, 0 0 12px 3px ${theme.accentGlow}` }}
            />
          ))}

        {/* Selected: bright glow */}
        {selected &&
          (pixel ? (
            <div className="absolute -inset-[10%]" style={{ border: `4px dashed ${theme.accent}` }} />
          ) : (
            <div
              className="absolute -inset-[5px] rounded-full"
              style={{ boxShadow: `0 0 0 3px ${theme.accent}, 0 0 18px 5px ${theme.accentGlow}` }}
            />
          ))}
      </div>

      {/* Must-capture highlight */}
      {highlight && (
        <div
          className={`absolute -inset-1 animate-pulse ${pixel ? '' : 'rounded-full'}`}
          style={{ border: `3px solid ${theme.hint}`, boxShadow: `0 0 12px ${theme.hintGlow}` }}
        />
      )}
    </div>
  );
}

export default memo(Piece);
