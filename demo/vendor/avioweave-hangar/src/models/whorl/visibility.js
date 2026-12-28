// visibility.js - which of Whorl's outside lights a viewer sees, and how strongly (the shared rule in
// src/common/light-visibility.js over Whorl's own airframe proxy). Rotorcraft position lights follow 14 CFR
// 27.1385-27.1401: red on the left and green on the right, each forward through 110 degrees to its own side, a white
// tail light 140 degrees aft; the red anticollision beacons (top of the fin, under the belly) and the white strobes on
// the stabilizer tips cover all round. Pure math, node tested.
import { makeLightVisibility } from '../../common/light-visibility.js';
import { section, COWL, FIN, STAB, Z0, Z1, CABIN_ZONE } from './shape.js';

export const WHORL_COVERAGE = {
  navLeft: { type: 'nav', side: -1, to: 110 }, navRight: { type: 'nav', side: 1, to: 110 },
  tail: { type: 'aft', half: 70 },
  strobeLeft: { type: 'wide', side: -1 }, strobeRight: { type: 'wide', side: 1 },
  beacon: { type: 'up', half: 100 }, beaconBelly: { type: 'down', half: 100 },
  landing: { type: 'cone', half: 25 },
};
const inBody = (p, m = 0.01) => {
  if (p.z < Z0 || p.z > Z1) return false;
  const q = section(p.z), yc = (q.top + q.bot) / 2, hh = (q.top - q.bot) / 2 - m, hw = q.hw - m;
  if (hw <= 0 || hh <= 0) return false;
  return Math.pow(Math.abs(p.x) / hw, q.exp) + Math.pow(Math.abs(p.y - yc) / hh, q.exp) < 1;
};
/** The cabin, where an eye is in a cockpit or cabin view. */
export function inCabin(p) { return p.z > CABIN_ZONE.z0 && p.z < CABIN_ZONE.z1 && p.y > CABIN_ZONE.floor && inBody(p, 0.03); }
/** Solid parts of the airframe proxy: the body (the cabin is glass above its window line), the cowling, fin, stabilizer. */
export function solidAt(p) {
  if (inBody(p)) {
    if (p.z < CABIN_ZONE.z1) { const q = section(p.z); if ((p.y - q.bot) / (q.top - q.bot) > 0.45) return null; }
    return 'body';
  }
  if (p.z > COWL.z0 && p.z < COWL.z1 && Math.abs(p.x) < COWL.hw * 0.9 && p.y > COWL.y0 - 0.05 && p.y < COWL.top - 0.03) return 'cowling';
  if (p.y > FIN.bottom && p.y < FIN.top && Math.abs(p.x) < 0.04) {   // the fin: swept, its chord shrinking upward (build.js)
    const t = (p.y - FIN.bottom) / (FIN.top - FIN.bottom), le = FIN.z0 + (p.y - FIN.bottom) * FIN.sweep * 0.55, ch = 0.82 + (0.42 - 0.82) * t;
    if (p.z > le && p.z < le + ch) return 'fin';
  }
  if (Math.abs(p.z - STAB.z - STAB.chord * 0.4) < STAB.chord * 0.5 && Math.abs(p.y - STAB.y) < 0.035 && Math.abs(p.x) < STAB.half) return 'stabilizer';
  return null;
}
const VIS = makeLightVisibility({ coverage: WHORL_COVERAGE, solidAt, inCabin });
export const lightVisibility = VIS.lightVisibility;
export const blocker = VIS.blocker;
/** The pilot's eye (right seat: helicopters are flown from the right), the left front seat and a rear seat. */
export const EYES = { pilot: { x: 0.34, y: 1.76, z: -1.02 }, copilot: { x: -0.34, y: 1.76, z: -1.02 }, rear: { x: 0.32, y: 1.72, z: 0.2 } };
