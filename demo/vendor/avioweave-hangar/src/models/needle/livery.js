// livery.js - Needle's paint ("livery"): which colors go where, the five paint patterns, the six ready-made color
// sets, the registration (tail number) rule and color parsing. Pure data and math: no three.js and no page access
// (drawPaint draws onto a 2D canvas context you hand it; parseColor only asks the page for CSS color names).
//
//   livery  = { registration, pattern, colors }
//   colors  = { base, primary, accent }      0xRRGGBB numbers or CSS colors ('#9c0d12', 'rgb(...)', 'navy')
//             base = the main body color, primary = the main stripe, wingtips, elevator and rudder,
//             accent = the thin second stripe ("trim" in paint talk)
//   pattern = 'avioweave' | 'stripes' | 'swoosh' | 'two-tone' | 'ribbon' | 'chevron'
//   registration: up to 6 letters and digits that start with N and do NOT have a digit 1-9 second, e.g. NAVIO
//             (the default, a nod to the AvioWeave family). A real United States registration is N followed by a
//             digit 1-9, so a mark like NAVIO or N0WRN can never belong to a real airplane. Anything else falls back
//             to the default: other countries' marks could be real.
//
// Fuselage paint is ONE side-view texture, 1024 x 256: u = 0 just behind the spinner to 1 at the tail end (along the
// length), v = 0 at the keel to 1 at the top of the LOCAL cross-section at that length station. Canvas x = u * 1024,
// canvas y = (1 - v) * 256 (the top of the canvas is the top of the body; the nose is on the left).
//
// The contract (patterns, palettes, texture layout) is shared with a different airplane model in a sister project,
// so both can wear the same skins.

// 'avioweave' (the default): two thin swooshes, accent over primary, from the nose low along the side up into the fin
export const LIVERY_PATTERNS = ['avioweave', 'stripes', 'swoosh', 'two-tone', 'ribbon', 'chevron'];
// AvioWeave's own colors first, then the original six (light bases) shared with the sister project; each light set is
// followed by one on a colored base, so stepping through the list alternates light and colored airplanes.
export const LIVERY_PALETTES = [
  { name: 'AvioWeave', base: 0xf5f7fa, primary: 0x14295e, accent: 0x35b6ec },
  { name: 'navy and sky blue', base: 0x14295e, primary: 0xf5f7fa, accent: 0x35b6ec },
  { name: 'red and navy', base: 0xf2f2ee, primary: 0x9c0d12, accent: 0x1d2a58 },
  { name: 'navy with white and gold', base: 0x1f2d55, primary: 0xf2f2ee, accent: 0xc9a227 },
  { name: 'blue and gold', base: 0xf4f4ef, primary: 0x1d3c78, accent: 0xc9a227 },
  { name: 'yellow and black', base: 0xe8b020, primary: 0x1a1a1a, accent: 0x9c0d12 },
  { name: 'teal and ochre', base: 0xf5f7f4, primary: 0x176b72, accent: 0xd0a446 },
  { name: 'sky blue and navy', base: 0x7fb2dc, primary: 0x1d2a58, accent: 0xf2f2ee },
  { name: 'brown and harvest gold', base: 0xf3ead2, primary: 0x6e3a1c, accent: 0xd9a22b },
  { name: 'forest green and cream', base: 0x2f5c3c, primary: 0xf3ead2, accent: 0xb06a30 },
  { name: 'green and copper', base: 0xeeeae0, primary: 0x2f5c3c, accent: 0xb06a30 },
  { name: 'red with white and navy', base: 0xa3161b, primary: 0xf4f4ef, accent: 0x1d2a58 },
  { name: 'charcoal and orange', base: 0xf0f0ee, primary: 0x363b42, accent: 0xe0702a },
  { name: 'silver and blue', base: 0xb9bec4, primary: 0x1d3c78, accent: 0xc9302c },
  // 0.6.2: Lewis's pick on Whorl (with the belly band), and a light partner so the list keeps alternating
  { name: 'gold and charcoal', base: 0xf2f2ee, primary: 0x2e3135, accent: 0xc9a227 },
  { name: 'Charcoal & Gold', base: 0x2e3135, primary: 0xb9bec4, accent: 0xc9a227 },
];
// Paint for the wings and tail (drawn by drawSurfacePaint). 'classic' is the original look: primary wingtips,
// ailerons, elevator and rudder.
// 'avioweave' (the default): colored wingtips and fin top, a navy fin leading edge and a sky-blue stripe up the fin.
export const WING_PATTERNS = ['avioweave', 'classic', 'tip-bands', 'stripes', 'two-tone', 'checker', 'sunburst'];
export const DEFAULT_REGISTRATION = 'NAVIO';   // made up on purpose (a real US mark needs a digit 1-9 right after the N); real formats are accepted too
export const DEFAULT_LIVERY = { registration: DEFAULT_REGISTRATION, pattern: 'avioweave', wingPattern: 'avioweave', colors: LIVERY_PALETTES[0] };
/** Named paint schemes: a whole livery each (the first is the default). */
export const LIVERY_PRESETS = [
  { name: 'AvioWeave', pattern: 'avioweave', wingPattern: 'avioweave', colors: LIVERY_PALETTES[0] },
  { name: 'classic red and navy', pattern: 'stripes', wingPattern: 'classic', colors: LIVERY_PALETTES[2] },
  { name: 'Charcoal & Gold', pattern: 'stripes', wingPattern: 'tip-bands', colors: LIVERY_PALETTES[15], finish: { primary: 'metallic', accent: 'metallic' } },   // metallic silver and gold
];
export const PAINT_W = 1024, PAINT_H = 256;
export const SURFACE_W = 1024, SURFACE_H = 512;
const FALLBACK_MARKS = 0x1d2a58, FALLBACK_LIGHT_MARKS = 0xf2f2ee;

