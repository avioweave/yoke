<a href="https://avioweave.github.io/"><img src="https://avioweave.github.io/brand/avioweave-icon-rounded.svg" width="32" height="32" alt="AvioWeave" align="left"></a>

# AvioWeave Yoke

<img src="icon.svg" width="72" height="72" alt="icon" align="right">


![AvioWeave Yoke: From browser to cockpit](docs/social-preview-640.jpg)

AvioWeave Yoke. Part of the AvioWeave family of browser-based flight simulator peripherals. AvioWeave is a collection
of open-source libraries that connects physical flight simulator hardware to web browsers, enabling cross-platform
cockpit integration without manufacturer-specific desktop software.

**See the family together:** [AvioWeave Sim](https://github.com/avioweave/sim) is a browser sim where you drive and fly a real county (Warren County, Virginia). Live demo: https://avioweave.github.io/sim/ All AvioWeave libraries: https://github.com/avioweave and https://avioweave.github.io/

This library reads a USB flight yoke straight from a web page: how far it is turned (roll) and pushed or pulled
(pitch), the hat switch, the twelve buttons and rockers on its two handles, the row of nine master, avionics and light
switches, and the five-position ignition key. It turns the raw reports into plain values and events
(`roll` and `pitch` from -1 to +1, `hat` as `'up'` … `'center'`, `magneto` as `'OFF'` … `'START'`, each switch on or
off). Plain JavaScript modules (WebHID, with a Gamepad API fallback), no dependencies, no build step. **Read-only:**
the yoke has nothing a computer can set, and the library never sends anything to it.

Works with the **Honeycomb Alpha Flight Controls** yoke, USB id `294B:1900`. Not made, endorsed or supported by
Honeycomb; the name is used only to say which hardware this talks to.

**Live demo:** https://avioweave.github.io/yoke/ (Chrome or Edge; works without a yoke too)

> Status: 0.1.0, early. The report layout was read from a real unit's own HID description (model SB003011, macOS +
> Chrome), and the whole button map, both axes and the hat were checked on that yoke (see "Seen on a real yoke").
> Windows, Linux and the Gamepad API path are not confirmed yet.

## What a yoke is

A yoke is the steering wheel of an airplane, but it moves two ways:

