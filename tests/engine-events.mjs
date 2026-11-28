// World events must come from the world, not from the sound engine: with the sound never
// switched on, flying near forms still emits coral / drop / chirp / beat / fondo on the bus,
// and the continuous signals report proximity. Run: node tests/engine-events.mjs
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const errors = [];
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
try {
  const p = await b.newPage({ viewport: { width: 1000, height: 700 } });
  p.on('pageerror', e => errors.push(e.message));
  await p.addInitScript(() => { window.VACIO_EXPOSE = true; });
  await p.goto('file://' + path.join(root, 'vacio-editor.html'));
  await p.waitForTimeout(500);

  assert.equal(await p.evaluate(() => typeof window.vacio), 'object', 'window.vacio is exposed');
  await p.evaluate(() => {
    window.__n = {};
    for (const t of ['coral', 'coralPass', 'drop', 'bolt', 'chirp', 'beat', 'fondo'])
      window.vacio.bus.on(t, () => { window.__n[t] = (window.__n[t] || 0) + 1; });
  });
  const n = () => p.evaluate(() => ({ ...window.__n }));

  // corals: proximity signal right away, and brushing tips emits notes (try a few corals)
  await p.evaluate(() => window.vacio.flyTo('coral', 0));
  await p.waitForTimeout(250);
  const near = await p.evaluate(() => window.vacio.signals().coral);
  assert.ok(near > 0.3, `signals().coral > 0.3 next to a coral (got ${near})`);
  for (let k = 0; k < 6 && !(await n()).coral; k++) { await p.evaluate(k => window.vacio.flyTo('coral', k), k); await p.waitForTimeout(3000); }
  assert.ok((await n()).coral > 0, 'coral events without sound');

  await p.evaluate(() => window.vacio.flyTo('flock', 0));
  await p.waitForTimeout(3000);
  assert.ok((await n()).chirp > 0, 'chirp events near a flock without sound');

  await p.evaluate(() => window.vacio.flyTo('origin', 0));
  await p.waitForTimeout(6000);
  assert.ok((await n()).beat > 0, 'beat events near an origin without sound');

  const before = (await n()).fondo || 0;
  await p.evaluate(() => { for (let i = 0; i < 6; i++) window.vacio.bus.emit('coralPass', {}); });
  assert.ok(((await n()).fondo || 0) > before, 'fondo note drifts after coral passes without sound');

  // sap drops arrive on their own over time
  for (let k = 0; k < 10 && !(await n()).drop; k++) { await p.evaluate(k => window.vacio.flyTo('coral', k), k); await p.waitForTimeout(2500); }
  assert.ok((await n()).drop > 0, 'drop events without sound');

  const s = await p.evaluate(() => window.vacio.signals());
  for (const k of ['coral', 'thread', 'cloud', 'knot', 'urchin', 'flock', 'myc', 'origin', 'yaw', 'pitch', 'spin', 'density'])
    assert.equal(typeof s[k], 'number', `signals().${k} is a number`);
  assert.equal(errors.length, 0, 'no page errors: ' + errors.join(' | '));
  console.log('events', JSON.stringify(await n()));
} finally { await b.close(); }

// the site build still works from the refactored editor
execFileSync('python3', [path.join(root, 'tools/make_site_js.py'), path.join(root, 'vacio-editor.html'), '/tmp/vacio-site-check.js'], { stdio: 'pipe' });
execFileSync('node', ['--check', '/tmp/vacio-site-check.js']);
console.log('PASS engine-events');