// ------------------------------------------------------------------ registration
/** Upper case; letters, digits and one dash (G-ABCD), at most 8 characters. */
export const cleanRegistration = (text) => String(text ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 8);
/** True for a made-up mark that can't be a real US registration (the default NAVIO): N, then not 1-9, 2-6 characters. */
export const isMadeUpRegistration = (text) => typeof text === 'string' && /^N[A-Z0][A-Z0-9]{0,4}$/.test(text);
// real formats: US N-numbers by the FAA's rules (N, a first digit 1-9, at most 5 characters after the N, at most two
// letters and only at the end, no I or O: N1, N47AW, N12345, N1234Z), and the ICAO style of most other countries,
// a 1-2 character nationality prefix, a dash and 1-5 letters or digits (C-GABC, G-ABCD, D-EABC, VH-ABC, JA-01)
const US_N = /^N[1-9](?:[0-9]{0,4}|[0-9]{0,3}[A-HJ-NP-Z]|[0-9]{0,2}[A-HJ-NP-Z]{2})$/;
const ICAO = /^(?!N-)(?:[A-Z][A-Z0-9]?|[0-9][A-Z])-[A-Z0-9]{1,5}$/;   // (US marks never take a dash)
/** True for a real-format registration (US N-number or a prefix-dash mark). */
export const isRealRegistration = (text) => typeof text === 'string' && (US_N.test(text) || ICAO.test(text));
/** True for anything the models will paint: made-up N marks or real formats. */
export const isValidRegistration = (text) => isMadeUpRegistration(text) || isRealRegistration(text);
/** The registration to paint: the cleaned text when it follows the rule above, otherwise the default. */
export function normRegistration(text) {
  const c = cleanRegistration(text);
  return isValidRegistration(c) ? c : DEFAULT_REGISTRATION;
}

// ------------------------------------------------------------------ colors
let probe = null;
/**
 * A color as a 0xRRGGBB number. Takes numbers (0x9c0d12), '#9c0d12', '#c12', '0x9c0d12', '9c0d12', 'rgb(156 13 18)'
 * or 'rgb(156, 13, 18)', and in a browser any CSS color name ('navy'). Returns `fallback` for anything else.
 */
export function parseColor(c, fallback = null) {
  if (typeof c === 'number') return Number.isInteger(c) && c >= 0 && c <= 0xffffff ? c : fallback;
  if (typeof c !== 'string') return fallback;
  const s = c.trim().toLowerCase();
  let m;
  if ((m = /^(?:#|0x)?([0-9a-f]{6})$/.exec(s))) return parseInt(m[1], 16);
  if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s))) return parseInt(m[1] + m[1] + m[2] + m[2] + m[3] + m[3], 16);
  if ((m = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/][^)]*)?\)$/.exec(s))) {
    const [r, g, b] = [m[1], m[2], m[3]].map(Number);
    return r > 255 || g > 255 || b > 255 ? fallback : (r << 16) | (g << 8) | b;
  }
  if (/^[a-z]+$/.test(s) && typeof document !== 'undefined') {   // CSS names: let the browser look it up
    probe ||= document.createElement('canvas').getContext('2d');
    if (!probe) return fallback;
    probe.fillStyle = '#010203'; probe.fillStyle = s;
    const out = probe.fillStyle;
    if (out === '#010203' && s !== 'transparent') return fallback;   // unknown name: the probe color stayed
    return parseColor(out, fallback);
  }
  return fallback;
}

