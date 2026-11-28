# Vacío MIDI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A macOS (Apple Silicon) desktop app that runs Vacío and turns what happens in the world into MIDI (notes + CCs) on its own virtual port «Vacío», with an in-app mapping panel.

**Architecture:** The engine stays in `vacio-editor.html` and gains an event bus so world events no longer depend on the sound engine. A pure, DOM-free module (`app/renderer/midi-map.js`) turns events and continuous signals into MIDI bytes (mapping, scales, rate limits, note-offs, learn, panic). An Electron shell (`app/main.js` + `app/midi-out.js`) opens the virtual CoreMIDI port and writes bytes it receives over IPC. A generator (`tools/make_app.py`) builds the app's renderer page from the editor, like `tools/make_site_js.py` builds the site's `vacio.js`.

**Tech Stack:** Electron 44.11.3, electron-builder 26.18.1, @julusian/midi 3.8.1 (N-API, virtual ports), Node's built-in test runner (`node --test`), Playwright (preinstalled at `/opt/node-tools/node_modules/playwright`, Chromium at `/opt/pw-browsers/chromium`) for renderer tests, GitHub Actions `macos-14` (arm64) for building and smoke-testing the app.

**Spec:** `docs/superpowers/specs/2026-11-28-vacio-midi-design.md`

## Global Constraints

- Target: macOS on Apple Silicon (arm64). No Windows, no web build, no signing/notarization, no auto-update.
- Virtual output port name: `Vacío`. Optional second output: any existing CoreMIDI destination chosen in the panel.
- The site (`mxnchv/mxnchv.xyz`, `vacio.js`) is not touched. `tools/make_site_js.py` must still produce a working `vacio.js` from the refactored editor.
- Internal sound on/off never changes the MIDI that is produced.
- Default note signals (channel, on by default, duration): corales ch1 on 250 ms · gotas ch2 on 120 ms · bandadas ch3 **off** 250 ms · rayos ch4 on 1500 ms · fondo ch5 on, sustained until the next fondo note (legato) · orígenes ch6 off 250 ms.
- Note rate limit per signal: 16 notes/s (bandadas 12/s); excess is dropped, never queued.
- Default CC signals, channel 16: corales 20, filamentos 21, nubes 22, ovillos 23, erizos 24, bandadas 25, micelio 26 (off), origen 27, giro horizontal 28 (centre 64), giro vertical 29 (centre 64), cantidad de giro 30, densidad de la zona 31.
- CCs are sent only when the integer value changes, at most 50 per second per CC.
- Per CC: channel, number, range min–max within 0–127, curve `lineal | suave | brusca`, invert, smoothing 0–1 s.
- Notes: scale root (Do…Si), scale `menor-pentatonica | menor | mayor | dorica | cromatica`, base octave. Default La menor pentatónica. Only affects MIDI, not the internal sound.
- «Aprender»: for 4 s only that signal is sent; a CC sweeps min→max→min slowly, a note signal plays its note twice.
- Pánico: All Notes Off (CC 123) and All Sound Off (CC 120) on all 16 channels, plus note-off for every note the app has open.
- Settings persist in the app and export/import as a `.json` file; that file also carries the event-rate keys the spec moves into MIDI settings (see Task 1, `EVENT_KEYS`).
- UI copy is Spanish, Space Mono, black background, minimal — the site's look. The world fills the window; the panel starts closed.

## Review Focus

1. Quitting the app, reloading the window, switching the second output or turning a signal off while notes are held → no stuck notes (Task 2 test `noStuckNotesOnDisable`, Task 3 test `quitSendsPanic`, Task 3 test `switchPortReleasesNotes`).
2. Flying through a dense coral thicket or a following flock → MIDI stays within the rate limits (Task 2 test `rateLimitDropsExcess`).
3. Vacío window behind Ableton or minimised → the world keeps ticking and sending (Task 4 test `loopRunsWithoutAnimationFrames`; Task 5 CI check of `backgroundThrottling: false`).
4. The chosen second output is unplugged → the app keeps sending to «Vacío», marks the output as gone, no crash (Task 3 test `missingPortFallsBackToVirtual`).
5. Importing an old, partial or broken settings file → valid keys applied, others ignored, defaults kept, a message shown (Task 2 test `importMergesAndValidates`).

---

### Task 1: Engine event bus (world events independent of sound)