- **Turn it** (left or right, like a car's wheel) and the airplane **rolls**: one wing goes down, the other up, and
  the airplane starts to turn. It does this by moving the **ailerons**, hinged panels at the back of each wingtip
  that move in opposite directions.
- **Push it in or pull it out** and the airplane **pitches**: the nose goes down (push) or up (pull). It does this
  by moving the **elevator**, the hinged panel at the back of the small tail wing.

A yoke for a flight simulator does the same with sensors instead of cables: it reports a number for each of those two
movements, plus which buttons and switches are on. It knows nothing about airplanes. Your page holds the airplane
(or anything else) and decides what the numbers mean; the demo's pretend airplane is one example.

This one also has, on its face, the switches a pilot uses before starting a small airplane: the master switch, the
avionics (radio) switches, the light switches and the ignition key.

This is what publicly available information and permissively licensed open-source projects show, plus what a real
unit reported (see Sources and Seen on a real yoke). We did not and will not reverse engineer the maker's software.

### What it looks like

From the maker's product photos (looked at, not copied), as seen from the pilot's seat. The demo's picture follows
this layout (not to scale):

- **Two handles** stand up at the left and right ends of the yoke.
  - **Left handle:** an 8-way **hat switch** on top (a little joystick for your thumb), a **white button** beside it,
    two black **rockers** below (each rocks up or down) and a **trigger** on the back.
  - **Right handle:** a **red button** and a **white button** on top, and below them four **black buttons**: two
    side-to-side rockers, one above the other.
- **A bar** joins the bottoms of the handles and dips low between them, through the **hub** on the shaft: a wide U
  opening upward. It sits in front of the panel.
- **The panel** sits on the base behind the yoke, with a red hexagon-pattern backlight. It has the switches on the left,
  in two rows: on top the red **MASTER** pair (**ALT** and **BAT**) and the white **AVIONICS** pair (**BUS1** and
  **BUS2**); below, five black light switches (**BCN**, **LAND**, **TAXI**, **NAV**, **STROBE**). The **shaft** comes
  out of the middle, and the **ignition key** sits on the right with its positions printed around it: OFF, R, L,
  BOTH, START.
- **The base** holds the panel and the shaft. The shaft slides in and out (pitch) and turns (roll); the panel and
  the key stay still, and only the handles turn.

### A tour of the controls, for people who have never flown

| Control | What it does in a real airplane | What the library reports |
| --- | --- | --- |
| Turning the yoke | rolls the airplane (ailerons) | `roll`, -1 (fully left) to +1 (fully right) |
| Pushing / pulling | nose down / nose up (elevator) | `pitch`, -1 (pushed in) to +1 (pulled out) |
| Hat switch | in simulators, usually looks around the cockpit | `hat`: `'up'`, `'up-right'`, … `'up-left'`, `'center'` |
| Trigger | push-to-talk: hold it to speak on the radio | button 1 |
| Red button | often set to disconnect the autopilot (an app's choice) | button 4 |
| White buttons, rockers, black buttons | free for anything: trim, flaps, views | buttons 2, 3, 5-12 |
| MASTER BAT | connects the battery to everything electric | switch `BAT` on / off |
| MASTER ALT | lets the engine-driven alternator charge the battery | switch `ALT` |
| AVIONICS BUS1 / BUS2 | power for the radios and navigation displays (in the demo airplane: bus 1 = the upper radios, bus 2 = the lower radios and the autopilot) | switches `BUS1`, `BUS2` |
| BCN | beacon: the flashing red light on the tail ("engine running, keep clear") | switch `BCN` |
| LAND | landing light: a bright beam far ahead for takeoff and landing | switch `LAND` |
| TAXI | taxi light: a wide beam just ahead, for driving on the ground | switch `TAXI` |
| NAV | navigation lights: red left wingtip, green right, white tail | switch `NAV` |
| STROBE | bright white flashes so other pilots see you | switch `STROBE` |
| Ignition key | piston engines make their spark with two independent **magnetos** (left and right). R or L runs on one only (pilots test each before flight); BOTH is normal; START turns the starter motor and springs back to BOTH when you let go; OFF stops the engine | `magneto`: `'OFF'`, `'R'`, `'L'`, `'BOTH'`, `'START'` |

## Seen on a real yoke

Model SB003011 (printed on the unit), macOS + Chrome. The report items below were checked by moving the control and
watching the raw report; the shape items by the owner comparing the demo picture with the yoke itself:

| Part | Seen on a real yoke |
| --- | --- |
| Description | one 10-byte input report, id 0; no output or feature report (read with the AvioWeave USB tester's WebHID tab; see "The report, byte by byte") |
| X axis = roll | turned fully left = 0, fully right = 1023, at rest 511 |
| Y axis = pitch | pushed in = 0, pulled out = 1023, at rest 511. Pull = nose up |
| Hat | all 8 directions and center register correctly |
| Grip buttons 1-12 | trigger 1, left white 2, right white 3, red 4; left black rocker down 5 / up 6; right black rocker down 7 / up 8; black buttons top-left 9, top-right 10, bottom-left 11, bottom-right 12 |
| Switches 13-30 | each switch is two buttons, held while up (on) and while down (off): ALT 13 / 14, BAT 15 / 16, BUS1 17 / 18, BUS2 19 / 20, BCN 21 / 22, LAND 23 / 24, TAXI 25 / 26, NAV 27 / 28, STROBE 29 / 30 |
| Ignition key 31-35 | OFF 31, R 32, L 33, BOTH 34, START 35 |
| Switch panel | The switch panel and key are on the base and do not turn; only the handles turn. The panel sits behind the yoke, and the yoke in front covers part of it when turned. |
| Center bar | The bar joining the two handles dips low between them, below the handles' bottom ends, through the hub on the shaft: a wide U opening upward. It does not pass above the panel. |
| Turn | The yoke turns 90 degrees each way (180 in all): at a full turn the handles point straight up and down. The picture shows this true angle. |

So the library's defaults need no flipping: roll + = right, pitch + = pulled = nose up, center 511.

### Not confirmed yet (needs the real yoke)

- **The Gamepad API path.** Which `axes[]` hold X, Y and the hat, and the 32-button limit (buttons 33-35, the key's
  L, BOTH and START, should be missing in Chrome). The numbers in `src/gamepad.js` are what Chromium does for
  joysticks in general. One public report says Windows' own game controller window also shows only 32.
- **Windows and Linux.** Only macOS + Chrome was tried.
- **Whether the yoke sends a report as soon as it is opened**, so the picture shows the real switch and key positions
  before anything is touched. The pretend yoke does; if the real one doesn't, the picture shows "?" until each switch
  is moved once.
- **How often the yoke sends reports.** OpenFlight's profile guesses 125 a second; the library counts identical
  reports without decoding them either way.
- **Early USB ids** `04D8:E6D6` (OpenFlight only). Not offered in the chooser: `04D8` is a vendor id shared by many
  unrelated devices, so including it could open the wrong one. Exported as `OLD_VENDOR_ID` / `OLD_PRODUCT_ID` for
  reference.

## Can software make it harder to turn?

No. The yoke has no motor, brake or force feedback, and its USB description declares no output report, so nothing a
computer sends can change how it feels in your hands: its spring is all the resistance there is. What software can
change is how the yoke's movement reaches the airplane, and the library and demo offer four of those (all software
only):

- **Response curve** (`expo`, 0 to 1): small movements near center do less, the ends still reach full travel, so small
  corrections are easier. `(1 - expo) · v + expo · v³`. Part of each axis's calibration; demo: **Curve**.
- **Center dead zone** (`deadzone`, default 2%): a self-centering yoke never comes back to exactly the same number, so
  values that close to center read 0. Demo: **Dead zone**.
- **Smoothing** (`smoothToward`): the surfaces follow the yoke with a short lag (a time constant in seconds), hiding
  jitter. Demo: **Smoothing**.
- **Control loading** (`loadingFactor`): real controls get heavier with airspeed, so the same movement does less.
  This scales how far the surfaces move with a (pretend) airspeed: full travel up to 40 knots, falling evenly to 35%
  at 160 knots and above (all three numbers are options). Demo: **loading** with an airspeed slider.

## About the name

Avio represents aviation, while Weave represents both the World Wide Web and the interconnection of individual
cockpit components into a unified experience.

## Tested hardware

Written for the Honeycomb Alpha Flight Controls yoke (the maker's product page lists SKU **SB003011**; the tested
unit is printed model SB003011), USB vendor `0x294B`, product `0x1900`.

| System | Status |
| --- | --- |
| macOS + Chrome | Tested on model SB003011: description, both axes, the hat and all 35 buttons (see Seen on a real yoke). |
| Windows + Chrome/Edge | Not yet tested on real hardware. |
| Linux + Chrome (udev rule) | Not yet tested on real hardware. |

### Hands-on test (what is still open)

1. Open the [live demo](https://avioweave.github.io/yoke/) in Chrome.
2. Before connecting, set every switch on the yoke **down** and the key to **OFF**. Click **Connect yoke** and pick
   the yoke. Without touching anything, look at the picture: do the switches show down and the key OFF (not "?")?
   That answers "first report on open".
3. Flip **BAT** up and down once. The button log should read `#15 pressed BAT switch up (on)`, then
   `#16 pressed BAT switch down (off)`.
4. Hold the yoke still for a few seconds, then click **Copy report** and paste it into a message: it carries the
   description, the last reports and the report count (how often the yoke sends). Optionally click **Calibrate**
   and follow the five steps (each moves on by itself); the log prints your yoke's raw stops and rest position.
5. Reload the page: the yoke should come back without a click. Click **Forget all**, reload, then click **Use as game
   controller** and turn the yoke. A "(game controller)" yoke should appear; check that turning moves the picture the
   right way, that the hat works, and whether chips 33, 34 and 35 are crossed out (the key's L, BOTH and START).
   Click **Copy report** again (it lists the game controller's id and how many axes and buttons the browser shows).
6. On Windows or Linux, repeat steps 2-5.

## Try the demo

Open the [live demo](https://avioweave.github.io/yoke/), or serve the folder through any web server:

```sh
python3 -m http.server 8000     # then open http://localhost:8000/
```

The page fits one screen on a wide display (no page scrolling at 1440x760 or 1280x700). On the left is the **picture
of the yoke**. As on the real yoke, the panel with its red hexagon pattern, the switches and the key sits still on the
base behind. The yoke in front (both handles, joined by a bar that dips low between them through the hub on the
shaft) turns with roll through the real yoke's full 90 degrees each way, so at a full turn the handles point straight
up and down, and it moves a little as you push or pull. It is drawn smaller than the panel so it stays in the picture
at every angle; when turned it covers parts of the panel, and clicks on a switch or the key still go through it. The
box in the top left corner shows the exact roll (with its angle) and pitch. Every button, rocker, hat direction, switch label and key position lights up
while it is held. Under the picture: the **raw bytes** of the last report, **35 numbered chips** (lit while that
button is held; crossed out when the current path can't see it), the **Copy report** button, flip boxes and
**Calibrate**, and the **Feel** row (curve, dead zone, smoothing, control loading with its airspeed). On the right is
the **3D airplane**, the View menu, a one-line status, and the **button log**: every button press and release, with
its number and name, so you can tell which physical button is which.

Without a yoke the page shows a **pretend yoke**: drag on it to turn and push / pull (it centers itself when you let
go), click switches to flip them, click a key position to turn the key (hold START: it springs back to BOTH), and
hold the hat, buttons and rockers. The pretend yoke is a mock HID device with the real yoke's description, so it goes
through exactly the same code as a real one. Add `?mock=1` to the address to put pretend yokes behind the **Connect**
button too (`&yokes=2` for two).

**Calibrate** runs five short steps in place of the tools row: let go (rest), turn fully left, fully right, push
fully in, pull fully out. There is no Next button: each step moves on by itself once the yoke is in that position and
held still for about half a second (a small bar fills while you hold). **Back** redoes the previous step, **Skip**
keeps that value as it is, **Cancel** stops without changing anything. If nothing moves for 10 seconds, a hint
repeats what to do. The result is applied to the yoke and printed in the log.

**Only the yoke is offered.** The chooser lists the yoke (`294B:1900`) and nothing else, so the page can't open some
other controller and misread it. All AvioWeave demos share one web address (origin), so the browser's list of
devices this site may use also holds devices allowed on the other demo pages (rudder pedals, throttle quadrant,
panels); the library ignores them, opens only yokes, and **Forget all** forgets only yokes, so it never takes away
another page's permission. If a different device were ever handed over, the page shows "This is <name>, not the
yoke. Pick the yoke." and does not open or decode it.

**Copy report** copies plain text: the browser and what it supports, the yoke's ids and full HID description, the
current axes, hat, key, switches and held buttons, the calibration and feel settings, the report count, the last 20
raw reports in hex, and the button log.

The **3D airplane** is Needle (working name), a low-wing trainer with retractable gear, from the
[AvioWeave Hangar](https://github.com/avioweave/hangar) package (MIT, same author), standing in a dim
hangar, seen from behind the left wing so the ailerons and elevator are in sight (the View menu switches to the
whole airplane from the front, or the Cabin view of the instrument panel and radios, the same view as the AvioWeave Hangar demo's). It is realistic by default: the hangar's "sim" mode, real flash rates for the beacon and
strobes, and no text over the view. The yoke flies it through a tiny pretend airplane (`demo/airplane.js`):

- turning moves the ailerons, pushing / pulling moves the elevator (through the Feel settings);
- **BAT** turns on the panel lights; with BAT on, **BUS1** powers the upper radios and **BUS2** the lower radios and
  the autopilot. In the 3D cabin (View: Cabin) bus 1 lights the upper radio stack, bus 2 the lower stack and
  an amber autopilot strip, and the red glow is about 1.5 times brighter when both are on; under the 3D view, two
  lamps (**Bus 1: upper radios**, **Bus 2: lower radios + autopilot**) light one at a time and get brighter when both are on;
- the light switches (with BAT) turn on the beacon, landing, taxi, nav and strobe lights; the landing and taxi lights
  light the hangar floor, and the nav lights cast a soft red glow under the left wingtip, green under the right and a
  faint white one behind the tail, so you can tell they are on;
- the key: **START** with BAT on cranks the propeller slowly, the engine catches after about a second and idles at
  1000 rpm (the propeller blurs into a disc); **R** or **L** runs on one magneto, 50 rpm slower; **OFF** stops it.
  The yoke has no throttle, so the engine only idles. A running engine keeps running with BAT off, like a real one.

Without WebGL (or with `?flat=1`) the page shows the word list "The airplane, part by part" instead.

The package is a development dependency (`github:avioweave/hangar#v0.6.5`); because the demo has no build
step, `npm run sync-hangar` copies the installed package into `demo/vendor/avioweave-hangar/` (with a `VERSION.md`),
and `test/hangar-sync.test.mjs` fails if that copy differs from the installed package. To update: bump the tag in
`package.json`, `npm install`, `npm run sync-hangar`, commit. The hangar scene (`demo/scene3d.js`) is adapted from the
[AvioWeave Throttle Quadrant](https://github.com/avioweave/throttle-quadrant) demo. The 3D view uses
[three.js](https://threejs.org/) (MIT license, copied unchanged into `demo/vendor/three.module.min.js`, release r170,
with its license in `demo/vendor/three-LICENSE`). The library in `src/` has no dependencies.

## Install

The package name is **`@avioweave/yoke`**. It is plain ES modules with no build step, so you can also copy
the `src/` folder into your project, or install straight from GitHub (it is not on the npm registry):

```sh
npm install github:avioweave/yoke
```

## Connect and read the yoke

```js
import { Yokes } from '@avioweave/yoke';

const yokes = new Yokes();
connectButton.onclick = async () => {                    // browsers only show a chooser after a click
  const yoke = await yokes.connect();                    // pick the yoke in Chrome's window
  yoke.addEventListener('axis', (e) => console.log(e.detail.axis, e.detail.value));      // 'roll', -0.42
  yoke.addEventListener('hat', (e) => console.log(e.detail.direction));                   // 'up-left'
  yoke.addEventListener('button', (e) => console.log(e.detail.number, e.detail.pressed)); // 4, true
  yoke.addEventListener('magneto', (e) => console.log(e.detail.position));                // 'START'
  yoke.addEventListener('switch', (e) => console.log(e.detail.name, e.detail.on));        // 'BAT', true
};
yokes.reconnect();                                       // next visit: reopens allowed yokes, no clicks at all
```

Or read `yoke.state` whenever you draw a frame:
`{ roll, pitch, raw: { x, y }, hat, buttons: [35 booleans], magneto, switches: { ALT, BAT, … }, grip: { TRIGGER, … } }`.

## API in short

- `new Yokes(options)`: finds yokes (`294B:1900` only; see "Only the yoke is offered" above). Options: `calibration` (`{ roll: {…}, pitch: {…} }`), `axes` (which raw axis is
  which, default `{ roll: 'x', pitch: 'y' }`), `axisStep` (smallest change that sends an `axis` event, default 0.002),
  `hid`, `gamepads` (tests).
  - `connect()` → a `Yoke` (shows the chooser; call it from a click)
  - `reconnect()` reopens every yoke the site is already allowed to use (also happens by itself when an allowed yoke
    is plugged back in; an unplugged yoke closes and sends `disconnect`)
  - `useGamepad()` / `stopGamepad()`: the fallback without WebHID (Firefox, Safari, or no permission)
  - `forget(yoke)` / `forgetAll()` disconnect and drop the browser's permission (yokes only; other devices allowed on
    the same origin are left alone)
  - a device that is not the yoke makes `connect()` reject with a `WrongDeviceError` (`message` = the plain text
    above, `device` = the device, which is left alone)
  - `yokes` lists the open yokes; events `connect`, `disconnect`, `error`; `Yokes.support()` → `{ hid, gamepad, secure }`
- `Yoke`: one physical yoke.
  - `id` (`yoke 1` …), `number`, `source` (`'hid'` or `'gamepad'`), `missingButtons` (numbers this path can't see)
  - events `axis` `{axis, value, raw}`, `hat` `{direction}`, `button` `{number, id, label, pressed}`,
    `magneto` `{position, previous}`, `switch` `{name, on}`, `change` `{changes}` (one per report, listing everything
    that changed), `input` (every report that differs), `disconnect`, `log`, `error`
  - `state` (above), `stats` `{reports, changed}`, `history` (the last 20 raw reports, hex, with repeat counts)
  - `setCalibration(axis, { min, center, max, deadzone, expo, invert })`, `resetCalibration(axis)`, `setAxes(map)`
  - `descriptorText` (the whole HID description as text), `layoutCheck` (`{ ok, message }`: does it match the known
    layout?), `close()`, `forget()`, `userData` (free space for your app)
- `createMockYokes(n, opts)`: pretend yokes for tests (`roll`, `pitch`, `setRaw`, `hat`, `press`, `release`, `click`,
  `setSwitch`, `magneto`, `raw`, `asGamepad`, `unplug`, `plugIn`), with the real description (`yokeCollections()`).
- `createCalibration()`: the auto-advancing calibration steps (`update(raw, timeMs)` every frame → `{ step, text,
  holding, hint, done, result }`; `back()`, `skip()`, `cancel()`; options `holdMs` 500, `idleMs` 10000, `steady`,
  `endZone`, `centerZone`). `result` is `{ roll, pitch }` ready for `setCalibration` (skipped steps are left out).
- Pure helpers: `parseReport`, `buildReport`, `hatDirection` (report.js); `normalizeAxis`, `calibrationFrom`
  (axes.js); `magnetoPosition`, `magnetosOn`, `switchStates`, `gripStates` (controls.js); `applyExpo`,
  `smoothToward`, `loadingFactor` (feel.js); `describeDevice`, `checkLayout` (descriptor.js); `gamepadFrame`
  (gamepad.js).
- Tables: `BUTTONS` (all 35: number, id, label, group, where), `SWITCHES` (name, on and off button numbers, meaning),
  `MAGNETO_POSITIONS`, `MAGNETO_BUTTON`, `HAT_DIRECTIONS`.

### Calibration

Each axis is scaled separately on each side of its rest position, so a yoke that rests a little off center still
reads 0 there and still reaches -1 and +1 at its stops. The defaults (0 … 511 … 1023) are what the tested yoke gives.
Units differ, so the demo's **Calibrate** button walks through rest, left, right, push and pull, moving on by itself
after each half-second hold (`createCalibration()`, above). In code you can also pass the numbers yourself, or use
`calibrationFrom(samples, rest)` on raw numbers you collected:

```js
yoke.setCalibration('roll', { min: 12, center: 509, max: 1019, deadzone: 0.03, expo: 0.3 });
yoke.setCalibration('pitch', { invert: true });          // if you like push = up, as in some games
```

### WebHID or Gamepad API

| | WebHID (`connect()`) | Gamepad API (`useGamepad()`) |
| --- | --- | --- |
| Browsers | Chrome, Edge | most browsers |
| Axes, hat, buttons 1-32 | yes | yes (axis and hat numbers not confirmed yet) |
| Buttons 33-35 (key L, BOTH, START) | yes | **no** in Chrome: it shows at most 32 buttons per controller |
| Permission | one chooser click, remembered | none, but the browser hides the yoke until you move it or press a button |
| Raw bytes, description | yes | no |

Neither path can send anything to the yoke, because it has nothing to receive.

### More than one yoke

Every yoke is its own `Yoke` with its own events (one `connect()` click per yoke). WebHID gives no serial number, so
yokes are numbered in the order they open.

## Browser support

| Browser | Yoke |
| --- | --- |
| Chrome, Edge (desktop) | yes (WebHID: everything) |
| Opera and other Chromium browsers | usually |
| Firefox, Safari | game controller path only (no key L / BOTH / START); the demo's pretend yoke always works |

WebHID needs a **secure context**: `https://…` or `http://localhost`, and a click the first time.

### macOS

Nothing needs installing: on the tested Mac, Chrome listed and opened the yoke with no driver. Quit simulators and
other programs that use the yoke if it does not open.

### Windows

The yoke is a standard HID game controller, so WebHID should reach it. (Not yet confirmed on real hardware.)

### Linux

Your user needs permission to open the device. A udev rule, for example `/etc/udev/rules.d/70-yoke.rules`:

```
KERNEL=="hidraw*", ATTRS{idVendor}=="294b", ATTRS{idProduct}=="1900", MODE="0660", TAG+="uaccess"
```

then `sudo udevadm control --reload` and replug the yoke.

## If something looks wrong

- Roll or pitch goes the wrong way: tick **flip roll** / **flip pitch**, or pass `invert: true` in that axis's
  calibration.
- The airplane twitches at rest: raise the **Dead zone**, or add **Smoothing**.
- An axis never reaches 100%: click **Calibrate** and follow the steps.
- "This is …, not the yoke": the browser handed over a different device. Click **Pick the yoke** and choose the yoke.
- Switches show "?" until moved: the yoke only reports positions it has sent; flip each switch once.
- The key's L, BOTH or START do nothing: you are on the game controller path (Chrome shows 32 buttons); use
  **Connect yoke** (WebHID).

## How it works

### The report, byte by byte

The yoke is one USB HID device, vendor `0x294B`, product `0x1900`. Its own HID description, read from a real unit
(Generic Desktop / Joystick application collection, with a Physical / Pointer collection for X and Y), declares one
input report, id 0, 80 bits = 10 bytes, and no output or feature report:

| Bits | Field | Values |
| --- | --- | --- |
| bytes 0-1 | X axis, 16 bits little-endian | 0..1023: roll (left 0, right 1023) |
| bytes 2-3 | Y axis, 16 bits little-endian | 0..1023: pitch (pushed in 0, pulled out 1023) |
| byte 4 bits 0-3 | hat switch, 4 bits | 1..8 = up, up-right, right, down-right, down, down-left, left, up-left; anything else (the "null state") = centered |
| byte 4 bits 4-7 | padding | |
| bits 40-74 | buttons 1 to 35, one bit each | button n is bit 39 + n: byte 5 bit 0 = button 1 … byte 9 bit 2 = button 35 |
| byte 9 bits 3-7 | padding | |

The library decodes that layout directly (`parseReport`) and also compares the browser's copy of the description with
it when a yoke opens (`layoutCheck`), logging what differs if a unit ever describes itself differently.

### Button map

Numbers start at 1 (Gamepad API index = number - 1). Every row was **seen on a real yoke**; the last column says
which public sources agree. Source key: **F** = FlightGear issue 2212 (a user's list of all 35, numbered from 0, so
shifted by one here), **M** = Microsoft Flight Simulator forum threads, **A** = AVSIM forum thread, **O** =
OpenFlight.

| Button | Library id | Control | Public sources |
| --- | --- | --- | --- |
| 1 | `TRIGGER` | left handle trigger (push-to-talk) | F "white trigger, left handle"; M diagram "Btn 1" on the left handle's back; O "PTT" |
| 2 | `LEFT_WHITE` | left handle white button | F; M diagram |
| 3 | `RIGHT_WHITE` | right handle white button | F; M diagram |
| 4 | `RED` | right handle red button | F "red top button, right handle"; M (suggested for autopilot disconnect) |
| 5 / 6 | `LEFT_ROCKER_DOWN` / `_UP` | left handle, left black rocker | F "outer rocker down / up, left handle"; M diagram |
| 7 / 8 | `RIGHT_ROCKER_DOWN` / `_UP` | left handle, right black rocker | F "inner rocker down / up, left handle"; M diagram |
| 9 / 10 | `BLACK_TOP_LEFT` / `_RIGHT` | right handle, upper black rocker | F "top rocker inward / outward, right handle"; M diagram |
| 11 / 12 | `BLACK_BOTTOM_LEFT` / `_RIGHT` | right handle, lower black rocker | F "bottom rocker inward / outward"; M diagram |
| 13 / 14 | `ALT_ON` / `ALT_OFF` | MASTER ALT up / down | F; M "the most left red toggle is button 13 (up) and button 14 (down)" |
| 15 / 16 | `BAT_ON` / `BAT_OFF` | MASTER BAT | F |
| 17 / 18 | `BUS1_ON` / `BUS1_OFF` | AVIONICS BUS1 | F; M "joystick button 17" up, 18 down |
| 19 / 20 | `BUS2_ON` / `BUS2_OFF` | AVIONICS BUS2 | F |
| 21 / 22 | `BCN_ON` / `BCN_OFF` | BCN | F |
| 23 / 24 | `LAND_ON` / `LAND_OFF` | LAND | F |
| 25 / 26 | `TAXI_ON` / `TAXI_OFF` | TAXI | F |
| 27 / 28 | `NAV_ON` / `NAV_OFF` | NAV | F |
| 29 / 30 | `STROBE_ON` / `STROBE_OFF` | STROBE | F |
| 31-35 | `MAG_OFF` `MAG_R` `MAG_L` `MAG_BOTH` `MAG_START` | ignition key OFF, R, L, BOTH, START | F; A "off right left both start (buttons 31, 32, 33, 34, 35)"; M (Windows shows 32, missing L, BOTH, START) |

### Where the sources agree and where they don't

- **Buttons:** FlightGear issue 2212, the forum threads and the real yoke agree on all 35.
- **OpenFlight** (`alpha_buttons.rs`) agrees on button 1 (PTT) only. It lists a flap switch, a trim wheel,
  toggles at 15-18 and the magnetos at 25-27, which the yoke does not have or does not report there; its profile
  says 36 buttons and 12-bit axes, while the yoke describes 35 buttons and 0..1023 axes. Only its USB ids and its
  "magneto positions are buttons" note were used.
- The **honeycomb notes** repository ([GitHub](https://github.com/RoystonS/honeycomb)), used for the AvioWeave
  Throttle Quadrant, covers only that quadrant; it has no yoke file, so nothing was taken from it.
- **Left handle rockers:** FlightGear calls them "outer" and "inner", the owner of the tested yoke "left" and "right"
  (the same two rockers); the library uses left / right.

### Sources

Reimplemented from the documented facts below; no code was copied from any of them. Read on 2026-12-28.

- FlightGear issue tracker, ticket [2212](https://sourceforge.net/p/flightgear/codetickets/2212/) ("35 buttons and
  4 axis"; a user's full list of the yoke's buttons and axes, numbered from 0; read through a search engine's copy of
  the page): the button map, X = ailerons, Y = elevator, the 32-button limit in that simulator.
- Microsoft Flight Simulator forums: [Honeycomb Alpha Switches Not Working](https://forums.flightsimulator.com/t/honeycomb-alpha-switches-not-working/742623)
  (13 / 14 for the leftmost red switch; 35 buttons, Windows shows 32),
  [Honeycom Alpha Yoke Avionics 1 and 2 not working](https://forums.flightsimulator.com/t/honeycom-alpha-yoke-avionics-1-and-2-not-working/666693)
  (each switch is two buttons; BUS1 = 17 / 18),
  [Couldn't find Honeycomb Alpha Yoke button mapping…](https://forums.flightsimulator.com/t/couldnt-find-honeycomb-alpha-yoke-button-mapping-binding-recommendations-for-msfs-so-i-sat-down-and-made-this-hope-this-helps-others/365210)
  (a diagram of buttons 1-12 on the handles; the red button as autopilot disconnect), and
  [Honeycomb Alpha Yoke Diagram?](https://forums.flightsimulator.com/t/honeycomb-alpha-yoke-diagram/651459) (pages
  of the maker's setup guide: where the switch rows and key positions are).
- AVSIM forums, [Alpha Yoke: Double the number of switches & buttons](https://avsim.com/forums/topic/647161-alpha-yoke-double-the-number-of-switches-buttons):
  the key as buttons 31-35.
- Honeycomb, [Alpha Flight Controls product page](https://flyhoneycomb.com/products/alpha-flight-controls): SKU
  SB003011, 180° yoke rotation, the switch panel and 5-position ignition switch, the handles (8-way POV switch,
  rockers, three buttons, push-to-talk), and its product photo for the layout (looked at, not copied).
- Sporty's Pilot Shop, [Honeycomb Alpha Yoke](https://sportys.com/honeycomb-alpha-flight-simulator-yoke.html): left
  handle hat, two vertical rockers, a button and push-to-talk; the key "on the right side of the yoke face".
- EffortlessMetrics, **OpenFlight**, crate `flight-hotas-honeycomb` and `compat/devices/honeycomb/alpha-yoke.yaml`
  ([GitHub](https://github.com/EffortlessMetrics/OpenFlight), MIT OR Apache-2.0): USB ids `294B:1900` and early
  `04D8:E6D6`; magneto positions reported as buttons.
- Chromium, `device/gamepad` (BSD-3-Clause): the 32-button limit (`kButtonsLengthCap`), axes by HID usage, the hat
  on `axes[9]` (macOS, Windows).
- USB-IF, *Device Class Definition for HID 1.11* and *HID Usage Tables*: report descriptors, hat null state.
- Chrome for Developers, [Connecting to uncommon HID devices](https://developer.chrome.com/docs/capabilities/hid).

**White room.** Only public documentation, forum posts and permissively licensed (MIT, BSD, Apache) projects were
read, for facts. No GPL or LGPL source was opened. The maker's software was not downloaded, run or examined, and
the maker did not publish a protocol manual that we could find.

## Tests

```sh
npm test                                   # = node --test test/*.test.mjs: report layout (all 35 button bits, hat
                                           # null state, axis edges), key, switches, calibration, feel, events,
                                           # reconnect, only-the-yoke filtering on a shared origin, wrong
                                           # device, auto-advancing calibration, Gamepad
                                           # fallback, demo airplane (avionics by bus), demo picture (panel
                                           # fixed, only the yoke turns), hangar copy
node test/browser-demo.mjs URL [shotsdir]  # demo page with Playwright: real mouse clicks and drags on the picture,
                                           # 3D state and real pixels (SwiftShader WebGL; nav light glow on the
                                           # floor), fixed panel pixels, feel options, Copy report,
                                           # calibration steps, wrong-device message,
                                           # ?mock=1 Connect / unplug / plug in, Gamepad path, layout at 1440x760
                                           # and 1280x700, no-WebGL word list; screenshots into shotsdir
```

The browser test loads Playwright with `require`, so a shared install works through `NODE_PATH`.

## License

MIT, see [LICENSE](LICENSE).
