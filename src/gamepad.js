// gamepad.js - read the yoke as an ordinary game controller (the browser's Gamepad API), the fallback when WebHID
// is missing (Firefox, Safari) or not allowed. Read-only either way: the yoke has nothing to send to. Pure helpers;
// Yokes.useGamepad() polls them.
//
// NOT CONFIRMED on a real yoke (the numbers below are what Chromium does for HID joysticks in general):
//   - Axes: Chromium places axes by HID usage, so X = axes[0] and Y = axes[1], each -1..+1.
//   - Hat: on macOS and Windows Chromium puts the hat at axes[9], as -1 + 2*i/7 for direction i (0 = up, clockwise)
//     and about 1.29 when centered. On Linux the hat arrives as two plain axes instead (not decoded here).
//   - Buttons: Chrome shows at most 32 buttons per controller (Chromium's kButtonsLengthCap), so buttons 33-35 (the
//     key's L, BOTH and START) never arrive; Windows' own game controller window also shows 32, according to one
//     user report. If a browser does pass more than 32, they are used.
import { AXIS_MAX, BUTTON_COUNT, HAT_DIRECTIONS } from './protocol.js';

export const GAMEPAD_HAT_AXIS = 9;
export const GAMEPAD_BUTTON_CAP = 32;

/** Is this Gamepad the yoke? Chrome's id reads like "Alpha Flight Controls (Vendor: 294b Product: 1900)". */
export function isYokeGamepad(gp) {
  const s = String(gp?.id || '').toLowerCase();
  return (s.includes('294b') && s.includes('1900')) || /alpha flight controls/.test(s);
}

/** A Chromium hat axis value -> direction ('center' when outside -1..1). */
export function gamepadHat(v) {
  if (!Number.isFinite(v) || v < -1.05 || v > 1.05) return 'center';
  return HAT_DIRECTIONS[Math.max(0, Math.min(7, Math.round(((v + 1) * 7) / 2)))];
}

/**
 * Gamepad -> the same frame the WebHID path makes: { x, y (raw 0..1023), hat, buttons: [35 booleans] }, plus
 * `missing`: the button numbers this gamepad does not report (so apps can show them as unknown).
 */
export function gamepadFrame(gp) {
  const toRaw = (v) => Math.round(((Math.max(-1, Math.min(1, v ?? 0)) + 1) / 2) * AXIS_MAX);
  const buttons = [], missing = [];
  for (let i = 0; i < BUTTON_COUNT; i++) {
    const b = gp.buttons[i];
    if (!b) missing.push(i + 1);
    buttons.push(!!b && (b.pressed || b.value > 0.5));
  }
  return { x: toRaw(gp.axes[0]), y: toRaw(gp.axes[1]), hat: gamepadHat(gp.axes[GAMEPAD_HAT_AXIS]), buttons, missing };
}

/** Cheap "did anything change" check, so only frames that differ are decoded. */
export function frameKey(gp) {
  return gp.buttons.map((b) => (b.pressed ? 1 : 0)).join('') + '|' + gp.axes.map((v) => v.toFixed(3)).join(',');
}
