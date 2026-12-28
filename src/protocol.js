// protocol.js - the facts about the yoke: its USB ids, the shape of its input report, and what each of its 35
// buttons is. Plain tables, no code that talks to hardware. Where each fact comes from is in the README (Sources).
//
// The yoke is a game controller (a USB HID "joystick") that only ever SENDS reports to the computer. It has no
// lights or motors the computer can drive, and its description declares no output or feature report, so this
// library never sends anything to it.

export const VENDOR_ID = 0x294b;
export const PRODUCT_ID = 0x1900;
// Early units reportedly used Microchip's shared vendor id before the maker had its own (OpenFlight only; unconfirmed).
// Listed for reference only: the chooser offers 294B:1900 alone, because 04D8 is shared by many unrelated devices.
export const OLD_VENDOR_ID = 0x04d8;
export const OLD_PRODUCT_ID = 0xe6d6;

// One input report, id 0, 10 bytes (read from a real unit's HID description, see README "The report, byte by byte"):
//   bytes 0-1  X axis, 16 bits little-endian, 0..1023   roll: turned fully left = 0, right = 1023, at rest 511
//   bytes 2-3  Y axis, 16 bits little-endian, 0..1023   pitch: pushed in = 0, pulled out = 1023, at rest 511
//              (both seen on a real yoke)
//   byte 4     bits 0-3 hat switch 1..8 clockwise from up, anything else = centered; bits 4-7 padding
//   bits 40-74 buttons 1 to 35, one bit each (button n = bit 39 + n)
//   bits 75-79 padding
export const REPORT_ID = 0;
export const REPORT_BYTES = 10;
export const AXIS_MAX = 1023;
export const BUTTON_COUNT = 35;
export const BUTTON_BIT0 = 40;           // bit offset of button 1
export const HAT_DIRECTIONS = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];

// The 35 buttons, 1-based like the HID description (the Gamepad API counts from 0: index = number - 1).
// group: 'grip' (on the two handles), 'switch' (the row of switches), 'key' (the ignition key).
// Every number below was seen on a real yoke (model SB003011, macOS + Chrome); the public button lists (README)
// agree. Names follow what the owner saw: the two black rockers on the left handle, and the right handle's four
// black buttons (two side-to-side rockers, one above the other).
const grip = (number, id, label, where) => ({ number, id, label, group: 'grip', where });
export const BUTTONS = [
  grip(1, 'TRIGGER', 'trigger (push-to-talk)', 'left handle, trigger on the back'),
  grip(2, 'LEFT_WHITE', 'left white button', 'left handle, top, beside the hat'),
  grip(3, 'RIGHT_WHITE', 'right white button', 'right handle, top'),
  grip(4, 'RED', 'red button (often used as autopilot disconnect)', 'right handle, top'),
  grip(5, 'LEFT_ROCKER_DOWN', 'left black rocker down', 'left handle, left of the two black rockers, pressed down'),
  grip(6, 'LEFT_ROCKER_UP', 'left black rocker up', 'left handle, left of the two black rockers, pressed up'),
  grip(7, 'RIGHT_ROCKER_DOWN', 'right black rocker down', 'left handle, right of the two black rockers, pressed down'),
  grip(8, 'RIGHT_ROCKER_UP', 'right black rocker up', 'left handle, right of the two black rockers, pressed up'),
  grip(9, 'BLACK_TOP_LEFT', 'black button top-left', 'right handle, upper black rocker, left end'),
  grip(10, 'BLACK_TOP_RIGHT', 'black button top-right', 'right handle, upper black rocker, right end'),
  grip(11, 'BLACK_BOTTOM_LEFT', 'black button bottom-left', 'right handle, lower black rocker, left end'),
  grip(12, 'BLACK_BOTTOM_RIGHT', 'black button bottom-right', 'right handle, lower black rocker, right end'),
];

// The row of switches. Each switch is TWO buttons: one held while it is up (on), one held while it is down (off).
// name, label printed on the yoke, what it does in a real airplane.
export const SWITCHES = [
  { name: 'ALT', label: 'ALT', meaning: 'master switch, alternator half: lets the engine-driven generator charge the battery' },
  { name: 'BAT', label: 'BAT', meaning: 'master switch, battery half: connects the battery to everything electric' },
  { name: 'BUS1', label: 'BUS1', meaning: 'avionics bus 1: power for the radios and navigation displays' },
  { name: 'BUS2', label: 'BUS2', meaning: 'avionics bus 2: power for the rest of the radios' },
  { name: 'BCN', label: 'BCN', meaning: 'beacon: the flashing red light on the tail fin ("engine about to start / running")' },
  { name: 'LAND', label: 'LAND', meaning: 'landing light: a bright forward beam for takeoff and landing' },
  { name: 'TAXI', label: 'TAXI', meaning: 'taxi light: a wide forward beam for driving on the ground' },
  { name: 'NAV', label: 'NAV', meaning: 'navigation lights: red on the left wingtip, green on the right, white on the tail' },
  { name: 'STROBE', label: 'STROBE', meaning: 'strobes: bright white flashes on the wingtips so others see you' },
];
SWITCHES.forEach((s, i) => {
  s.on = 13 + i * 2;                     // up
  s.off = 14 + i * 2;                    // down
  BUTTONS.push({ number: s.on, id: `${s.name}_ON`, label: `${s.label} switch up (on)`, group: 'switch', switch: s.name, position: 'on' });
  BUTTONS.push({ number: s.off, id: `${s.name}_OFF`, label: `${s.label} switch down (off)`, group: 'switch', switch: s.name, position: 'off' });
});

// The ignition key ("magnetos"): five positions, one button held for each. START springs back to BOTH when let go.
export const MAGNETO_POSITIONS = ['OFF', 'R', 'L', 'BOTH', 'START'];
MAGNETO_POSITIONS.forEach((p, i) => {
  BUTTONS.push({ number: 31 + i, id: `MAG_${p}`, label: `ignition key ${p}`, group: 'key', position: p });
});
BUTTONS.sort((a, b) => a.number - b.number);

export const BUTTON_BY_NUMBER = Object.fromEntries(BUTTONS.map((b) => [b.number, b]));
export const BUTTON_BY_ID = Object.fromEntries(BUTTONS.map((b) => [b.id, b]));
export const SWITCH_BY_NAME = Object.fromEntries(SWITCHES.map((s) => [s.name, s]));
export const MAGNETO_BUTTON = Object.fromEntries(MAGNETO_POSITIONS.map((p, i) => [p, 31 + i]));

/** Two-digit hex, for logs: toHex([1, 255]) -> '01 ff'. */
export const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ');
