// The demo's copy of the 3D airplane (demo/vendor/avioweave-hangar/, written by `npm run sync-hangar`) must be exactly
// the installed @lewismoten/avioweave-hangar package, so the AvioWeave demos can't drift apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const vendored = join(root, 'demo', 'vendor', 'avioweave-hangar');
const installed = join(root, 'node_modules', '@lewismoten', 'avioweave-hangar');
const files = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });
const list = (dir, only) => files(dir).map((p) => relative(dir, p)).filter((p) => only.some((o) => p === o || p.startsWith(o + '/'))).sort();
const SHIPPED = ['src', 'README.md', 'LICENSE', 'package.json'];

test('the vendored hangar is the version package.json asks for', () => {
  const want = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).devDependencies['@lewismoten/avioweave-hangar'];
  const have = JSON.parse(readFileSync(join(vendored, 'package.json'), 'utf8')).version;
  assert.match(want, /#v(\d+\.\d+\.\d+)$/);
  assert.equal(have, /#v(\d+\.\d+\.\d+)$/.exec(want)[1], `vendored ${have}, package.json wants ${want}: run npm install && npm run sync-hangar`);
  assert.match(readFileSync(join(vendored, 'VERSION.md'), 'utf8'), new RegExp(`Version: ${have.replace(/\./g, '\\.')}`));
});

test('the vendored hangar matches the installed package byte for byte', (t) => {
  if (!existsSync(join(installed, 'package.json'))) { t.skip('hangar not installed (run npm install to compare)'); return; }
  const a = list(installed, SHIPPED), b = list(vendored, SHIPPED);
  assert.deepEqual(b, a, 'same files: run npm run sync-hangar');
  for (const f of a) assert.ok(readFileSync(join(installed, f)).equals(readFileSync(join(vendored, f))), `${f} differs: run npm run sync-hangar`);
});
