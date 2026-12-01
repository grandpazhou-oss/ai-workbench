// Fail if business results differ between baseline and branch snapshots.
// Usage: node tests/compare-golden.cjs <base.json> <pr.json>
const fs = require('node:fs');
const [a, b] = process.argv.slice(2).map(f => JSON.parse(fs.readFileSync(f, 'utf8')));
const diffs = [];
function walk(x, y, p) {
  if (diffs.length >= 50) return;
  if (p === '$._env') return; // environment info: reported, not compared
  if (typeof x !== typeof y || Array.isArray(x) !== Array.isArray(y) || (x === null) !== (y === null)) {
    diffs.push(`${p}: ${JSON.stringify(x)} -> ${JSON.stringify(y)}`); return;
  }
  if (x && typeof x === 'object') {
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    for (const k of keys) walk(x[k], y[k], Array.isArray(x) ? `${p}[${k}]` : `${p}.${k}`);
  } else if (x !== y) diffs.push(`${p}: ${JSON.stringify(x)} -> ${JSON.stringify(y)}`);
}
walk(a, b, '$');
const newErrors = (b._env?.pageErrors || []).filter(e => !(a._env?.pageErrors || []).includes(e));
if (newErrors.length) diffs.push(...newErrors.map(e => `new page error: ${e}`));
console.log(`projects compared: ${Object.keys(b.projects || {}).length}`);
if (diffs.length) {
  diffs.forEach(d => console.log('::error::' + d));
  console.error(`${diffs.length} difference(s) found.`);
  process.exit(1);
}
console.log('Business results identical.');
