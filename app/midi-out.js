// MIDI out for Vacío: its own virtual port «Vacío» (CoreMIDI), plus an optional second output
// (any destination already on the Mac). Tracks held notes per output so switching ports,
// panic and quitting never leave a note hanging.
// plain ASCII on purpose: CoreMIDI (through RtMidi) turns «Vacío» into «VacÃ­o»
const PORT_NAME = 'Vacio';

function createMidiOut({ backend = require('@julusian/midi'), name = PORT_NAME } = {}) {
  const virt = { out: new backend.Output(), held: new Set() };
  virt.out.openVirtualPort(name);
  let extra = null, error = null;          // extra: {name, out, held}

  const key = b => (b[0] & 0x0f) + ':' + b[1];
  function track(o, b) {
    const type = b[0] & 0xf0;
    if (type === 0x90 && b[2] > 0) o.held.add(key(b));
    else if (type === 0x80 || type === 0x90) o.held.delete(key(b));
  }
  function write(o, b) { o.out.sendMessage(b); track(o, b); }
  function releaseHeld(o) {
    for (const k of [...o.held]) { const [ch, n] = k.split(':').map(Number); write(o, [0x80 | ch, n, 0]); }
  }
  function dropExtra(why) {
    if (!extra) return;
    try { extra.out.closePort(); } catch (e) { /* already gone */ }
    error = why ? `«${extra.name}» ${why}` : null;
    extra = null;
  }
  function otherPorts() {
    const probe = new backend.Output(), names = [];
    for (let i = 0; i < probe.getPortCount(); i++) names.push(probe.getPortName(i));
    try { probe.closePort(); } catch (e) { /* never opened */ }
    return names;
  }

  return {
    send(b) {
      write(virt, b);
      if (extra) { try { write(extra, b); } catch (e) { dropExtra('se ha desconectado'); } }
    },
    listPorts: () => otherPorts().filter(n => n !== name),
    select(portName) {
      if (extra) { try { releaseHeld(extra); } catch (e) { /* gone */ } dropExtra(); }
      error = null;
      if (portName == null) return { ok: true };
      const i = otherPorts().indexOf(portName);
      if (i < 0 || portName === name) { error = `«${portName}» no está conectado`; return { ok: false, error }; }
      const out = new backend.Output(); out.openPort(i);
      extra = { name: portName, out, held: new Set() };
      return { ok: true };
    },
    panic() {
      for (const o of [virt, extra].filter(Boolean)) {
        try {
          releaseHeld(o);
          for (let ch = 0; ch < 16; ch++) { write(o, [0xb0 | ch, 123, 0]); write(o, [0xb0 | ch, 120, 0]); }
        } catch (e) { if (o === extra) dropExtra('se ha desconectado'); }
      }
    },
    // CoreMIDI doesn't throw when a device is unplugged: notice it here (the panel asks every 2 s)
    status() {
      if (extra && !otherPorts().includes(extra.name)) dropExtra('se ha desconectado');
      return { port: name, extra: extra ? extra.name : null, error };
    },
    close() { dropExtra(); try { virt.out.closePort(); } catch (e) { /* closed */ } },
  };
}

module.exports = { createMidiOut, PORT_NAME };
