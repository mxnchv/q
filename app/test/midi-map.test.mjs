import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { DEFAULTS, createMapper, scaleNote, ccValue, importSettings } = createRequire(import.meta.url)('../renderer/midi-map.js');

const clone = o => JSON.parse(JSON.stringify(o));
function rig(edit) {
  const sent = [], clock = { t: 0 };
  const settings = clone(DEFAULTS); if (edit) edit(settings);
  const m = createMapper({ send: b => sent.push([...b]), now: () => clock.t, settings, random: () => 0.5 });
  return { m, sent, clock, at: ms => { clock.t = ms; } };
}
const zero = { coral: 0, thread: 0, cloud: 0, knot: 0, urchin: 0, flock: 0, myc: 0, origin: 0, yaw: 0, pitch: 0, spin: 0, density: 0 };
const isOn = b => (b[0] & 0xf0) === 0x90 && b[2] > 0;
const isOff = b => (b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && b[2] === 0);
const isCC = (b, cc) => (b[0] & 0xf0) === 0xb0 && (cc == null || b[1] === cc);

test('scaleNote: La menor pentatónica from La3', () => {
  const sc = { root: 'La', type: 'menor-pentatonica', octave: 3 };
  assert.equal(scaleNote(sc, 0), 57);
  assert.equal(scaleNote(sc, 5), 69);
  assert.equal(scaleNote(sc, 2), 62);
});

test('ccValue: range, curve, invert', () => {
  assert.equal(ccValue({ min: 0, max: 127, curve: 'lineal', invert: false }, 0.5), 64);
  assert.equal(ccValue({ min: 20, max: 70, curve: 'lineal', invert: false }, 0.5), 45);
  assert.equal(ccValue({ min: 20, max: 70, curve: 'lineal', invert: true }, 1), 20);
  assert.ok(ccValue({ min: 0, max: 127, curve: 'suave', invert: false }, 0.5) < 64);
  assert.ok(ccValue({ min: 0, max: 127, curve: 'brusca', invert: false }, 0.5) > 64);
});

test('defaults follow the spec', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(DEFAULTS.notes).map(([k, v]) => [k, [v.channel, v.on, v.duration]])),
    { coral: [1, true, 250], drop: [2, true, 120], chirp: [3, false, 250], bolt: [4, true, 1500], fondo: [5, true, 0], beat: [6, false, 250] });
  assert.deepEqual(Object.fromEntries(Object.entries(DEFAULTS.ccs).map(([k, v]) => [k, [v.cc, v.channel]])),
    { coral: [20, 16], thread: [21, 16], cloud: [22, 16], knot: [23, 16], urchin: [24, 16], flock: [25, 16], myc: [26, 16], origin: [27, 16], yaw: [28, 16], pitch: [29, 16], spin: [30, 16], density: [31, 16] });
  assert.equal(DEFAULTS.ccs.myc.on, false);
  assert.equal(DEFAULTS.notes.chirp.rate, 12);
  assert.equal(DEFAULTS.notes.coral.rate, 16);
  assert.deepEqual(DEFAULTS.events.flock, { rate: 1.5, rateFollow: 12.5, range: 70 });
});

test('coral event: note-on on channel 1, note-off 250 ms later', () => {
  const { m, sent, at } = rig();
  m.event('coral', { index: 0 });
  assert.equal(sent.length, 1); assert.equal(sent[0][0], 0x90); assert.equal(sent[0][1], 57); assert.ok(sent[0][2] >= 60 && sent[0][2] <= 120);
  at(249); m.signals(zero, 16); assert.ok(!sent.some(isOff));
  at(251); m.signals(zero, 16);
  const off = sent.find(isOff); assert.ok(off); assert.equal(off[0] & 0x0f, 0); assert.equal(off[1], 57);
  assert.equal(m.openNotes(), 0);
});

test('fondo is legato: the old note is released before the new one', () => {
  const { m, sent } = rig();
  m.event('fondo', { midi: 45 }); m.event('fondo', { midi: 48 });
  const iOff45 = sent.findIndex(b => isOff(b) && b[1] === 45), iOn48 = sent.findIndex(b => isOn(b) && b[1] === 48);
  assert.ok(iOff45 >= 0 && iOn48 > iOff45);
  assert.equal(sent[iOn48][0], 0x94);
});

test('rateLimitDropsExcess: 100 corals in one second → 16 notes', () => {
  const { m, sent, at } = rig();
  for (let i = 0; i < 100; i++) { at(i * 10); m.event('coral', { index: i % 5 }); }
  assert.equal(sent.filter(isOn).length, 16);
});

