// registration-look.js - where Needle's tail number goes and how it looks (AvioWeave Liveries "registration slot"
// interface v1, src/common/registration.js), for both paint systems:
//   * a mask livery: the design's slot (record.registration, or its bodyID box) on the body picture;
//   * the procedural patterns: a fixed slot between the wing and the stabilizer (PROCEDURAL_SLOT).
// The text color and the backing (none / auto / panel) come from the contrast rule against the paint actually
// under the letters, read from the mask (design) or the paint canvas (patterns). livery.backing / livery.textColor
// override the design's defaults.
//
// One deliberate difference from the interface's "lay out in picture pixels": the layout runs in meters on the
// airplane (the body picture is stretched about 2:1 along the fuselage), so the letters keep their real shape. The
// slot, the contrast rule and the tight panel are as specified.
// Drawing order: paint, then the registration (and its panel); the surface-detail seam layer (0.6.3) goes on top.
import { Z0, Z1, section, clamp } from './shape.js';
import { NOSE_END } from './livery-uv.js';
import { ATLAS, atlasUV, sourceUV } from '../../common/livery-design.js';
import { registrationSlots, layoutRegistration, paintShares, chooseRegistrationStyle, REGISTRATION_DEFAULTS, CAP_HEIGHT } from '../../common/registration.js';

/** The procedural patterns' slot, in fuselage paint uv (u = Z0 -> Z1, v = roof -> keel). */
export const PROCEDURAL_SLOT = { za: 0.75, zb: 2.6, v0: 0.38, v1: 0.78 };
const FONT = (px) => `700 ${px}px system-ui, Arial, sans-serif`;
let probe = null;
const measure = (text, h) => {
  try {
    probe ||= typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    if (probe) { probe.font = FONT(100); const w = probe.measureText(text).width; if (w > 0) return w / 100 * (h / CAP_HEIGHT); }
  } catch { /* no canvas */ }
  return text.length * 0.66 * h;
};
const pixels = (img) => {
  try { const d = img?.getContext?.('2d')?.getImageData(0, 0, img.width, img.height)?.data; return d && d.length === img.width * img.height * 4 ? { d, w: img.width, h: img.height } : null; } catch { return null; }
};
const rgbOf = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

/**
 * { text, style, layout (meters, display uv), place: { za, zb, v0, v1 } for the marks geometry (both sides),
 *   sizeM: [w, h] of the drawn rectangle in meters }
 */
export function registrationLook({ livery, design = null, atlas = null, paintImage = null }) {
  const text = livery.registration, colors = livery.colors;
  let reg, slot, zOf, sampleAt, toSource;
  if (design) {
    reg = design.registration || registrationSlots(design);
    slot = reg.slots['body.left'] || { rect: [0.46, 0.23, 0.81, 0.73] };
    toSource = (u, v) => sourceUV(design, 'body.left', u, v);
    zOf = (su) => NOSE_END + clamp(su) * (Z1 - NOSE_END);
    const px = pixels(atlas?.image);
    sampleAt = px ? (u, v) => {
      const [su, sv] = toSource(u, v), t = atlasUV('body', su, sv);
      const i = (Math.min(px.h - 1, Math.round(t[1] * (px.h - 1))) * px.w + Math.min(px.w - 1, Math.round(t[0] * (px.w - 1)))) * 4;
      return [px.d[i], px.d[i + 1], px.d[i + 2]];
    } : () => null;
  } else {
    reg = { ...REGISTRATION_DEFAULTS };
    const S = PROCEDURAL_SLOT, u = (z) => (z - Z0) / (Z1 - Z0);
    slot = { rect: [u(S.za), S.v0, u(S.zb), S.v1] };
    toSource = (a, b) => [a, b];
    zOf = (su) => Z0 + clamp(su) * (Z1 - Z0);
    const px = pixels(paintImage), ref = ['primary', 'accent', 'base'].map((k) => rgbOf(colors[k]));
    sampleAt = px ? (a, b) => {
      const i = (Math.round(clamp(b) * (px.h - 1)) * px.w + Math.round(clamp(a) * (px.w - 1))) * 4, c = [px.d[i], px.d[i + 1], px.d[i + 2]];
      const d = ref.map((r) => (r[0] - c[0]) ** 2 + (r[1] - c[1]) ** 2 + (r[2] - c[2]) ** 2), k = d.indexOf(Math.min(...d));
      return [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0];
    } : () => null;
  }
  // lay out in millimeters on the airplane: the slot's surface is the body's length by the local height
  const [r0, , r2] = slot.rect, zc = (zOf(toSource(r0, 0.5)[0]) + zOf(toSource(r2, 0.5)[0])) / 2, q = section(zc);
  const span = design ? Z1 - NOSE_END : Z1 - Z0;
  const surfacePx = [span * 1000, (q.top - q.bot) * 1000];
  const layout = layoutRegistration(slot, text, { surfacePx, textHeight: reg.textHeight, padding: reg.padding, measure });
  const shares = paintShares(sampleAt, layout.text);
  const backing = livery.backing && livery.backing !== 'default' ? livery.backing : reg.backing;
  const textColor = livery.textColor && livery.textColor !== 'auto' ? livery.textColor : reg.textColor;
  const style = chooseRegistrationStyle({ colors, shares, backing, textColor, minContrast: reg.minContrast });
  // the drawn rectangle: the panel (letters and padding) in source uv, as body stations and roof -> keel fractions
  const [a, b] = [toSource(layout.panel[0], layout.panel[1]), toSource(layout.panel[2], layout.panel[3])];
  const za = zOf(Math.min(a[0], b[0])), zb = zOf(Math.max(a[0], b[0]));
  const place = { za, zb, v0: Math.min(a[1], b[1]), v1: Math.max(a[1], b[1]) };
  const sizeM = [(layout.panel[2] - layout.panel[0]) * span, (layout.panel[3] - layout.panel[1]) * (q.top - q.bot)];
  return { text, style, layout, place, sizeM, shares, slot: slot.rect, letterM: layout.letterHeight * (q.top - q.bot) };
}

/** The registration picture for registrationLook(): the panel (if any) and the letters, filling the canvas. */
export function drawRegistration(canvasFn, look) {
  const [wm, hm] = look.sizeM, k = Math.min(1600, 512 / Math.max(wm, 1e-3)), W = Math.max(64, Math.round(wm * k)), Hc = Math.max(16, Math.round(hm * k));
  const c = canvasFn(W, Hc), g = c.getContext('2d');
  g.clearRect(0, 0, W, Hc);
  const L = look.layout, ph = L.panel[3] - L.panel[1], pad = ((ph - (L.text[3] - L.text[1])) / 2 / ph) * Hc;   // the panel = the text box + padding
  if (look.style.backing === 'panel') {
    const r = 0.25 * Hc;
    g.fillStyle = look.style.panelColor; g.beginPath();
    if (g.roundRect) g.roundRect(0, 0, W, Hc, r); else g.rect(0, 0, W, Hc);
    g.fill();
  }
  const letter = Hc - 2 * pad;
  g.font = FONT(letter / CAP_HEIGHT); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = look.style.textColor;
  g.fillText(look.text, W / 2, Hc - pad, W - 2 * pad * 0.5);
  return c;
}
