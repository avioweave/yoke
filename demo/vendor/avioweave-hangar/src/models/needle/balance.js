// balance.js - Needle's mass and balance: a simple, documented build-up of component masses and their positions, the
// center of gravity in % of the mean aerodynamic chord (MAC), the tip-back angle over the main wheels and the share of
// weight on the nose wheel. Pure math, node tested. The masses are generic estimates for a light four-seat
// retractable single (see the README table for the sources and assumptions), not data for any real airplane.
import { WING, wingChord, wingLE, section, STAB, FIN, Z0, SPINNER } from './shape.js';
import { MAIN_S, MAIN_X, NOSE_Z } from './wells.js';
import { SEATS } from './cabin.js';

export const OCCUPANT_KG = 77;            // FAA standard adult (AC 120-27F, 170 lb summer weight)
export const FUEL = { fullKg: 130, minKg: 25, s: 1.5, x: 0.3 };   // 180 L of avgas (0.72 kg/L) in the inboard wings; min = 30 min reserve

/** The mean aerodynamic chord of the straight-tapered wing: length, span station and leading edge z. */
export function mac() {
  const cr = wingChord(0), ct = wingChord(WING.span), l = ct / cr;
  const len = (2 / 3) * cr * (1 + l + l * l) / (1 + l), s = (WING.span / 3) * (1 + 2 * l) / (1 + l);
  return { len, s, le: wingLE(s) };
}
const chordZ = (s, x) => wingLE(s) + x * wingChord(s);

/** Fixed components: [name, kg, z (model frame, nose toward -z), y]. */
export function components() {
  const m = mac();
  return [
    ['propeller and spinner', 25, SPINNER.z - 0.14, 1.25],
    ['engine (dry, with accessories)', 150, Z0 + 0.5, 1.22],
    ['engine mount, cowl, firewall, oil', 30, Z0 + 0.9, 1.2],
    ['fuselage structure and interior', 130, -0.3, 1.25],
    ['wing structure', 135, m.le + 0.4 * m.len, 1.05],
    ['tail surfaces', 32, (STAB.le(0.8) + FIN.le(0.6)) / 2 + 0.25, 1.6],
    ['main gear', 40, chordZ(MAIN_S, MAIN_X), 0.75],
    ['nose gear', 18, NOSE_Z, 0.65],
    ['avionics and systems', 20, -2.0, 1.3],
    ['battery (aft, in the tail cone, for balance)', 15, 2.6, 1.3],
  ];
}

/**
 * Center of gravity for a loading: occupants 1..4 (pilot, front passenger, two in the back) and fuel 'full' | 'min'.
 * Returns { kg, z, y, pctMAC }.
 */
export function cg({ occupants = 1, fuel = 'full' } = {}) {
  const items = components().map(([, kg, z, y]) => ({ kg, z, y }));
  const seats = [SEATS[0], SEATS[1], [null, -0.2, SEATS[2][2]], [null, 0.2, SEATS[2][2]]];
  for (let i = 0; i < occupants; i++) items.push({ kg: OCCUPANT_KG, z: seats[i][2], y: 1.35 });
  items.push({ kg: fuel === 'full' ? FUEL.fullKg : FUEL.minKg, z: chordZ(FUEL.s, FUEL.x), y: 1.0 });
  const kg = items.reduce((a, b) => a + b.kg, 0), z = items.reduce((a, b) => a + b.kg * b.z, 0) / kg, y = items.reduce((a, b) => a + b.kg * b.y, 0) / kg;
  const m = mac();
  return { kg, z, y, pctMAC: 100 * (z - m.le) / m.len };
}

/** The four standard loadings, with tip-back angle and nose-wheel share for each (groundY: where the tires touch). */
export function balanceReport(groundY, mainZ = chordZ(MAIN_S, MAIN_X), noseZ = NOSE_Z) {
  const out = [];
  for (const occupants of [1, 4]) for (const fuel of ['full', 'min']) {
    const c = cg({ occupants, fuel });
    const tipBack = Math.atan2(mainZ - c.z, c.y - groundY) * 180 / Math.PI;
    const nose = (mainZ - c.z) / (mainZ - noseZ);
    out.push({ occupants, fuel, kg: Math.round(c.kg), pctMAC: +c.pctMAC.toFixed(1), tipBackDeg: +tipBack.toFixed(1), noseShare: +(100 * nose).toFixed(1) });
  }
  return out;
}
export { Z0, section };
