// registration.js - where a registration goes and how it looks: the AvioWeave Liveries "registration slot" interface,
// version 1 (avioweave-liveries docs/registration-interface.md). Pure functions, no three.js.
//
//   record.registration = { version: 1, backing: 'auto', textColor: 'auto', minContrast: 4.5, padding: 0.15,
//                           textHeight: 0.5, slots: { 'body.left': { rect: [u0, v0, u1, v1] }, 'body.right': ... } }
//
// rect is in the surface's DISPLAY uv (seen from outside, u right, v down). Text reads along +u, top toward -v, on
// both sides (drawn after the paint's flips, never mirrored). Records with only bodyID use it as the two rects.
// The model draws the letters and, when needed, a tight panel in the base color round them:
//   backing 'none'   letters straight on the paint in the chosen color
//           'auto'   the same when the color reaches minContrast against every paint under the letters, else a panel
//           'panel'  always a panel (base color); the text color is then chosen against the base alone
//   textColor 'auto' the first of primary, accent, base, #111111, #FFFFFF that reaches minContrast (else the best);
//             '#RRGGBB' used as is
export const REGISTRATION_VERSION = 1;
export const BACKINGS = Object.freeze(['none', 'auto', 'panel']);
export const REGISTRATION_DEFAULTS = Object.freeze({ backing: 'auto', textColor: 'auto', minContrast: 4.5, padding: 0.15, textHeight: 0.5 });
/** Capitals of a bold sans-serif are about this share of the font size. */
export const CAP_HEIGHT = 0.73;

const hexStr = (c) => (typeof c === 'number' ? '#' + (c >>> 0).toString(16).padStart(6, '0') : String(c)).toUpperCase();
const lin = (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
/** WCAG relative luminance of '#RRGGBB' or 0xRRGGBB. */
export function relativeLuminance(c) {
  const h = typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16);
  return 0.2126 * lin(((h >> 16) & 255) / 255) + 0.7152 * lin(((h >> 8) & 255) / 255) + 0.0722 * lin((h & 255) / 255);
}
/** WCAG 2 contrast ratio, 1 .. 21. */
export function contrastRatio(a, b) {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The registration block of a catalog record (or a design that kept it), with defaults; bodyID as the fallback. */
export function registrationSlots(entry) {
  const reg = entry?.registration && typeof entry.registration === 'object' ? entry.registration : null;
  const { slots: given, ...rest } = reg ?? {};
  const slots = {};
  if (given) for (const [surface, slot] of Object.entries(given)) { if (Array.isArray(slot?.rect) && slot.rect.length === 4) slots[surface] = { surface, side: surface.split('.').pop(), rect: slot.rect.map(Number) }; }
  else if (entry?.bodyID) for (const side of ['left', 'right']) if (Array.isArray(entry.bodyID[side])) slots[`body.${side}`] = { surface: `body.${side}`, side, rect: entry.bodyID[side].slice(0, 4).map(Number) };
  const out = { ...REGISTRATION_DEFAULTS, version: REGISTRATION_VERSION, slots };
  for (const k of Object.keys(REGISTRATION_DEFAULTS)) if (rest[k] != null) out[k] = rest[k];
  if (!BACKINGS.includes(out.backing)) out.backing = 'auto';
  return out;
}

/**
 * Text and panel layout in a slot, in display uv. surfacePx = the picture's size (body 2048 x 512) so letters keep
 * their shape; measure(text, letterPx) = text width in px (default 0.66 x letter height per character).
 */
export function layoutRegistration(slot, text, { surfacePx = [2048, 512], textHeight = REGISTRATION_DEFAULTS.textHeight, padding = REGISTRATION_DEFAULTS.padding, measure = (t, h) => t.length * 0.66 * h } = {}) {
  const [W, H] = surfacePx, [u0, v0, u1, v1] = slot.rect, slotW = (u1 - u0) * W;
  let letter = (v1 - v0) * H * textHeight, width = measure(String(text), letter);
  const needed = width + 2 * padding * letter;
  if (needed > slotW) { const k = slotW / needed; letter *= k; width *= k; }
  const cx = ((u0 + u1) / 2) * W, cy = ((v0 + v1) / 2) * H, pad = padding * letter;
  const box = [cx - width / 2, cy - letter / 2, cx + width / 2, cy + letter / 2], panel = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
  const toUV = (r) => [r[0] / W, r[1] / H, r[2] / W, r[3] / H];
  return { text: toUV(box), panel: toUV(panel), radius: 0.25, letterHeight: letter / H, letterHeightPx: letter, widthPx: width, panelPx: [panel[2] - panel[0], panel[3] - panel[1]] };
}

/**
 * Paint shares under a rect: sampleAt(u, v) returns mask weights [primary, accent, base] (any scale) at a point of
 * the rect's uv space. Returns { primary, accent, base } (area shares) and dominant (share of samples each paint
 * is the largest in).
 */
export function paintShares(sampleAt, rect, { samples = 48 } = {}) {
  const sum = [0, 0, 0], dom = [0, 0, 0], rows = Math.max(4, Math.round(samples / 4));
  let n = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < samples; i++) {
    const px = sampleAt(rect[0] + (rect[2] - rect[0]) * (i + 0.5) / samples, rect[1] + (rect[3] - rect[1]) * (j + 0.5) / rows);
    if (!px) continue;
    const t = px[0] + px[1] + px[2] || 1;
    for (let c = 0; c < 3; c++) sum[c] += px[c] / t;
    dom[px.indexOf(Math.max(...px))]++; n++;
  }
  if (!n) return { primary: 0, accent: 0, base: 1, dominant: { primary: 0, accent: 0, base: 1 } };
  return { primary: sum[0] / n, accent: sum[1] / n, base: sum[2] / n, dominant: { primary: dom[0] / n, accent: dom[1] / n, base: dom[2] / n } };
}

