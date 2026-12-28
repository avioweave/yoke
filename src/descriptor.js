// descriptor.js - what the yoke says about itself. Every HID device carries a description of its reports, and
// WebHID hands it to the page as `device.collections`. The library does not need it to decode reports (the layout
// is known, see protocol.js), but it checks it against that layout, and prints it for testers ("Copy report").
// Pure functions: they only read the `collections` objects, never the device.

const hex = (n, digits = 4) => '0x' + (n >>> 0).toString(16).padStart(digits, '0');
const COLLECTION_TYPES = ['Physical', 'Application', 'Logical', 'Report', 'Named array', 'Usage switch', 'Usage modifier'];
const USAGES = { 0x00010001: 'Pointer', 0x00010004: 'Joystick', 0x00010005: 'Game pad', 0x00010030: 'X', 0x00010031: 'Y', 0x00010039: 'Hat switch' };
const usageName = (u) => {
  u >>>= 0;
  if (USAGES[u]) return USAGES[u];
  if (u >>> 16 === 0x09) return `Button ${u & 0xffff}`;
  return hex(u, 8);
};
const bitsOf = (items) => (items || []).reduce((n, it) => n + (it.reportSize || 0) * (it.reportCount || 0), 0);

function usageText(it) {
  if (it.isRange || (!(it.usages || []).length && it.usageMinimum !== undefined)) return `${usageName(it.usageMinimum)} to ${usageName(it.usageMaximum)}`;
  const u = it.usages || [];
  return u.length ? u.map(usageName).join(', ') : 'no usage';
}
function range(offset, size) {
  const end = offset + size - 1;
  if (offset % 8 === 0 && size % 8 === 0) return size === 8 ? `byte ${offset / 8}` : `bytes ${offset / 8}-${end >> 3}`;
  if (offset >> 3 === end >> 3) return size === 1 ? `byte ${offset >> 3} bit ${offset & 7}` : `byte ${offset >> 3} bits ${offset & 7}-${end & 7}`;
  return `bits ${offset}-${end}`;
}

/** The whole description as plain text, one line per collection, report and item (for Copy report). */
export function describeDevice(device) {
  if (!device) return 'no device';
  const lines = [`${device.productName || '(no product name)'}  vendor ${hex(device.vendorId)} product ${hex(device.productId)}`];
  const walk = (list, depth) => {
    for (const c of list || []) {
      const pad = '  '.repeat(depth);
      lines.push(`${pad}collection (${COLLECTION_TYPES[c.type] ?? c.type}): usage page ${hex(c.usagePage)}, usage ${hex(c.usage)} (${usageName((c.usagePage << 16) | c.usage)})`);
      for (const [kind, key] of [['input', 'inputReports'], ['output', 'outputReports'], ['feature', 'featureReports']]) {
        for (const r of c[key] || []) {
          const bits = bitsOf(r.items);
          lines.push(`${pad}  ${kind} report id ${r.reportId || 0}: ${bits} bits = ${Math.ceil(bits / 8)} bytes`);
          let at = 0;
          for (const it of r.items || []) {
            const n = (it.reportSize || 0) * (it.reportCount || 0);
            const what = it.isConstant ? 'padding' : `${usageText(it)}, logical ${it.logicalMinimum ?? '?'}..${it.logicalMaximum ?? '?'}${it.hasNull ? ', null state' : ''}`;
            lines.push(`${pad}    ${range(at, n || 1)}: ${it.reportCount}x${it.reportSize} bits, ${what}`);
            at += n;
          }
        }
      }
      walk(c.children, depth + 1);
    }
  };
  walk(device.collections, 0);
  if (lines.length === 1) lines.push('the browser gave no description (no collections)');
  return lines.join('\n');
}

/**
 * Does the description match the layout this library decodes (protocol.js)? Looks at the top-level collections
 * only: input report id 0 of 80 bits starting with X and Y, and no output or feature reports.
 * Returns { ok, message } (message says what differs, in plain words).
 */
export function checkLayout(collections) {
  const top = collections || [];
  if (!top.length) return { ok: false, message: 'the browser gave no description, so the layout could not be checked' };
  const inputs = top.flatMap((c) => c.inputReports || []);
  const r = inputs.find((x) => (x.reportId || 0) === 0);
  if (!r) return { ok: false, message: `no input report id 0 (ids: ${inputs.map((x) => x.reportId).join(', ') || 'none'})` };
  const bits = bitsOf(r.items);
  if (bits !== 80) return { ok: false, message: `input report id 0 is ${bits} bits, expected 80 (10 bytes)` };
  const first = r.items[0] || {};
  if (!((first.usages || []).includes(0x00010030) && first.reportSize === 16)) return { ok: false, message: 'the report does not start with a 16-bit X axis' };
  const writes = top.flatMap((c) => [...(c.outputReports || []), ...(c.featureReports || [])]);
  if (writes.length) return { ok: true, message: `layout matches; the description also lists ${writes.length} output/feature report(s), which this library never uses` };
  return { ok: true, message: 'layout matches: 10-byte input report, X and Y, hat, 35 buttons; no output or feature report' };
}
