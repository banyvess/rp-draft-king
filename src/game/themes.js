import { createContext, useContext } from 'react';

/*
 * RP DRAFT KING — Theme engine.
 *
 * Every theme describes the whole look of the game: the board (frame, squares, textures,
 * highlights) and both sets of pieces (material, colors, glow).
 *
 * All colors are plain CSS values (colors, gradients, shadows), so Board.jsx and Piece.jsx
 * apply them with inline styles and any theme can be added without touching Tailwind.
 *
 * The engine still calls the two sides 'red' (moves first) and 'black'.
 * `pieces.red` / `pieces.black` say how each side looks in this theme, and `name` is what
 * the player is called on screen (e.g. "Gold", "Pink", "Fire").
 *
 * Board fields
 *   frame        background of the board frame
 *   frameBorder  CSS border of the frame
 *   frameShadow  CSS box-shadow of the frame (glows, hard pixel shadows…)
 *   radius       corner radius in px (0 = sharp corners)
 *   light / dark background of the light / dark (playable) squares
 *   overlay      optional texture painted over the whole play area (stars, scanlines…)
 *   sheen        soft light reflection over the play area
 *   lastMove     tint on the squares of the last move
 *   step         tint on squares already landed on during a multi-jump
 *   hint         color of the legal-move dots; hintGlow is their glow
 *   accent       selection ring color; accentGlow is its glow
 *   shape        'round' pieces, or 'pixel' (8-bit stepped circle)
 *
 * Piece fields
 *   name      display name of this side
 *   material  'metal' | 'glass' | 'resin' | 'matte' | 'neon' | 'wood' | 'pixel'
 *   face      background of the top face (lit from the top-left)
 *   edge      background of the side of the piece (its thickness)
 *   rim       color of the raised inner ring
 *   ink       color of the king's crown
 *   glow      optional outer glow color (neon, fire, ice…)
 *   pattern   optional 'chip' (casino chip edge marks)
 */

export const DEFAULT_THEME_ID = 'classic-gold';

const SHEEN = 'radial-gradient(ellipse at 30% 20%, rgba(255,255,255,0.12), transparent 60%)';

