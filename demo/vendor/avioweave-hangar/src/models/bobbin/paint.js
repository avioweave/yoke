// paint.js - Bobbin's paint declaration for the shared paint system (src/common/paint.js) and the canopy patterns.
// The canopy is painted cell by cell: a pattern says which color each cell (and each part along its chord) takes.
// Pure data and math, node tested.
import { PALETTES } from '../../common/paint.js';

export const CELLS = 48;   // cells across the canopy (the paint has every one, whatever the level of detail)
export const CANOPY_PATTERNS = ['avioweave', 'alternating', 'tips', 'sunburst', 'chevrons', 'two-tone'];
export const UNDERSIDE_PATTERNS = ['matching', 'plain', 'reversed'];

/**
 * The color key ('base' | 'primary' | 'accent') of the canopy at a cell (0 .. CELLS-1, left tip to right tip) and a
 * chord fraction x (0 leading edge .. 1 trailing edge), upper or lower surface.
 */
export function canopyPaintAt(pattern, cell, x, upper = true, underside = 'matching', cells = CELLS) {
  if (!upper && underside === 'plain') return 'base';
  const c = (cells - 1) / 2, d = Math.abs(cell - c) / c;   // 0 at the middle .. 1 at the tips
  let k;
  switch (pattern) {
    case 'alternating':   // cells alternate base and stripe; the two outermost cells each side are accent
      k = d > 0.92 ? 'accent' : (cell % 2 ? 'primary' : 'base'); break;
    case 'tips':          // a plain middle, the outer quarter in the stripe color, one accent cell between
      k = d > 0.62 ? 'primary' : d > 0.54 ? 'accent' : 'base'; break;
    case 'sunburst': {    // rays fanning out from the middle of the trailing edge, accent tips
      if (d > 0.92) { k = 'accent'; break; }
      const ang = Math.atan2((cell - c) / c * 2.2, 1.15 - x), ray = Math.floor((ang + Math.PI / 2) / (Math.PI / 11));
      k = ray % 2 ? 'primary' : 'base'; break;
    }
    case 'chevrons': {    // V shapes pointing forward, stripe and accent bands on base
      const t = (d * 2.4 + x * 1.6) % 1.2;
      k = t < 0.22 ? 'primary' : t < 0.34 ? 'accent' : 'base'; break;
    }
    case 'two-tone':      // the front half in the stripe color, an accent line between
      k = x < 0.42 ? 'primary' : x < 0.48 ? 'accent' : 'base'; break;
    default:              // avioweave: base, a stripe-color leading edge band, an accent line behind it, stripe tips
      k = d > 0.85 ? 'primary' : x < 0.14 ? 'primary' : x < 0.2 ? 'accent' : 'base'; break;
  }
  if (!upper && underside === 'reversed') k = k === 'base' ? 'primary' : k === 'primary' ? 'base' : k;
  return k;
}

export const BOBBIN_PRESETS = [
  { name: 'AvioWeave', pattern: 'avioweave', second: 'matching', colors: PALETTES[0] },
  { name: 'sunrise', pattern: 'sunburst', second: 'matching', colors: { base: 0xffc93c, primary: 0xe8501c, accent: 0x7a1f12 } },
  { name: 'high-vis', pattern: 'alternating', second: 'plain', colors: { base: 0xf2f2ee, primary: 0xff6a00, accent: 0x1a1a1a } },
  { name: 'cross-country', pattern: 'chevrons', second: 'reversed', colors: { base: 0xf4f4ef, primary: 0x1d3c78, accent: 0xd62b2b } },
  { name: 'forest', pattern: 'tips', second: 'plain', colors: { base: 0x2f5c3c, primary: 0xf3ead2, accent: 0xb06a30 } },
  { name: 'Charcoal & Gold', pattern: 'tips', second: 'matching', colors: PALETTES.find((p) => p.name === 'Charcoal & Gold') },
];

export const BOBBIN_PAINT = {
  roles: {
    base: ['canopy cells', 'helmet', 'paramotor frame'],
    stripe: ['canopy pattern', 'harness', 'speed bar'],
    accent: ['canopy accents', 'paramotor cage', 'risers'],
  },
  patternLabel: 'Canopy',
  patterns: CANOPY_PATTERNS,
  second: { label: 'Underside', patterns: UNDERSIDE_PATTERNS },
  presets: BOBBIN_PRESETS,
  registration: false,   // paragliders and paramotors wear no tail number
};
