import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { windowOptions } = require('../window-options.js');

test('the window keeps running behind other windows, isolated from Node', () => {
  const o = windowOptions('/x/preload.js');
  assert.equal(o.webPreferences.backgroundThrottling, false);
  assert.equal(o.webPreferences.contextIsolation, true);
  assert.equal(o.webPreferences.sandbox, true);
  assert.equal(o.webPreferences.preload, '/x/preload.js');
  assert.equal(o.backgroundColor, '#000000');
  assert.equal(o.title, 'Vacío');
});

test('quitting, closing or reloading silences MIDI', () => {
  const main = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
  for (const ev of ['before-quit', 'window-all-closed', 'did-start-loading']) assert.match(main, new RegExp(`'${ev}'[^\\n]*`), ev);
  assert.match(main, /function shutdown\(\)[\s\S]*panic\(\)[\s\S]*close\(\)/);
});

test('package: unsigned arm64 build, pinned versions', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.productName, 'Vacio');               // ASCII: the packaged app built as «Vacío.app» crashed on launch
  assert.equal(pkg.build.productName, 'Vacio');
  assert.equal(pkg.dependencies['@julusian/midi'], '3.8.1');
  assert.equal(pkg.devDependencies.electron, '44.11.3');
  assert.equal(pkg.devDependencies['electron-builder'], '26.18.1');
  assert.equal(pkg.build.mac.identity, '-');          // ad-hoc signed: Apple Silicon won't run an unsigned arm64 app
  assert.equal(pkg.build.npmRebuild, false);
  assert.equal(pkg.build.mac.hardenedRuntime, false);   // with ad-hoc signing it blocks the app's own libraries: the packaged app crashed on launch
  assert.match(pkg.scripts.dist, /--publish never/);      // releases are made by the workflow, not by electron-builder           // the MIDI addon is N-API: its prebuilt binary works in Electron
  assert.ok(pkg.build.mac.target.every(t => t.arch.includes('arm64')));
});

test('smoke mode minimises the window, so CI checks MIDI keeps flowing while minimised', () => {
  const main = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
  assert.match(main, /VACIO_SMOKE[\s\S]*minimize\(\)/);
});
