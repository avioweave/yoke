// paint.js - the paint system every hangar model shares. Pure data and math (no three.js, no page), node tested.
//
// One set of colors for every model:   colors = { base, primary, accent }   (0xRRGGBB numbers or CSS colors)
// and three paint ROLES that say what each color is for:
//   base   -> colors.base     the main color of the vehicle
//   stripe -> colors.primary  the main stripe / pattern color ('primary' is its older name, kept for the sister project)
//   accent -> colors.accent   the thin second stripe, checks, trim
// The color sets (PALETTES) are shared, so 'next color set' steps through the same list on every model.
//
// Every model in the MODELS registry declares its paint (validated by paintProblems below):
//   paint: {
//     roles:    { base: [part names], stripe: [part names], accent: [part names] }   // which parts take which color
//     patterns: [pattern names]          // the main pattern ('P' in the demo); patterns[0] is the model's default
//     patternLabel: 'Body'               // what the main pattern paints
//     second:   { label, patterns: [] }  // a second pattern ('W' in the demo): wings, blade tips, underside ...
//     presets:  [{ name, pattern, second, colors }]   // whole paint schemes ('L' in the demo); presets[0] = default
//     registration: true | false         // does it wear a tail number
//   }
// A model's livery is { registration, pattern, second, colors }; normModelLivery fills in and checks it.
//
// Side patterns: a model whose body is painted from the side (u = 0 at the nose .. 1 at the tail, v = 0 at the keel ..
// 1 at the top of the local cross-section, Needle's paint layout) can use any SIDE_PATTERNS: Needle's six plus extras.
import {
  LIVERY_PALETTES, LIVERY_PATTERNS, parseColor, hexCss, luminance, marksColor, patternBands, normRegistration, DEFAULT_REGISTRATION, normFinish,
} from '../models/needle/livery.js';

export { parseColor, hexCss, luminance, marksColor, normRegistration, DEFAULT_REGISTRATION };
export const PALETTES = LIVERY_PALETTES;
export const PAINT_ROLES = ['base', 'stripe', 'accent'];
/** Which key of `colors` each role uses. */
export const ROLE_KEY = { base: 'base', stripe: 'primary', accent: 'accent' };
/** The color (0xRRGGBB) a role takes in a color set. */
export const roleColor = (colors, role) => colors[ROLE_KEY[role]];

/** Colors with anything missing or unreadable filled from `fallback` (the AvioWeave set by default). */
export function normColors(c, fallback = PALETTES[0]) {
  c = c && typeof c === 'object' ? c : {};
  return {
    base: parseColor(c.base, fallback.base),
    primary: parseColor(c.primary ?? c.stripe, fallback.primary),
    accent: parseColor(c.accent, fallback.accent),
  };
}

/** Problems with a paint declaration (an empty list = good). */
export function paintProblems(p) {
  const out = [];
  if (!p || typeof p !== 'object') return ['no paint declaration'];
  for (const r of PAINT_ROLES) if (!Array.isArray(p.roles?.[r]) || !p.roles[r].length) out.push(`roles.${r} lists no parts`);
  for (const r of Object.keys(p.roles || {})) if (!PAINT_ROLES.includes(r)) out.push(`unknown role ${r}`);
  if (!Array.isArray(p.patterns) || !p.patterns.length) out.push('no patterns');
  if (p.second && (!p.second.label || !Array.isArray(p.second.patterns) || !p.second.patterns.length)) out.push('second pattern list is incomplete');
  if (!Array.isArray(p.presets) || !p.presets.length) out.push('no presets');
  for (const s of p.presets || []) {
    if (!s.name) out.push('a preset has no name');
    if (s.pattern && !p.patterns?.includes(s.pattern)) out.push(`preset ${s.name}: unknown pattern ${s.pattern}`);
    if (s.second && !p.second?.patterns.includes(s.second)) out.push(`preset ${s.name}: unknown second pattern ${s.second}`);
    if (!s.colors || PAINT_ROLES.some((r) => parseColor(roleColor(s.colors, r)) == null)) out.push(`preset ${s.name}: colors incomplete`);
  }
  if (typeof p.registration !== 'boolean') out.push('registration must be true or false');
  return out;
}

/**
 * A model's livery, filled in and checked against its paint declaration: { registration, pattern, second, colors }.
 * `second` may also be given as `wingPattern` (Needle's name for it). Unknown patterns fall back to the model's
 * default; registration is null for a model that wears none.
 */
