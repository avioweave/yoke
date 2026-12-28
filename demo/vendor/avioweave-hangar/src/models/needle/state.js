// state.js - what Needle's update(state, dt) accepts, cleaned up and clamped, how the moving parts travel toward what
// was asked, the two visual modes, the light flash timing and the de-ice boot cycle. Pure math: no three.js, no page,
// so it is unit tested on its own.
//
//   state = {
//     gear:     { nose, left, right }   1 = down and locked, 0 = up (in between = moving); default all down
//     rpm:      propeller turns a minute (0 = stopped; above ~300 the blades blur into a disc)
//     lights:   { nav, beacon, strobe, taxi, landing, panel }   true / false
//     blink:    true = the beacon and strobes flash at real rates (FLASH below); false (default) = steady glow
//     avionics: true = both avionics buses on (the radios' red displays glow in the cabin)
//     avionicsBus1 / avionicsBus2: each bus on its own (bus 1 = the upper radio stack: COM/NAV 1, transponder; bus 2 =
//       the lower: COM/NAV 2, audio panel, autopilot); unset ones follow `avionics`
//     pitotHeat: true / false (a real heated pitot tube shows nothing; only demo mode draws a glow)
//     deIce:    true = the rubber boots on the wing and tail leading edges inflate and deflate in a cycle
//     propHeat: true = the propeller's electric heater boots are on (demo mode: the blades' boots glow blue, and a
//               blue ring on the blur disc; sim mode: plain black boots, like a real airplane)
//     cowlOpen: 0 closed .. 1 open (a boolean works too)
//     cabinBright: scales the cabin lights (e.g. 2 in daylight), default 1
//     controls: { aileron, elevator, rudder }   -1 .. 1: aileron + = roll right, elevator + = nose up (stick back),
//               rudder + = nose right
//     flaps:    0 up .. 1 fully down
//     trim:     -1 .. 1 elevator trim, + = nose up (the tab moves the other way to the elevator it trims)
//     canopy:   0 shut .. 1 open: the sliding glass hood rolls back (about 2 s for the full travel)
//     doors:    the older name: a number, { cabin } or { left, right } opens the canopy as far as the largest
//     instant:  true = jump straight to the asked positions (no travel time), e.g. for the first frame
//   }
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const num = (x, fallback) => (typeof x === 'boolean' ? +x : Number.isFinite(x) ? x : fallback);
const unit = (x, fallback = 0) => clamp(num(x, fallback));
const signed = (x) => clamp(num(x, 0), -1, 1);

// How far each part can move, in degrees, and how fast it travels (fraction of full travel per second).
// trimElevatorDeg: how far the elevator itself settles when trimmed all the way (the tab holds it there).
export const LIMITS = { flapDeg: 30, aileronDeg: 18, elevatorDeg: 22, rudderDeg: 25, trimTabDeg: 20, trimElevatorDeg: 5, doorDeg: 68, cowlDeg: 34 };
export const RATES = { cowl: 2, flaps: 1 / 3, controls: 3, trim: 1.5, doors: 0.9, canopy: 0.5 };

// The two visual modes every hangar model has.
//   sim:  realistic only (what you would see on the real airplane)
//   demo: extra visuals that help explain it: pitot heat glows, de-ice glows blue, the trim tab and control surfaces
//         swing DEMO_SWING times further so the motion is easy to see, and a part that just changed is outlined
export const MODES = ['sim', 'demo'];
export const normMode = (m) => (MODES.includes(m) ? m : 'sim');
export const DEMO_SWING = 1.5;

export const LIGHT_NAMES = ['nav', 'beacon', 'strobe', 'taxi', 'landing', 'panel'];

/** Fill in defaults and clamp everything to its range. Never throws, whatever it is given. */
export function normState(s = {}) {
  s = s && typeof s === 'object' ? s : {};
  const g = s.gear && typeof s.gear === 'object' ? s.gear : {};
  const L = s.lights && typeof s.lights === 'object' ? s.lights : {};
  const c = s.controls && typeof s.controls === 'object' ? s.controls : {};
  let doors;
  if (typeof s.doors === 'number' || typeof s.doors === 'boolean') doors = { left: unit(s.doors), right: unit(s.doors) };
  else {
    const d = s.doors && typeof s.doors === 'object' ? s.doors : {};
    const both = d.cabin;
    doors = { left: unit(d.left ?? both), right: unit(d.right ?? both) };
  }
  return {
    gear: { nose: unit(g.nose, 1), left: unit(g.left, 1), right: unit(g.right, 1) },
    rpm: Math.max(0, num(s.rpm, 0)),
    lights: Object.fromEntries(LIGHT_NAMES.map((k) => [k, !!L[k]])),
    blink: !!s.blink,
    ...avionicsBuses(s), pitotHeat: !!s.pitotHeat, deIce: !!s.deIce, propHeat: !!s.propHeat,
    cowlOpen: unit(s.cowlOpen),
    cabinBright: Math.max(0, num(s.cabinBright, 1)),
    controls: { aileron: signed(c.aileron), elevator: signed(c.elevator), rudder: signed(c.rudder) },
    flaps: unit(s.flaps), trim: signed(s.trim), doors,
    // the sliding canopy; `doors` (the gull-wing doors of 0.1) still opens it
    canopy: Math.max(unit(s.canopy), doors.left, doors.right),
    instant: !!s.instant,
  };
}

