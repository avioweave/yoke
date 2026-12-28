// report.js - turn the yoke's 10-byte input report into numbers, and back (the mock uses the "back").
// Pure functions: no browser needed, tested with node.
import { REPORT_BYTES, AXIS_MAX, BUTTON_COUNT, BUTTON_BIT0, HAT_DIRECTIONS } from './protocol.js';

/** Read `size` bits starting at bit `offset` (HID packs fields least significant bit first). */
export function readBits(bytes, offset, size) {
  let v = 0;
  for (let i = 0; i < size; i++) {
    const bit = offset + i;
    if ((bytes[bit >> 3] >> (bit & 7)) & 1) v += 2 ** i;
  }
  return v;
}

/** Write `value` into `size` bits at bit `offset`. */
export function writeBits(bytes, offset, size, value) {
  for (let i = 0; i < size; i++) {
    const bit = offset + i;
    if (Math.floor(value / 2 ** i) % 2) bytes[bit >> 3] |= 1 << (bit & 7);
    else bytes[bit >> 3] &= ~(1 << (bit & 7));
  }
}

/**
 * The hat switch value in words. The yoke sends 1..8 for the eight directions, clockwise from up (1 = up,
 * 2 = up-right ... 8 = up-left). Any other value (0, 9-15) is the "null state": the hat is centered.
 */
export function hatDirection(value) {
  return value >= 1 && value <= 8 ? HAT_DIRECTIONS[value - 1] : 'center';
}

/** The number the yoke sends for a direction ('center' -> 0, the null state). */
export function hatValue(direction) {
  const i = HAT_DIRECTIONS.indexOf(direction);
  return i < 0 ? 0 : i + 1;
}

/**
 * Decode one input report (the bytes after the report id; WebHID strips the id).
 * Returns { x, y (raw 0..1023), hatValue (raw 0..15), hat ('up' ... 'center'), buttons: [35 booleans, index 0 =
 * button 1] } or null when the report is too short to hold everything.
 */
export function parseReport(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data);
  if (bytes.length < REPORT_BYTES) return null;
  const x = bytes[0] | (bytes[1] << 8);
  const y = bytes[2] | (bytes[3] << 8);
  const hat = bytes[4] & 0x0f;
  const buttons = [];
  for (let n = 1; n <= BUTTON_COUNT; n++) buttons.push(readBits(bytes, BUTTON_BIT0 + n - 1, 1) === 1);
  return { x, y, hatValue: hat, hat: hatDirection(hat), buttons };
}

/**
 * Build a report from { x, y (raw, default 512), hat ('center' or a direction), pressed (iterable of button
 * numbers) }. Used by the pretend yoke (mock.js) and the tests; the real yoke builds its own.
 */
export function buildReport({ x = 512, y = 512, hat = 'center', pressed = [] } = {}) {
  const u8 = new Uint8Array(REPORT_BYTES);
  const clampRaw = (v) => Math.max(0, Math.min(AXIS_MAX, Math.round(v)));
  const xv = clampRaw(x), yv = clampRaw(y);
  u8[0] = xv & 0xff; u8[1] = xv >> 8; u8[2] = yv & 0xff; u8[3] = yv >> 8;
  u8[4] = hatValue(hat);
  for (const n of pressed) if (n >= 1 && n <= BUTTON_COUNT) writeBits(u8, BUTTON_BIT0 + n - 1, 1, 1);
  return u8;
}
