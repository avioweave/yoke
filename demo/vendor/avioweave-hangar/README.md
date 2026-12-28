# AvioWeave Hangar

![AvioWeave Hangar](docs/social-preview-640.jpg)

AvioWeave Hangar. Part of the AvioWeave family of browser-based flight simulator projects. AvioWeave is a collection
of open-source libraries that connects physical flight simulator hardware to web browsers, enabling cross-platform
cockpit integration without manufacturer-specific desktop software. The hangar holds AvioWeave's own 3D vehicle
models: free to drop into your own three.js games and demos.

> **Working name.** "AvioWeave Hangar" and the model names below are working names until they are confirmed. The
> package name and the code may change with them.

**Live demo:** https://lewismoten.github.io/avioweave-hangar/ (any browser with WebGL; everything runs from the
keyboard)

Plain JavaScript modules, no build step. [three.js](https://threejs.org/) is the only thing it needs (a peer
dependency: you bring your own copy).

## The models

| Id | Name (working name) | What it is | Status |
| --- | --- | --- | --- |
| `needle` | **Needle** | A generic low-wing single-engine trainer with retractable tricycle landing gear, a one-piece bubble canopy that slides back over a two-seat side-by-side cockpit, wheel fairings, flaps, ailerons, elevator with a trim tab, rudder, cowl flaps, a nose bowl that curves into an ogive spinner with two air intakes set into it, wheel wells with doors, a sculpted two-blade propeller, every outside light, a lit cabin with seats, pitot heat, inflating de-ice boots and propeller heat. Realistic and Show systems looks. Three levels of detail. | Ready (0.6.1) |
| `whorl` | **Whorl** | A generic light single-engine helicopter: a three-blade main rotor and a two-blade tail rotor that turn at the rate you ask (`rotor`), blades that droop at rest and cone up at speed, a disc you tilt with the cyclic, skids, a cabin with hinged pilot doors and sliding cabin doors, seats and a panel inside, nav lights, two beacons, strobes, a landing light and a steerable searchlight that lights a spot on the ground. Rescue, medical, police, news and Charcoal & Gold paint schemes (generic). Realistic and Show systems looks. Three levels of detail. | Ready (0.4.0) |
| `bobbin` | **Bobbin** | A generic paraglider: an arched ram-air canopy with 48 cells (puffed between the ribs, open cell mouths at the front), suspension lines cascading in A, B, C and D rows down to four risers, brake lines to the pilot's hands, a speed bar, a pilot seated in a harness (a pod harness in free flight) and an optional paramotor: back-mounted engine, fuel tank, two-blade propeller and a round cage with a net. Brakes bend the trailing edge and bank the glider; the speed bar shortens the front risers. Canopy patterns: alternating cells, colored tips, sunburst, chevrons and more. Realistic and Show systems looks. Three levels of detail. | Ready (0.5.0) |
| `spindle` | **Spindle** | A generic high-wing single-engine trainer with fixed landing gear. | Next; not in the package yet ([plan](docs/spindle-plan.md)) |

### Planned models

Not built yet; all working names and generic designs. Each name comes from sewing, spinning or weaving.

- **Darner** (next, 0.8.0): a blimp. A darner is a darning egg, the smooth egg-shaped form you stretch a sock over to
  mend it.
- **Skein** (0.7.0): a hot-air balloon. A skein is a loosely coiled length of yarn, as round and soft as an envelope.
- **Spool**: a private jet. A spool holds thread wound tight for speed at the machine.
- **Thimble**: a light experimental airplane. A thimble is the small cap that protects the finger that pushes the needle.
- **Bodkin**: a fighter jet. A bodkin is a blunt, heavy needle for threading tape through a channel.
- **Heddle**: a tilt-rotor that takes off straight up, then tips its rotors forward to fly like an airplane. A heddle
  lifts and lowers warp threads on a loom.
- **Pincushion**: a target-practice drone. The cushion you stick pins into.
- **Twine**: a two-wing (biplane) trainer of the kind flown in the 1940s. Twine is two strands twisted together.
- **Silk**: a sailplane (a glider with long, thin wings and no engine). Silk is the lightest, smoothest thread.
- **Doily**: a flying saucer, just for fun. A doily is a round piece of lace.
- **Spindle** (low priority): a high-wing trainer with fixed gear (see the table above).

