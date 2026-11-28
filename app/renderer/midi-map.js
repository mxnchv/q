// Vacío MIDI: turns world events and continuous signals into MIDI bytes.
// No DOM, no Electron: the page passes events and signals in, and a `send(bytes)` out.
// Loaded as a classic script in the app page (window.VacioMidiMap) and with require() in tests.
(function () {
  const ROOTS = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
  const SCALES = {
    'menor-pentatonica': [0, 3, 5, 7, 10],
    'menor': [0, 2, 3, 5, 7, 8, 10],
    'mayor': [0, 2, 4, 5, 7, 9, 11],
    'dorica': [0, 2, 3, 5, 7, 9, 10],
    'cromatica': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  };
  const CURVES = ['lineal', 'suave', 'brusca'];
  const NOTE_KEYS = ['coral', 'drop', 'chirp', 'bolt', 'fondo', 'beat'];
  const CC_KEYS = ['coral', 'thread', 'cloud', 'knot', 'urchin', 'flock', 'myc', 'origin', 'yaw', 'pitch', 'spin', 'density'];
  const BIPOLAR = { yaw: true, pitch: true };          // −1…1, centred on 64
  const LEARN_MS = 4000, CC_MIN_GAP_MS = 20;            // 20 ms = at most 50 messages/s per CC

  const note = (on, channel, duration, rate) => ({ on, channel, duration, rate });
  const cc = (n, on = true) => ({ on, channel: 16, cc: n, min: 0, max: 127, curve: 'lineal', invert: false, smooth: 0 });
  const DEFAULTS = {
    scale: { root: 'La', type: 'menor-pentatonica', octave: 3 },
    notes: {
      coral: note(true, 1, 250, 16), drop: note(true, 2, 120, 16), chirp: note(false, 3, 250, 12),
      bolt: note(true, 4, 1500, 16), fondo: note(true, 5, 0, 16), beat: note(false, 6, 250, 16),   // fondo: held until the next one
    },
    ccs: {
      coral: cc(20), thread: cc(21), cloud: cc(22), knot: cc(23), urchin: cc(24), flock: cc(25), myc: cc(26, false),
      origin: cc(27), yaw: cc(28), pitch: cc(29), spin: cc(30), density: cc(31),
    },
    // how many events the world makes (same defaults as the site's sound)
    events: {
      flock: { rate: 1.5, rateFollow: 12.5, range: 70 }, origin: { rate: 1.3, range: 90 },
      drone: { drift: 'on', passMin: 2, passMax: 3, step: 1, span: 6, glide: 8 },
      coral: { range: 45 }, drop: { range: 45 }, bolt: { range: 140 },
    },
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function scaleNote(scale, degree) {
    const steps = SCALES[scale.type] || SCALES['menor-pentatonica'];
    const d = Math.max(0, degree | 0);
    const base = 12 * (scale.octave + 1) + Math.max(0, ROOTS.indexOf(scale.root));
    return clamp(base + 12 * Math.floor(d / steps.length) + steps[d % steps.length], 0, 127);
  }
  function ccValue(cfg, x) {
    let y = clamp(x, 0, 1);
    if (cfg.invert) y = 1 - y;
    y = cfg.curve === 'suave' ? y * y : cfg.curve === 'brusca' ? Math.sqrt(y) : y;
    return clamp(Math.round(cfg.min + (cfg.max - cfg.min) * y), 0, 127);
  }

  // ── settings import: known keys over the defaults, numbers clamped, the rest ignored
  const LIMITS = { channel: [1, 16], duration: [0, 10000], rate: [1, 64], cc: [0, 127], min: [0, 127], max: [0, 127], smooth: [0, 1], octave: [0, 7] };
  function importSettings(text) {
    const out = clone(DEFAULTS), warnings = [];
    let data;
    try { data = JSON.parse(text); } catch (e) { return { ok: false, settings: out, warnings: ['el archivo no es un JSON válido'] }; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, settings: out, warnings: ['el archivo no tiene ajustes'] };
    const merge = (dst, src, where) => {
      for (const k of Object.keys(src)) {
        const here = where ? where + '.' + k : k, v = src[k];
        if (!Object.prototype.hasOwnProperty.call(dst, k)) { warnings.push('se ignora ' + here); continue; }   // own keys only: never __proto__
        if (dst[k] && typeof dst[k] === 'object') { if (v && typeof v === 'object') merge(dst[k], v, here); else warnings.push('se ignora ' + here); continue; }
        if (typeof dst[k] === 'number') {
          if (typeof v !== 'number' || !isFinite(v)) { warnings.push('se ignora ' + here); continue; }
          const lim = LIMITS[k] || [0, 100000];
          if (v < lim[0] || v > lim[1]) warnings.push(here + ' ajustado a su rango');
          dst[k] = clamp(v, lim[0], lim[1]);
        } else if (typeof dst[k] === 'boolean') {
          if (typeof v === 'boolean') dst[k] = v; else warnings.push('se ignora ' + here);
        } else {
          const ok = k === 'curve' ? CURVES : k === 'type' ? Object.keys(SCALES) : k === 'root' ? ROOTS : k === 'drift' ? ['on', 'off'] : null;
          if (typeof v === 'string' && (!ok || ok.includes(v))) dst[k] = v; else warnings.push('se ignora ' + here);
        }
      }
    };
    merge(out, data, '');
    return { ok: true, settings: out, warnings };
  }

  function createMapper({ send, now, settings, random = Math.random }) {
    let S = clone(settings || DEFAULTS);
    const open = [];                    // [{key, channel, midi, at /* ms, Infinity = held */}]
    const recent = {};                  // note key → timestamps in the last second
    const ccState = {};                 // cc key → {y, last, lastAt}
    let learning = null;                // {kind, key, until, step}

    const noteOff = n => send([0x80 | (n.channel - 1), n.midi, 0]);
    function flush() {
      const t = now();
      for (let i = open.length - 1; i >= 0; i--) if (open[i].at <= t) { noteOff(open[i]); open.splice(i, 1); }
    }
    function release(pred) { for (let i = open.length - 1; i >= 0; i--) if (pred(open[i])) { noteOff(open[i]); open.splice(i, 1); } }
    function play(key, midi, velocity) {
      const cfg = S.notes[key], t = now();
      const r = (recent[key] = (recent[key] || []).filter(x => t - x < 1000));
      if (r.length >= cfg.rate) return;                  // over the limit: dropped, not queued
      r.push(t);
      if (key === 'fondo') release(n => n.key === 'fondo');
      release(n => n.channel === cfg.channel && n.midi === midi);   // re-strike: release first
      send([0x90 | (cfg.channel - 1), midi, clamp(Math.round(velocity), 1, 127)]);
      open.push({ key, channel: cfg.channel, midi, at: key === 'fondo' ? Infinity : t + cfg.duration });
    }
    // which note and how hard, per event
    function noteFor(key, d) {
      const sc = S.scale, len = (SCALES[sc.type] || SCALES['menor-pentatonica']).length;
      const nearVel = x => 50 + 77 * clamp(x, 0, 1);
      switch (key) {
        case 'coral': return [scaleNote(sc, (d.index | 0) % (2 * len)), 70 + 40 * random()];
        case 'drop': return [scaleNote(sc, 2 * len + Math.floor(random() * 5)), 60 + 30 * random()];
        case 'chirp': return [scaleNote(sc, 2 * len + Math.floor(random() * 5)), 50 + 50 * random()];
        case 'bolt': return [scaleNote({ ...sc, octave: Math.max(0, sc.octave - 1) }, 0), nearVel(1 - (d.dist || 0) / S.events.bolt.range)];
        case 'fondo': return [clamp(d.midi | 0, 0, 127), 80];
        case 'beat': return [scaleNote({ ...sc, octave: Math.max(0, sc.octave - 1) }, 0), nearVel(d.near || 0)];
      }
      return null;
    }

    function event(type, d = {}) {
      flush();
      if (learning) return;
      const cfg = S.notes[type]; if (!cfg || !cfg.on) return;
      const n = noteFor(type, d); if (n) play(type, n[0], n[1]);
    }

    function sendCC(key, value) {
      const cfg = S.ccs[key], st = (ccState[key] = ccState[key] || { y: null, last: -1, lastAt: -Infinity }), t = now();
      if (value === st.last || t - st.lastAt < CC_MIN_GAP_MS) return;
      send([0xb0 | (cfg.channel - 1), cfg.cc, value]); st.last = value; st.lastAt = t;
    }
    function signals(values, dtMs) {
      flush();
      const t = now();
      if (learning) {
        if (t >= learning.until) learning = null;
        else {
          const k = (t - learning.start) / LEARN_MS;
          if (learning.kind === 'cc') {
            const cfg = S.ccs[learning.key], tri = k < 0.5 ? k * 2 : 2 - k * 2;
            sendCC(learning.key, Math.round(cfg.min + (cfg.max - cfg.min) * Math.min(1, tri * 1.05)));
          } else if (learning.played < 2 && k >= learning.played * 0.5) {
            learning.played++;
            const cfg = S.notes[learning.key], midi = learning.key === 'fondo' ? scaleNote(S.scale, 0) : noteFor(learning.key, { index: 0, dist: 0, near: 1 })[0];
            release(n => n.channel === cfg.channel && n.midi === midi);
            send([0x90 | (cfg.channel - 1), midi, 100]); open.push({ key: learning.key, channel: cfg.channel, midi, at: t + 400 });
          }
          return;
        }
      }
      for (const key of CC_KEYS) {
        const cfg = S.ccs[key]; if (!cfg.on || values[key] == null) continue;
        let x = BIPOLAR[key] ? (clamp(values[key], -1, 1) + 1) / 2 : clamp(values[key], 0, 1);
        const st = (ccState[key] = ccState[key] || { y: null, last: -1, lastAt: -Infinity });
        st.y = st.y == null || !cfg.smooth ? x : st.y + (x - st.y) * (1 - Math.exp(-(dtMs / 1000) / cfg.smooth));
        sendCC(key, ccValue(cfg, st.y));
      }
    }

    function learn(kind, key) {
      if (kind === 'cc' ? !S.ccs[key] : !S.notes[key]) return;
      release(() => true);
      learning = { kind, key, start: now(), until: now() + LEARN_MS, played: 0 };
      if (kind === 'cc') (ccState[key] || {}).last = -1;
    }
    function panic() {
      release(() => true);
      for (let ch = 0; ch < 16; ch++) { send([0xb0 | ch, 123, 0]); send([0xb0 | ch, 120, 0]); }
      for (const k in ccState) ccState[k].last = -1;
    }
    function setSettings(next) {
      const before = S; S = clone(next);
      // anything switched off, moved to another channel, or a changed scale: release its notes now
      release(n => {
        const a = before.notes[n.key], b = S.notes[n.key];
        return !b || !b.on || a.channel !== b.channel || JSON.stringify(before.scale) !== JSON.stringify(S.scale);
      });
      for (const k in ccState) ccState[k].last = -1;
    }

    return {
      event, signals, learn, panic, setSettings,
      get settings() { return S; },
      get learning() { return learning ? { kind: learning.kind, key: learning.key } : null; },
      openNotes: () => open.length,
    };
  }

  const api = { DEFAULTS, SCALES, ROOTS, CURVES, NOTE_KEYS, CC_KEYS, createMapper, scaleNote, ccValue, importSettings };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else globalThis.VacioMidiMap = api;
})();