**Files:**
- Modify: `vacio-editor.html` (engine script)
- Test: `tests/engine-events.mjs` (Playwright, run with `node tests/engine-events.mjs`)

**Interfaces:**
- Produces (inside the editor's main IIFE, exposed for tests and the app as `window.vacio` when `window.VACIO_EXPOSE === true`):
  - `bus.on(type: string, fn: (data) => void): void`, `bus.emit(type, data): void`
  - Events: `'coral' {pos:[x,y,z], index:int}` · `'coralPass' {}` · `'drop' {pos}` · `'bolt' {pos, dist}` · `'chirp' {pos, near:0..1, following:bool}` · `'beat' {pos, near}` (each origin heartbeat peak) · `'fondo' {midi:int}` (drone note changed)
  - `signals(): {coral, thread, cloud, knot, urchin, flock, myc, origin, yaw, pitch, spin, density}` — continuous values, all 0..1 except `yaw`/`pitch` in −1..1; proximity = max over nearby forms (3×3×3 cells, any direction) of `clamp01(1 − d / S[type].range)`.
  - `EVENT_KEYS = { flock: ['rate','rateFollow','range'], origin: ['rate','range'], drone: ['drift','passMin','passMax','step','span','glide'], coral: ['range'], drop: ['range'], bolt: ['range'] }`
  - `S` (sound settings object, unchanged shape) and `setForms(on: Record<type,bool>)`.

- [ ] **Step 1: Write the failing test** — `tests/engine-events.mjs` opens `vacio-editor.html` with `window.VACIO_EXPOSE = true` set by `addInitScript`, **never enables sound**, counts bus events for 20 s while steering through a test hook `window.vacio.flyTo(type)` (places the camera 25 units before the nearest form of that type, facing it), and asserts: `coral > 0`, `drop > 0`, `chirp > 0` after `flyTo('flock')`, `beat > 0` after `flyTo('origin')`, `fondo` emitted at least once after 6 `coralPass` events, and `signals().coral > 0.3` right after `flyTo('coral')`. It also runs `python3 tools/make_site_js.py vacio-editor.html /tmp/x.js && node --check /tmp/x.js` and asserts exit 0.
- [ ] **Step 2: Run it to see it fail** — `node tests/engine-events.mjs` → FAIL (`window.vacio` undefined).
- [ ] **Step 3: Implement** — add `bus`; replace direct `sound.pluck/coralPass/drop/bolt` calls with `bus.emit`; move the drone drift (`coralPass` counting, `droneDeg`) out of the sound module into a world-level `drift` that emits `'fondo'`; add `worldEvents.tick(t, dt)` (called every frame before `sound.update`) that iterates the 3×3×3 nearby cells and emits `'chirp'` (per flock in range, rate `S.flock.rate` / `S.flock.rateFollow` when following, + `near*4`) and `'beat'` (origin heartbeat phase `sin(t*S.origin.rate+ph)` crossing its peak, within `S.origin.range`); the sound module subscribes: `coral→pluck`, `drop→drop`, `bolt→bolt`, `fondo→retune`, `chirp→` play one chirp on that flock's voice (the flock voice no longer has its own accumulator). Keep `make_site_js.py`'s string anchors working (update the script's anchors if a replaced line moved).
- [ ] **Step 4: Run the test** — `node tests/engine-events.mjs` → PASS, no page errors. Also `node <scratch>/mx.mjs`-style check: opening the editor, entering with sound, mixer «probar» on every voice → no page errors.
- [ ] **Step 5: Commit** — `git add vacio-editor.html tools/make_site_js.py tests/engine-events.mjs && git commit -m "Editor: world events on a bus, independent of the sound engine"`

### Task 2: `midi-map.js` — mapping, scales, limits, notes, learn, panic, settings

**Files:**
- Create: `app/renderer/midi-map.js` (plain ES module, no DOM, no Electron)
- Test: `app/test/midi-map.test.mjs` (`node --test app/test`)

**Interfaces:**
- Produces:
  - `DEFAULTS` — `{ scale:{root:'La', type:'menor-pentatonica', octave:3}, notes:{coral,drop,chirp,bolt,fondo,beat}: {on, channel, duration, rate}, ccs:{coral,thread,cloud,knot,urchin,flock,myc,origin,yaw,pitch,spin,density}: {on, channel, cc, min, max, curve, invert, smooth}, events:{…EVENT_KEYS values copied from the editor's S} }` with the Global Constraints values.
  - `createMapper({ send: (bytes:number[]) => void, now: () => number /* ms */, settings })` → `{ event(type, data), signals(values, dtMs), learn(kind:'note'|'cc', key), panic(), setSettings(s), settings, openNotes(): number }`
  - `scaleNote({root, type, octave}, degree:int) => midi:int` (degree 0 = root at octave; wraps into higher octaves).
  - `ccValue(cfg, x:0..1) => 0..127` (invert, curve: lineal `x`, suave `x²`, brusca `√x`, then `round(min + (max−min)·y)`).
  - `importSettings(json:string) => { settings, warnings:string[] }` — merges known keys over `DEFAULTS`, clamps numbers to their ranges, ignores unknown keys, never throws.
  - Event → note: `coral` degree = `data.index`; `drop`/`chirp` degree = random 0..4 two octaves up; `bolt` degree 0 one octave down, velocity from `dist`; `fondo` uses `data.midi` directly; `beat` degree 0 one octave down, velocity from `near`.

- [ ] **Step 1: Write the failing tests** (all with a fake `send` that records bytes and a fake clock):
  - `scaleNote({root:'La',type:'menor-pentatonica',octave:3},0) === 57`, degree 5 → 69, degree 2 → 62.
  - `ccValue({min:0,max:127,curve:'lineal',invert:false},0.5) === 64`; with `min:20,max:70` → 45; `invert:true`, x=1 → min.
  - `coral` event → `[0x90, 57+…, vel]` on channel 1 (status `0x90`), then after 250 ms of fake time `tick` sends `[0x80, same, 0]`.
  - `fondo` events 45 then 48 → note-on 45, then note-off 45 **before** note-on 48.
  - `rateLimitDropsExcess`: 100 `coral` events in the same 1000 ms → exactly 16 note-ons.
  - CC: `signals({coral:0.5,…})` twice with the same value → one CC message; 200 changes in 1000 ms → ≤ 50 messages for that CC; smoothing 0.5 s makes the first value after a jump less than the target.
  - `noStuckNotesOnDisable`: open a 1500 ms `bolt`, then `setSettings` with `notes.bolt.on=false` → its note-off is sent immediately; `openNotes() === 0`.
  - `learn('cc','spin')`: for 4000 ms only CC 30 messages are sent while other signals change; it sweeps from `min` to `max` and back; afterwards normal sending resumes.
  - `panic()`: 16 × `[0xB0+ch,123,0]` and 16 × `[0xB0+ch,120,0]`, plus note-offs for every open note; `openNotes() === 0`.
  - `importMergesAndValidates`: `'{"ccs":{"spin":{"cc":300,"curve":"rara"}},"zzz":1}'` → `cc` clamped to 127, curve stays default, warning list non-empty; `'not json'` → defaults + one warning.
- [ ] **Step 2: Run** `node --test app/test` → FAIL (module missing).
- [ ] **Step 3: Implement `app/renderer/midi-map.js`** — the note-off scheduler is a list of `{at, bytes}` flushed in `signals()` (called every frame) and in `event()`; rate limit is a per-signal sliding 1 s window of timestamps.
- [ ] **Step 4: Run** `node --test app/test` → all PASS.
- [ ] **Step 5: Commit** — `git add app/renderer/midi-map.js app/test/midi-map.test.mjs && git commit -m "Vacío MIDI: mapping, scales, limits, note-offs, learn, panic, settings"`

### Task 3: Electron shell and MIDI output

**Files:**
- Create: `app/package.json`, `app/main.js`, `app/preload.js`, `app/midi-out.js`
- Test: `app/test/midi-out.test.mjs`, `app/test/main-config.test.mjs`

**Interfaces:**
- Consumes: nothing from earlier tasks (bytes are opaque `number[]`).
- Produces:
  - `createMidiOut({ backend })` in `app/midi-out.js`, where `backend` defaults to `@julusian/midi` and tests pass a fake with `Output` class (`openVirtualPort(name)`, `openPort(i)`, `getPortCount()`, `getPortName(i)`, `sendMessage(bytes)`, `closePort()`). Returns `{ send(bytes), listPorts(): string[], select(name: string|null): {ok:boolean, error?:string}, panic(), close() }`. `send` writes to the virtual port `Vacío` and, if selected, to the second output; it tracks open notes per output so `select`/`close` can release them.
  - IPC (preload `contextBridge.exposeInMainWorld('vacioMidi', …)`): `send(bytes)` (fire-and-forget, `ipcRenderer.send('midi:send', bytes)`), `listPorts(): Promise<string[]>`, `select(name|null): Promise<{ok,error?}>`, `panic(): Promise<void>`.
  - `app/main.js` exports `windowOptions()` (used by the test): `{ width:1280, height:800, backgroundColor:'#000000', title:'Vacío', webPreferences:{ preload, contextIsolation:true, sandbox:true, backgroundThrottling:false } }`; on `before-quit` and `window-all-closed` calls `midiOut.panic(); midiOut.close()`; loads `renderer/index.html`; `app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required')` so it sounds on open.
  - `app/package.json`: `"name":"vacio"`, `"productName":"Vacío"`, `"main":"main.js"`, scripts `start` (`electron .`), `test` (`node --test test`), `dist` (`electron-builder --mac dmg zip --arm64`), deps `@julusian/midi@3.8.1`, devDeps `electron@44.11.3`, `electron-builder@26.18.1`; `build.mac.target` arm64, `build.mac.identity: null` (unsigned), `build.files` includes `renderer/**`.

- [ ] **Step 1: Write the failing tests** with a fake backend:
  - opening creates a virtual port named exactly `Vacío`.
  - `send([0x90,60,100])` reaches the virtual port; after `select('IAC Driver Bus 1')` it reaches both.
  - `switchPortReleasesNotes`: note 60 open on the second output, `select(null)` → `[0x80,60,0]` sent to that output before it closes.
  - `missingPortFallsBackToVirtual`: `select('Nope')` → `{ok:false, error}`, sends still reach `Vacío`, no throw.
  - `quitSendsPanic`: `panic()` sends CC 123 and 120 on 16 channels to every open output and note-offs for open notes.
  - `main-config.test.mjs`: `windowOptions().webPreferences.backgroundThrottling === false`, `contextIsolation === true`.
- [ ] **Step 2: Run** `cd app && npm install --ignore-scripts && node --test test` → FAIL (modules missing). (`--ignore-scripts` keeps the Electron binary download out of this container; tests don't need it.)
- [ ] **Step 3: Implement** `midi-out.js`, `preload.js`, `main.js`, `package.json` as specified.
- [ ] **Step 4: Run** `cd app && node --test test` → all PASS (Task 2 tests too).
- [ ] **Step 5: Commit** — `git add app && git commit -m "Vacío MIDI: Electron shell with its own virtual port"`

### Task 4: App renderer — the world + MIDI panel

**Files:**
- Create: `tools/make_app.py` (builds `app/renderer/index.html` from `vacio-editor.html`), `app/renderer/panel.js`, `app/renderer/panel.css`, `app/renderer/loop-guard.js`
- Generated (committed): `app/renderer/index.html`
- Test: `tests/app-renderer.mjs` (Playwright against the generated page with a stub `window.vacioMidi`)

**Interfaces:**
- Consumes: `window.vacio` (`bus`, `signals()`, `S`, `EVENT_KEYS`, `setForms`) from Task 1; `createMapper`, `DEFAULTS`, `importSettings` from Task 2; `window.vacioMidi` from Task 3.
- Produces:
  - `tools/make_app.py <editor.html> <out.html>`: keeps the world, form toggles and feedback slider (moved into the panel), applies the site's tuned sound (reads `TUNED` from `../mxnchv.xyz/vacio.js` if present, else `{}`), removes the mixer, the «entrar» button, names and fullscreen button, starts sound on load, sets `VACIO_EXPOSE = true`, and includes `midi-map.js` (as module), `loop-guard.js`, `panel.js`, `panel.css`.
  - `startLoop(frame: (now:number)=>void)` in `loop-guard.js`: drives `frame` with `requestAnimationFrame`; if no animation frame arrives for 100 ms, drives it with `setInterval(…, 16)` until frames return.
  - Panel (button «MIDI» top-right, closed by default; Esc closes): Salida (fixed «Vacío ✓» + select of other ports, refreshed every 2 s, activity dot), Sonido interno sí/no, Formas (toggles), Feedback, Escala (raíz, tipo, octava), Notas (rows), Controles (rows), each row with its settings and «aprender», Pánico, Exportar / Importar (`.json` via a download link and a file input), Restablecer, «Cómo usarlo con Ableton» (text from the spec §Panel item 7). Settings saved to `localStorage['vacio-midi']` on every change.
- [ ] **Step 1: Write the failing test** `tests/app-renderer.mjs`: stub `window.vacioMidi` that records `send` calls and returns `['IAC Driver Bus 1']` from `listPorts`; then assert: after `vacio.flyTo('coral')` a note-on on channel 1 is recorded within 5 s; CC 31 messages appear within 2 s; internal sound off (panel toggle) → still note-ons after `flyTo('coral')`; clicking «aprender» on «cantidad de giro» → only CC 30 messages for 4 s; «Pánico» → 32 CC messages (123 and 120 ×16); `loopRunsWithoutAnimationFrames`: override `requestAnimationFrame` to never fire → CC messages keep arriving; importing a file with `{"ccs":{"spin":{"cc":40}}}` → subsequent spin messages use CC 40; page has no errors; screenshot with panel closed shows no UI except the small «MIDI» button.
- [ ] **Step 2: Run** `python3 tools/make_app.py vacio-editor.html app/renderer/index.html; node tests/app-renderer.mjs` → FAIL.
- [ ] **Step 3: Implement** `make_app.py`, `loop-guard.js`, `panel.js`, `panel.css`; wire `bus` events → `mapper.event`, every frame `mapper.signals(vacio.signals(), dt)`, mapper `send` → `window.vacioMidi.send`. On load, change and import, copy `settings.events` onto `vacio.S` (only the `EVENT_KEYS`), so a shared file reproduces the same event rates.
- [ ] **Step 4: Run** the generator and `node tests/app-renderer.mjs` → PASS; `cd app && node --test test` still PASS.
- [ ] **Step 5: Commit** — `git add tools/make_app.py app/renderer tests/app-renderer.mjs && git commit -m "Vacío MIDI: app page with the world and the MIDI panel"`

### Task 5: Build on macOS, smoke-test the real port, release, guide

**Files:**
- Create: `.github/workflows/vacio-mac.yml`, `app/test/smoke-receive.mjs`
- Modify: `README.md` (section «Vacío MIDI (app de Mac)»)

**Interfaces:**
- Consumes: everything above.
- Produces: a GitHub Release `vacio-midi-v0.1.0` with `Vacío-0.1.0-arm64.dmg` and `.zip`.

- [ ] **Step 1: Write the smoke test** `app/test/smoke-receive.mjs` (macOS only): opens `@julusian/midi` `Input`, waits up to 20 s for a port named `Vacío`, opens it, and exits 0 once it has received ≥ 1 note-on and ≥ 10 CC messages, else exits 1. The app gets `VACIO_SMOKE=1`, which makes the renderer call `vacio.flyTo('coral')` every 3 s.
- [ ] **Step 2: Write the workflow** `vacio-mac.yml`: on push to `claude/**` touching `app/**`, `vacio-editor.html`, `tools/**`, and on tags `vacio-midi-v*`; runner `macos-14`; steps: checkout, setup-node 22, `cd app && npm ci`, `npm test`, start the app in the background (`VACIO_SMOKE=1 npx electron .`), `node test/smoke-receive.mjs`, kill the app, `CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist`, upload `app/dist/*.dmg` and `*.zip` as workflow artifacts; on tags also create the release with them.
- [ ] **Step 3: Run it** — push the branch; the workflow run is green (tests, smoke test, build). If the smoke test fails on the runner's MIDI setup, fix the cause (not the test) and push again.
- [ ] **Step 4: Write the README section** — download from Releases, first open with right-click → Abrir, Ableton setup (Preferencias → Link/Tempo/MIDI: «Vacío» Track + Remote on; MIDI track input «Vacío», channel per signal; Cmd+M to map CCs; record automation), keep the window visible or behind (not required to be on top), Pánico.
- [ ] **Step 5: Tag and release** — `git tag vacio-midi-v0.1.0 && git push origin vacio-midi-v0.1.0`; the release appears with the `.dmg`.
- [ ] **Step 6: Commit** — `git add .github app/test/smoke-receive.mjs README.md && git commit -m "Vacío MIDI: macOS build, smoke test on a real port, release"`
