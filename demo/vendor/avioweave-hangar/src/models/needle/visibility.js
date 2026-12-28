// visibility.js - which of Needle's outside lights a viewer can see, and how strongly: each light shines only into
// its real coverage (14 CFR 23.1385-23.1401: the left red and right green nav lights forward through 110 degrees to
// their own side, the white tail light 140 degrees aft, the anticollision strobes and beacon all round), and the
// airframe hides a light behind the wing, the fuselage, the tail or (from the cockpit) behind the seat backs and the
// pilot's own head. Pure math over a low-poly proxy of the airframe (shape.js), node tested; detailed.js scales each
// light's halo by it every frame.
import { insideHull, CABIN, glassY, WING, wingLE, wingChord, wingSurfaceY, wingY, STAB, ELEV, FIN, RUDDER, sideX } from './shape.js';
import { finThickness, BEACON_X } from './lights.js';

import { coverageOf, makeLightVisibility } from '../../common/light-visibility.js';
/** Coverage of each light, horizontal angles in degrees. */
export const LIGHT_COVERAGE = {
  navLeft: { type: 'nav', side: -1, to: 110 }, navRight: { type: 'nav', side: 1, to: 110 },
  tail: { type: 'aft', half: 70 },
  strobeLeft: { type: 'wide', side: -1 }, strobeRight: { type: 'wide', side: 1 },
  strobeTail: { type: 'aft', half: 110 },
  beacon: { type: 'all' },
  landing: { type: 'cone', half: 22 }, taxi: { type: 'cone', half: 40 },
};
/** 0..1: how much of the light reaches direction d (unit vector from the lamp toward the viewer, model frame). */
export const coverage = (name, d) => coverageOf(LIGHT_COVERAGE[name], d);

/** The cabin, where the eye is in a cockpit view: inside the body, within the canopy's footprint, above the floor. */
export function inCabin(p) {
  const e = (p.x / CABIN.hx) ** 2 + ((p.z - CABIN.zc) / CABIN.hz) ** 2;
  return e < 1 && p.y > 0.98 && p.y < glassY(p.x, p.z);
}
/** Solid parts of the airframe proxy (the cabin's glass counts as clear). */
export function solidAt(p) {
  const s = Math.abs(p.x);
  if (insideHull(p.x, p.y, p.z, 0.01) && !inCabin(p)) return 'fuselage';
  if (s > 0.3 && s <= WING.span) {
    const cx = (p.z - wingLE(s)) / wingChord(s);
    if (cx > 0 && cx < 1 && p.y > wingSurfaceY(s, cx, false) && p.y < wingSurfaceY(s, cx, true)) return 'wing';
  }
  const ss = s - STAB.x0;
  if (ss >= 0 && ss <= STAB.span) {
    const le = STAB.le(ss), te = ELEV.le(ss) + ELEV.chord(ss), c = te - le;
    if (p.z > le && p.z < te && Math.abs(p.y - STAB.y) < 0.5 * STAB.t * c) return 'stabilizer';
  }
  const fs = p.y - FIN.y;
  if (fs >= 0 && fs <= FIN.span) {
    const le = FIN.le(fs), te = RUDDER.le(fs) + RUDDER.chord(fs), c = te - le;
    if (p.z > le && p.z < te && Math.abs(p.x) < 0.5 * FIN.t * c) return 'fin';
  }
  return null;
}
const VIS = makeLightVisibility({ coverage: LIGHT_COVERAGE, solidAt: (p) => solidAt(p), inCabin: (p) => inCabin(p) });
/** What blocks the line from the lamp to the eye (null = clear). The first few cm at the lamp are its own mount. */
export const blocker = VIS.blocker;
/**
 * How much of a light's halo the viewer sees: { k (0..1), cockpit (the eye is in the cabin), why }.
 * In the cockpit, lights behind the pilot (more than 100 degrees from straight ahead) are hidden by the seat backs,
 * headrests and the pilot's own head; the wingtip lights the pilot can see out of the side show only dimly.
 */
export const lightVisibility = VIS.lightVisibility;

/** Where each light's lamp is, model frame, controls at rest (the same places detailed.js and low.js use). */
export function lampPositions() {
  const tipZ = (k) => wingLE(WING.span) + k * wingChord(WING.span);
  return {
    navLeft: { x: -WING.span - 0.02, y: wingY(WING.span), z: tipZ(0.12) - 0.03 }, navRight: { x: WING.span + 0.02, y: wingY(WING.span), z: tipZ(0.12) - 0.03 },
    strobeLeft: { x: -WING.span - 0.01, y: wingY(WING.span) + 0.01, z: tipZ(0.58) }, strobeRight: { x: WING.span + 0.01, y: wingY(WING.span) + 0.01, z: tipZ(0.58) },
    tail: { x: 0, y: 1.48, z: 3.93 }, strobeTail: { x: 0, y: 1.64, z: 3.97 },
    beacon: { x: 0, y: FIN.y + FIN.span + 0.025, z: FIN.le(FIN.span) + BEACON_X * FIN.chord(FIN.span) },
  };
}
/** The pilot's eye (left seat) and a rear passenger's eye, model frame. */
export const EYES = { pilot: { x: -0.21, y: 1.98, z: -0.98 }, passenger: { x: 0.2, y: 1.92, z: -0.2 } };
export { finThickness, sideX };
