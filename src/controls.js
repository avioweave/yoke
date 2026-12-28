// controls.js - from the 35 raw buttons to named controls: the ignition key position, the nine switches (on, off,
// or unknown) and the twelve grip buttons. Pure functions, tested with node.
import { BUTTONS, SWITCHES, MAGNETO_POSITIONS, MAGNETO_BUTTON } from './protocol.js';

const held = (buttons, n) => !!buttons[n - 1];

/**
 * Where the ignition key is: 'OFF' | 'R' | 'L' | 'BOTH' | 'START', or null when no position button is held (the
 * key between two positions, or a report that came before the yoke sent any). If two are held at once (a key
 * caught mid-turn) the higher position wins, so START is never missed.
 */
export function magnetoPosition(buttons) {
  let found = null;
  for (const p of MAGNETO_POSITIONS) if (held(buttons, MAGNETO_BUTTON[p])) found = p;
  return found;
}

/** Which magnetos are switched on for a key position (R = right only, L = left only, BOTH and START = both). */
export function magnetosOn(position) {
  return { left: position === 'L' || position === 'BOTH' || position === 'START', right: position === 'R' || position === 'BOTH' || position === 'START' };
}

/**
 * Every switch: true (up, on), false (down, off) or null (neither button held: between positions, or unknown).
 * If both buttons were somehow held, the up button wins.
 */
export function switchStates(buttons) {
  const out = {};
  for (const s of SWITCHES) out[s.name] = held(buttons, s.on) ? true : held(buttons, s.off) ? false : null;
  return out;
}

/** The twelve grip buttons by name: { TRIGGER: true, LEFT_WHITE: false, ... }. */
export function gripStates(buttons) {
  return Object.fromEntries(BUTTONS.filter((b) => b.group === 'grip').map((b) => [b.id, held(buttons, b.number)]));
}

/** All named controls at once: { magneto, switches, grip }. */
export function namedControls(buttons) {
  return { magneto: magnetoPosition(buttons), switches: switchStates(buttons), grip: gripStates(buttons) };
}
