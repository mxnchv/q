// macOS smoke test: with the app running (VACIO_SMOKE=1, so it keeps flying into corals),
// a MIDI input finds the port «Vacio» and receives notes and CCs through it.
// Run: node test/smoke-receive.mjs   (exit 0 = received, 1 = not)
import { createRequire } from 'node:module';
const midi = createRequire(import.meta.url)('@julusian/midi');

const deadline = Date.now() + 90000;
const input = new midi.Input();
let port = -1;
while (port < 0 && Date.now() < deadline) {
  for (let i = 0; i < input.getPortCount(); i++) if (input.getPortName(i) === 'Vacio') port = i;
  if (port < 0) await new Promise(r => setTimeout(r, 500));
}
if (port < 0) { console.error('no MIDI port named «Vacio»; ports:', Array.from({ length: input.getPortCount() }, (_, i) => input.getPortName(i))); process.exit(1); }

let notes = 0, ccs = 0;
input.on('message', (_dt, m) => {
  if ((m[0] & 0xf0) === 0x90 && m[2] > 0) notes++;
  if ((m[0] & 0xf0) === 0xb0) ccs++;
});
input.openPort(port);
// the app minimises itself 6 s after opening: CCs must keep coming afterwards
const sleep = ms => new Promise(r => setTimeout(r, ms));
await sleep(12000);
const before = ccs;
await sleep(5000);
const minimised = ccs - before;
while (Date.now() < deadline && notes < 1) await sleep(250);
input.closePort();
console.log(`received from «Vacio»: ${notes} note-ons, ${ccs} CCs (${minimised} in 5 s while minimised)`);
process.exit(notes >= 1 && ccs >= 10 && minimised >= 10 ? 0 : 1);
