import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { createMidiOut } = createRequire(import.meta.url)('../midi-out.js');

// a stand-in for @julusian/midi: every Output records what it gets
function fakeBackend(ports = ['IAC Driver Bus 1', 'Synth']) {
  const outputs = [];
  class Output {
    constructor() { this.msgs = []; this.port = null; this.virtual = null; this.closed = false; this.dead = false; outputs.push(this); }
    openVirtualPort(name) { this.virtual = name; }
    getPortCount() { return ports.length; }
    getPortName(i) { return ports[i]; }
    openPort(i) { this.port = ports[i]; }
    sendMessage(b) { if (this.dead) throw new Error('port gone'); this.msgs.push([...b]); }
    closePort() { this.closed = true; }
  }
  return { backend: { Output }, outputs, ports };
}
const virtualOf = outs => outs.find(o => o.virtual);
const extraOf = (outs, name) => outs.find(o => o.port === name && !o.closed);

test('opens a virtual port named «Vacio» (plain ASCII: CoreMIDI shows «Vacío» as «VacÃ­o»)', () => {
  const f = fakeBackend(); createMidiOut({ backend: f.backend });
  assert.equal(virtualOf(f.outputs).virtual, 'Vacio');
  assert.match(virtualOf(f.outputs).virtual, /^[\x20-\x7e]+$/);
});

test('sends reach the virtual port, and the second output once selected', () => {
  const f = fakeBackend(), m = createMidiOut({ backend: f.backend });
  m.send([0x90, 60, 100]);
  assert.deepEqual(virtualOf(f.outputs).msgs, [[0x90, 60, 100]]);
  assert.deepEqual(m.select('IAC Driver Bus 1'), { ok: true });
  m.send([0x91, 62, 90]);
  assert.deepEqual(extraOf(f.outputs, 'IAC Driver Bus 1').msgs, [[0x91, 62, 90]]);
  assert.equal(virtualOf(f.outputs).msgs.length, 2);
});

test('listPorts lists the other outputs, not our own', () => {
  const f = fakeBackend(['IAC Driver Bus 1', 'Vacio', 'Synth']), m = createMidiOut({ backend: f.backend });
  assert.deepEqual(m.listPorts(), ['IAC Driver Bus 1', 'Synth']);
});

test('switchPortReleasesNotes: notes held on the second output are released before it closes', () => {
  const f = fakeBackend(), m = createMidiOut({ backend: f.backend });
  m.select('Synth'); m.send([0x90, 60, 100]);
  const synth = extraOf(f.outputs, 'Synth');
  m.select(null);
  assert.deepEqual(synth.msgs.at(-1), [0x80, 60, 0]);
  assert.ok(synth.closed);
});

test('missingPortFallsBackToVirtual: an unknown or unplugged output never stops «Vacío»', () => {
  const f = fakeBackend(), m = createMidiOut({ backend: f.backend });
  const r = m.select('Nope');
  assert.equal(r.ok, false); assert.ok(r.error);
  m.select('Synth'); extraOf(f.outputs, 'Synth').dead = true;
  assert.doesNotThrow(() => m.send([0x90, 64, 100]));
  assert.doesNotThrow(() => m.send([0x80, 64, 0]));
  assert.equal(virtualOf(f.outputs).msgs.length, 2);
  assert.equal(m.status().extra, null);
  assert.ok(m.status().error);
});

test('quitSendsPanic: panic releases held notes and silences 16 channels on every output', () => {
  const f = fakeBackend(), m = createMidiOut({ backend: f.backend });
  m.select('Synth'); m.send([0x92, 50, 90]);
  m.panic();
  for (const out of [virtualOf(f.outputs), extraOf(f.outputs, 'Synth')]) {
    assert.ok(out.msgs.some(b => b[0] === 0x82 && b[1] === 50 && b[2] === 0));
    for (let ch = 0; ch < 16; ch++) {
      assert.ok(out.msgs.some(b => b[0] === 0xb0 + ch && b[1] === 123));
      assert.ok(out.msgs.some(b => b[0] === 0xb0 + ch && b[1] === 120));
    }
  }
});

test('an unplugged second output is noticed: status drops it and says so, sends stop going there', () => {
  const f = fakeBackend(['IAC Driver Bus 1', 'Synth']), m = createMidiOut({ backend: f.backend });
  m.select('Synth'); const synth = extraOf(f.outputs, 'Synth');
  f.ports.splice(f.ports.indexOf('Synth'), 1);           // unplugged (CoreMIDI doesn't throw on send)
  const st = m.status();
  assert.equal(st.extra, null); assert.match(st.error, /desconectado/);
  m.send([0x90, 60, 100]);
  assert.equal(synth.msgs.length, 0);
});
