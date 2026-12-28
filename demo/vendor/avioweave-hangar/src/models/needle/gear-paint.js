// gear-paint.js - what color Needle's wheel fairings and spinner wear (both paint systems: the procedural patterns
// and the AeroWeave mask liveries).
//
// The livery format has no wheel surface, so the rule is ours, and the same for both systems:
//   * gear doors (main inner doors, strut doors, nose doors) and cowl flaps take the skin they close against: they are
//     painted with the body / wing paint mapped where they sit closed (detailed.js, stowMatrix), so the paint lines
//     up with the gear up;
//   * wheel fairings take one scheme color, livery.fairing:
//       'auto' (default)  the dominant scheme color on the lower body near the gear (both sides, from the nose wheel
//                         to just behind the main wheels, keel to 30 % up the side), falling back to base
//       'base' | 'primary' | 'accent'   that scheme color
//       0xRRGGBB / '#RRGGBB'            a fixed color
//   * the spinner, livery.spinner:
//       'auto' (default)  procedural patterns as before: primary on swoosh and two-tone, base on AvioWeave, polished
//                         metal otherwise; a mask livery: the dominant color of its nose picture just behind the
//                         spinner, so the spinner continues the cowl's paint (0.6.2: it was the pattern's metal)
//       'metal'           polished metal;  'base' | 'primary' | 'accent' | a color   painted
import { Z0, Z1, section, sideX, clamp, lerp, wingLE, wingChord } from './shape.js';
import { NOSE_Z, MAIN_S, MAIN_X } from './wells.js';
import { islandOf, islandUV } from './livery-uv.js';
import { atlasUV } from '../../common/livery-design.js';
import { normSlot, FAIRING_MODES, SPINNER_MODES, SLOT_MODES } from './livery.js';
export { normSlot, FAIRING_MODES, SPINNER_MODES, SLOT_MODES };

const MAIN_Z = wingLE(MAIN_S) + MAIN_X * wingChord(MAIN_S);
/** Where 'auto' looks: lower body from the nose wheel to behind the mains, keel .. 30 % of the local height. */
export const GEAR_PAINT_AREA = { z0: NOSE_Z - 0.15, z1: MAIN_Z + 0.35, v0: 0.04, v1: 0.3 };

/** Points on both sides of the lower body in GEAR_PAINT_AREA (model coordinates). */
export function gearPaintPoints(nz = 14, nv = 4) {
  const A = GEAR_PAINT_AREA, pts = [];
  for (let i = 0; i < nz; i++) for (let j = 0; j < nv; j++) {
    const z = lerp(A.z0, A.z1, (i + 0.5) / nz), q = section(z), y = q.bot + lerp(A.v0, A.v1, (j + 0.5) / nv) * (q.top - q.bot);
    for (const side of [-1, 1]) pts.push([side * sideX(z, y), y, z]);
  }
  return pts;
}

const rgbOf = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const pixels = (img) => {
  try {
    if (!img || !img.getContext) return null;
    const d = img.getContext('2d')?.getImageData(0, 0, img.width, img.height)?.data;
    return d && d.length === img.width * img.height * 4 ? { d, w: img.width, h: img.height } : null;
  } catch { return null; }
};

/**
 * The dominant scheme slot ('base' | 'primary' | 'accent') on the lower body near the gear, or null when the paint
 * can't be read (no canvas, e.g. in Node). design + atlas: a mask livery; else the procedural paint canvas.
 */
export function dominantGearSlot({ colors, paintImage = null, design = null, atlas = null }) {
  const pts = gearPaintPoints(), count = { base: 0, primary: 0, accent: 0 };
  if (design && atlas) {
    const px = pixels(atlas.image); if (!px) return null;
    for (const [x, y, z] of pts) {
      const [asset, u, v] = islandUV(islandOf('skin', x, y, z), x, y, z), t = atlasUV(asset, u, v);
      const i = (Math.min(px.h - 1, Math.round(t[1] * (px.h - 1))) * px.w + Math.min(px.w - 1, Math.round(t[0] * (px.w - 1)))) * 4;
      const w = { primary: px.d[i], accent: px.d[i + 1], base: px.d[i + 2] };   // mask: R primary, G accent, B base
      count[Object.keys(w).reduce((a, b) => (w[b] > w[a] ? b : a))]++;
    }
  } else {
    const px = pixels(paintImage); if (!px) return null;
    const ref = SLOT_MODES.map((k) => [k, rgbOf(colors[k])]);
    for (const [, y, z] of pts) {
      const q = section(z), u = clamp((z - Z0) / (Z1 - Z0)), v = clamp((y - q.bot) / (q.top - q.bot));
      const i = (Math.round((1 - v) * (px.h - 1)) * px.w + Math.round(u * (px.w - 1))) * 4, c = [px.d[i], px.d[i + 1], px.d[i + 2]];
      count[ref.reduce((a, b) => (dist2(b[1], c) < dist2(a[1], c) ? b : a))[0]]++;
    }
  }
  // the most samples; a tie goes to base, then primary
  return ['base', 'primary', 'accent'].reduce((a, b) => (count[b] > count[a] ? b : a));
}

/** The dominant slot of a mask livery's nose picture just behind the spinner (its first 8 % forward -> aft). */
export function noseFrontSlot(design, atlas) {
  const px = pixels(atlas?.image); if (!px) return null;
  const count = { base: 0, primary: 0, accent: 0 };
  for (let i = 0; i < 6; i++) for (let j = 0; j < 12; j++) {
    for (const key of ['nose.left', 'nose.right']) {
      let su = (i + 0.5) / 6 * 0.08, sv = 0.06 + (j + 0.5) / 12 * 0.88;
      if (key === 'nose.right' && design.surfaces?.[key]) {   // display -> source for the mirrored side
        const s = design.surfaces[key]; if (s.flipU) su = 1 - su;
      }
      const t = atlasUV('nose', su, sv), k = (Math.min(px.h - 1, Math.round(t[1] * (px.h - 1))) * px.w + Math.min(px.w - 1, Math.round(t[0] * (px.w - 1)))) * 4;
      const w = { primary: px.d[k], accent: px.d[k + 1], base: px.d[k + 2] };
      count[Object.keys(w).reduce((a, b) => (w[b] > w[a] ? b : a))]++;
    }
  }
  return ['base', 'primary', 'accent'].reduce((a, b) => (count[b] > count[a] ? b : a));
}
/** The color slot the fairings wear ('base' for a fixed color): their paint finish follows it. */
export function fairingSlot(livery, paint = {}) {
  const mode = normSlot(livery.fairing, FAIRING_MODES);
  if (typeof mode === 'number') return 'base';
  return mode !== 'auto' ? mode : (dominantGearSlot({ colors: livery.colors, ...paint }) || 'base');
}
/** The fairing color for a livery (see the rule above). */
export function fairingColor(livery, paint = {}) {
  const mode = normSlot(livery.fairing, FAIRING_MODES), c = livery.colors;
  if (typeof mode === 'number') return mode;
  if (mode !== 'auto') return c[mode];
  return c[dominantGearSlot({ colors: c, ...paint }) || 'base'];
}
/** The spinner color (null = polished metal); `auto` is the pattern's own rule (partColors). */
export function spinnerColor(livery, auto, { design = null, atlas = null } = {}) {
  const mode = normSlot(livery.spinner, SPINNER_MODES), c = livery.colors;
  if (typeof mode === 'number') return mode;
  if (mode === 'metal') return null;
  if (mode === 'auto') return design ? c[noseFrontSlot(design, atlas) || 'base'] : auto;
  return c[mode];
}
