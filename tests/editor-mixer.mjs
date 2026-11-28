// The editor with sound: enter, open the mixer, «probar» every voice, move every control,
// solo, reset, copy — no page errors. Run: node tests/editor-mixer.mjs
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const errors = [];
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  const p = await b.newPage({ viewport: { width: 1100, height: 700 } });
  p.on('pageerror', e => errors.push(e.stack || e.message));
  await p.goto('file://' + path.join(root, 'vacio-editor.html'));
  await p.click('#enter'); await p.waitForTimeout(800);
  await p.click('#mx-open'); await p.waitForTimeout(300);
  await p.$$eval('.mx-voice', els => els.forEach(e => { e.open = true; }));
  for (const btn of await p.$$('[data-act="try"]')) { await btn.click(); await p.waitForTimeout(500); }
  await p.$$eval('.mx-row input[type=range]', els => els.forEach(el => { el.value = el.min * 0.3 + el.max * 0.7; el.dispatchEvent(new Event('input')); }));
  await p.$$eval('.mx-row select', els => els.forEach(el => { el.value = el.options[el.options.length - 1].value; el.dispatchEvent(new Event('input')); }));
  await p.waitForTimeout(2500);
  for (const btn of await p.$$('[data-act="try"]')) { await btn.click(); await p.waitForTimeout(300); }
  await p.click('[data-act="solo"]'); await p.waitForTimeout(400);
  await p.click('[data-mx="reset"]'); await p.waitForTimeout(600);
  await p.click('[data-mx="copy"]'); await p.waitForTimeout(300);
  assert.ok((await p.$eval('#mx-text', el => el.value)).length > 1000, 'settings copied as text');
  await p.waitForTimeout(4000);
  assert.equal(errors.length, 0, 'no page errors:\n' + errors.join('\n'));
  console.log('PASS editor-mixer');
} finally { await b.close(); }
