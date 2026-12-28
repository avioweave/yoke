// sync-hangar.mjs - copy the installed AvioWeave Hangar package (the 3D airplane) into demo/vendor/avioweave-hangar/
// so the demo, a static page with no build step, can import it. Run after changing the version in package.json:
//   npm install && npm run sync-hangar
// test/hangar-sync.test.mjs fails if the copy and the installed package ever differ.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules', '@lewismoten', 'avioweave-hangar');
const to = join(root, 'demo', 'vendor', 'avioweave-hangar');
if (!existsSync(join(from, 'package.json'))) {
  console.error('The hangar package is not installed: run npm install first.');
  process.exit(1);
}
const pkg = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8'));
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const f of ['src', 'README.md', 'LICENSE', 'package.json']) cpSync(join(from, f), join(to, f), { recursive: true });
// which version and git commit the copy came from (npm records the commit in package-lock.json)
let commit = '';
try {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  commit = (lock.packages?.['node_modules/@lewismoten/avioweave-hangar']?.resolved || '').split('#')[1] || '';
} catch { /* no lock file */ }
writeFileSync(join(to, 'VERSION.md'), `# Vendored AvioWeave Hangar\n\nCopied by \`npm run sync-hangar\` from the installed package. Do not edit these files here:\nchange the hangar repository, tag a release, bump the version in package.json, then sync again.\n\n- Package: ${pkg.name}\n- Version: ${pkg.version}\n- Commit: ${commit || 'unknown'}\n- Source: https://github.com/lewismoten/avioweave-hangar\n`);
console.log(`Copied ${pkg.name} ${pkg.version}${commit ? ' (' + commit.slice(0, 7) + ')' : ''} into demo/vendor/avioweave-hangar/`);