/** Fill in anything missing or unknown with the default (the AvioWeave scheme, NAVIO). */
// wheel fairings and spinner (gear-paint.js has the rule): a mode name or a fixed 0xRRGGBB color
export const SLOT_MODES = ['base', 'primary', 'accent'];
export const FAIRING_MODES = ['auto', ...SLOT_MODES];
export const SPINNER_MODES = ['auto', 'metal', ...SLOT_MODES];
/** Normalize a fairing / spinner setting: a mode name or a 0xRRGGBB number. */
export function normSlot(v, modes, fallback = 'auto') {
  if (v == null || v === '') return fallback;
  if (typeof v === 'string' && modes.includes(v.trim().toLowerCase())) return v.trim().toLowerCase();
  const n = parseColor(v, null);
  return n == null ? fallback : n;
}

export const BACKING_MODES = ['default', 'auto', 'none', 'panel'];
// paint finish per color slot (surface-detail.js turns it into roughness and metalness): default gloss
export const FINISH_NAMES = ['gloss', 'satin', 'matte', 'metallic'];
/** { base, primary, accent } -> each a finish name (default gloss); unknown values become gloss. */
export function normFinish(f) {
  const o = f && typeof f === 'object' ? f : {};
  const one = (v) => (FINISH_NAMES.includes(String(v ?? '').toLowerCase()) ? String(v).toLowerCase() : 'gloss');
  return { base: one(o.base), primary: one(o.primary), accent: one(o.accent) };
}
export function normLivery({ registration, pattern, wingPattern, colors, fairing, spinner, backing, textColor, finish } = {}) {
  const d = DEFAULT_LIVERY.colors, c = colors || {};
  return {
    fairing: normSlot(fairing, FAIRING_MODES), spinner: normSlot(spinner, SPINNER_MODES), finish: normFinish(finish),
    // tail number (registration-look.js): backing 'default' = the design's own (auto without a design); text color
    backing: BACKING_MODES.includes(backing) ? backing : 'default', textColor: textColor == null || textColor === 'auto' ? 'auto' : (parseColor(textColor, null) == null ? 'auto' : '#' + parseColor(textColor).toString(16).padStart(6, '0').toUpperCase()),
    registration: normRegistration(registration),
    pattern: LIVERY_PATTERNS.includes(pattern) ? pattern : DEFAULT_LIVERY.pattern,
    wingPattern: WING_PATTERNS.includes(wingPattern) ? wingPattern : DEFAULT_LIVERY.wingPattern,
    colors: { base: parseColor(c.base, d.base), primary: parseColor(c.primary, d.primary), accent: parseColor(c.accent, d.accent) },
  };
}

/** Relative brightness 0..1 of a 0xRRGGBB color (Rec. 709 weights). */
export const luminance = (h) => (0.2126 * ((h >> 16) & 255) + 0.7152 * ((h >> 8) & 255) + 0.0722 * (h & 255)) / 255;

/**
 * Registration color: on a light base, the darkest livery color that contrasts with it (luminance difference
 * > 0.45, else navy); on a dark base (luminance under 0.5), the lightest one that does (else off-white).
 */
export function marksColor(colors) {
  const b = luminance(colors.base);
  if (b < 0.5) {
    return [colors.accent, colors.primary, FALLBACK_LIGHT_MARKS].filter((c) => luminance(c) - b > 0.45)
      .sort((x, y) => luminance(y) - luminance(x))[0] ?? FALLBACK_LIGHT_MARKS;
  }
  return [colors.accent, colors.primary, FALLBACK_MARKS].filter((c) => b - luminance(c) > 0.45)
    .sort((x, y) => luminance(x) - luminance(y))[0] ?? FALLBACK_MARKS;
}
/** How far apart two colors are in brightness (for tests and pickers). */
export const contrast = (a, b) => Math.abs(luminance(a) - luminance(b));