Every model goes into the same `MODELS` registry (`{ name, kind, description, modes, paint, build }`, where `kind` is
`'airplane'`, `'helicopter'`, `'glider'` and so on) and takes the same paint (`{ registration, pattern, second,
colors }`; Needle calls `second` `wingPattern`), the same visual `mode` (`'sim'` or `'demo'`, see below) and
`update(state, dt)` shape. Each model's `paint` declares which of its parts take the base, stripe and accent colors,
its patterns, its second pattern list and its named schemes (see [The shared paint system](#the-shared-paint-system)). A model simply ignores state fields it has no part for (a glider has no `rpm`, a saucer
no gear), so a game can drive any of them with the same code.

The models are original designs built from code. They are not copies of any real aircraft and carry no maker's
names, logos or paint schemes.

## Whorl, the helicopter

```js
import { buildWhorl, WHORL_PRESETS } from '@lewismoten/avioweave-hangar';
const heli = buildWhorl({ ...WHORL_PRESETS[3], registration: 'N0HELO' });   // the generic police scheme
scene.add(heli.group);                                                       // skids on y = 0
heli.update({ rotor: 1, lights: { nav: true, beacon: true, searchlight: true }, blink: true,
  searchlight: { pan: 0.3, tilt: 0.5 }, doors: 0, pilotDoors: 0, controls: { aileron: 0, elevator: 0, rudder: 0 } }, dt);
```

| Field | Range | Default | Notes |
| --- | --- | --- | --- |
| `rotor` | 0..1 | 0 | Rotor speed: 1 = 100 % (main rotor 395 rpm, tail rotor 6 times that). The blades turn at exactly that rate; at speed they blur into a disc and cone up 3.5 degrees (they droop 2.5 degrees at rest). `rotorRpm` (main rotor turns a minute) works too. Your code decides how fast it spools (the demo: about 8 s up, 20 s down). |
| `controls` | `{ aileron, elevator, rudder }` -1..1 | 0 | Cyclic changes each main blade's pitch by up to 10 degrees once a turn (the swashplate and pitch links move it) and tilts the disc up to 3 degrees (+ = right / nose up; Show systems tilts it twice as far so you can see it); pedals pitch the tail rotor blades up to 14 degrees. |
| `doors` | a number or `{ left, right }` 0..1 | 0 | The sliding cabin doors: out from 1.2 to 3 cm off the skin, then back 62 cm along the body on rails above and below. |
| `pilotDoors` | a number or `{ left, right }` 0..1 | 0 | The hinged pilot doors swing 72 degrees about their front edges. |
| `searchlight` | `{ pan: -1..1, tilt: 0..1 }` | `{ pan: 0, tilt: 0.35 }` | Pan up to 120 degrees each way, tilt from straight ahead to straight down; it slews at half its travel a second. Lit, the beam lights a spot where it meets the ground (y = 0). |
| `lights` | `{ nav, beacon, strobe, landing, searchlight, panel }` | all off | Red and green nav lights on the stabilizer tips, white tail light, red beacons on the fin and belly, strobes, landing light under the nose. Same flash rates as Needle (`blink: true`). |
| `avionics`, `avionicsBus1`, `avionicsBus2`, `cabinBright`, `blink`, `instant` | | | As for Needle. Avionics light the screens and a small panel light (0.6.4: one bus lights them at half brightness, both at full; Whorl's screens are not split per bus yet); the dome light (`lights.panel`) works with the avionics on or off. |

Whorl 0.6.2 (Lewis's review, each item measured in test/whorl-062.test.mjs and test/browser-whorl.mjs):

- **Rotor head.** A hub with flap hinges, pitch bearings and grips; every blade root sits inside its grip and every
  grip reaches into the hub in every pose (worst gap at most 1 mm). The swashplate rides on a sleeve on the mast, its
  plates fit the sleeve within 2 mm, and each pitch link joins the rotating ring to its blade horn (within 1 mm) at
  every stick position. The tail rotor blades sit in their hub at both pedal extremes.
- **Cowling and exhaust.** Closed caps, flush intake screens and slats (within 8 mm of the cowling), a closed exhaust
  stack; every mesh is closed or a deliberate double-sided, inner, decal or glass surface.
- **Cabin.** Frames round every opening, a floor, panel and glare shield, console, seats and bench, cyclic,
  collective and pedals, an overhead panel, all at least 2 cm inside the skin, and an inner skin 3 cm in. From either
  seat and through the open doors no background shows through a solid wall, roof or floor; from outside (4-24 m) the
  inside never shows through the nose. Doors are 1.5 cm larger than their openings and have a dark inner lining.
- **Lights.** Real fixtures with small halos, positioned and covering the angles of 14 CFR 27.1385-1401 (nav 110
  degrees, white tail light on the fin's trailing edge, beacons up and down), with one visibility source per light
  (`common/halo.js`): from the pilot's seat no tail light or fin beacon. The searchlight lights the ground several
  times brighter than the landing light at the same distance.
- **No rotor rings.** Light helicopters have no rotor de-ice, so Show systems makes nothing glow; it tilts the disc
  twice as far and shows the searchlight's aim line instead.
- **Tail number** on the boom's flat sides (6 mm off the skin), text color and backing by the liveries' contrast rule.
- **Charcoal & Gold** (#2E3135 / #B9BEC4 / #C9A227, belly band) is one of the named schemes.

`view` adds `rotor`, `mainRpm`, `tailRpm`, `mainAngle`, `tailAngle`, `mainDisc` and `tailDisc` (0..1 blur),
`coneDeg`, `discTiltDeg`, `pedalDeg`, `shownTiltDeg`, `doors`, `pilotDoors`, `doorsOpen`, `pilotDoorsOpen` and
`searchlight` (`{ pan, tilt, panDeg, tiltDeg, on }`). Demo mode draws the rotor's tip-path plane and the tail rotor's
path as colored rings, an aim line from the searchlight to its spot, and tilts the disc 1.5 times further; sim mode
(the default) shows only what a real helicopter shows. Model frame: nose toward -Z, skids on y = 0, rotor 10 m
across, 8.8 m long.

| Level | Triangles | Draw calls | What it has |
| --- | --- | --- | --- |
| `high` | ~20,100 | ~80 | Everything: the cabin inside (seats, panel, cyclics), door rails and handles, intake slats, crisp blade tip bands. |
| `medium` | ~4,500 | ~50 | A quarter of the segments, dark tinted glass and a cabin lining instead of the interior, still parts merged. |
| `low` | ~1,000 | ~35 | Eight-sided body that keeps the paint and the window cut-outs; rotors, doors and searchlight still move; lights are glows. |

Paint: body patterns `avioweave`, `stripes`, `swoosh`, `two-tone`, `chevron`, `checker-band`, `belly-band` (side
patterns in Needle's paint layout); blade tips `white-tips`, `yellow-tips`, `striped-tips`, `plain`; schemes
`AvioWeave` (default), `rescue`, `medical`, `police`, `news` and `Charcoal & Gold` (`WHORL_PRESETS`; it was called `private` before 0.6.2, and `setPreset('private')` still finds it). They are generic
colors and patterns only: no operator names, words or logos.

## Bobbin, the paraglider

```js
import { buildBobbin, BOBBIN_PRESETS } from '@lewismoten/avioweave-hangar';
const glider = buildBobbin({ ...BOBBIN_PRESETS[1], paramotor: true });   // the sunrise scheme, with a paramotor
scene.add(glider.group);                                                  // shown flying; the floor is y = 0
glider.update({ brakes: { left: 0, right: 0.3 }, speedbar: 0, rpm: 2400, lights: { strobe: true }, blink: true }, dt);
```

| Field | Range | Default | Notes |
| --- | --- | --- | --- |
| `brakes` | a number or `{ left, right }` 0..1 | 0 | Pulls that side's trailing edge down (up to 55 cm at the outer part) and banks the glider up to 12 degrees that way; both together flare (nose up 4 degrees). The pilot's hands follow the handles. |
| `speedbar` | 0..1 | 0 | Shortens the front risers 12 cm and pitches the wing 5 degrees nose down; the bar moves forward under the feet. |
| `rpm` | 0..2700 | 0 | The paramotor's propeller; it blurs into a disc above about 1,000 rpm. |
| `paramotor` | true/false | true | Back-mounted engine, tank, propeller and cage; without it the pilot flies a pod harness (also `setParamotor(on)` and the `paramotor` build option). |
| `lights` | `{ nav, strobe }` | off | Small red and green lights on the cage sides and a strobe on top (on the harness and helmet without a motor). |
| `blink`, `instant` | | | As for Needle. |

`view` adds `brakes`, `speedbar`, `bankDeg`, `pitchDeg`, `shownBankDeg`, `shownPitchDeg`, `trailingEdgeDrop`
(`{ left, right }` meters), `rpm`, `propAngle`, `propDisc` and `paramotor`. Demo mode colors the line groups (A red,
B yellow, C cyan, D green, brakes orange), rings the propeller's arc while it turns and banks and pitches 1.5 times
further; sim mode (the default) has dark lines with orange brake lines, as real ones are. The wing is 9.4 m across
(about 11.5 m laid flat) and the top of the canopy is 8.4 m up.

| Level | Triangles | Draw calls | What it has |
| --- | --- | --- | --- |
| `high` | ~22,600 | ~65 | 193 rings across the span with every cell puffed out, 152 lines in cascades, a detailed pilot with visor, harness shells and reserve, engine fins and exhaust, a two-ring cage with spokes and net. |
| `medium` | ~6,800 | ~38 | Half the rings (cells still puffed), 80 lines, a simpler pilot, fewer spokes; still parts merged. |
| `low` | ~1,500 | ~33 | Twelve rings and a coarse airfoil wearing the same picture, 18 lines, a blocky pilot and a plain cage; it still banks, brakes and spins its propeller. |

Lines are drawn as one `THREE.LineSegments` per level (thin, like real lines); `lodStats()` counts meshes and sprites,
so the lines add one draw call that is not in the table. Medium starts at 40 m and low at 110 m
(`BOBBIN_LOD_DISTANCES`): the glider is big.

Paint: canopy patterns `avioweave` (default), `alternating`, `tips`, `sunburst`, `chevrons`, `two-tone`, painted cell
by cell on all 48 cells (`canopyPaintAt`, `drawCanopy`); the underside `matching`, `plain` or `reversed`. The
harness and speed bar take the stripe color, the cage and risers the accent color, the canopy, helmet and paramotor
frame the base. Schemes: `AvioWeave`, `sunrise`, `high-vis`, `cross-country`, `forest` (`BOBBIN_PRESETS`). No tail
number: paragliders and paramotors carry none.

## Needle: how believable it is

Lewis asked whether Needle would fly. Its proportions sit in the normal light-single range (span 10 m, aspect ratio
about 7.1, taper 0.65, 15 % to 12 % thick foils, 6 degrees of dihedral, tail volumes about 0.52 horizontal and 0.041
vertical, a 1.86 m propeller). 0.6.1 fixed the rest; each item has a test in test/needle-061.test.mjs:

- **Propeller ground clearance** 23.6 cm static (14 CFR 23.925 asks at least 18 cm, 7 in, for a nose-wheel
  airplane): longer main and nose legs (0.79 m) and a 0.93 m propeller radius.
- **Incidence and washout**: the wing sits at +1.5 degrees at the root and -1.0 degrees at the tip (2.5 degrees of
  washout, turned about the quarter chord); the stabilizer at 0, 1.5 degrees below the root.
- **Cabin**: the wing stops at the fuselage side wall, 1 cm inside the skin, and the spar runs under a carpeted
  carry-through hump below the front seats, as on real low-wing singles; no wing is visible inside the cabin.
- **Wheel wells and doors**: the main wheels fold inward into a recess in each wing underside (a wheel bay and a slot
  for the leg, the lower skin cut away over them, dark unpainted walls), covered by an inner door and a door on the
  leg; the nose wheel folds back into a well in the lower nose behind two doors. The nose wheel steers with the
  rudder pedals (25 degrees each way, gear down only).
- **Nose and spinner**: the cowl's nose bowl curves into a round lip 1 cm outside a 50 cm ogive spinner; the
  spinner's base continues the bowl's line, and the two cooling inlets sit in the curved bowl.
- **Lights** follow the real coverage (14 CFR 23.1385-23.1401: red and green forward through 110 degrees to their own
  side, the white tail light 140 degrees aft, strobes and the beacon wide) and the airframe hides them; from the
  cockpit the pilot sees no tail light, tail strobe or beacon, and the wingtip lights only as small dim points, with
  the strobe flash lighting the wing. The beacon is a slim housing no wider than the fin tip with a 5 cm lens.
- **Mass and balance** (`src/models/needle/balance.js`): the first estimate put the center of gravity at -13 % to +5 %
  of the mean aerodynamic chord (MAC): far too nose-heavy. Shortening the nose 0.4 m (engine, cowl and propeller moved
  aft) and putting the battery in the tail cone was not enough on its own (4 % to 17 %), so the wing also moved 0.2 m
  forward and the main wheels sit at 50 % of the local chord. Result:

| Occupants | Fuel | Mass (kg) | CG (% MAC) | Tip-back angle | On the nose wheel |
| --- | --- | --- | --- | --- | --- |
| 1 | full (130 kg) | 802 | 15.4 | 24.0 deg | 18.8 % |
| 1 | minimum (25 kg) | 697 | 13.7 | 24.6 deg | 19.8 % |
| 4 | full | 1033 | 26.5 | 16.0 deg | 12.6 % |
| 4 | minimum | 928 | 26.5 | 15.7 deg | 12.6 % |

The masses are generic estimates, not data for a real airplane: propeller and spinner 25 kg, engine (a 180 hp
four-cylinder, dry with accessories) 150 kg, mount, cowl, firewall and oil 30 kg, fuselage structure and interior 130
kg, wing structure 135 kg (at 40 % MAC), tail surfaces 32 kg, main gear 40 kg, nose gear 18 kg, avionics and systems
20 kg, battery 15 kg (aft, in the tail cone, as many retractables do for balance), occupants 77 kg each (the FAA
standard adult, AC 120-27F), 180 L of fuel in the inboard wings. MAC 1.42 m, its leading edge at z -1.44. The test
keeps every loading within 12-32 % MAC, the tip-back angle at least 15 degrees and the nose wheel's share 8-20 %.

## Mask liveries (AeroWeave designs) on Needle

Needle also takes AeroWeave mask liveries: a design folder with `livery.json` and four mask rectangles (wing
2048 x 768, body 2048 x 512, nose 768 x 512, fin 1024 x 1024). It is an extra option on top of the patterns:

```js
import { buildNeedle, loadLiveryDesign, loadLiveryAtlas } from '@lewismoten/avioweave-hangar';
const plane = buildNeedle();
await plane.applyDesign('liveries/C09-Tailored-Tip/livery.json');   // or setDesign(design, await loadLiveryAtlas(design))
plane.setDesign(null);                                               // back to the procedural pattern
```

- Paint = mask.r * primary + mask.g * accent + mask.b * base, worked out in linear color in the skin and surface
  shaders. The masks go into one atlas texture (NoColorSpace, clamp-to-edge, with gutters so mipmaps never bleed).
- UV islands in the design's source coordinates: wings and stabilizers (top and bottom, left and right) run root
  (at the fuselage) to tip and leading to trailing edge; the cowling sides (`nose`) and the fuselage aft of the cowl
  (`body`) run forward to aft and roof to keel; the fin and rudder run leading to trailing edge and tip to root. The
  livery.json flips and screen edges are checked against these islands for every surface (test/livery-design.test.mjs).
- Every triangle belongs to one island, so seams (nose to body, the wingtip caps, the fin root) never smear.
- The registration moves into the design's `bodyID` box and is drawn on its own, so it reads left to right on both
  sides. Parts a design does not cover (spinner trim, fairings, gear doors) take its base color.
- All three levels of detail wear it. `MODELS.needle.paint.livery` declares the surfaces and assets.
- Both catalog formats work: the first batch (version 1) and **Fleet** (version 2: five aircraft types, a default
  "key colors" and a `colorful` palette per type, rotations and wrap modes). Transforms follow the Fleet rule: the
  stored image is rotated clockwise first, then flipped, so `surfaceMatrix(surface)` (display -> source, a 2x3
  matrix) undoes the flips and then the rotation; a surface's own `matrix` wins. Needle's islands use the standard
  airplane layout; a design whose airplane surfaces say otherwise is remapped through its matrices
  (`designRemap`, `remapLiveryUV`).

### The livery picker and the AvioWeave Liveries site

The demo's **Liveries** tab (next to Keys) loads designs live from the AvioWeave Liveries site. Both are project
sites on `lewismoten.github.io`, so by default it reads `../avioweave-liveries/catalog.json` on the same origin and
takes thumbnails and masks straight from there: no livery images are copied into the hangar or its Pages.

- Search by id, name, collection or series; the grid shows only designs for the shown model's aircraft type.
- Colors: **Key colors** (the red / blue / white mask key), **Colorful** (the design's alternate palette) or
  **Custom** (the Base / Primary / Accent pickers; moving a picker while a design is on switches to custom).
  **Off**, or any pattern / color set / scheme key, goes back to the procedural paint.
- Another liveries site: `?liveries=<url>` in the address, `window.AVIOWEAVE_LIVERIES = '<url>'` before the demo
  loads, or `demo.liveries.setBase(url)`. `?livery=C09&palette=colorful` opens with a design on.
- If the catalog can't load (for example before the liveries site is public), the tab says "Liveries not
  available" and everything else keeps working.
- **Live link with the gallery.** The gallery sends its selection on `BroadcastChannel('avioweave-livery')` and
  stores it in `localStorage['avioweave.livery.selection']` as `{ id, type, palette | colors: { primary, accent,
  base }, registration }` (`palette`: `default`/`key`, `colorful` or `custom`). The hangar reads the stored one on
  load and listens to both; a selection for another aircraft type switches to a model that wears it, if there is
  one. Each message is noted in the tab's log (and the console).
- Models: Needle wears `airplane` designs. Whorl (`helicopter`) and Bobbin (`paraglider`) don't yet: Fleet's
  helicopter and paraglider surfaces need their own UV islands on those models (Bobbin's canopy has 48 cells, Fleet's
  strips 32), so the tab says so for them.

Pure helpers for other pages: `liveriesBase`, `loadLiveryCatalog`, `filterCatalog`, `findDesign`,
`designFromRecord(entry, catalogUrl, { type, palette, colors })`, `paletteColors`, `resolveSurface`,
`thumbnailUrl`, `normSelection`, `LIVERY_CHANNEL`, `LIVERY_SELECTION_KEY`.

## Using the models from another page

`src/index.js` is the public entry, and it has no page or demo dependencies. A page on another path of the same
site (the AvioWeave Liveries gallery at `/avioweave-liveries/`) can import it straight from the hangar's Pages
site with no build step. It imports `three` by its bare name, the same way the demo does, so the page **maps
`three` with an import map**: to its own copy of three.js (0.160 or newer), or to the hangar's. Use one copy of
three for the page and the models.

```html
<script type="importmap">{ "imports": { "three": "../avioweave-hangar/demo/vendor/three.module.min.js" } }</script>
<script type="module">
  import * as THREE from 'three';
  import { MODELS, buildModel, loadLiveryCatalog, designFromRecord } from '../avioweave-hangar/src/index.js';
  const cat = await loadLiveryCatalog('./');                       // this site's catalog.json
  const model = buildModel('needle', { registration: 'NWEAVE' });  // MODELS.needle.aircraftType === 'airplane'
  scene.add(model.group);
  if (model.wearsLiveries) await model.applyDesign(designFromRecord(cat.designs[0], cat.url, { type: MODELS.needle.aircraftType, palette: 'colorful' }));
  model.setDesign(null);                                           // the procedural paint again
</script>
```

- `MODELS[id]`: `{ name, kind, aircraftType, description, modes, paint, build }`; `aircraftType` is the AvioWeave
  Liveries type (`needle` airplane, `whorl` helicopter, `bobbin` paraglider). `liveryTypeOf(id)` gives the type a
  model can wear today (or null); `modelForLiveryType(type)` the model for a type.
- Every built model has `wearsLiveries`, `setDesign(design | null)`, `applyDesign(design | url)` and
  `setDesignColors(colors)`. On a model that doesn't wear its type yet, `setDesign(null)` is fine and a design is
  refused with a clear error.
- test/browser-liveries.mjs checks this from a page served at `/avioweave-liveries/` on the same server.

**Stable from 0.6.0.** The entry's exports, `MODELS` fields, the model factories and the livery methods above keep
working in every later release; a breaking change to any of them needs a major version bump (to 1.0.0, then 2.0.0).

## The shared paint system

Every model wears paint the same way (`src/common/paint.js`):

- One set of colors `{ base, primary, accent }` and three roles: **base** (`colors.base`, the main color),
  **stripe** (`colors.primary`, the main stripe and pattern color) and **accent** (`colors.accent`, thin stripes,
  checks, trim). `roleColor(colors, role)` reads one.
- One shared list of color sets (`PALETTES`, the same fourteen as `LIVERY_PALETTES`): 'next color set' steps through
  the same list on every model.
- `MODELS[id].paint` declares `roles` (which parts take each role), `patterns`, `second` (`{ label, patterns }`:
  Needle's wings, Whorl's blade tips, Bobbin's underside), `presets` (named schemes) and `registration`. `paintProblems(decl)` checks one;
  `normModelLivery(decl, livery)` fills in a livery for it; a built model's `paintParts()` lists the meshes that take
  each role.
- Side patterns (`SIDE_PATTERNS`, `sideBands`, `sidePaintAt`, `drawSidePaint`): Needle's six plus `checker-band` and
  `belly-band`, for any body painted from the side in Needle's u (nose to tail) / v (keel to top) layout.

## About the name

Avio represents aviation, while Weave represents both the World Wide Web and the interconnection of individual
cockpit components into a unified experience. The models keep the thread theme: a **needle** pulls the thread
through (and suits a sleek plane that tucks its wheels away), a **spindle** is the rod that spins thread, and a
**bobbin** is the spool a loom's thread winds on. The default tail number, NAVIO, is a nod to AvioWeave too.

## Quick start

Install it straight from GitHub (it is not on the npm registry):

```sh
npm install three github:lewismoten/avioweave-hangar#v0.6.5
```

or in `package.json`: `"@lewismoten/avioweave-hangar": "github:lewismoten/avioweave-hangar#v0.6.5"`.

With a bundler (Vite, webpack, esbuild) just import it. Without one, map `three` with an import map and point at the
files (copy `src/` anywhere you like):

```html
<script type="importmap">{ "imports": { "three": "./vendor/three.module.min.js" } }</script>
<script type="module">
  import * as THREE from 'three';
  import { buildNeedle } from './vendor/avioweave-hangar/src/index.js';

  const plane = buildNeedle({ registration: 'NAVIO', mode: 'sim' });   // the AvioWeave paint scheme
  scene.add(plane.group);                      // a THREE.LOD: three levels of detail in one object
  plane.group.position.set(0, -plane.groundY, 0);   // stand it on y = 0

  function frame(dt) {                          // dt = seconds since the last frame
    plane.update({
      gear: { nose: 1, left: 1, right: 1 },     // 1 = down, 0 = up
      rpm: 2300,
      lights: { nav: true, beacon: true, strobe: true },
      blink: true,
      controls: { aileron: 0, elevator: 0, rudder: 0 },
      flaps: 0, trim: 0, canopy: 0,
    }, dt);
    renderer.render(scene, camera);
  }
</script>
```

Every frame you hand `update()` what the airplane *should* be doing; the model moves its parts there at a believable
speed (flaps take about three seconds to go all the way down, the canopy about two seconds). Leave a field out and it uses
the default (gear down, everything off, controls centered).

## Looks: Realistic and Show systems (`mode`)

Every hangar model has two looks, chosen with the `mode` option or live with `plane.setMode('sim' | 'demo')`. The demo
calls them **Realistic** (`'sim'`) and **Show systems** (`'demo'`), in the **Look** group at the top of the side panel
(key M): "Show systems: heaters glow and control surfaces move farther so you can see them." It is a display choice,
not a heat switch; the API values stay `'sim'` and `'demo'`.

| | `'sim'` Realistic (default) | `'demo'` Show systems |
| --- | --- | --- |
| Meant for | A game or simulator: only what you would see on the real airplane | Teaching and device demos: extra visuals that explain what a switch does |
| Pitot heat | Nothing to see (a real heated pitot tube looks the same hot or cold) | The tube glows orange, with heat shimmer |
| De-ice boots | The rubber boots on the wings, stabilizer and fin inflate and deflate | The boots inflate *and* glow blue, the windshield tints blue |
| Prop heat (`propHeat`) | Plain black heater boots on the inboard leading edge of each blade | The blade boots glow blue, stopped or turning, with a blue ring on the blur disc |
| Trim tab, ailerons, elevator, rudder | Their real angles | Swung 1.5 times further (`DEMO_SWING`), so small moves are easy to see. `view.surfaceDeg` and `view.tabDeg` still report the real angles; `view.shownDeg` has what is drawn |
| Flaps, gear, lights, flash rates | Real | The same (never exaggerated) |

`view.highlights` tells which demo-only visuals are showing (`{ pitotGlow, deIceGlow }`). Prop heat and de-ice are separate
switches: the boots switch lights the wing and tail boots only. The AvioWeave device demos
(switch panel, throttle quadrant) build in demo mode; the hangar demo starts in sim mode.

Model frame: meters; the nose points toward **-Z**, up is **+Y**, the right wing is **+X**. The wheels touch at
`plane.groundY` (about 0.08 m), so move the group by `-groundY` to stand it on the floor. Span 10 m, length 7.85 m with
the spinner.

## The parts of an airplane, in plain words

You don't need to have flown to use the model. Here is what each moving part and light is for, and which field of
`update()` moves it.

| Part | What it does in a real airplane | `update()` field |
| --- | --- | --- |
| **Ailerons** | Hinged strips on the back edge of each wing, near the tips. They move opposite ways: one up, one down. The wing with the lowered aileron lifts more, so the airplane **rolls** (tips one wing down) to turn. | `controls.aileron` -1 (roll left) .. 1 (roll right) |
| **Elevator** | The hinged back half of the small horizontal tail wing. Up tips the tail down and the nose up: it **pitches** the nose up or down. Pulling the control wheel back raises it. | `controls.elevator` -1 (nose down) .. 1 (nose up) |
| **Rudder** | The hinged back part of the upright tail fin, moved by the pilot's feet. It swings the nose left or right: **yaw**. Pilots use it with the ailerons to keep turns smooth. | `controls.rudder` -1 (nose left) .. 1 (nose right) |
| **Trim tab** | A strip on the back 40% of the left elevator, from near the body to past the middle. Holding the nose at the right angle by hand all flight is tiring, so the pilot sets trim: the tab moves the *opposite* way to the elevator, and the air pushing on it holds the elevator where it was set. **Trim holds the nose** so the pilot can let go. | `trim` -1 (nose down) .. 1 (nose up) |
| **Flaps** | Panels on the back edge of the wings, near the body, that hinge down. Down, they let the wing lift more at slow speed, so the airplane can land slower and steeper. Up for cruising. | `flaps` 0 (up) .. 1 (30 degrees down) |
| **Cowl flaps** | Two small doors under the engine cover. The engine is cooled by air flowing through the cover; opening them lets more hot air out (on the ground and in climbs), closing them keeps the engine warm in cruise. | `cowlOpen` 0 .. 1 |
| **Landing gear** | The wheels. "Retractable" means they fold away after takeoff to cut drag: here the main wheels fold inward into the wings and the nose wheel folds back into the nose, with doors that open and close around them. | `gear.nose`, `gear.left`, `gear.right` 0 (up) .. 1 (down) |
| **Sliding canopy** | The clear bubble over the cockpit. The front part (the windscreen) is fixed; the rest rolls back on two rails along the top of the body so people can step in from the wing, and forward again to close. Pilots often taxi with it open a little for air. | `canopy` 0 (shut) .. 1 (open) |
| **Wheel fairings** | Smooth covers over the wheels that cut drag. Here they are small enough to fold away with the wheels. | (always there) |
| **Propeller** | Turned by the engine, it pulls the airplane forward. Starting, it turns slowly (the starter motor cranks it); running, it spins too fast to see, so the model shows a blurred disc. The tips are painted (white on the AvioWeave scheme, yellow on the others) so people can see a turning propeller. | `rpm` |
| **Navigation lights** | Steady lights that show other pilots which way you are pointing: **red on the left wingtip, green on the right**, white on the tail. Seeing red on the left and green on the right means the airplane is coming toward you. | `lights.nav` |
| **Beacon** | A red flashing light on top of the fin. It is turned on before the engine starts and means "this airplane is running, stay clear". One flash every 1.2 s (50 a minute). | `lights.beacon` (+ `blink: true` to flash) |
| **Strobes** | Very bright white flashes on the wingtips and tail, so other aircraft can see you from far away. A quick double flash every second (60 a minute). | `lights.strobe` (+ `blink: true` to flash) |
| **Taxi light** | A wide, dim light on the nose gear leg for driving around the airport. It folds away with the gear, so it only shines when the nose gear is down. | `lights.taxi` |
| **Landing light** | A narrow, bright light in the left wing's front edge that reaches far ahead, for takeoff and landing. | `lights.landing` |
| **Panel light** | Lights the instrument panel and the cabin at night (warm white). | `lights.panel` |
| **Avionics** | The radios and navigation boxes in the middle of the panel; their displays glow red. | `avionics` (both), `avionicsBus1` (upper stack), `avionicsBus2` (lower stack and autopilot) |
| **Pitot heat** | The pitot tube under the left wing measures airspeed from the air rushing into it. Ice could block it, so it has an electric heater. A real one shows nothing when it is on, so sim mode shows nothing; demo mode makes it glow orange with heat shimmer. | `pitotHeat` |
| **De-ice boots** | Black rubber strips on the front edges of the wings and tail with air tubes inside. Switched on, air swells the tubes for a couple of seconds to crack ice off, then sucks them flat again, over and over. Both modes show the boots swelling (about 2 cm on the tubes) for 2.4 s every 6 s; real systems wait a minute or more between cycles. Demo mode also makes them glow blue. | `deIce` |
| **Propeller heat** | Electric heaters in the propeller blades' roots that keep ice off them. Nothing to see on a real airplane or in either mode; the state is there for your systems. | `propHeat` |

## API

```js
import { buildNeedle, buildModel, MODELS, VERSION } from '@lewismoten/avioweave-hangar';
```

### `buildNeedle(options)` (also exported as `buildRetractablePlane`; `buildModel('needle', options)` does the same)

| Option | Default | Meaning |
| --- | --- | --- |
| `registration` | `'NAVIO'` | The tail number painted on both sides (see Paint). |
| `pattern` | `'avioweave'` | Body paint: `'avioweave'` (two swooshes from the nose up into the fin), `'stripes'`, `'swoosh'`, `'two-tone'`, `'ribbon'` or `'chevron'`. |
| `wingPattern` | `'avioweave'` | Wing and tail paint: `'avioweave'` (colored wingtips and fin top, a stripe up the fin), `'classic'`, `'tip-bands'`, `'stripes'`, `'two-tone'`, `'checker'` or `'sunburst'`. |
| `mode` | `'sim'` | `'sim'` (realistic only) or `'demo'` (extra visuals that explain; see Sim and demo modes). |
| `colors` | red and navy on white | `{ base, primary, accent }`, each `0xRRGGBB` or a CSS color (`'#0b6e4f'`, `'rgb(11 110 79)'`, `'navy'`). |
| `paint` | drawn for you | A ready-made fuselage texture (`THREE.Texture`) or canvas, 1024 x 256 (see Paint). |
| `level` | `'auto'` | Which level of detail to show: `'high'`, `'medium'`, `'low'`, or `'auto'` (switch by camera distance). |
| `levels` | all three | Build only some levels, e.g. `['high']` or `['low']`, to save memory. |
| `lodDistances` | `{ medium: 25, low: 70 }` | Meters from the camera where each level starts (with `level: 'auto'`). |
| `trimTabColor` | the primary color | Paint the trim tab another color, e.g. `0xff9f1c` to make it easy to spot. |
| `jacks` | `true` | Show the three stands that hold it up in a hangar (so the gear can swing). |

### What it returns

| Member | Meaning |
| --- | --- |
| `group` | The `THREE.LOD` to add to your scene (same object as `lod`). |
| `update(state, dt)` | Move everything toward `state` over `dt` seconds. Returns `view`. |
| `view` | What is shown right now (see below), handy for HUDs and tests. |
| `setLevel(level)` | `'high'`, `'medium'`, `'low'`, `'auto'` (or 0, 1, 2). |
| `level` / `levelChoice` | The level being drawn / what was asked for (`'auto'` or a fixed level). |
| `lodStats()` | `{ high: { triangles, drawCalls, distance }, medium: ..., low: ... }` for what each level would draw now. |
| `setLivery({ registration, pattern, colors }, paint?)` | Repaint everything (all levels). |
| `setColors({ base, primary, accent })` | Change some colors, keep the rest. |
| `setPattern(name)`, `setWingPattern(name)`, `setRegistration(text)` | Change one thing. A tail number that could be real is replaced by NAVIO. |
| `setMode('sim' \| 'demo')` / `mode` | Switch the look at once (redraws with the last state) / the current one. |
| `livery` | The livery in use (colors as numbers). |
| `setJacks(on)` | Show or hide the hangar stands. |
| `anchors` | Named `Object3D`s at interesting places (`cabin`, `canopy`, `doors`, `propeller`, `cowl`, `pitot`, `flaps`, `ailerons`, `elevator`, `trimTab`, `rudder`, `mainGear`, `noseGear`, each light), for labels or effects. |
| `lamps` | The light lenses and glow sprites, by name (for aiming your own spot lights). |
| `groundY` | Height of the wheels' bottoms in the model frame. |
| `levels` | Each level's own parts (`levels.high.parts.flaps.left` etc.), if you want to reach in. |
| `bounds` | `{ length, span }` in meters. |

### `update(state, dt)`: the state

| Field | Range | Default | Notes |
| --- | --- | --- | --- |
| `gear` | `{ nose, left, right }` 0..1 | all 1 (down) | In between = the leg is moving. The doors open first, then the leg swings. Your code decides how fast the gear travels. Leave it out to keep the last position. |
| `rpm` | 0 and up | 0 | Below ~250 the blades turn at their real speed; above ~750 a disc only. |
| `lights` | `{ nav, beacon, strobe, taxi, landing, panel }` true/false | all off | |
| `blink` | true/false | false | true: the beacon and strobes flash at the real rates above. false: they glow steadily. |
| `avionics`, `pitotHeat`, `deIce`, `propHeat` | true/false | false | The boot cycle starts when `deIce` turns on. `avionics: true` means both avionics buses on. |
| `avionicsBus1`, `avionicsBus2` | true/false | follow `avionics` | (0.6.4) Each avionics bus on its own, as on a typical light single: bus 1 lights the upper radio stack (COM/NAV 1, transponder), bus 2 the lower one (COM/NAV 2, audio panel, autopilot) and the autopilot's amber mode strip beside it. Each bus has its own red cabin light (bus 1 high, on the glareshield and canopy; bus 2 low, on the knees and floor), so the glow with both is about 1.5 times either alone. In the demo, 7 is bus 1 and Shift+7 bus 2 (0.6.5), and the Cabin view (Shift+4) looks at the panel from behind the seats. An unset bus follows `avionics`; `normState` reports `avionics` true when either bus is on. |
| `cowlOpen` | 0..1 (or true/false) | 0 | Travels in about half a second. |
| `cabinBright` | 0 and up | 1 | Scales the cabin lights (try 2 in daylight). |
| `controls` | `{ aileron, elevator, rudder }` -1..1 | 0 | Full travel: ailerons 18 degrees, elevator 22, rudder 25. Each travels fully in a third of a second. |
| `flaps` | 0..1 | 0 | 1 = 30 degrees, about 10 degrees a second. Notches are up to you (the demo uses 0, 10, 20, 30 degrees). |
| `trim` | -1..1 | 0 | 1 = the tab 20 degrees down (nose-up trim); the elevator settles 5 degrees up with it. |
| `canopy` | 0..1 | 0 | 1 = the hood rolled 62 cm back (and lifted 3.5 cm to clear the body). |
| `doors` | a number, `{ cabin }` or `{ left, right }` | 0 | The 0.1 and 0.2 name: opens the canopy as far as the largest value. |
| `instant` | true/false | false | Jump straight there (no travel), e.g. for the first frame. |

Numbers outside a range are clamped and anything missing or nonsense falls back to the default, so `update()` never
throws on bad input. `normState(state)` (exported) shows exactly what the model will use.

`view` has `gear`, `doors` (the *gear* doors, `{ nose, left, right }`), `canopy` (0..1), `canopyOpen`, `cabinDoors` (both = the canopy, for older code), `rpm`, `propDisc` (0..1 blur),
`lights` (what you asked, plus `taxiShining`), `lit` (each lamp right now, including flash phase), `cowlDeg`,
`flapDeg`, `tabDeg`, `controls`, `surfaceDeg` (real angles), `shownDeg` (drawn angles), `pitotHeat`, `deIce`,
`propHeat`, `boots` (0 flat .. 1 inflated), `mode`, `highlights`, `livery` and `level`.

## Levels of detail (LOD)

A model drawn small in the distance doesn't need all its triangles. Needle comes as three versions of the same
airplane inside one `THREE.LOD`, and three.js picks one each frame by distance from the camera.

| Level | Triangles | Draw calls | What it has |
| --- | --- | --- | --- |
| `high` | 26,810 | 163 | Everything: smooth curves, the cabin under the canopy (seats, instrument panel, radio stack, control wheels, lining, spar carry-through), inflating de-ice boots on the wings, stabilizer and fin, wheel wells and doors, a steerable nose wheel, canopy rails, antennas, rim details, a 14-station sculpted propeller with heater boots. |
| `medium` | 7,500 | 99 | Same shape with about a quarter of the segments; a simple cabin in the same colors under the same clear glass (no white skin, nothing sunk into it), no antennas, a 6-station propeller; parts that never move merged into one mesh per material. Keeps the paint, the tail number, the wells and the boots. |
| `low` | 1,294 | 19 | Simple tapered shapes; the body keeps its paint and the wings and tail keep the wing paint picture (the same upper and lower pictures, never stretched across the leading or trailing edge), the black boot bands (matte rubber, their own mesh) and prop boots, the rest has colors baked in; the canopy is opaque tinted glass shaded to match the detailed levels' glass over the cabin. Still moves its gear, propeller, flaps, control surfaces and trim tab, and shows every light as a glow. The canopy hood slides. No tail number, cowl flaps or pitot tube; the wheel fairings (0.6.2) are 18-facet shells in the fairing color. |

Every level shows the same colors in the same places (0.6.1): the boot bands come from one description
(`boots.js`), the wing pictures are chosen per triangle, and test/browser-needle.mjs renders high, medium and low from
the same camera for every scheme, wing pattern and two Fleet liveries and compares the mean color per region.
0.6.2 was the Whorl review release plus Needle's nose, gear and tail-number paint; 0.6.3 adds the surface-detail
layer (below) and fixes Bobbin's cage and speed bar; 0.6.4 splits the avionics into two buses; 0.6.5 makes the split
plain to see (panel layout, autopilot strip, demo keys, Cabin view); 0.6.6 cuts the draw calls and adds two far
levels.

### Surface detail (0.6.3)

A close-up layer over the paint, separate from it, so any scheme or livery looks painted onto real panels
(`src/models/needle/surface-detail.js`). It is generated in code at load (about half a second, once), with no image
files.

- **Maps in Needle's own uv spaces.** The fuselage map is 2048 x 512 and the wing/tail/fin map 2048 x 1024. Each has
  a cavity channel (seams darken the paint a little), a roughness offset, a metalness channel and a normal map
  (recessed seams, slightly raised fastener heads). The content, with positions in meters in `PANEL` and
  `WING_PANEL`:
  - cowl: the firewall seam at the cowl's aft edge, the upper/lower split line with quarter-turn fasteners (bare
    stainless), and the oil door;
  - fuselage: butt lines at 0.35, 1.6, 2.35 and 3.3 m, a lap line and the wing-root fairing edge;
  - plates: a tail-cone inspection plate, a rough step plate and a hand-hold plate;
  - bare metal: antenna base plates and a static port;
  - wing: rib and spar joints, the root seam, a fuel cap with a metal rim, underside inspection plates and a rough
    non-slip walkway on the root;
  - tail: joints on the stabilizer and fin;
  - light wear: staining behind the cowl's air exit, belly grime, grime by the gear.
  Most light-aircraft rivets are flush, so none are drawn. The hinge gaps are real geometry already.
- **Order.** Paint first, then the tail number (and its panel), then the seams. The tail number samples the same
  fuselage map, so a seam runs through the letters the way it would through real paint.
- **Finish per color slot.** `livery.finish = { base, primary, accent }`, each `'gloss'` (the default), `'satin'`,
  `'matte'` or `'metallic'`; set it with `plane.setFinish({ primary: 'metallic' })`. It follows the mask under each
  pixel (procedural patterns are drawn a second time in pure red, green and blue to get it). Charcoal & Gold has
  metallic silver and gold. In schemes it is an optional field, `primary-finish=metallic accent-finish=metallic`
  (only non-gloss slots are written; older v1 readers skip it). The liveries gallery's selection message may carry
  `finish` too.
- **Metal and rubber.** Struts, the fork, axles, hubcaps, hubs, the pitot and a polished spinner become bare metal
  (metalness 1). Tires and boots get duller (roughness 0.92).
- **Environment.** A small dim studio with two soft boxes, drawn in code (`environmentTexture()`, 256 x 128, nothing
  to license), so gloss and metal show reflections.
- **Clear coat.** Gloss and metallic paint get a clear coat (MeshPhysicalMaterial twins of the painted materials,
  swapped in only while the layer is on). It goes on every level, not just high: its reflection changes the color a
  little, and the LOD rule keeps colors the same at every level. Measured on an RTX 3080 Ti, swapping the skin and
  surfaces to clear-coated physical materials made no measurable difference (3.06-3.38 ms either way), so it stays.
- **Levels.** High gets everything. Medium gets a fainter cavity and the flat finish values (no roughness, metalness
  or normal maps). Low gets the finish values only. Every level gets the same environment, so colors match.
- **Switch.** Use `buildNeedle({ surfaceDetail })` (default on), `plane.setSurfaceDetail(bool)` or `view.surfaceDetail`.
  In the demo it is the Look group's "Surface detail" box (default on; `?detail=off` starts with it off). Off is
  pixel-identical to 0.6.2: test/browser-surface.mjs renders 0.6.2 and 0.6.3 side by side for three liveries and
  four views and compares every pixel.
- **Measured.**
  - Mean airplane luminance changes at most 6 % on vs off.
  - Seams are 9-32 levels darker than skin 6 cm away (vs at most 10 without the layer).
  - The gloss highlight peak rises from 191 to 255.
  - No extra draw calls; about 0.2 ms a frame on the GPU (see the release notes).
- Whorl and Bobbin get the same layer when they are next touched (their own panel layout in their own uv space);
  until then the switch is Needle's only (the demo box does nothing on them).

### Bobbin fixes (0.6.3)

- **Cage clear of the propeller.** The main hoop rings the prop plane 8 cm outside the blade tips. The spokes run from
  the frame to a front ring 14 cm ahead of the prop plane, and straight struts at the hoop's radius join the front
  ring, the hoop and a rear ring. The net sits on the rear ring, 16 cm behind the prop plane. test/bobbin-063.test.mjs
  measures at 36 prop angles: the closest part is the hoop, 6.4 cm from a blade, on every level (target at least
  5 cm). In 0.6.2 the spokes crossed the prop disc.
- **The feet push the speed bar.** At 0 the feet rest and the bar hangs 4 cm in front of the toes. From 0 to 0.3 the
  feet lift and the heels hook onto the bar with the knees bent. From 0.3 to 1 the knees extend and the bar goes
  forward and down with the heels on it. Two-bone IK, the knee bending up. Measured: heel on the bar within 2 cm at
  0.5 and 1, bone lengths constant, no step over 3.5 cm per 2 % of travel, legs clear of the seat board. The seat
  board sits 2 cm lower to give the thighs room.

### Paint on the nose, gear and tail number (0.6.2)

- **Cowl and nose.** Every painted surface ahead of the cowl's aft edge (the nose bowl into the spinner, the inlet
  surrounds, the cowl flaps) wears the design's `nose` picture. Its u runs along the cowl's surface (arc length of
  the side profile, `noseU()` in livery-uv.js), not straight along z, so the forward-facing bowl gets its share of
  the picture instead of one smeared first column; u = 1 at the aft edge meets the body's u = 0, so a continuous
  design has no seam (measured: at most 2 levels across it). 0.6.0/0.6.1 painted the cowl's front face and the inlet
  surrounds flat base white and the cowl flaps grey.
- **Gear doors and cowl flaps** take the skin they close against: the nose doors the fuselage paint, the main and
  strut doors the wing's underside, each mapped where it sits closed, so with the gear up the paint lines up (both
  paint systems).
- **Wheel fairings** take one scheme color, `livery.fairing` / `plane.setFairing()`: `'auto'` (default; the dominant
  color on the lower body near the gear, falling back to base), `'base'`, `'primary'`, `'accent'` or a color. The
  same on every level (the low level now has fairings too).
- **Spinner**, `livery.spinner` / `plane.setSpinner()`: `'auto'` (default; procedural patterns as before: primary on
  swoosh and two-tone, base on AvioWeave, polished metal otherwise; a mask livery: the dominant color of its nose
  picture just behind the spinner), `'metal'`, `'base'`, `'primary'`, `'accent'` or a color.
- **Tail number from the liveries' registration slot** (AvioWeave Liveries registration interface v1,
  `src/common/registration.js`): the clean body picture by default (`body: 'original'` for the old one), the letters
  laid out in the design's slot, the text color picked for at least 4.5:1 contrast (WCAG) against every paint under
  the letters, and a backing panel in the base color hugging the text when `backing` is `'auto'` and no color
  reaches it (`'none'` never, `'panel'` always). `plane.setRegistrationStyle({ backing, textColor })` overrides the
  design ('default' = the design's own). The layout runs in meters on the airplane so letters keep their shape (the
  body picture is stretched about 2:1). The procedural patterns use the same rule on a fixed slot between the wing
  and the stabilizer, and Whorl on its tail boom. `view.registration` reports the text color, contrast and backing.
  Drawn over the paint; the 0.6.3 seam layer goes over it.
- **Real registrations.** N-numbers by the FAA's rules (N47AW, N12345, N1234Z) and prefix-dash marks (C-GABC,
  G-ABCD, D-EABC) are accepted; NAVIO stays the default.

One visibility source per light (`halo.js` over `visibility.js`) drives the halo, its bright core and the lens' lit
color on every level, once per frame and camera; halos are never frustum-culled, so `view.lightSeen` (per level) is
always what the last camera saw. A light the airframe or the seat back hides shows no halo and no lit lens.

Counted with the demo's starting state (gear down, nav lights and beacon on); each lit light adds a sprite or two,
so the numbers change a little with what is switched on. `plane.lodStats()` gives the live numbers.

Guidance:

- **One airplane the player looks at** (a hangar, a cockpit game, a menu): `level: 'high'`.
- **A few airplanes around an airport**: `level: 'auto'` (the default). Medium starts at 25 m and low at 70 m from
  the camera; change them with `lodDistances`.
- **Many airplanes** (traffic, parked rows): `levels: ['medium', 'low']` or just `['low']`, to skip building the
  cabin at all.
- All levels share one paint texture and keep the same outline and colors, so the switch is hard to spot. The low
  level adds the paint texture and one merged mesh; everything else is a few small moving parts.

## Paint

- `colors.base` is the body color, `primary` the main stripe, wingtips, elevator and rudder, `accent` the thin second
  stripe (the "trim" color in paint talk). `swoosh` also paints the fin and spinner primary, `two-tone` the spinner.
- Fourteen ready-made color sets (`LIVERY_PALETTES`): AvioWeave (white, navy, sky blue) first, then the original six
  on light bases; each light set is followed by one on a colored base, so stepping through them alternates.
- Named paint schemes (`LIVERY_PRESETS`): `AvioWeave` (the default: white with a navy and a sky-blue swoosh from
  the nose up into the fin, matching wingtips and fin top, white spinner and propeller tips) and
  `classic red and navy` (the 0.1 and 0.2 default: stripes, classic wings). Pass one as the livery:
  `buildNeedle({ ...LIVERY_PRESETS[1] })`.
- `wingPattern` paints the wings and tail: `classic` (primary tips, ailerons, elevator, rudder), `tip-bands`,
  `stripes`, `two-tone` (colored undersides), `checker` and `sunburst` (rays from the wing roots). They are drawn
  on one 1024 x 512 picture (`drawSurfacePaint`, regions in `SURFACE_REGIONS`) that every level uses.
- The tail number is drawn in the livery color that contrasts most with the base: dark marks on light bases,
  light marks on dark ones.
- **Tail numbers** (0.6.2): real formats are accepted. US N-numbers follow the FAA's rules: N, a first digit 1-9,
  at most five characters after the N, at most two letters and only at the end, no I or O (N1, N47AW, N12345,
  N1234Z). Other countries use the ICAO style: a one- or two-character prefix, a dash and 1-5 letters or digits
  (C-GABC, G-ABCD, D-EABC, VH-ABC). Made-up N marks (N, then a letter or 0: NAVIO, N0WRN) still work, and NAVIO
  stays the default; anything else falls back to it. `isValidRegistration(text)`, `isRealRegistration(text)`.
- Your own fuselage art: a 1024 x 256 canvas or texture where x runs from just behind the spinner (left) to the tail
  end (right), and y from the top of the body (top) to the keel (bottom) at each point along the length. Both sides
  of the airplane use the same picture. `drawPaint(ctx, livery)` draws the built-in patterns in that layout, and
  `paintAt(pattern, u, v)` tells which color is where.

## The demo

`index.html` + `demo/` (GitHub Pages friendly, no build step). One model in a hangar, picked from the **Model** list
(or `#whorl` / `#bobbin` in the address), driven only by the keyboard and not wired to any hardware. Each model has its own key
list in the side panel; Needle's keys:

The keys are in outlined groups in the side panel (each heading opens and closes its group):

| Group | Key | Does |
| --- | --- | --- |
| **Look** (top) | M | Realistic / Show systems: "Show systems: heaters glow and control surfaces move farther so you can see them." |
| **Engine** | Space | Start / stop the engine |
| | 7 | Avionics bus 1 (upper radio stack) |
| | ⇧7 | Avionics bus 2 (lower radio stack and autopilot) |
| **Gear and doors** | G | Landing gear up / down (the doors open and close around it) |
| | D | Slide the canopy open / shut |
| | C | Cowl flaps open / shut |
| | J | Jacks under the wings |
| **Flight controls** | ← → | Ailerons (hold) |
| | ↑ ↓ | Elevator: nose down / up (hold) |
| | Z X | Rudder: nose left / right (hold; also steers the nose wheel) |
| | F / Shift+F | Flaps down / up one notch |
| | [ ] / T | Trim nose down / up / center (the NOSE DN .. NOSE UP bar shows it) |
| **Ice protection** | 8 | Pitot heat: heats the airspeed probe |
| | H | Prop heat: heats the propeller blades |
| | 9 | De-ice boots: inflates rubber boots on wings and tail |
| | | Visible in Show systems; realistic look shows nothing, like a real plane. |
| **Lights** | 1 | Navigation lights |
| | 3 | Strobes |
| | 2 or B | Beacon (B only ever toggles the beacon) |
| | 5 | Landing light |
| | 4 | Taxi light |
| | 6 | Panel light |
| **Paint** | P / W / K L / Y | Next body pattern / next wing pattern / previous and next color set (colors only, the pattern stays) / next named scheme (Shift+Y back) |
| | R | Edit the tail number (paints as you type; Enter or leaving the box applies; Esc leaves) |
| **View and camera** | V / 0 | Detail level: cycle high, medium, low / back to automatic |
| | S | The three levels side by side |
| | N | Dim hangar / daylight |
| | Shift+1 .. Shift+6 | Camera: nose close-up, tail and elevator, left wing, cabin, three-quarter view, top view |
| | Shift+arrows | Pan the camera |
| | = / − | Zoom in (down to 0.8 m) / out |
| | O | Reset the camera |

Whorl's groups: Look; Engine; Doors; Flight controls; Searchlight; Lights; Paint; View and camera. Space starts or stops the engine (the rotor spools up and coasts down), D slides the cabin doors,
Shift+D swings the pilot doors, arrows are the cyclic (they tilt the rotor disc), Z X the pedals, [ ] turn the
searchlight, { } tilt it, T centers it, 4 lights it, 1 2 3 5 6 7 nav lights, beacons, strobes, landing light, cabin
light and avionics; the side panel's LIGHT L .. LIGHT R bar shows where it points. P / W / K L / Y paint it (body
pattern, blade tips, color set, scheme), and the camera, detail, side-by-side and tail number keys work as for Needle.

Bobbin's groups: Look; Engine; Flight controls; Lights; Paint; View and camera. ← and → pull the left and right brakes (hold), ↓ both (a flare), ↑ the speed bar, Space starts or
stops the paramotor, E takes it off or puts it back, 1 nav lights, 3 strobe; the side panel's L BRAKE .. R BRAKE bar
shows the brakes. P / W / K L / Y paint the canopy (pattern, underside, color sets back and forth, scheme).

With the mouse: drag to turn, right-drag or Shift-drag to pan, scroll to zoom (zoom out to watch the level of
detail switch). Three color pickers set the base, primary and accent colors by hand. The side panel shows each
level's triangles and draw calls and what the current frame cost. Nothing is drawn over the 3D view.

Earlier versions had B switch between steady and flashing lights, which read as "B makes things faster"; there is
no speed control. The demo always flashes the beacon and strobes at the real rates.

## Keeping copies in sync (no build step)

The AvioWeave device demos (switch panel, throttle quadrant) are static pages, so they keep a copy of this package's
files in `demo/vendor/avioweave-hangar/`. Each lists the package in its `package.json` (from GitHub, pinned to a tag)
and has `npm run sync-hangar`, which copies the installed package there and writes its version; a unit test there
fails if the copy ever differs from the installed package. To update a demo: bump the tag, `npm install`,
`npm run sync-hangar`, commit.

## Tests

```sh
npm test                                     # unit tests: paint, tail numbers, state, flash rates, boots, keys, seats, propeller, Whorl, Bobbin
python3 -m http.server 18761 &
NODE_PATH=/path/to/node_modules node test/browser-demo.mjs http://127.0.0.1:18761/ shots/
NODE_PATH=/path/to/node_modules node test/browser-models.mjs http://127.0.0.1:18761/ shots/   # Whorl and Bobbin
NODE_PATH=/path/to/node_modules node test/browser-livery.mjs http://127.0.0.1:18761/ shots/   # mask liveries on Needle
NODE_PATH=/path/to/node_modules node test/browser-liveries.mjs [liveries folder] shots/       # picker + gallery link
NODE_PATH=/path/to/node_modules node test/browser-needle.mjs http://127.0.0.1:8080/ shots/    # Needle 0.6.1 review checks
```

test/browser-liveries.mjs runs its own server that mimics `lewismoten.github.io`: this repo at `/avioweave-hangar/`
and a liveries folder (default `test/fixtures/fleet`, three quarter-size Fleet designs; pass the full Fleet batch to
try all of them) at `/avioweave-liveries/`. It picks designs in the picker and checks the rendered wingtip colors for
key, colorful and custom palettes, sends selections from a second page over BroadcastChannel and localStorage,
checks a missing liveries site degrades quietly, and imports the public entry from a page at
`/avioweave-liveries/` to build every model. The Fleet fixtures are for tests only; the demo never serves them.

test/browser-needle.mjs renders the same camera at high, medium and low for every scheme, wing pattern and two
Fleet liveries and compares the mean color per region (wing leading edge, mid and trailing edge, tail, fin, fuselage,
canopy; limit 24 of 255 per channel, worst 15 in 0.6.1); traces every wing-colored pixel seen from the seats back to
its wing point (none may be inside the cabin); drives prop heat with the M and H keys stopped and running on every
level; checks which lights a night viewer sees from the cockpit, the front left and behind; and saves the review
screenshots.

The browser test (Playwright, headless Chromium with SwiftShader) presses every key and checks what moved, checks
that nothing scrolls at 1440x760 and 1280x700, that triangle counts go strictly down from high to medium to low,
that the level switches with camera distance, that the tail number editor redraws the marks, and that there are no
console errors. It also checks the trim tab's travel and indicator, flash counts, sim/demo glows, boot swelling,
camera views, panning and zooming, color sets, wing patterns and typing a tail number. It saves screenshots of each
level, the canopy open, nose and propeller close-ups, the cabin, the trim tab at full travel, boots inflated and flat,
each wing pattern, a custom paint and the side-by-side lineup. The seat check (every seat corner inside the body)
runs in node with three.js (`npm install` brings it in as a development dependency).

## Where it came from

- **Needle** started as the 3D airplane in the AvioWeave Switch Panel demo (first committed there on 2026-12-27,
  "one 3D quarter view of a retractable-gear airplane next to the panel"). The AvioWeave Throttle Quadrant demo kept a
  copy of the same files and added flaps and a trim tab next to it. Moving it here gives one copy both demos install.
  The hangar added the three levels of detail, the cabin doors, ailerons, elevator, rudder, flaps and trim tab as
  real cut-out surfaces on hinges, free color picking, tail number editing and flashing lights.
- Its paint contract (the five patterns, six color sets and the 1024 x 256 side-view texture layout) is shared with a
  different airplane model, a high-wing trainer, in a sister project, so both can wear the same skins. No geometry
  was shared: Needle's shape is its own code.
- Built in a white room: from the public three.js documentation, published airfoil math and general, public
  knowledge of how small airplanes work. No other project's models, code or drawings were copied, and no
  manufacturer's documents were used.

## Credits

- [three.js](https://threejs.org/) (MIT License, three.js authors): the 3D engine. The demo carries a copy of r170
  (`demo/vendor/three.module.min.js`, with its license in `demo/vendor/three-LICENSE`).
- Wing and tail sections use the published NACA four-digit airfoil equations (thickness and camber formulas from US
  government research reports, public domain).
- Anticollision light flash rates: 14 CFR 25.1401(c) and the pre-2017 14 CFR 23.1401(c) ("an effective flash
  frequency of not less than 40, nor more than 100, cycles per minute"), from the eCFR
  (https://www.ecfr.gov/current/title-14/section-25.1401) and govinfo.gov's 2014 edition of part 23.
- How pneumatic de-ice boots and heated pitot tubes work: the FAA's public Pilot's Handbook of Aeronautical
  Knowledge (FAA-H-8083-25), chapter on aircraft systems (ice control).
- The body's cross-section is a superellipse (a rounded square between a circle and a box); its outline along the
  length is a Catmull-Rom spline through eleven made-up stations.

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 Lewis Moten.
