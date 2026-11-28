// Vacío — desktop app. Opens the world in a window and writes the MIDI it produces to the
// app's own virtual port «Vacío» (and, if chosen, to a second output).
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { windowOptions } = require('./window-options');
const { createMidiOut } = require('./midi-out');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');   // it sounds as soon as it opens

let midiOut = null, midiError = null;

function shutdown() {
  if (!midiOut) return;
  midiOut.panic();
  midiOut.close();
  midiOut = null;
}

app.whenReady().then(() => {
  try { midiOut = createMidiOut(); } catch (e) { midiError = String(e && e.message || e); console.error('MIDI:', midiError); }

  ipcMain.on('midi:send', (_e, bytes) => { if (midiOut && Array.isArray(bytes)) midiOut.send(bytes); });
  ipcMain.handle('midi:ports', () => (midiOut ? midiOut.listPorts() : []));
  ipcMain.handle('midi:select', (_e, name) => (midiOut ? midiOut.select(name) : { ok: false, error: midiError || 'MIDI no disponible' }));
  ipcMain.handle('midi:status', () => (midiOut ? midiOut.status() : { port: null, extra: null, error: midiError || 'MIDI no disponible' }));
  ipcMain.handle('midi:panic', () => { if (midiOut) midiOut.panic(); });
  ipcMain.handle('app:info', () => ({ smoke: process.env.VACIO_SMOKE === '1', version: app.getVersion() }));

  const win = new BrowserWindow(windowOptions(path.join(__dirname, 'preload.js')));
  win.setMenuBarVisibility(false);
  // a reload (or a crash) drops the page's note-offs: silence everything first
  win.webContents.on('did-start-loading', () => { if (midiOut) midiOut.panic(); });
  win.webContents.on('render-process-gone', () => { if (midiOut) midiOut.panic(); });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // smoke test (CI): minimise after a few seconds, to prove MIDI keeps flowing while minimised
  if (process.env.VACIO_SMOKE === '1') setTimeout(() => win.minimize(), 6000);
});

app.on('before-quit', shutdown);
app.on('window-all-closed', () => { shutdown(); app.quit(); });