/** Which parts take which color besides the fuselage texture. */
export function partColors(livery) {
  const { pattern, colors } = normLivery(livery);
  return {
    wingtips: colors.primary, elevator: colors.primary, rudder: colors.primary,
    fin: pattern === 'swoosh' ? colors.primary : colors.base,
    spinner: pattern === 'swoosh' || pattern === 'two-tone' ? colors.primary : pattern === 'avioweave' ? colors.base : null,   // null = polished metal
    propTip: pattern === 'avioweave' ? 0xf4f4f0 : 0xffd640,   // white or the usual yellow propeller tips
    marks: marksColor(colors),
  };
}

export const hexCss = (h) => '#' + (h >>> 0).toString(16).padStart(6, '0');

/** The bands each pattern paints, as closed outlines in (u, v) paint space plus the color key of each. */
export function patternBands(pattern) {
  const line = (fn, n = 48, u0 = 0, u1 = 1) => Array.from({ length: n + 1 }, (_, i) => { const u = u0 + (u1 - u0) * i / n; return [u, fn(u)]; });
  const band = (lo, hi, key, u0 = 0, u1 = 1) => ({ key, outline: [...line(lo, 48, u0, u1), ...line(hi, 48, u0, u1).reverse()] });
  switch (pattern) {
    case 'avioweave': {   // starts in a point low behind the nose, runs along the side and sweeps up into the fin
      const s = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
      const mid = (u) => 0.3 + 0.06 * u + 0.62 * s((u - 0.4) / 0.6);
      const grow = (u) => s((u - 0.03) / 0.2);
      return [band((u) => mid(u) - 0.05 * grow(u), (u) => mid(u) + 0.035 * grow(u), 'primary', 0.03, 1),
        band((u) => mid(u) + 0.055 * grow(u), (u) => mid(u) + 0.1 * grow(u), 'accent', 0.05, 1)];
    }
    case 'swoosh': {   // from a point behind the spinner, sweeping down then up into the fin
      const mid = (u) => 0.55 - 0.32 * Math.sin(Math.PI * Math.min(1, u / 0.75)) + (u > 0.75 ? (u - 0.75) * 1.6 : 0);
      const w = (u) => 0.02 + 0.13 * Math.min(1, (u - 0.04) / 0.35);
      return [band((u) => mid(u) - w(u), (u) => mid(u) + w(u), 'primary', 0.04, 1),
        band((u) => mid(u) - w(u) - 0.07, (u) => mid(u) - w(u) - 0.045, 'accent', 0.1, 1)];
    }
    case 'two-tone':   // lower body primary up to a line under the cabin, with an accent pinstripe
      return [band(() => -0.01, () => 0.42, 'primary'), band(() => 0.45, () => 0.49, 'accent')];
    case 'ribbon': {   // a band that swells and pinches, with a thin accent line through it
      const mid = (u) => 0.5 + 0.06 * u;
      const w = (u) => 0.05 + 0.07 * (0.5 + 0.5 * Math.cos(u * Math.PI * 3));
      return [band((u) => mid(u) - w(u), (u) => mid(u) + w(u), 'primary'), band((u) => mid(u) - 0.012, (u) => mid(u) + 0.012, 'accent')];
    }
    case 'chevron': {  // a cheat line that kinks up to a point at the cabin's rear edge, with an accent line under it
      const tip = 0.5, mid = (u) => (u < tip ? 0.45 + (u / tip) * 0.2 : 0.65 - ((u - tip) / (1 - tip)) * 0.12);
      return [band((u) => mid(u) - 0.06, (u) => mid(u) + 0.06, 'primary'), band((u) => mid(u) - 0.11, (u) => mid(u) - 0.08, 'accent')];
    }
    default:           // stripes: two cheat lines, primary over accent, rising slightly toward the tail
      return [band((u) => 0.5 + 0.1 * u, (u) => 0.6 + 0.1 * u, 'primary'), band((u) => 0.42 + 0.1 * u, (u) => 0.46 + 0.1 * u, 'accent')];
  }
}

/** The paint key ('base' | 'primary' | 'accent') at (u, v), from the same bands the texture is drawn from. */
export function paintAt(pattern, u, v) {
  let key = 'base';
  for (const b of patternBands(pattern)) if (inside(b.outline, u, v)) key = b.key;
  return key;
}
function inside(poly, x, y) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r;
  }
  return r;
}

