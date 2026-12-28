// paint.js - Whorl's paint declaration for the shared paint system (src/common/paint.js): which parts take the base,
// stripe and accent colors, the body patterns it wears (side patterns, Needle's paint layout), the blade tip
// markings, and its named schemes. All generic: no real operator's names, logos or exact schemes. Pure data.
import { PALETTES } from '../../common/paint.js';

export const WHORL_PATTERNS = ['avioweave', 'stripes', 'swoosh', 'two-tone', 'chevron', 'checker-band', 'belly-band'];
// the main rotor blade tips: painted tip bands make a spinning rotor easy to see from the ground
export const TIP_PATTERNS = ['white-tips', 'yellow-tips', 'striped-tips', 'plain'];
export const TIP_COLORS = { 'white-tips': [0xf4f4f0], 'yellow-tips': [0xffd640], 'striped-tips': [0xf4f4f0, 0xd62b2b], plain: [] };

export const WHORL_PRESETS = [
  { name: 'AvioWeave', pattern: 'avioweave', second: 'white-tips', colors: PALETTES[0] },
  { name: 'rescue', pattern: 'stripes', second: 'yellow-tips', colors: { base: 0xe2531d, primary: 0xf4f4f0, accent: 0x1d2a58 } },
  { name: 'medical', pattern: 'swoosh', second: 'striped-tips', colors: { base: 0xf4f4f0, primary: 0xc8202a, accent: 0x1f5aa6 } },
  { name: 'police', pattern: 'checker-band', second: 'white-tips', colors: { base: 0x1b2447, primary: 0xf4f4f0, accent: 0x2f6fd6 } },
  { name: 'news', pattern: 'chevron', second: 'white-tips', colors: { base: 0xf4f4f0, primary: 0x2a7de1, accent: 0xf08a1c } },
  { name: 'Charcoal & Gold', pattern: 'belly-band', second: 'plain', colors: PALETTES.find((p) => p.name === 'Charcoal & Gold'), finish: { primary: 'metallic', accent: 'metallic' } },
];

export const WHORL_PAINT = {
  roles: {
    base: ['cabin', 'tail boom', 'engine cowling', 'doors', 'fins'],
    stripe: ['body pattern', 'horizontal stabilizer', 'fin tips', 'searchlight housing'],
    accent: ['pinstripes and checks', 'stabilizer endplates', 'skid step fairings'],
  },
  patternLabel: 'Body',
  patterns: WHORL_PATTERNS,
  second: { label: 'Blade tips', patterns: TIP_PATTERNS },
  presets: WHORL_PRESETS,
  registration: true,
};