export const THEMES = {
  /* 1 ---------------------------------------------------------------- */
  'classic-gold': {
    id: 'classic-gold',
    name: 'Classic Gold',
    description: 'Dark mahogany, polished gold vs. silver',
    frame: 'linear-gradient(145deg, #5a1f12 0%, #3a120a 45%, #4d1a0e 75%, #240a05 100%)',
    frameBorder: '1px solid rgba(0,0,0,0.6)',
    radius: 16,
    dark:
      'repeating-linear-gradient(95deg, rgba(255,255,255,0.03) 0 2px, rgba(0,0,0,0.09) 2px 5px), linear-gradient(135deg, #6e2a18 0%, #4a1a0d 60%, #3a130a 100%)',
    light: 'linear-gradient(135deg, #f5e3c6 0%, #e4c79e 55%, #d3af7e 100%)',
    sheen: SHEEN,
    lastMove: 'rgba(250, 204, 21, 0.30)',
    step: 'rgba(250, 204, 21, 0.50)',
    hint: '#34d399',
    hintGlow: 'rgba(52, 211, 153, 0.9)',
    accent: '#fde68a',
    accentGlow: 'rgba(253, 230, 138, 0.75)',
    shape: 'round',
    pieces: {
      red: {
        name: 'Gold',
        material: 'metal',
        face: 'radial-gradient(circle at 32% 28%, #fff7d1 0%, #fcd34d 18%, #eab308 45%, #a16207 80%, #713f12 100%)',
        edge: 'linear-gradient(180deg, #a16207 0%, #6b4309 60%, #422906 100%)',
        rim: 'rgba(255, 244, 200, 0.6)',
        ink: '#7c2d12',
      },
      black: {
        name: 'Silver',
        material: 'metal',
        face: 'radial-gradient(circle at 32% 28%, #ffffff 0%, #e5e7eb 22%, #9ca3af 55%, #4b5563 90%)',
        edge: 'linear-gradient(180deg, #6b7280 0%, #374151 60%, #1f2937 100%)',
        rim: 'rgba(255, 255, 255, 0.6)',
        ink: '#1f2937',
      },
    },
  },

  /* 2 ---------------------------------------------------------------- */
  'neon-cyberpunk': {
    id: 'neon-cyberpunk',
    name: 'Neon Cyberpunk',
    description: 'Glowing grid, hot pink vs. electric cyan',
    frame: 'linear-gradient(145deg, #1a0b2e 0%, #07020f 60%, #12051f 100%)',
    frameBorder: '2px solid #ff2bd6',
    frameShadow: '0 0 18px rgba(255,43,214,0.55), 0 0 60px rgba(0,229,255,0.25), 0 30px 60px -15px rgba(0,0,0,0.9)',
    radius: 14,
    dark:
      'linear-gradient(rgba(0,229,255,0.22) 1px, transparent 1px) 0 0 / 100% 25%, linear-gradient(90deg, rgba(0,229,255,0.22) 1px, transparent 1px) 0 0 / 25% 100%, linear-gradient(135deg, #0d0826 0%, #070417 100%)',
    light: 'linear-gradient(135deg, #1f1040 0%, #150a2e 100%)',
    overlay: 'repeating-linear-gradient(0deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 3px)',
    sheen: 'radial-gradient(ellipse at 50% 0%, rgba(255,43,214,0.12), transparent 60%)',
    lastMove: 'rgba(255, 43, 214, 0.28)',
    step: 'rgba(0, 229, 255, 0.35)',
    hint: '#a3ff12',
    hintGlow: 'rgba(163, 255, 18, 0.95)',
    accent: '#00e5ff',
    accentGlow: 'rgba(0, 229, 255, 0.85)',
    shape: 'round',
    pieces: {
      red: {
        name: 'Pink',
        material: 'neon',
        face: 'radial-gradient(circle at 35% 30%, #ffd6f6 0%, #ff4fd8 28%, #c2129f 68%, #5e0a4e 100%)',
        edge: 'linear-gradient(180deg, #8a0b70 0%, #4a0339 100%)',
        rim: 'rgba(255, 200, 245, 0.7)',
        ink: '#fff0fb',
        glow: 'rgba(255, 43, 214, 0.75)',
      },
      black: {
        name: 'Cyan',
        material: 'neon',
        face: 'radial-gradient(circle at 35% 30%, #e0fdff 0%, #3cf0ff 28%, #0891b2 68%, #083344 100%)',
        edge: 'linear-gradient(180deg, #0e7490 0%, #083344 100%)',
        rim: 'rgba(200, 250, 255, 0.7)',
        ink: '#ecfeff',
        glow: 'rgba(0, 229, 255, 0.75)',
      },
    },
  },

  /* 3 ---------------------------------------------------------------- */
  'midnight-velvet': {
    id: 'midnight-velvet',
    name: 'Midnight Velvet',
    description: 'Deep navy velvet, matte white vs. obsidian',
    frame: 'linear-gradient(145deg, #2a1b4d 0%, #140c2e 50%, #0b0720 100%)',
    frameBorder: '1px solid rgba(196,181,253,0.25)',
    radius: 18,
    dark:
      'radial-gradient(circle at 30% 20%, rgba(255,255,255,0.07), transparent 60%), linear-gradient(135deg, #2b1d5c 0%, #1a1240 60%, #120c30 100%)',
    light: 'radial-gradient(circle at 30% 20%, rgba(255,255,255,0.08), transparent 60%), linear-gradient(135deg, #51458f 0%, #3c3174 100%)',
    sheen: 'radial-gradient(ellipse at 30% 15%, rgba(196,181,253,0.14), transparent 60%)',
    lastMove: 'rgba(196, 181, 253, 0.25)',
    step: 'rgba(240, 171, 252, 0.40)',
    hint: '#f0abfc',
    hintGlow: 'rgba(240, 171, 252, 0.9)',
    accent: '#c4b5fd',
    accentGlow: 'rgba(196, 181, 253, 0.8)',
    shape: 'round',
    pieces: {
      red: {
        name: 'Ivory',
        material: 'matte',
        face: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #f3f1fa 40%, #cfcbe0 85%, #a9a4c2 100%)',
        edge: 'linear-gradient(180deg, #b8b3cf 0%, #7d7899 100%)',
        rim: 'rgba(120, 110, 160, 0.35)',
        ink: '#4c1d95',
      },
      black: {
        name: 'Obsidian',
        material: 'glass',
        face: 'radial-gradient(circle at 35% 30%, #625c7a 0%, #26213a 35%, #0d0a17 80%, #050409 100%)',
        edge: 'linear-gradient(180deg, #1e1a2e 0%, #050409 100%)',
        rim: 'rgba(196, 181, 253, 0.35)',
        ink: '#ddd6fe',
      },
    },
  },

  /* 4 ---------------------------------------------------------------- */
  'emerald-casino': {
    id: 'emerald-casino',
    name: 'Emerald Casino',
    description: 'Green felt table, glossy red vs. white chips',
    frame: 'linear-gradient(145deg, #4a2c17 0%, #2a180b 55%, #3b2212 100%)',
    frameBorder: '2px solid #b8860b',
    radius: 20,
    dark:
      'radial-gradient(rgba(0,0,0,0.14) 1px, transparent 1.2px) 0 0 / 4px 4px, linear-gradient(135deg, #0f6b3a 0%, #0a5230 60%, #073d24 100%)',
    light:
      'radial-gradient(rgba(0,0,0,0.10) 1px, transparent 1.2px) 0 0 / 4px 4px, linear-gradient(135deg, #1f9156 0%, #177a47 100%)',
    sheen: 'radial-gradient(ellipse at 50% 35%, rgba(255,255,220,0.14), transparent 65%)',
    lastMove: 'rgba(253, 224, 71, 0.28)',
    step: 'rgba(253, 224, 71, 0.45)',
    hint: '#fde047',
    hintGlow: 'rgba(253, 224, 71, 0.9)',
    accent: '#fde047',
    accentGlow: 'rgba(253, 224, 71, 0.8)',
    shape: 'round',
    pieces: {
      red: {
        name: 'Red',
        material: 'resin',
        pattern: 'chip',
        face: 'radial-gradient(circle at 35% 30%, #ffb4b4 0%, #ef4444 30%, #b91c1c 70%, #6b0f0f 100%)',
        edge: 'linear-gradient(180deg, #991b1b 0%, #450a0a 100%)',
        rim: 'rgba(255, 255, 255, 0.55)',
        ink: '#fde68a',
      },
      black: {
        name: 'White',
        material: 'resin',
        pattern: 'chip',
        face: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #f5f5f4 45%, #d6d3d1 85%, #b8b2ad 100%)',
        edge: 'linear-gradient(180deg, #a8a29e 0%, #6b6560 100%)',
        rim: 'rgba(185, 28, 28, 0.45)',
        ink: '#b45309',
      },
    },
  },

  /* 5 ---------------------------------------------------------------- */
  'ice-fire': {
    id: 'ice-fire',
    name: 'Ice & Fire',
    description: 'Frozen crystal board, blazing fire vs. glacier ice',
    frame: 'linear-gradient(145deg, #e0f2ff 0%, #93c5e8 35%, #4a7fae 70%, #2c5578 100%)',
    frameBorder: '1px solid rgba(255,255,255,0.6)',
    frameShadow: '0 0 30px rgba(147,197,253,0.35), 0 30px 60px -15px rgba(0,0,0,0.85)',
    radius: 16,
    dark:
      'conic-gradient(from 45deg at 50% 50%, rgba(255,255,255,0.10), transparent 25%, rgba(255,255,255,0.06) 50%, transparent 75%, rgba(255,255,255,0.10)), linear-gradient(225deg, #23466e 0%, #12304f 60%, #0a1f36 100%)',
    light:
      'conic-gradient(from 45deg at 50% 50%, rgba(255,255,255,0.5), transparent 25%, rgba(255,255,255,0.35) 50%, transparent 75%, rgba(255,255,255,0.5)), linear-gradient(135deg, #eef8ff 0%, #c4e6fb 50%, #a3d3f2 100%)',
    overlay: 'linear-gradient(120deg, transparent 30%, rgba(255,255,255,0.10) 45%, transparent 60%)',
    sheen: 'radial-gradient(ellipse at 30% 15%, rgba(255,255,255,0.22), transparent 60%)',
    lastMove: 'rgba(255, 160, 60, 0.30)',
    step: 'rgba(255, 160, 60, 0.45)',
    hint: '#fbbf24',
    hintGlow: 'rgba(251, 191, 36, 0.95)',
    accent: '#ffffff',
    accentGlow: 'rgba(186, 230, 253, 0.9)',
    shape: 'round',
    pieces: {
      red: {
        name: 'Fire',
        material: 'glass',
        face: 'radial-gradient(circle at 35% 30%, #fff3c4 0%, #ffb02e 22%, #ff5a1f 52%, #b3200a 85%, #5c0d02 100%)',
        edge: 'linear-gradient(180deg, #b3200a 0%, #4a0a02 100%)',
        rim: 'rgba(255, 220, 150, 0.6)',
        ink: '#fff7ed',
        glow: 'rgba(255, 110, 30, 0.7)',
      },
      black: {
        name: 'Ice',
        material: 'glass',
        face: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #d4f4ff 22%, #6ccff3 52%, #1d7fb8 85%, #0b3c5d 100%)',
        edge: 'linear-gradient(180deg, #1d7fb8 0%, #0b3c5d 100%)',
        rim: 'rgba(255, 255, 255, 0.7)',
        ink: '#0c4a6e',
        glow: 'rgba(125, 211, 252, 0.6)',
      },
    },
  },

  /* 6 ---------------------------------------------------------------- */
  'retro-arcade': {
    id: 'retro-arcade',
    name: 'Retro Arcade',
    description: '8-bit pixels, primary colors, sharp corners',
    frame: '#111111',
    frameBorder: '4px solid #000000',
    frameShadow: '0 0 0 4px #ffde00, 0 0 0 8px #000000, 10px 12px 0 8px rgba(0,0,0,0.55)',
    radius: 0,
    dark:
      'linear-gradient(45deg, rgba(0,0,0,0.12) 25%, transparent 25%, transparent 75%, rgba(0,0,0,0.12) 75%) 0 0 / 8px 8px, #1d4ed8',
    light: '#ffde00',
    overlay: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.10) 0 2px, transparent 2px 4px)',
    sheen: 'none',
    lastMove: 'rgba(255, 255, 255, 0.28)',
    step: 'rgba(0, 255, 102, 0.40)',
    hint: '#00ff66',
    hintGlow: 'rgba(0, 0, 0, 0.6)',
    accent: '#00ff66',
    accentGlow: 'rgba(0, 0, 0, 0.6)',
    shape: 'pixel',
    pieces: {
      red: {
        name: 'Red',
        material: 'pixel',
        face: 'linear-gradient(135deg, #ff8080 0 22%, #ff1e1e 22% 72%, #b00000 72% 100%)',
        edge: '#5a0000',
        rim: '#ffd0d0',
        ink: '#ffde00',
      },
      black: {
        name: 'White',
        material: 'pixel',
        face: 'linear-gradient(135deg, #ffffff 0 22%, #e8e8e8 22% 72%, #9a9a9a 72% 100%)',
        edge: '#3a3a3a',
        rim: '#ffffff',
        ink: '#ff1e1e',
      },
    },
  },

  /* 7 ---------------------------------------------------------------- */
  'royal-marble': {
    id: 'royal-marble',
    name: 'Royal Marble',
    description: 'Gold-veined marble, royal blue vs. crimson glass',
    frame: 'linear-gradient(145deg, #f7dc85 0%, #c9a227 28%, #8a6a12 52%, #e6c45a 78%, #7a5a0a 100%)',
    frameBorder: '1px solid rgba(90,65,5,0.8)',
    radius: 14,
    dark:
      'linear-gradient(125deg, transparent 30%, rgba(212,175,55,0.65) 31%, transparent 33%), linear-gradient(60deg, transparent 55%, rgba(255,255,255,0.22) 56%, transparent 59%), linear-gradient(135deg, #8f8c98 0%, #6e6b78 60%, #57545f 100%)',
    light:
      'linear-gradient(115deg, transparent 40%, rgba(201,162,39,0.6) 41%, transparent 43%), linear-gradient(35deg, transparent 62%, rgba(170,170,180,0.35) 63%, transparent 66%), radial-gradient(circle at 30% 30%, #ffffff 0%, #f3f1eb 60%, #e4e0d6 100%)',
    overlay:
      'linear-gradient(160deg, transparent 20%, rgba(212,175,55,0.18) 21%, transparent 23%, transparent 70%, rgba(212,175,55,0.14) 71%, transparent 72.5%)',
    sheen: 'radial-gradient(ellipse at 30% 15%, rgba(255,255,255,0.25), transparent 60%)',
    lastMove: 'rgba(212, 175, 55, 0.35)',
    step: 'rgba(212, 175, 55, 0.55)',
    hint: '#fcd34d',
    hintGlow: 'rgba(180, 140, 20, 0.95)',
    accent: '#fcd34d',
    accentGlow: 'rgba(252, 211, 77, 0.8)',
    shape: 'round',
    pieces: {
      red: {
        name: 'Crimson',
        material: 'glass',
        face: 'radial-gradient(circle at 35% 30%, #ffc2cc 0%, #f43f5e 25%, #b0102e 60%, #4c0412 100%)',
        edge: 'linear-gradient(180deg, #8a0c25 0%, #3b030e 100%)',
        rim: 'rgba(252, 211, 77, 0.7)',
        ink: '#fcd34d',
      },
      black: {
        name: 'Royal Blue',
        material: 'glass',
        face: 'radial-gradient(circle at 35% 30%, #c7d7ff 0%, #4f7bff 25%, #1d3fbf 60%, #0a1a66 100%)',
        edge: 'linear-gradient(180deg, #1a3299 0%, #071247 100%)',
        rim: 'rgba(252, 211, 77, 0.7)',
        ink: '#fcd34d',
      },
    },
  },

  /* 8 ---------------------------------------------------------------- */
  'desert-sand': {
    id: 'desert-sand',
    name: 'Desert Sand',
    description: 'Warm sandstone, terracotta vs. turquoise',
    frame: 'linear-gradient(145deg, #b5773f 0%, #8a5426 50%, #6b3e1a 100%)',
    frameBorder: '1px solid rgba(70,35,10,0.6)',
    radius: 18,
    dark:
      'radial-gradient(rgba(110,55,15,0.20) 1px, transparent 1.5px) 0 0 / 5px 5px, repeating-linear-gradient(0deg, rgba(255,255,255,0.05) 0 3px, rgba(0,0,0,0.05) 3px 7px), linear-gradient(135deg, #c48a52 0%, #a86d3a 60%, #8f5a2e 100%)',
    light:
      'radial-gradient(rgba(150,100,50,0.16) 1px, transparent 1.5px) 0 0 / 6px 6px, linear-gradient(135deg, #f5e0b8 0%, #e8c896 60%, #dbb47c 100%)',
    sheen: 'radial-gradient(ellipse at 30% 15%, rgba(255,240,200,0.20), transparent 60%)',
    lastMove: 'rgba(255, 251, 235, 0.30)',
    step: 'rgba(255, 251, 235, 0.45)',
    hint: '#fffbeb',
    hintGlow: 'rgba(120, 53, 15, 0.8)',
    accent: '#fef3c7',
    accentGlow: 'rgba(254, 243, 199, 0.8)',
    shape: 'round',
    pieces: {
      red: {
        name: 'Terracotta',
        material: 'matte',
        face: 'radial-gradient(circle at 35% 30%, #f7b896 0%, #dc6a3f 35%, #a8431f 75%, #6e2810 100%)',
        edge: 'linear-gradient(180deg, #8a3517 0%, #4d1c08 100%)',
        rim: 'rgba(255, 220, 190, 0.45)',
        ink: '#fef3c7',
      },
      black: {
        name: 'Turquoise',
        material: 'resin',
        face: 'radial-gradient(circle at 35% 30%, #d2fff7 0%, #45d9c5 30%, #12a196 65%, #0a5f5a 100%)',
        edge: 'linear-gradient(180deg, #0f7d75 0%, #063d3a 100%)',
        rim: 'rgba(230, 255, 250, 0.55)',
        ink: '#78350f',
      },
    },
  },

  /* 9 ---------------------------------------------------------------- */
  'forest-wood': {
    id: 'forest-wood',
    name: 'Forest Wood',
    description: 'Raw oak, dark moss vs. light birch',
    frame: 'linear-gradient(145deg, #6b4a2a 0%, #4a321b 50%, #2f2011 100%)',
    frameBorder: '1px solid rgba(0,0,0,0.5)',
    radius: 14,
    dark:
      'repeating-linear-gradient(92deg, rgba(0,0,0,0.07) 0 3px, rgba(255,255,255,0.03) 3px 7px), repeating-linear-gradient(88deg, transparent 0 18px, rgba(60,35,15,0.18) 18px 20px), linear-gradient(135deg, #9c6e3a 0%, #82592d 60%, #6e4b26 100%)',
    light:
      'repeating-linear-gradient(92deg, rgba(0,0,0,0.04) 0 3px, rgba(255,255,255,0.05) 3px 8px), linear-gradient(135deg, #e6c996 0%, #d6b37e 60%, #c6a06a 100%)',
    sheen: 'radial-gradient(ellipse at 30% 15%, rgba(255,250,220,0.14), transparent 60%)',
    lastMove: 'rgba(253, 224, 71, 0.28)',
    step: 'rgba(253, 224, 71, 0.45)',
    hint: '#fde047',
    hintGlow: 'rgba(120, 80, 10, 0.9)',
    accent: '#fde047',
    accentGlow: 'rgba(253, 224, 71, 0.75)',
    shape: 'round',
    pieces: {
      red: {
        name: 'Moss',
        material: 'wood',
        face: 'radial-gradient(circle at 35% 30%, #a3c27e 0%, #557533 38%, #324a1c 78%, #1b2a0e 100%)',
        edge: 'linear-gradient(180deg, #3a5520 0%, #18240b 100%)',
        rim: 'rgba(220, 240, 190, 0.35)',
        ink: '#fef9c3',
      },
      black: {
        name: 'Birch',
        material: 'wood',
        face: 'radial-gradient(circle at 35% 30%, #fffbf2 0%, #f3e7cd 40%, #dcc8a0 85%, #c4ad80 100%)',
        edge: 'linear-gradient(180deg, #c4ad80 0%, #8a7550 100%)',
        rim: 'rgba(120, 90, 40, 0.35)',
        ink: '#3f2a12',
      },
    },
  },

  /* 10 --------------------------------------------------------------- */
  'space-galaxy': {
    id: 'space-galaxy',
    name: 'Space Galaxy',
    description: 'Starry deep space, glowing purple vs. star yellow',
    frame: 'linear-gradient(145deg, #1b1040 0%, #0a0620 50%, #120a2e 100%)',
    frameBorder: '1px solid rgba(168,85,247,0.45)',
    frameShadow: '0 0 30px rgba(168,85,247,0.35), 0 30px 60px -15px rgba(0,0,0,0.9)',
    radius: 18,
    dark:
      'radial-gradient(1px 1px at 20% 30%, #ffffff, transparent), radial-gradient(1px 1px at 70% 75%, rgba(255,255,255,0.85), transparent), radial-gradient(1.5px 1.5px at 45% 55%, rgba(216,200,255,0.9), transparent), radial-gradient(circle at 80% 20%, rgba(124,58,237,0.35), transparent 60%), #070414',
    light:
      'radial-gradient(1px 1px at 60% 25%, rgba(255,255,255,0.7), transparent), radial-gradient(circle at 30% 70%, rgba(56,189,248,0.20), transparent 60%), linear-gradient(135deg, #1e1550 0%, #130d38 100%)',
    overlay:
      'radial-gradient(ellipse at 25% 30%, rgba(168,85,247,0.20), transparent 50%), radial-gradient(ellipse at 75% 70%, rgba(59,130,246,0.16), transparent 55%), radial-gradient(1px 1px at 12% 88%, #fff, transparent), radial-gradient(1px 1px at 88% 12%, #fff, transparent), radial-gradient(1px 1px at 52% 8%, #fff, transparent)',
    sheen: 'none',
    lastMove: 'rgba(34, 211, 238, 0.25)',
    step: 'rgba(34, 211, 238, 0.40)',
    hint: '#22d3ee',
    hintGlow: 'rgba(34, 211, 238, 0.95)',
    accent: '#e9d5ff',
    accentGlow: 'rgba(192, 132, 252, 0.85)',
    shape: 'round',
    pieces: {
      red: {
        name: 'Star',
        material: 'glass',
        face: 'radial-gradient(circle at 35% 30%, #fffbe6 0%, #fde047 28%, #eab308 65%, #854d0e 100%)',
        edge: 'linear-gradient(180deg, #a16207 0%, #4a2a05 100%)',
        rim: 'rgba(255, 250, 220, 0.6)',
        ink: '#78350f',
        glow: 'rgba(253, 224, 71, 0.6)',
      },
      black: {
        name: 'Nebula',
        material: 'neon',
        face: 'radial-gradient(circle at 35% 30%, #f5ecff 0%, #c084fc 25%, #7e22ce 65%, #3b0764 100%)',
        edge: 'linear-gradient(180deg, #6b21a8 0%, #2e0652 100%)',
        rim: 'rgba(240, 225, 255, 0.6)',
        ink: '#faf5ff',
        glow: 'rgba(192, 132, 252, 0.75)',
      },
    },
  },

  /* 11 --------------------------------------------------------------- */
  'classic-monochrome': {
    id: 'classic-monochrome',
    name: 'Classic Monochrome',
    description: 'Pure black & white, chess-club minimal',
    frame: 'linear-gradient(145deg, #2b2b2b 0%, #111111 60%, #1c1c1c 100%)',
    frameBorder: '1px solid #3a3a3a',
    radius: 10,
    dark: '#111111',
    light: '#f4f4f4',
    sheen: 'radial-gradient(ellipse at 30% 15%, rgba(255,255,255,0.06), transparent 60%)',
    lastMove: 'rgba(59, 130, 246, 0.30)',
    step: 'rgba(59, 130, 246, 0.45)',
    hint: '#3b82f6',
    hintGlow: 'rgba(59, 130, 246, 0.8)',
    accent: '#ffffff',
    accentGlow: 'rgba(255, 255, 255, 0.6)',
    shape: 'round',
    pieces: {
      red: {
        name: 'White',
        material: 'matte',
        face: 'linear-gradient(180deg, #ffffff 0%, #ededed 100%)',
        edge: 'linear-gradient(180deg, #bdbdbd 0%, #8a8a8a 100%)',
        rim: 'rgba(0, 0, 0, 0.18)',
        ink: '#111111',
      },
      black: {
        name: 'Black',
        material: 'matte',
        face: 'linear-gradient(180deg, #333333 0%, #0b0b0b 100%)',
        edge: 'linear-gradient(180deg, #7a7a7a 0%, #2e2e2e 100%)',
        rim: 'rgba(255, 255, 255, 0.6)',
        ink: '#ffffff',
      },
    },
  },
};

/** All themes, in menu order. */
export const THEME_LIST = Object.values(THEMES);

// Old saved settings used 'wood' and 'dark'.
const LEGACY_IDS = { wood: 'classic-gold', dark: 'midnight-velvet' };

/** Look up a theme by id (or accept a theme object). Unknown ids fall back to Classic Gold. */
export function getTheme(idOrTheme) {
  if (idOrTheme && typeof idOrTheme === 'object') return idOrTheme;
  return THEMES[idOrTheme] || THEMES[LEGACY_IDS[idOrTheme]] || THEMES[DEFAULT_THEME_ID];
}

/** Display name of a side in a theme, e.g. sideName(theme, 'red') -> 'Gold'. */
export function sideName(theme, color) {
  return getTheme(theme).pieces[color === 'black' ? 'black' : 'red'].name;
}

/** The active theme for everything below it (App provides it from the saved settings). */
export const ThemeContext = createContext(THEMES[DEFAULT_THEME_ID]);

export const useTheme = () => useContext(ThemeContext);