/** Draw the default fuselage paint for a livery onto a 2D canvas context (PAINT_W x PAINT_H). */
export function drawPaint(g, livery) {
  const { pattern, colors } = normLivery(livery);
  g.fillStyle = hexCss(colors.base); g.fillRect(0, 0, PAINT_W, PAINT_H);
  for (const b of patternBands(pattern)) {
    g.fillStyle = hexCss(colors[b.key]); g.beginPath();
    b.outline.forEach(([u, v], i) => { const x = u * PAINT_W, y = (1 - v) * PAINT_H; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath(); g.fill();
  }
}

// ------------------------------------------------------------------ wings and tail
// The wings, the horizontal tail and the fin share one 1024 x 512 picture (the "surface atlas"), four 512 x 256
// regions. In each region x runs from the root (left) to the tip (right) and y from the leading edge (top) to the
// trailing edge (bottom), so a band at the right edge is a wingtip band and a band at the bottom is on the moving
// surfaces. Where the moving surfaces start (the hinge line) is a fixed fraction of the region's height.
export const SURFACE_REGIONS = {
  wingTop: { x: 0, y: 0, hinge: 0.75 },        // upper side of both wings
  wingBottom: { x: 512, y: 0, hinge: 0.75, mirror: true },   // underside of both wings, drawn mirrored (tip at x 512)
  tail: { x: 0, y: 256, hinge: 0.6 },          // stabilizer + elevator, both sides alike
  fin: { x: 512, y: 256, hinge: 0.64 },        // fin + rudder, both sides alike
};
export const WING_MARKS = { tipStart: 0.92, aileron: [0.55, 0.916] };   // span fractions (see shape.js)

/** Draw the wing and tail paint for a livery onto a 2D canvas context (SURFACE_W x SURFACE_H). */
export function drawSurfacePaint(g, livery) {
  const { wingPattern: wp, colors } = normLivery(livery);
  const pc = partColors(livery), C = { base: colors.base, primary: colors.primary, accent: colors.accent };
  const W = 512, H = 256;
  // rect in region units: u0..u1 along the span, v0..v1 along the chord
  const rect = (reg, u0, u1, v0, v1, color) => {
    const r = SURFACE_REGIONS[reg];
    if (r.mirror) [u0, u1] = [1 - u1, 1 - u0];
    g.fillStyle = hexCss(color);
    g.fillRect(r.x + u0 * W, r.y + v0 * H, (u1 - u0) * W, (v1 - v0) * H);
  };
  const fill = (reg, color) => rect(reg, 0, 1, 0, 1, color);
  const poly = (reg, pts, color) => {
    const r = SURFACE_REGIONS[reg];
    g.save(); g.beginPath(); g.rect(r.x, r.y, W, H); g.clip();   // stay inside this region
    g.fillStyle = hexCss(color); g.beginPath();
    pts.forEach(([u, v], i) => { if (r.mirror) u = 1 - u; return i ? g.lineTo(r.x + u * W, r.y + v * H) : g.moveTo(r.x + u * W, r.y + v * H); });
    g.closePath(); g.fill();
    g.restore();
  };
  const checker = (reg, u0, u1, cols, rows, a, b) => {
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) rect(reg, u0 + (u1 - u0) * i / cols, u0 + (u1 - u0) * (i + 1) / cols, j / rows, (j + 1) / rows, (i + j) % 2 ? a : b);
  };
  const { tipStart, aileron } = WING_MARKS, wh = SURFACE_REGIONS.wingTop.hinge, th = SURFACE_REGIONS.tail.hinge, fh = SURFACE_REGIONS.fin.hinge;
  // classic first: it is the base layer most patterns build on
  for (const reg of ['wingTop', 'wingBottom']) { fill(reg, C.base); rect(reg, tipStart, 1, 0, 1, C.primary); rect(reg, aileron[0], aileron[1], wh, 1, C.primary); }
  fill('tail', C.base); rect('tail', 0, 1, th, 1, C.primary);
  fill('fin', pc.fin); rect('fin', 0, 1, fh, 1, C.primary);
  switch (wp) {
    case 'tip-bands':   // wide primary tip bands with an accent pinstripe; tail and fin tips the same
      for (const reg of ['wingTop', 'wingBottom']) { rect(reg, aileron[0], aileron[1], wh, 1, C.base); rect(reg, 0.8, 1, 0, 1, C.primary); rect(reg, 0.765, 0.785, 0, 1, C.accent); }
      rect('tail', 0, 1, th, 1, C.base); rect('tail', 0.72, 1, 0, 1, C.primary); rect('tail', 0.68, 0.7, 0, 1, C.accent);
      rect('fin', 0, 1, fh, 1, pc.fin); rect('fin', 0.72, 1, 0, 1, C.primary); rect('fin', 0.68, 0.7, 0, 1, C.accent);
      break;
    case 'stripes':     // a primary and an accent stripe along the whole span, on wings, tail and fin
      for (const reg of ['wingTop', 'wingBottom', 'tail', 'fin']) { rect(reg, 0, 1, 0.24, 0.34, C.primary); rect(reg, 0, 1, 0.38, 0.42, C.accent); }
      break;
    case 'two-tone':    // upper wings base, undersides primary with an accent tip band; tail and lower fin primary
      fill('wingBottom', C.primary); rect('wingBottom', tipStart, 1, 0, 1, C.accent);
      rect('wingTop', aileron[0], aileron[1], wh, 1, C.base);
      rect('tail', 0, 1, th, 1, C.primary); rect('tail', 0.85, 1, 0, 1, C.accent);
      rect('fin', 0, 0.38, 0, 1, C.primary); rect('fin', 0.38, 0.42, 0, 1, C.accent);
      break;
    case 'checker':     // a checkered band near each wingtip, on the tail tips and the top of the fin
      for (const reg of ['wingTop', 'wingBottom']) { rect(reg, aileron[0], aileron[1], wh, 1, C.base); checker(reg, 0.76, 1, 6, 5, C.primary, C.base); }
      rect('tail', 0, 1, th, 1, C.base); checker('tail', 0.6, 1, 5, 5, C.primary, C.base);
      rect('fin', 0, 1, fh, 1, pc.fin); checker('fin', 0.6, 1, 5, 5, C.primary, C.base);
      break;
    case 'sunburst': {  // rays fanning out from the wing root on top; primary elevator and rudder, accent tips
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a0 = -Math.PI / 2 + Math.PI * (i + 0.2) / n, a1 = -Math.PI / 2 + Math.PI * (i + 0.8) / n;
        // in region units the span is twice as long as the chord, so stretch the rays along u
        poly('wingTop', [[0, 0.5], [0.7 * Math.cos(a0), 0.5 + 1.4 * Math.sin(a0)], [0.7 * Math.cos(a1), 0.5 + 1.4 * Math.sin(a1)]], C.primary);
      }
      rect('wingTop', tipStart, 1, 0, 1, C.accent); rect('wingBottom', tipStart, 1, 0, 1, C.accent);
      rect('wingTop', aileron[0], aileron[1], wh, 1, C.base); rect('wingBottom', aileron[0], aileron[1], wh, 1, C.base);
      break;
    }
    case 'avioweave':   // colored wingtips with a sky-blue line inside; navy fin leading edge and top, a stripe up the fin
      // a smooth swept tip band (like the fuselage swoosh: a curved edge, the accent line following it a little
      // inboard), never reaching onto the very tip
      for (const reg of ['wingTop', 'wingBottom']) {
        rect(reg, aileron[0], aileron[1], wh, 1, C.base);
        const curve = (off, back = false) => { const pts = []; for (let k = 0; k <= 16; k++) { const v = k / 16; pts.push([0.86 + off + 0.06 * v * v, v]); } return back ? pts.reverse() : pts; };
        poly(reg, [...curve(-0.035), ...curve(-0.018, true)], C.accent);
        poly(reg, [...curve(0), [1.02, 1], [1.02, 0]], C.primary);
      }
      rect('tail', 0, 1, th, 1, C.base); rect('tail', 0.88, 1, 0, 1, C.primary);
      fill('fin', C.base);
      poly('fin', [[0, 0.5], [0, 0.6], [1, 0.2], [1, 0.12]], C.accent);
      poly('fin', [[0, 0.62], [0, 0.72], [1, 0.3], [1, 0.23]], C.primary);
      rect('fin', 0, 1, 0, 0.1, C.primary); rect('fin', 0.88, 1, 0, 1, C.primary);
      break;
    default: break;     // classic
  }
}
