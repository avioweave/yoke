// calibration.js - a step-by-step calibration that moves on by itself: no Next button. Each step waits until the
// yoke reaches the asked position and is held there about half a second, records it, and advances. Back, Skip and
// Cancel are the only controls. If nothing moves for 10 seconds, a hint says what to do.
// Pure: the page calls update(raw, timeMs) on every frame (even when no report arrives, so the timers run), with
// the raw axis numbers { x, y } (0..1023). Tested with node.
//
//   const cal = createCalibration();
//   every frame:  const s = cal.update(yoke.state.raw, performance.now());
//                 show s.text, s.hint; when s.done: yoke.setCalibration('roll', s.result.roll) ...
//   buttons:      cal.back(), cal.skip(), cal.cancel()

export const CAL_STEPS = [
  { id: 'center', text: 'Let go of the yoke so it rests in the middle, and keep still' },
  { id: 'left', axis: 'x', end: 'min', text: 'Turn the yoke all the way LEFT and hold it there' },
  { id: 'right', axis: 'x', end: 'max', text: 'Turn the yoke all the way RIGHT and hold it there' },
  { id: 'push', axis: 'y', end: 'min', text: 'PUSH the yoke all the way in and hold it there' },
  { id: 'pull', axis: 'y', end: 'max', text: 'PULL the yoke all the way out and hold it there' },
];
export const CAL_DEFAULTS = Object.freeze({
  holdMs: 500,          // how long a position must be held
  steady: 6,            // raw counts of wobble allowed while holding
  endZone: 0.2,         // "at the end": within this share of the full range from 0 or 1023
  centerZone: 0.2,      // "in the middle": within this share of the full range from the middle
  idleMs: 10000,        // no movement for this long shows the hint
  max: 1023,
});

export function createCalibration(options = {}) {
  const o = { ...CAL_DEFAULTS, ...options };
  const mid = o.max / 2;
  let index = 0, done = false, cancelled = false;
  let hold = null;                   // { since, ref: {x, y}, x: [min, max], y: [min, max] }
  let lastRaw = null, lastMoveAt = null, stepAt = null;
  const record = {};                 // step id -> value(s)

  const inPlace = (step, r) => {
    if (step.id === 'center') return Math.abs(r.x - mid) <= o.centerZone * o.max && Math.abs(r.y - mid) <= o.centerZone * o.max;
    const v = r[step.axis];
    return step.end === 'min' ? v <= o.endZone * o.max : v >= o.max - o.endZone * o.max;
  };
  const restart = (t) => { hold = null; stepAt = t; lastMoveAt = t; };
  const advance = (t) => { index++; restart(t); if (index >= CAL_STEPS.length) done = true; };

  function result() {
    const c = record.center;
    const axis = (minId, maxId, key) => {
      const min = record[minId], max = record[maxId], center = c?.[key];
      if (min == null && max == null && center == null) return null;   // everything skipped: keep what you have
      const out = {};
      if (min != null) out.min = min;
      if (max != null) out.max = max;
      if (center != null) out.center = center;
      return out;
    };
    return { roll: axis('left', 'right', 'x'), pitch: axis('push', 'pull', 'y') };
  }

  function state() {
    const step = CAL_STEPS[index];
    const holding = hold ? Math.min(1, (lastT - hold.since) / o.holdMs) : 0;
    const idle = !done && !cancelled && lastMoveAt != null && lastT - lastMoveAt >= o.idleMs;
    return {
      index, step: step?.id ?? null, count: CAL_STEPS.length, text: step?.text ?? '', holding, done, cancelled,
      hint: idle ? `Nothing has moved for ${Math.round(o.idleMs / 1000)} seconds. ${step.text}, or press Skip.` : '',
      recorded: { ...record }, result: done ? result() : null,
    };
  }

  let lastT = 0;
  return {
    /** Feed the current raw axes and the time (ms). Returns the state for the page to show. */
    update(raw, t) {
      lastT = t;
      if (done || cancelled || !raw || raw.x == null) return state();
      if (stepAt == null) restart(t);
      if (lastRaw && (Math.abs(raw.x - lastRaw.x) > 2 || Math.abs(raw.y - lastRaw.y) > 2)) lastMoveAt = t;
      lastRaw = { x: raw.x, y: raw.y };
      const step = CAL_STEPS[index];
      if (!inPlace(step, raw)) { hold = null; return state(); }
      if (!hold || Math.abs(raw.x - hold.ref.x) > o.steady || Math.abs(raw.y - hold.ref.y) > o.steady) {
        hold = { since: t, ref: { ...raw }, x: [raw.x, raw.x], y: [raw.y, raw.y] };
      }
      hold.x = [Math.min(hold.x[0], raw.x), Math.max(hold.x[1], raw.x)];
      hold.y = [Math.min(hold.y[0], raw.y), Math.max(hold.y[1], raw.y)];
      if (t - hold.since >= o.holdMs) {
        if (step.id === 'center') record.center = { x: Math.round((hold.x[0] + hold.x[1]) / 2), y: Math.round((hold.y[0] + hold.y[1]) / 2) };
        else record[step.id] = step.end === 'min' ? hold[step.axis][0] : hold[step.axis][1];
        advance(t);
      }
      return state();
    },
    /** Go back one step (its old recording is dropped). */
    back() { if (cancelled) return state(); if (done) done = false; if (index > 0) index--; delete record[CAL_STEPS[index].id]; restart(lastT); return state(); },
    /** Leave this step's value as it is and go on. */
    skip() { if (!done && !cancelled) advance(lastT); return state(); },
    /** Stop; nothing is applied. */
    cancel() { cancelled = true; return state(); },
    get state() { return state(); },
  };
}