test('CC: sent only on change, at most 50 per second, smoothing lags', () => {
  const { m, sent, at } = rig();
  m.signals({ ...zero, coral: 0.5 }, 16); m.signals({ ...zero, coral: 0.5 }, 16);
  assert.equal(sent.filter(b => isCC(b, 20)).length, 1);
  sent.length = 0;
  for (let i = 0; i < 200; i++) { at(100 + i * 5); m.signals({ ...zero, coral: (i % 2) ? 0.1 : 0.9 }, 5); }
  assert.ok(sent.filter(b => isCC(b, 20)).length <= 51);
  const s = rig(st => { st.ccs.spin.smooth = 0.5; });
  s.m.signals({ ...zero, spin: 0 }, 16); s.sent.length = 0; s.at(40); s.m.signals({ ...zero, spin: 1 }, 40);
  const v = s.sent.find(b => isCC(b, 30)); assert.ok(v && v[2] < 127);
});

test('yaw is centred on 64', () => {
  const { m, sent } = rig();
  m.signals({ ...zero, yaw: 0 }, 16);
  assert.equal(sent.find(b => isCC(b, 28))[2], 64);
});

test('noStuckNotesOnDisable: turning a signal off releases its notes', () => {
  const { m, sent } = rig();
  m.event('bolt', { dist: 10 }); assert.equal(m.openNotes(), 1);
  const s = clone(m.settings); s.notes.bolt.on = false; m.setSettings(s);
  assert.ok(sent.some(isOff)); assert.equal(m.openNotes(), 0);
  m.event('bolt', { dist: 10 }); assert.equal(sent.filter(isOn).length, 1);
});

test('learn: only that CC, sweeping min → max → min, for 4 s', () => {
  const { m, sent, at } = rig();
  m.learn('cc', 'spin');
  const vals = [];
  for (let i = 0; i < 200; i++) { at(i * 20); m.signals({ ...zero, coral: Math.random(), density: Math.random() }, 20); m.event('coral', { index: 1 }); }
  const during = sent.filter((_, i) => true);
  assert.ok(during.every(b => isCC(b, 30) && (b[0] & 0x0f) === 15), 'only CC 30 while learning');
  for (const b of during) vals.push(b[2]);
  assert.equal(Math.max(...vals), 127); assert.ok(Math.min(...vals) <= 5);
  assert.ok(vals.indexOf(127) > 0 && vals.indexOf(127) < vals.length - 1);
  sent.length = 0; at(4100); m.signals({ ...zero, coral: 0.7 }, 20);
  assert.ok(sent.some(b => isCC(b, 20)), 'normal sending resumes');
});

test('learn: a note signal plays its note twice', () => {
  const { m, sent, at } = rig();
  m.learn('note', 'drop');
  for (let i = 0; i < 200; i++) { at(i * 20); m.signals({ ...zero, coral: Math.random() }, 20); }
  const ons = sent.filter(isOn);
  assert.equal(ons.length, 2); assert.ok(ons.every(b => b[0] === 0x91));
  assert.ok(sent.every(b => (b[0] & 0x0f) === 1));
});

test('panic: all notes off + all sound off on 16 channels, open notes released', () => {
  const { m, sent } = rig();
  m.event('bolt', { dist: 10 }); m.event('fondo', { midi: 45 }); sent.length = 0;
  m.panic();
  for (let ch = 0; ch < 16; ch++) {
    assert.ok(sent.some(b => b[0] === 0xb0 + ch && b[1] === 123 && b[2] === 0));
    assert.ok(sent.some(b => b[0] === 0xb0 + ch && b[1] === 120 && b[2] === 0));
  }
  assert.equal(sent.filter(isOff).length, 2); assert.equal(m.openNotes(), 0);
});

test('importMergesAndValidates', () => {
  const a = importSettings('{"ccs":{"spin":{"cc":300,"curve":"rara","min":10}},"zzz":1}');
  assert.equal(a.settings.ccs.spin.cc, 127); assert.equal(a.settings.ccs.spin.curve, DEFAULTS.ccs.spin.curve);
  assert.equal(a.settings.ccs.spin.min, 10); assert.equal(a.settings.ccs.coral.cc, 20);
  assert.ok(a.warnings.length > 0);
  const b = importSettings('not json');
  assert.deepEqual(b.settings, DEFAULTS); assert.equal(b.warnings.length, 1);
  const c = importSettings('{"scale":{"root":"Do","type":"dorica","octave":4},"events":{"flock":{"rate":3}}}');
  assert.equal(c.settings.scale.root, 'Do'); assert.equal(c.settings.events.flock.rate, 3); assert.equal(c.settings.events.flock.range, 70);
});

test('import cannot touch prototypes', () => {
  const before = Object.prototype.toString;
  const a = importSettings('{"__proto__":{"toString":"x"},"constructor":"z"}');
  assert.equal(Object.prototype.toString, before);
  assert.equal(Object.prototype.hasOwnProperty.call(a.settings, 'constructor'), false);
  assert.ok(a.warnings.length >= 2);
});

test('a file that is not a settings file changes nothing (ok: false)', () => {
  assert.equal(importSettings('not json').ok, false);
  assert.equal(importSettings('[1,2]').ok, false);
  assert.equal(importSettings('{"ccs":{"spin":{"cc":40}}}').ok, true);
});
