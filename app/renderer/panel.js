// The MIDI panel: output, internal sound, world, scale, notes, controls (each with «aprender»),
// world rhythms, panic, export/import, reset, and how to use it with Ableton.
// Wires the world (window.vacio) to the mapper (VacioMidiMap) and the app (window.vacioMidi).
(function () {
  const V = window.vacio, M = window.VacioMidiMap, out = window.vacioMidi || null;
  if (!V || !M) return;
  const KEY = 'vacio-midi', WKEY = 'vacio-world';
  const clone = o => JSON.parse(JSON.stringify(o));
  const load = (k, fallback) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private window */ } };

  let settings = M.importSettings(JSON.stringify(load(KEY, {}))).settings;
  const world = Object.assign({ sound: true, feedback: V.feedback(), forms: V.forms() }, load(WKEY, {}));

  // ── wiring
  let dot = null, dotT = 0;
  const mapper = M.createMapper({
    send: b => {
      if (out) out.send(b);
      if (dot) { dot.classList.add('on'); clearTimeout(dotT); dotT = setTimeout(() => dot.classList.remove('on'), 120); }
    },
    now: () => performance.now(),
    settings,
  });
  M.NOTE_KEYS.forEach(t => V.bus.on(t, d => mapper.event(t, d)));
  V.onFrame(dt => mapper.signals(V.signals(), dt * 1000));

  function applyEvents() {
    for (const v in V.EVENT_KEYS) for (const k of V.EVENT_KEYS[v])
      if (settings.events[v] && k in settings.events[v]) V.S[v][k] = settings.events[v][k];
  }
  function applyWorld() {
    V.setForms(world.forms); V.setFeedback(world.feedback);
    world.sound ? V.sound.start() : V.sound.stop();
  }
  function commit() { mapper.setSettings(settings); applyEvents(); store(KEY, settings); }
  applyEvents(); applyWorld();

  // ── labels
  const NOTE_LABELS = { coral: 'corales', drop: 'gotas', chirp: 'bandadas', bolt: 'rayos', fondo: 'fondo (su nota)', beat: 'orígenes (latido)' };
  const CC_LABELS = {
    coral: 'cercanía · corales', thread: 'cercanía · filamentos', cloud: 'cercanía · nubes', knot: 'cercanía · ovillos',
    urchin: 'cercanía · erizos', flock: 'cercanía · bandadas', myc: 'cercanía · micelio', origin: 'cercanía · origen',
    yaw: 'giro horizontal', pitch: 'giro vertical', spin: 'cantidad de giro', density: 'densidad de la zona',
  };
  const FORM_LABELS = { thread: 'filamentos', cloud: 'nubes', coral: 'corales', knot: 'ovillos', bolt: 'rayos', myc: 'micelio', urchin: 'erizos', flock: 'bandadas' };
  const SCALE_LABELS = { 'menor-pentatonica': 'menor pentatónica', menor: 'menor', mayor: 'mayor', dorica: 'dórica', cromatica: 'cromática' };
  const EVENT_FIELDS = [
    ['flock', 'rate', 'bandadas · chirridos por segundo', 0, 20, 0.1], ['flock', 'rateFollow', 'bandadas · cuando te siguen', 0, 60, 0.5],
    ['flock', 'range', 'bandadas · alcance', 10, 250, 1], ['origin', 'rate', 'orígenes · velocidad del latido', 0.1, 6, 0.1],
    ['origin', 'range', 'orígenes · alcance', 10, 250, 1], ['drone', 'passMin', 'fondo · pasadas por coral (mín.)', 1, 10, 1],
    ['drone', 'passMax', 'fondo · pasadas por coral (máx.)', 1, 10, 1], ['drone', 'step', 'fondo · salto máximo', 1, 4, 1],
    ['drone', 'span', 'fondo · notas posibles', 2, 11, 1], ['coral', 'range', 'corales · alcance', 10, 250, 1],
    ['drop', 'range', 'gotas · alcance', 10, 250, 1], ['bolt', 'range', 'rayos · alcance', 10, 250, 1],
  ];

  // ── tiny DOM helpers
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, ''); else if (v !== false && v != null) el.setAttribute(k, v);
    }
    kids.flat().forEach(k => el.append(k instanceof Node ? k : String(k)));
    return el;
  };
  const get = path => path.split('.').reduce((o, k) => o[k], settings);
  const set = (path, v) => { const ks = path.split('.'), last = ks.pop(); ks.reduce((o, k) => o[k], settings)[last] = v; commit(); };
  const refreshers = [];
  function num(path, min, max, step, label) {
    const el = h('input', { type: 'number', min, max, step, 'aria-label': label, title: label });
    const show = () => { el.value = get(path); };
    el.addEventListener('change', () => { const v = Math.max(min, Math.min(max, +el.value || 0)); set(path, v); el.value = v; });
    refreshers.push(show); show(); return el;
  }
  function check(path, label) {
    const el = h('input', { type: 'checkbox', 'aria-label': label, title: label });
    const show = () => { el.checked = !!get(path); };
    el.addEventListener('change', () => set(path, el.checked));
    refreshers.push(show); show(); return el;
  }
  function choose(path, options, label) {
    const el = h('select', { 'aria-label': label, title: label }, Object.entries(options).map(([v, l]) => h('option', { value: v }, l)));
    const show = () => { el.value = get(path); };
    el.addEventListener('change', () => set(path, el.value));
    refreshers.push(show); show(); return el;
  }
  const learnBtn = (kind, key) => h('button', { type: 'button', class: 'learn', 'data-learn': kind + ':' + key, title: 'manda solo esta señal durante 4 s, para el MIDI learn de tu DAW',
    onclick: e => { mapper.learn(kind, key); const b = e.currentTarget; b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 4000); } }, 'aprender');

  // ── the panel
  const msg = h('p', { class: 'msg', role: 'status' });
  const say = t => { msg.textContent = t; clearTimeout(say.t); say.t = setTimeout(() => { msg.textContent = ''; }, 5000); };
  dot = h('span', { class: 'dot', 'aria-hidden': 'true' });
  const portSel = h('select', { id: 'midi-port', 'aria-label': 'segunda salida' }, h('option', { value: '' }, 'ninguna'));
  const portErr = h('p', { class: 'msg' });
  portSel.addEventListener('change', async () => {
    if (!out) return;
    const r = await out.select(portSel.value || null);
    portErr.textContent = r && !r.ok ? r.error : '';
  });
  async function refreshPorts() {
    if (!out) { portErr.textContent = 'sin conexión MIDI (solo funciona dentro de la app)'; return; }
    try {
      const ports = await out.listPorts(), cur = portSel.value;
      const want = ['', ...ports];
      if ([...portSel.options].map(o => o.value).join('|') !== want.join('|')) {
        portSel.replaceChildren(h('option', { value: '' }, 'ninguna'), ...ports.map(p => h('option', { value: p }, p)));
        portSel.value = want.includes(cur) ? cur : '';
      }
      // show the output the app is really using (after a reload, or when one is unplugged)
      const st = await out.status();
      if (st) { portSel.value = st.extra && want.includes(st.extra) ? st.extra : ''; portErr.textContent = st.error || ''; }
    } catch (e) { portErr.textContent = 'no se pudo leer la lista de salidas'; }
  }
  setInterval(refreshPorts, 2000); refreshPorts();

  const soundBox = h('input', { type: 'checkbox', id: 'snd-on', checked: world.sound });
  soundBox.addEventListener('change', () => { world.sound = soundBox.checked; store(WKEY, world); applyWorld(); });
  const fbRange = h('input', { type: 'range', id: 'fb', min: 0, max: 100, step: 1, value: Math.round(world.feedback * 100), 'aria-label': 'feedback al girar' });
  fbRange.addEventListener('input', () => { world.feedback = fbRange.value / 100; store(WKEY, world); applyWorld(); });
  const forms = Object.entries(FORM_LABELS).map(([k, l]) => {
    const c = h('input', { type: 'checkbox', checked: world.forms[k] !== false });
    c.addEventListener('change', () => { world.forms[k] = c.checked; store(WKEY, world); applyWorld(); });
    return h('label', { class: 'chip' }, c, ' ', l);
  });

  const noteRows = M.NOTE_KEYS.map(k => h('div', { class: 'row' },
    h('span', { class: 'name' }, NOTE_LABELS[k]), check(`notes.${k}.on`, 'activa'),
    h('label', {}, 'canal ', num(`notes.${k}.channel`, 1, 16, 1, 'canal')),
    k === 'fondo' ? h('span', { class: 'held' }, 'se sostiene') : h('label', {}, 'ms ', num(`notes.${k}.duration`, 10, 10000, 10, 'duración en ms')),
    h('label', {}, 'máx/s ', num(`notes.${k}.rate`, 1, 64, 1, 'notas por segundo como máximo')),
    learnBtn('note', k)));
  const ccRows = M.CC_KEYS.map(k => h('div', { class: 'row' },
    h('span', { class: 'name' }, CC_LABELS[k]), check(`ccs.${k}.on`, 'activa'),
    h('label', {}, 'canal ', num(`ccs.${k}.channel`, 1, 16, 1, 'canal')),
    h('label', {}, 'CC ', num(`ccs.${k}.cc`, 0, 127, 1, 'número de CC')),
    h('label', {}, 'de ', num(`ccs.${k}.min`, 0, 127, 1, 'mínimo')), h('label', {}, 'a ', num(`ccs.${k}.max`, 0, 127, 1, 'máximo')),
    choose(`ccs.${k}.curve`, { lineal: 'lineal', suave: 'suave', brusca: 'brusca' }, 'curva'),
    h('label', {}, check(`ccs.${k}.invert`, 'invertir'), ' inv.'),
    h('label', {}, 'suav. ', num(`ccs.${k}.smooth`, 0, 1, 0.05, 'suavizado en segundos')),
    learnBtn('cc', k)));
  const eventRows = EVENT_FIELDS.map(([v, k, l, min, max, step]) => h('label', { class: 'row' }, h('span', { class: 'name' }, l), num(`events.${v}.${k}`, min, max, step, l)));
  const driftBox = choose('events.drone.drift', { on: 'sí', off: 'no' }, 'la nota del fondo cambia al pasar corales');

  const importInput = h('input', { type: 'file', id: 'midi-import', accept: '.json,application/json', hidden: true });
  importInput.addEventListener('change', async () => {
    const f = importInput.files[0]; if (!f) return;
    const r = M.importSettings(await f.text());
    importInput.value = '';
    if (!r.ok) { say('no se cargó nada: ' + r.warnings[0]); return; }      // a wrong file changes nothing
    settings = r.settings; commit(); refreshers.forEach(fn => fn());
    say(r.warnings.length ? `ajustes cargados (${r.warnings.length} avisos: ${r.warnings.slice(0, 3).join('; ')})` : 'ajustes cargados');
  });
  function exportSettings() {
    const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(settings, null, 1)], { type: 'application/json' })), download: 'vacio-midi.json' });
    document.body.append(a); a.click(); a.remove();
    say('ajustes exportados');
  }

  const panel = h('aside', { id: 'midi-panel', hidden: true, 'aria-label': 'MIDI' },
    h('div', { class: 'head' }, h('b', {}, 'MIDI'), dot, h('button', { type: 'button', id: 'midi-close', onclick: () => { panel.hidden = true; } }, 'cerrar ✕')),
    h('section', {}, h('h3', {}, 'salida'),
      h('p', {}, 'puerto propio ', h('b', {}, 'Vacio'), ' ✓ (así aparece en tu DAW)'),
      h('label', { class: 'row' }, h('span', { class: 'name' }, 'segunda salida'), portSel), portErr),
    h('section', {}, h('h3', {}, 'mundo'),
      h('label', { class: 'row' }, h('span', { class: 'name' }, 'sonido interno'), soundBox),
      h('label', { class: 'row' }, h('span', { class: 'name' }, 'feedback al girar'), fbRange),
      h('div', { class: 'chips' }, forms)),
    h('section', {}, h('h3', {}, 'escala de las notas'),
      h('div', { class: 'row' }, choose('scale.root', Object.fromEntries(M.ROOTS.map(r => [r, r])), 'raíz'),
        choose('scale.type', SCALE_LABELS, 'escala'), h('label', {}, 'octava ', num('scale.octave', 0, 7, 1, 'octava')))),
    h('section', {}, h('h3', {}, 'notas'), noteRows),
    h('section', {}, h('h3', {}, 'controles (CC)'), ccRows),
    h('details', {}, h('summary', {}, 'ritmos del mundo'),
      h('label', { class: 'row' }, h('span', { class: 'name' }, 'la nota del fondo cambia al pasar corales'), driftBox), eventRows),
    h('section', { class: 'actions' },
      h('button', { type: 'button', id: 'midi-panic', class: 'panic', onclick: () => { mapper.panic(); say('pánico: todo en silencio'); } }, 'pánico'),
      h('button', { type: 'button', onclick: exportSettings }, 'exportar'),
      h('button', { type: 'button', onclick: () => importInput.click() }, 'importar'), importInput,
      h('button', { type: 'button', onclick: () => { settings = clone(M.DEFAULTS); commit(); refreshers.forEach(fn => fn()); say('valores de fábrica'); } }, 'restablecer'),
      msg),
    h('details', { class: 'guide' }, h('summary', {}, 'cómo usarlo con Ableton'),
      h('ol', {},
        h('li', {}, 'Ableton → Preferencias → Link, Tempo y MIDI: en «Vacio» activa Track (para notas) y Remote (para mapear controles).'),
        h('li', {}, 'Notas: crea una pista MIDI, entrada «Vacio» y el canal de la señal (corales 1, gotas 2, bandadas 3, rayos 4, fondo 5, orígenes 6). Ármala y graba.'),
        h('li', {}, 'Controles: Cmd+M, clic en el parámetro, y aquí «aprender» en la señal que quieras. Cmd+M otra vez para salir. Graba la automatización en el arreglo.'),
        h('li', {}, 'Resamplea lo que salga como cualquier otra toma.'),
        h('li', {}, 'Vacío sigue volando aunque Ableton esté delante. Si algo se queda sonando: pánico.'))));
  const openBtn = h('button', { type: 'button', id: 'midi-open', onclick: () => { panel.hidden = !panel.hidden; } }, 'MIDI');
  addEventListener('keydown', e => { if (e.key === 'Escape') panel.hidden = true; });
  document.body.append(openBtn, panel);
})();
