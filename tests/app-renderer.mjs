// The app page (generated from the editor) with a stand-in for the Electron bridge:
// flying produces notes and CCs, also with the internal sound off; learn, panic, import and
// the loop guard behave; nothing but the «MIDI» button is on screen. Run: node tests/app-renderer.mjs
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const page = 'file://' + path.join(root, 'app/renderer/index.html');
const bridge = () => {
  window.__sent = [];
  window.vacioMidi = {
    send: b => window.__sent.push(b), listPorts: async () => ['IAC Driver Bus 1'], select: async () => ({ ok: true }),
    status: async () => ({ port: 'Vacío', extra: null, error: null }), panic: async () => {}, info: async () => ({ smoke: false }),
  };
  try { localStorage.clear(); } catch (e) {}
};
const errors = [];
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  const p = await b.newPage({ viewport: { width: 1200, height: 760 } });
  p.on('pageerror', e => errors.push(e.stack || e.message));
  await p.addInitScript(bridge);
  await p.goto(page);
  await p.waitForTimeout(800);
  const sent = () => p.evaluate(() => window.__sent.splice(0));
  const isNoteOn = (m, ch) => (m[0] === 0x90 + ch - 1) && m[2] > 0;
  const isCC = (m, cc, ch = 16) => m[0] === 0xb0 + ch - 1 && m[1] === cc;

  // nothing on screen but the world and the small MIDI button
  assert.equal(await p.evaluate(() => !!document.querySelector('header, footer, #mixer, #enter, .hint')), false, 'no editor UI');
  assert.equal(await p.evaluate(() => document.getElementById('midi-panel').hidden), true, 'panel starts closed');
  assert.equal(await p.isVisible('#midi-open'), true, 'MIDI button visible');

  await p.waitForTimeout(1500);
  assert.ok((await sent()).some(m => isCC(m, 31)), 'density CC 31 is sent');

  async function coralNote() {
    for (let k = 0; k < 8; k++) {
      await p.evaluate(k => window.vacio.flyTo('coral', k), k); await p.waitForTimeout(2500);
      if ((await sent()).some(m => isNoteOn(m, 1))) return true;
    }
    return false;
  }
  assert.ok(await coralNote(), 'brushing corals sends notes on channel 1');

  // internal sound off: MIDI keeps coming
  await p.click('#midi-open');
  await p.uncheck('#snd-on');
  assert.ok(await coralNote(), 'notes still come with the internal sound off');

  // learn «cantidad de giro»: only CC 30 for 4 s
  await sent();
  await p.click('[data-learn="cc:spin"]');
  await p.waitForTimeout(300); await sent();          // learning has started (held notes were released)
  await p.evaluate(() => window.vacio.flyTo('coral', 0));
  await p.waitForTimeout(3200);
  const during = await sent();
  assert.ok(during.length > 0 && during.every(m => isCC(m, 30)), 'only CC 30 while learning');
  await p.waitForTimeout(800);

  // panic
  await sent();
  await p.click('#midi-panic');
  const pan = await sent();
  assert.equal(pan.filter(m => (m[0] & 0xf0) === 0xb0 && (m[1] === 123 || m[1] === 120)).length, 32, 'panic: 32 CC messages');

  // import: spin goes to CC 40
  await p.setInputFiles('#midi-import', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from('{"ccs":{"spin":{"cc":40}}}') });
  await p.waitForTimeout(300);
  await p.click('#midi-close');
  await sent();
  await p.mouse.move(1180, 380); await p.waitForTimeout(1500);
  const turning = await sent();
  assert.ok(turning.some(m => isCC(m, 40)) && !turning.some(m => isCC(m, 30)), 'after import, spin uses CC 40');

  // a file that isn't a settings file changes nothing
  await p.click('#midi-open');
  await p.setInputFiles('#midi-import', { name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from('not json') });
  await p.waitForTimeout(300);
  assert.match(await p.textContent('#midi-panel .actions .msg'), /no se carg/, 'says nothing was loaded');
  await p.click('#midi-close');
  await sent(); await p.mouse.move(20, 380); await p.waitForTimeout(1500);
  assert.ok((await sent()).some(m => isCC(m, 40)), 'after a bad import, spin still uses CC 40');

  // the panel shows the second output the app is really using (e.g. after a reload)
  const p3 = await b.newPage({ viewport: { width: 900, height: 600 } });
  p3.on('pageerror', e => errors.push(e.stack || e.message));
  await p3.addInitScript(bridge);
  await p3.addInitScript(() => { window.vacioMidi.status = async () => ({ port: 'Vacio', extra: 'IAC Driver Bus 1', error: null }); });
  await p3.goto(page); await p3.waitForTimeout(2500);
  assert.equal(await p3.$eval('#midi-port', el => el.value), 'IAC Driver Bus 1', 'selector follows the output in use');
  await p3.addInitScript(() => {});
  await p3.evaluate(() => { window.vacioMidi.status = async () => ({ port: 'Vacio', extra: null, error: '«IAC Driver Bus 1» se ha desconectado' }); });
  await p3.waitForTimeout(2500);
  assert.equal(await p3.$eval('#midi-port', el => el.value), '', 'selector goes back to «ninguna» when it is unplugged');
  assert.match(await p3.textContent('#midi-panel'), /se ha desconectado/, 'and says so');

  // the loop keeps going without animation frames (window behind or minimised)
  const p2 = await b.newPage({ viewport: { width: 900, height: 600 } });
  p2.on('pageerror', e => errors.push(e.stack || e.message));
  await p2.addInitScript(bridge);
  await p2.addInitScript(() => { window.requestAnimationFrame = () => 0; });
  await p2.goto(page);
  await p2.waitForTimeout(1500);
  await p2.evaluate(() => window.__sent.splice(0));
  await p2.waitForTimeout(1500);
  assert.ok((await p2.evaluate(() => window.__sent.length)) > 0, 'loopRunsWithoutAnimationFrames');

  assert.equal(errors.length, 0, 'no page errors:\n' + errors.join('\n'));
  console.log('PASS app-renderer');
} finally { await b.close(); }
