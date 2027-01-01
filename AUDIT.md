# Audit: live demo, hardware mapping, sim/controls wiring (Jan 2027)

Scope: verified the live Pages demo in a real headless browser with mocked WebHID (no real yoke
available to this session), checked the documented axis/button mapping against the README's
hardware facts, checked whether `avioweave/controls` and `avioweave/sim` actually consume this
library, and ran both test suites. No real bugs found; this file records the verification and the
genuinely open hardware questions that still need Lewis.

## Verified

- **Unit tests**: `npm test` — 32 tests, 31 pass, 1 skipped (environment-gated), 0 fail.
- **Live Pages demo** (`https://avioweave.github.io/yoke/?mock=1`): loads clean, zero console
  errors/unhandled rejections. Pretend yoke connects, dragging the picture drives roll/pitch,
  every switch/key/rocker/hat click logs the right button number and name (confirmed live: #14
  ALT, #16 BAT, #18 BUS1, #20 BUS2, #22 BCN, #24 LAND, #26 TAXI, #28 NAV, #30 STROBE, #31 ignition
  key OFF — matches the README's button table exactly, on=odd for the switch pairs).
- **Full browser-demo suite against the live site**: `test/browser-demo.mjs` — 72/72 passed
  (roll/pitch picture geometry, calibration auto-advance incl. the 10s idle hint, nav-light glow
  in the 3D view, wrong-device handling, shared-origin filtering, Gamepad fallback with buttons
  33-35 correctly crossed out as unavailable past Chromium's 32-button cap, Copy report, `?flat=1`,
  phone width, "no console errors").
- **Axis/button mapping vs README**: matches — report id 0, 10 bytes, X bytes 0-1 (roll, left 0/
  right 1023/center 511), Y bytes 2-3 (pitch, pushed-in 0/pulled-out 1023 = nose up), byte 4 low
  nibble hat (1-8 clockwise from up), buttons 1-35 at bit 39+n per the README's full table.
- **Wired into the org**: `avioweave/controls` has a real `yokeAdapter` in
  `src/devices/families.js` exposing `axis:roll`, `axis:pitch`, `hat:0`, `button:1..35`, and the
  named switches/magneto select — not vendored-but-unused. Consumed end-to-end by
  `avioweave/sim`'s `web/js/controls-bridge.js` (live and tested against
  `avioweave.github.io/sim/`, see that repo's own AUDIT.md).

## Needs Lewis (not guessed)

- **Gamepad hat axis index and 32-button cap are unconfirmed on real hardware beyond the one
  macOS+Chrome session already logged.** The README/skill already flag Chromium's hat-on-axes[9]
  guess and that buttons 33-35 are simply unreachable through the Gamepad API (hard browser
  limit, not a bug to fix here) — re-stating it so it isn't lost, not a new finding.
- **Windows/Linux report behavior (report-on-open, report rate) is unverified.** Everything
  confirmed so far is from his own macOS + Chrome yoke. No regression found, just a gap a platform
  switch could expose.

No code changes were made in this pass — the library, demo, and its upstream consumers are all
working as documented.