/** The worst contrast of a text color against every paint that is the largest in >= `present` of the samples. */
export function worstContrast(color, colors, shares, present = 0.03) {
  const paints = ['primary', 'accent', 'base'].filter((p) => (shares.dominant?.[p] ?? shares[p]) >= present);
  if (!paints.length) paints.push('base');
  return Math.min(...paints.map((p) => contrastRatio(color, colors[p])));
}

/** Text color and backing: { backing: 'none' | 'panel', requested, textColor, contrast, panelColor }. */
export function chooseRegistrationStyle({ colors, shares, backing = 'auto', textColor = 'auto', minContrast = REGISTRATION_DEFAULTS.minContrast }) {
  if (!BACKINGS.includes(backing)) backing = 'auto';
  const C = { primary: hexStr(colors.primary), accent: hexStr(colors.accent), base: hexStr(colors.base) };
  const fixed = textColor != null && textColor !== 'auto' ? hexStr(textColor) : null;
  const candidates = [C.primary, C.accent, C.base, '#111111', '#FFFFFF'];
  const pick = (against) => {
    if (fixed) return { color: fixed, contrast: against(fixed) };
    const rated = candidates.map((color) => ({ color, contrast: against(color) }));
    return rated.find((r) => r.contrast >= minContrast) ?? [...rated].sort((a, b) => b.contrast - a.contrast)[0];
  };
  const onPaint = pick((c) => worstContrast(c, C, shares));
  const usePanel = backing === 'panel' || (backing === 'auto' && onPaint.contrast < minContrast);
  if (!usePanel) return { backing: 'none', requested: backing, textColor: onPaint.color, contrast: +onPaint.contrast.toFixed(2), panelColor: null };
  const onPanel = pick((c) => contrastRatio(c, C.base));
  return { backing: 'panel', requested: backing, textColor: onPanel.color, contrast: +onPanel.contrast.toFixed(2), panelColor: C.base };
}
