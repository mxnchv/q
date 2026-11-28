"""Build the desktop app's page (app/renderer/index.html) from the editor (vacio-editor.html):
the same world and sound engine, without the editor's controls, sounding as soon as it opens,
wired to the MIDI panel (panel.js) and the MIDI mapper (midi-map.js).

    python3 tools/make_app.py vacio-editor.html app/renderer/index.html [../mxnchv.xyz/vacio.js]

The optional third argument is the site's vacio.js: its TUNED sound settings are carried over,
so the app sounds like the web.
"""
import re
import sys

src = open(sys.argv[1]).read()
tuned = '{}'
if len(sys.argv) > 3:
    try:
        m = re.search(r'const TUNED = (\{.*?\});\n', open(sys.argv[3]).read(), re.S)
        if m:
            tuned = m.group(1)
    except OSError:
        pass

a = src.index('<script>\n') + len('<script>\n'); b = src.rindex('\n</script>')
js = src[a:b]

def R(old, new):
    global js
    assert js.count(old) == 1, old
    js = js.replace(old, new)

R("""  try { const saved = JSON.parse(localStorage.getItem('vacio-sound') || 'null'); if (saved) for (const v in S) Object.assign(S[v], saved[v] || {}); } catch (e) {}
  const save = () => { try { localStorage.setItem('vacio-sound', JSON.stringify(S)); } catch (e) {} };""",
"""  // the sound as tuned for the site (TUNED in mxnchv.xyz/vacio.js)
  const TUNED = %s;
  for (const v in TUNED) Object.assign(S[v], TUNED[v]);""" % tuned)
R("""  let fbAmount = calm ? 0 : 0.8, showNames = true,""", """  let fbAmount = calm ? 0 : 0.8, showNames = false,""")
a = js.index('  // ── the mixer panel'); b = js.index('  // ── input')
js = js[:a] + js[b:]
a = js.index('  // ── input')
js = js[:a] + """  // ── input: where the pointer is in the window is where the camera turns (just hover; on a
  //    trackpad, move without clicking). Arrow keys too, unless you're typing in the panel.
  const fromEvent = e => { const r = stage.getBoundingClientRect(); steer.x = Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1)); steer.y = Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1)); };
  stage.addEventListener('pointermove', fromEvent);
  stage.addEventListener('pointerdown', fromEvent);
  stage.addEventListener('pointerleave', () => { steer.x = steer.y = 0; });
  const KEYS = { ArrowLeft: ['x', -0.7], ArrowRight: ['x', 0.7], ArrowUp: ['y', -0.7], ArrowDown: ['y', 0.7] };
  const typing = e => e.target.closest && e.target.closest('input, select, textarea, #midi-panel');
  addEventListener('keydown', e => { const k = KEYS[e.key]; if (k && !typing(e)) { steer.keys[k[0]] = k[1]; e.preventDefault(); } });
  addEventListener('keyup', e => { const k = KEYS[e.key]; if (k) steer.keys[k[0]] = 0; });
  addEventListener('blur', () => { steer.keys.x = steer.keys.y = 0; });

  function resize() {
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    dpr = Math.min(1.5, devicePixelRatio || 1);
    W = r.width; H = r.height;
    cv.width = fb.width = Math.round(W * dpr); cv.height = fb.height = Math.round(H * dpr);
    F = Math.max(W, H) * 0.62;
  }
  new ResizeObserver(resize).observe(stage); resize();

  // what the MIDI panel uses
  const frameHooks = [];
  window.vacio = {
    bus, signals, S, EVENT_KEYS, flyTo, sound,
    setForms: o => Object.assign(on, o), forms: () => ({ ...on }),
    setFeedback: v => { fbAmount = v; }, feedback: () => fbAmount,
    onFrame: fn => frameHooks.push(fn),
  };

  let last = performance.now(), t = 0;
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    t += dt;
    turn(dt);
    render(t, dt);
    tickEvents(t, dt);
    sound.update(t, dt, env);
    for (const fn of frameHooks) fn(dt);
  }
  sound.start();
  VacioLoop.startLoop(frame);
  // smoke test (CI): keep flying into corals so notes and CCs come out
  if (window.vacioMidi && window.vacioMidi.info) window.vacioMidi.info().then(i => {
    if (i && i.smoke) { let k = 0; setInterval(() => flyTo('coral', k++), 3000); }
  }).catch(() => {});
})();
"""

page = """<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vacío</title>
<!-- generated from vacio-editor.html by tools/make_app.py — do not edit by hand -->
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
  .stage { position: fixed; inset: 0; cursor: crosshair; touch-action: none; user-select: none; -webkit-user-select: none; }
  .stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
</style>
<link rel="stylesheet" href="panel.css">
</head>
<body>
<div class="stage" id="stage"><canvas></canvas></div>
<script src="midi-map.js"></script>
<script src="loop-guard.js"></script>
<script>
""" + js.strip() + """
</script>
<script src="panel.js"></script>
</body>
</html>
"""
open(sys.argv[2], 'w').write(page)
print('wrote', sys.argv[2])
