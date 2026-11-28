// The app window. backgroundThrottling off: the world keeps flying (and sending MIDI) while
// the window sits behind Ableton.
function windowOptions(preload) {
  return {
    width: 1280,
    height: 800,
    minWidth: 480,
    minHeight: 320,
    backgroundColor: '#000000',
    title: 'Vacío',
    webPreferences: { preload, contextIsolation: true, sandbox: true, backgroundThrottling: false },
  };
}

module.exports = { windowOptions };
