// AvioWeave Yoke (avioweave-yoke), part of the AvioWeave family of browser-based flight simulator peripherals:
// read a USB flight yoke (USB 294B:1900) from a web page: its roll and pitch axes, the hat switch, the grip buttons
// and rockers, the row of master, avionics and light switches, and the ignition key. WebHID, with a Gamepad API
// fallback. Read-only: the yoke has nothing a computer can set. No dependencies, no build step.
export const VERSION = '0.1.0';
export { Yokes, FILTERS, isYokeDevice, WrongDeviceError, wrongDeviceMessage } from './yokes.js';
export { createCalibration, CAL_STEPS, CAL_DEFAULTS } from './calibration.js';
export { Yoke } from './yoke.js';
export { createMockYokes, yokeCollections } from './mock.js';
export { parseReport, buildReport, readBits, writeBits, hatDirection, hatValue } from './report.js';
export { normalizeAxis, normCalibration, calibrationFrom, DEFAULT_CALIBRATION } from './axes.js';
export { applyExpo, smoothToward, loadingFactor, DEFAULT_LOADING } from './feel.js';
export { magnetoPosition, magnetosOn, switchStates, gripStates, namedControls } from './controls.js';
export { describeDevice, checkLayout } from './descriptor.js';
export { isYokeGamepad, gamepadFrame, gamepadHat, GAMEPAD_HAT_AXIS, GAMEPAD_BUTTON_CAP } from './gamepad.js';
export {
  VENDOR_ID, PRODUCT_ID, OLD_VENDOR_ID, OLD_PRODUCT_ID, REPORT_ID, REPORT_BYTES, AXIS_MAX, BUTTON_COUNT, BUTTON_BIT0,
  HAT_DIRECTIONS, BUTTONS, BUTTON_BY_NUMBER, BUTTON_BY_ID, SWITCHES, SWITCH_BY_NAME, MAGNETO_POSITIONS, MAGNETO_BUTTON, toHex,
} from './protocol.js';
