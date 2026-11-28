// The page's only way out: send MIDI bytes, list/select a second output, panic.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vacioMidi', {
  send: bytes => ipcRenderer.send('midi:send', bytes),
  listPorts: () => ipcRenderer.invoke('midi:ports'),
  select: name => ipcRenderer.invoke('midi:select', name),
  status: () => ipcRenderer.invoke('midi:status'),
  panic: () => ipcRenderer.invoke('midi:panic'),
  info: () => ipcRenderer.invoke('app:info'),
});