/** Move `from` toward `to` by at most rate * dt. */
export const approach = (from, to, rate, dt) => from + clamp(to - from, -rate * Math.max(0, dt), rate * Math.max(0, dt));

/** Where the moving parts are now: a fresh motion record, all at rest (closed, up, centered). */
export const restMotion = () => ({ cowl: 0, flaps: 0, aileron: 0, elevator: 0, rudder: 0, trim: 0, doorLeft: 0, doorRight: 0, canopy: 0 });

/** One step of travel toward the normalized state `n` (from normState). Returns a new motion record. */
export function stepMotion(m, n, dt) {
  const go = (from, to, rate) => (n.instant ? to : approach(from, to, rate, dt));
  return {
    cowl: go(m.cowl, n.cowlOpen, RATES.cowl),
    flaps: go(m.flaps, n.flaps, RATES.flaps),
    aileron: go(m.aileron, n.controls.aileron, RATES.controls),
    elevator: go(m.elevator, n.controls.elevator, RATES.controls),
    rudder: go(m.rudder, n.controls.rudder, RATES.controls),
    trim: go(m.trim, n.trim, RATES.trim),
    doorLeft: go(m.doorLeft, n.doors.left, RATES.doors),
    doorRight: go(m.doorRight, n.doors.right, RATES.doors),
    canopy: go(m.canopy ?? 0, n.canopy, RATES.canopy),
  };
}

/**
 * Surface angles in degrees from a motion record. The elevator settles a little toward the trim (nose-up trim lifts
 * its trailing edge) and the tab moves the other way. Demo mode swings the trim tab and control surfaces DEMO_SWING
 * times further so the motion is easy to see; sim mode shows the real angles. Flaps are never exaggerated.
 */
export function surfaceAngles(m, mode = 'sim') {
  const k = mode === 'demo' ? DEMO_SWING : 1;
  const elevator = clamp(m.elevator * LIMITS.elevatorDeg + m.trim * LIMITS.trimElevatorDeg, -LIMITS.elevatorDeg, LIMITS.elevatorDeg);
  return {
    aileron: m.aileron * LIMITS.aileronDeg * k,
    elevator: elevator * k,
    rudder: m.rudder * LIMITS.rudderDeg * k,
    tab: m.trim * LIMITS.trimTabDeg * k,
    flaps: m.flaps * LIMITS.flapDeg,
  };
}

// ------------------------------------------------------------------ light flashes
// US certification rules ask an airplane's anticollision lights (the red beacon and the white strobes) to flash
// 40 to 100 times a minute (14 CFR 23.1401(c) as it read before 2017; 14 CFR 25.1401(c) today). Picked here:
//   beacon: one red flash every 1.2 s = 50 a minute (a rotating beacon seen from one side looks like this)
//   strobe: a white double flash every 1.0 s = 60 a minute (two 50 ms flashes 130 ms apart)
export const FLASH = {
  beacon: { period: 1.2, flashes: [[0, 0.2]] },
  strobe: { period: 1.0, flashes: [[0, 0.05], [0.13, 0.18]] },
};
/** Flash cycles a minute of a light kind. */
export const flashesPerMinute = (kind) => 60 / FLASH[kind].period;

/** Is a flashing light lit at time t (seconds)? Steady (always true) when blink is off, and for other kinds. */
export function flashOn(kind, t, blink = true) {
  const f = FLASH[kind];
  if (!blink || !f) return true;
  const p = ((t % f.period) + f.period) % f.period;
  return f.flashes.some(([a, b]) => p >= a && p < b);
}

// ------------------------------------------------------------------ de-ice boots
// Pneumatic de-ice boots: rubber strips on the leading edges with tubes inside. Air pumped into the tubes swells them
// for a few seconds and cracks the ice off, then they are sucked flat again. Real systems wait a minute or more
// between cycles; the model repeats every BOOT_CYCLE.period seconds so you can watch it.
export const BOOT_CYCLE = { period: 6, rise: 0.4, hold: 1.6, fall: 0.4 };
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
/** How swollen the boots are, 0 flat .. 1 fully inflated, `t` seconds after de-ice was switched on. */
export function bootInflation(t) {
  if (!(t >= 0)) return 0;
  const { period, rise, hold, fall } = BOOT_CYCLE, p = t % period;
  if (p < rise) return ease(p / rise);
  if (p < rise + hold) return 1;
  if (p < rise + hold + fall) return 1 - ease((p - rise - hold) / fall);
  return 0;
}

/** The two avionics buses from a state: avionicsBus1 / avionicsBus2 win; unset ones follow `avionics`. */
export function avionicsBuses(s = {}) {
  const b1 = s.avionicsBus1 ?? !!s.avionics, b2 = s.avionicsBus2 ?? !!s.avionics;
  return { avionics: !!(b1 || b2), avionicsBus1: !!b1, avionicsBus2: !!b2 };
}
