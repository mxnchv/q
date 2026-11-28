# Vacío — editor

Workbench for the endless-drift toy in the Lab of [mxnchv.xyz](https://mxnchv.xyz/lab).

- `vacio-editor.html` — the game with every control: form toggles, feedback amount, names, and
  the **mesa de sonido** (one strip per voice, solo/mute, "probar", per-note randomness).
  Open it in a browser, tune by ear, then press **copiar ajustes**.
- `tools/make_site_js.py` — builds the site's `vacio.js` from the editor (same engine, no UI):

  ```
  python3 tools/make_site_js.py vacio-editor.html ../mxnchv.xyz/vacio.js
  ```

  Paste the copied settings into `TUNED` in the generated `vacio.js`, bump `vacio.js?v=` in the
  site's `index.html`, and run the site's `tools/build_pages.py`.

## Vacío MIDI (app de Mac)

La app de escritorio: el mismo Vacío, y lo que pasa en el mundo sale como MIDI por su propio
puerto **«Vacio»** (sin tilde: así lo muestra macOS sin estropearlo) (notas y controles) hacia Ableton o cualquier DAW o sinte. Diseño en
`docs/superpowers/specs/2026-11-28-vacio-midi-design.md`.

### Instalar (Mac con Apple Silicon: M1, M2, M3…)

1. Descarga `Vacio-…-arm64.dmg` de la página *Releases* del repo y arrastra **Vacio** a Aplicaciones
   (sin tilde: con tilde, la app empaquetada no arrancaba).
2. La primera vez macOS avisa de que no puede comprobar el desarrollador (la app no está firmada
   con una cuenta de Apple). Clic derecho sobre Vacio → **Abrir** → Abrir. Si no aparece esa opción:
   Configuración del Sistema → Privacidad y seguridad → **Abrir igualmente**.
3. Al abrirla ya está volando y sonando. El botón **MIDI** (arriba a la derecha) abre el panel.

### Con Ableton

1. Preferencias → **Link, Tempo y MIDI**: en la entrada «Vacio» activa **Track** (notas) y **Remote** (mapear).
2. **Notas**: pista MIDI con entrada «Vacio» y el canal de la señal (corales 1, gotas 2, bandadas 3,
   rayos 4, fondo 5, orígenes 6). Ármala y graba: notas a clips.
3. **Controles**: Cmd+M, clic en el parámetro, y en el panel de Vacío **aprender** en la señal
   (manda solo esa durante 4 s). Cmd+M para salir. Graba automatización en el arreglo.
4. Resamplea lo que salga. Vacío sigue volando aunque Ableton esté delante.
5. Si algo se queda sonando: **pánico**.

En el panel: segunda salida opcional (por ejemplo un sinte de hardware), sonido interno sí/no,
formas, escala, canal/CC/rango/curva/suavizado por señal, ritmos del mundo, exportar e
importar ajustes (`.json`).

### Desarrollo

- `python3 tools/make_app.py vacio-editor.html app/renderer/index.html ../mxnchv.xyz/vacio.js` —
  regenera la página de la app desde el editor (con el sonido afinado de la web).
- `cd app && npm install && npm test` — pruebas unitarias; `npm start` abre la app (en un Mac).
- `node tests/engine-events.mjs`, `node tests/app-renderer.mjs`, `node tests/editor-mixer.mjs` — pruebas en navegador.
- GitHub Actions (`.github/workflows/vacio-mac.yml`) compila la app en un Mac arm64, comprueba con
  un puerto MIDI real que «Vacio» manda notas y CCs, y deja el `.dmg` como artefacto; con una
  etiqueta `vacio-midi-v*` lo publica en *Releases*.