export function normModelLivery(decl, l = {}) {
  l = l && typeof l === 'object' ? l : {};
  const d = decl.presets[0], sec = decl.second?.patterns || [];
  const want2 = l.second ?? l.wingPattern;
  return {
    registration: decl.registration ? normRegistration(l.registration) : null,
    pattern: decl.patterns.includes(l.pattern) ? l.pattern : (d.pattern ?? decl.patterns[0]),
    second: sec.includes(want2) ? want2 : (d.second ?? sec[0] ?? null),
    colors: normColors(l.colors, normColors(d.colors)),
    finish: normFinish(l.finish ?? d.finish),
  };
}

/** The next (or previous, step -1) entry of a list after `current`, wrapping around. */
export function stepList(list, current, step = 1) {
  const i = list.indexOf(current);
  return list[(((i < 0 ? 0 : i + step) % list.length) + list.length) % list.length];
}

// ------------------------------------------------------------------ side patterns (Needle's paint layout)
export const SIDE_PATTERNS = [...LIVERY_PATTERNS, 'checker-band', 'belly-band'];

/** The bands a side pattern paints: [{ key: 'primary' | 'accent', outline: [[u, v], ...] }]. */
export function sideBands(pattern) {
  const rect = (u0, u1, v0, v1, key) => ({ key, outline: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] });
  switch (pattern) {
    case 'checker-band': {   // two rows of squares along the side, a stripe-color line above and below (an emergency look)
      const out = [rect(0.06, 0.94, 0.36, 0.385, 'primary'), rect(0.06, 0.94, 0.585, 0.61, 'primary')];
      const n = 22;
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
        const u0 = 0.06 + 0.88 * i / n, u1 = 0.06 + 0.88 * (i + 1) / n;
        out.push(rect(u0, u1, 0.385 + j * 0.1, 0.485 + j * 0.1, (i + j) % 2 ? 'accent' : 'primary'));
      }
      return out;
    }
    case 'belly-band':       // the lower third in the stripe color with an accent line on top, from nose to tail
      return [rect(-0.01, 1.01, -0.01, 0.33, 'primary'), rect(-0.01, 1.01, 0.35, 0.39, 'accent')];
    default:
      return patternBands(pattern);
  }
}

function inside(poly, x, y) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r;
  }
  return r;
}
/** The color key ('base' | 'primary' | 'accent') a side pattern paints at (u, v). */
export function sidePaintAt(pattern, u, v) {
  let key = 'base';
  for (const b of sideBands(pattern)) if (inside(b.outline, u, v)) key = b.key;
  return key;
}
/** Draw a side pattern onto a 2D canvas context of w x h (x = u * w, y = (1 - v) * h). */
export function drawSidePaint(g, { pattern, colors }, w, h) {
  g.fillStyle = hexCss(colors.base); g.fillRect(0, 0, w, h);
  for (const b of sideBands(pattern)) {
    g.fillStyle = hexCss(colors[b.key]); g.beginPath();
    b.outline.forEach(([u, v], i) => { const x = u * w, y = (1 - v) * h; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath(); g.fill();
  }
}

// names a scheme had before (so setPreset('private') still finds what is now 'Charcoal & Gold')
const PRESET_ALIASES = { private: 'charcoal & gold' };
/** A model's named scheme by name (case and spacing don't matter; 'charcoal and gold' finds 'Charcoal & Gold'), or null. */
export function findPreset(decl, name) {
  const key = (t) => String(t ?? '').toLowerCase().replace(/\band\b/g, '&').replace(/\s+/g, ' ').trim();
  let k = key(name); k = PRESET_ALIASES[k] ?? k;
  return (decl?.presets || []).find((p) => key(p.name) === k) || null;
}
/** The livery for a named scheme on a model (the pattern, second pattern and colors; the tail number stays). */
export function presetLivery(decl, name, current = {}) {
  const p = findPreset(decl, name);
  if (!p) throw new RangeError(`no scheme named "${name}" (have: ${(decl?.presets || []).map((x) => x.name).join(', ')})`);
  const second = p.second ?? p.wingPattern;
  return { ...current, pattern: p.pattern, second, wingPattern: second, colors: { base: p.colors.base, primary: p.colors.primary, accent: p.colors.accent }, finish: { ...(p.finish || {}) } };
}
