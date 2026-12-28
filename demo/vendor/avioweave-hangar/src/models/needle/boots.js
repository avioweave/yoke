// boots.js - where Needle's de-ice boots are: the front of the wings, the stabilizer and the fin. One description
// shared by every level of detail (detailed.js inflates them; low.js bakes them flat), so the black leading-edge
// band covers the same chord fraction and span at every distance.
import * as THREE from 'three';
import { lerp, foilLoop, WING, wingChord, wingLE, wingY, wingT, twistDy, STAB, FIN } from './shape.js';

/** Chord fraction the boots reach back to, and their span ranges. */
export const BOOTS = {
  wing: { s0: 0.9, s1: WING.tipStart - 0.05, x: 0.07 },
  stab: { s0: 0.2, s1: 1.55, x: 0.08 },
  fin: { s0: 0.15, s1: FIN.span - 0.12, x: 0.08 },
  lift: 0.003,      // how far outside the skin they sit (m)
};

/**
 * Rings for each boot: [{ part, side, rings }]. rows = stations along the span, n = points round the foil (only the
 * front part, x < BOOTS.*.x, is kept).
 */
export function bootRings({ rows = 6, n = 40 } = {}) {
  const out = [], L = BOOTS.lift;
  for (const side of [-1, 1]) {
    const w = BOOTS.wing, rings = [];
    for (let i = 0; i <= rows; i++) {
      const s = lerp(w.s0, w.s1, i / rows), c = wingChord(s), le = wingLE(s);
      const loop = foilLoop(wingT(s), 0.02, 0, 1, n).filter(([x]) => x < w.x);
      rings.push(loop.map(([x, y]) => new THREE.Vector3(side * s, wingY(s) + y * c * 1.02 + twistDy(s, x, c) + (y > 0 ? L : -L), le + x * c - L)));
    }
    out.push({ part: 'wing', side, rings });
    const t = BOOTS.stab, sr = [];
    for (let i = 0; i <= Math.max(2, rows >> 1); i++) {
      const s = lerp(t.s0, t.s1, i / Math.max(2, rows >> 1)), c = STAB.chord(s);
      sr.push(foilLoop(STAB.t, 0, 0, 1, n).filter(([x]) => x < t.x).map(([x, y]) => new THREE.Vector3(side * (STAB.x0 + s), STAB.y + y * c * 1.08, STAB.le(s) + x * c - 0.004)));
    }
    out.push({ part: 'stab', side, rings: sr });
  }
  const f = BOOTS.fin, fr = [];
  for (let i = 0; i <= Math.max(2, rows >> 1); i++) {
    const s = lerp(f.s0, f.s1, i / Math.max(2, rows >> 1)), c = FIN.chord(s);
    fr.push(foilLoop(FIN.t, 0, 0, 1, n).filter(([x]) => x < f.x).map(([x, y]) => new THREE.Vector3(y * c * 1.08, FIN.y + s, FIN.le(s) + x * c - 0.004)));
  }
  out.push({ part: 'fin', side: 0, rings: fr });
  return out;
}
