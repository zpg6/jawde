// Records what JAWS says out of the Scream virtual sound card as raw PCM: sent to 127.0.0.1:4010, or to
// Scream's default multicast group 239.255.77.77:4010 if the driver didn't take the unicast setting.
// Silent gaps, when Scream sends nothing, are filled so the sound stays in time with the screen.
// node test/jaws/scream-rec.mjs <out.raw>   writes <out.raw>.json: { rate, ch, bits, start } (start: epoch ms)
import dgram from 'node:dgram';
import { openSync, writeSync, writeFileSync } from 'node:fs';

const out = process.argv[2];
const fd = openSync(out, 'w');
const start = Date.now();
let fmt = null;
let frames = 0;
let packets = 0;
setInterval(() => console.error(`${new Date().toISOString()} ${packets} packets, ${frames} frames`), 30000);
dgram.createSocket({ type: 'udp4', reuseAddr: true }).on('error', (e) => console.error('socket:', e)).on('message', (m) => {
  packets++;
  // Scream's 5-byte header: rate (bit 7: 44.1 kHz base, else 48 kHz; low bits: multiplier), bits, channels.
  const rate = (m[0] & 0x80 ? 44100 : 48000) * (m[0] & 0x7f);
  if (!fmt) writeFileSync(`${out}.json`, JSON.stringify(fmt = { rate, bits: m[1], ch: m[2], start }));
  const size = (fmt.bits / 8) * fmt.ch;
  const due = Math.floor(((Date.now() - start) / 1000) * fmt.rate) - (m.length - 5) / size;
  if (due - frames > fmt.rate / 20) { writeSync(fd, Buffer.alloc((due - frames) * size)); frames = due; }
  writeSync(fd, m, 5);
  frames += (m.length - 5) / size;
}).bind(4010, function () { try { this.addMembership('239.255.77.77'); } catch {} });
