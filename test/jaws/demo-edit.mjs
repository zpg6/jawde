// Edits a demo take into the finished video: node test/jaws/demo-edit.mjs <demo-dir> <out-dir> (needs ffmpeg; on macOS).
// <demo-dir> holds what the JAWS workflow uploads: screen.mkv, jaws.wav, marks.txt, track.jsonl.
// Before parts run at 3x; after parts get an eased auto-zoom on the tracked focus and the slim HUD.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const [src, out] = process.argv.slice(2).map((p) => resolve(p));
mkdirSync(`${out}/parts`, { recursive: true });
const OW = 1920, OH = 1080, FPS = 30;
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...a], { stdio: 'inherit' });
const probe = (f) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', f])).streams[0];
const { width: SW, height: SH } = probe(`${src}/screen.mkv`);

// marks.txt: "<seconds> <label>" lines, then "video start (epoch ms): <n>".
const lines = readFileSync(`${src}/marks.txt`, 'utf8').trim().split(/\r?\n/);
const vidStart = +lines.find((l) => l.startsWith('video start')).split(':')[1];
const marks = lines.filter((l) => /^\d/.test(l)).map((l) => { const i = l.indexOf(' '); return { t: +l.slice(0, i), label: l.slice(i + 1) }; });
const at = (label) => marks.find((m) => m.label === label)?.t;
const track = existsSync(`${src}/track.jsonl`) ? readFileSync(`${src}/track.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((s) => ({ ...s, t: (s.t - vidStart) / 1000 })) : [];
const A = 'aformat=sample_rates=48000:channel_layouts=stereo';

// JAWS narrates the video at the end of the take: each card and key between "narrate: <id>" and "narrated".
const clips = {};
for (const [i, m] of marks.entries()) {
  if (!m.label.startsWith('narrate: ')) continue;
  const f = `${out}/parts/say${i}.wav`, trim = 'silenceremove=start_periods=1:start_threshold=-50dB';
  ff('-ss', String(m.t), '-to', String(marks.slice(i).find((e) => e.label === 'narrated').t), '-i', `${src}/jaws.wav`, '-af', `${trim},areverse,${trim},areverse,${A}`, f);
  const d = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]);
  if (d > 0) clips[m.label.slice(9)] = { f, d };
}

// What each action shows: keys, what it does, and what real JAWS said for it in the test runs.
const HUD = {
  'message box': [['Alt', 'Shift', 'M'], 'Message box', 'Write your prompt to Claude, edit'],
  'ask': [[], 'She types her question', ''],
  'wait for the reply': [['Alt', 'Shift', 'L'], 'Latest reply', 'Waiting.'],
  'read it all': [['Insert', '↓'], 'Say All', ''],
  'stop reading': [['Ctrl'], 'Stop speech', ''],
  'follow-up': [['Alt', 'Shift', 'M'], 'A follow-up', 'Write your prompt to Claude, edit'],
  'read the follow-up': [['Insert', '↓'], 'Say All', ''],
  'older chats': [['Alt', 'Shift', 'C'], 'Chats', 'Recent chats, modal dialog'],
  'open one': [['Enter'], 'Open the chat', 'Claude responded, heading level 2'],
  'help': [['Alt', 'Shift', 'H'], 'Help', 'JAWDE keys, modal dialog'],
  'close help': [['Esc'], 'Close', ''],
  'desktop: message box': [['Alt', 'Shift', 'M'], 'Message box', 'Write your prompt to Claude, edit'],
  'desktop: ask': [[], 'She types her question', ''],
  'desktop: wait for the reply': [['Alt', 'Shift', 'L'], 'Latest reply', 'Waiting.'],
  'desktop: read it all': [['Insert', '↓'], 'Say All', ''],
  'desktop: stop reading': [['Ctrl'], 'Stop speech', ''],
  'desktop: back to the reply': [['Shift', '2'], 'Previous message', 'Claude responded: Potato leek soup…'],
  'desktop: previous message': [['Shift', '2'], 'Previous message', 'You said: What is an easy dinner…'],
  'desktop: next message': [['2'], 'Next message', 'Claude responded: Potato leek soup…'],
};

// The eased camera: aim at the tracked box (padded, 16:9, never closer than 45% of the screen),
// hold while the target barely moves, and glide with a critically damped spring.
// What each step is about, for the camera: the focused control, the latest reply, the one before it, or a dialog.
const SUBJECT = { 'wait for the reply': 'last', 'read it all': 'last', 'stop reading': 'last', 'read the follow-up': 'last', 'open one': 'last',
  'back to the reply': 'last', 'previous message': 'prev', 'next message': 'last', 'older chats': 'dialog', 'help': 'dialog' };
const TASKBAR = 0, WMAX = Math.floor(((SH - TASKBAR) * 16) / 9 / 2) * 2; // the taskbar auto-hides in takes since 14
// What the camera frames at t: the subject of the latest action in this part, or nothing before the first one.
function subject(t, t0) {
  const act = marks.filter((m) => m.t >= t0 && m.t <= t && HUD[m.label]).at(-1)?.label.replace(/^desktop: /, '');
  if (!act) return null;
  const s = track.filter((k) => k.t <= t && k.t > t - 0.6).at(-1);
  const arts = (s?.arts || []).filter(Boolean);
  return { last: arts.at(-1), prev: arts.at(-2), dialog: s?.dialog }[SUBJECT[act]] || s?.dialog || s?.focus || s?.box || null;
}
function camera(t0, t1) {
  const full = { x: (SW - WMAX) / 2, y: 0, w: WMAX };
  const target = (t) => {
    const box = subject(t, t0);
    if (!box) return full;
    let [x, y, w, h] = box;
    // A reply taller than the frame: show where JAWS starts reading, its top.
    const most = (SW * 0.62 * 9) / 16 / 1.3;
    if (h > most && w * 1.3 < SW) h = most;
    let cw = Math.min(Math.max(w * 1.3, (h * 1.6 * 16) / 9, SW * (y + h / 2 > SH * 0.6 ? 0.62 : 0.45)), WMAX); // wider at the message box, for the chat above
    const ch = (cw * 9) / 16;
    return { x: Math.min(Math.max(x + w / 2 - cw / 2, 0), SW - cw), y: Math.min(Math.max(y + h / 2 - ch * 0.42, 0), Math.max(0, SH - TASKBAR - ch)), w: cw }; // a little above centre: the HUD sits below
  };
  const frames = [];
  let cur = { ...full }, vel = { x: 0, y: 0, w: 0 }, aim = full;
  const k = 9, dt = 1 / FPS; // spring stiffness: about a 0.6 s settle
  for (let t = t0; t < t1; t += dt) {
    const want = target(t);
    if (Math.abs(want.x - aim.x) + Math.abs(want.y - aim.y) + Math.abs(want.w - aim.w) > SW * 0.08) aim = want;
    for (const p of ['x', 'y', 'w']) { vel[p] += (k * k * (aim[p] - cur[p]) - 2 * k * vel[p]) * dt; cur[p] += vel[p] * dt; }
    const w = Math.round(Math.min(Math.max(cur.w, SW * 0.4), WMAX) / 2) * 2, h = Math.round((w * 9) / 16 / 2) * 2;
    frames.push({ t: t - t0, w, h: Math.min(h, SH), x: Math.round(Math.min(Math.max(cur.x, 0), SW - w)), y: Math.round(Math.min(Math.max(cur.y, 0), SH - TASKBAR - h)) });
  }
  return frames;
}

// HUD D as transparent PNGs: keys and action on the left, what JAWS says on the right.
const CSS = `* { box-sizing: border-box; margin: 0; } body { width: ${OW}px; height: ${OH}px; background: transparent; font-family: -apple-system, "SF Pro Text", "Helvetica Neue", sans-serif; }
  .hud { position: absolute; left: 50%; bottom: 44px; translate: -50% 0; display: flex; align-items: center; gap: 18px; height: 76px; padding: 0 20px 0 12px; border-radius: 20px;
    background: rgba(22,22,26,.86); box-shadow: 0 12px 40px rgba(0,0,0,.28), inset 0 0 0 1px rgba(255,255,255,.07); color: #fff; white-space: nowrap; }
  .keys { display: flex; gap: 7px; } kbd { font: 800 28px -apple-system, sans-serif; min-width: 54px; height: 54px; display: inline-grid; place-items: center; padding: 0 15px 5px; border-radius: 11px; color: #0a0a0b;
    background: linear-gradient(#ffffff 60%, #f1f1f4); border: 1px solid #d4d4d8; box-shadow: inset 0 -6px 0 #a8a8b3, 0 0 0 2px rgba(196,181,253,.55), 0 4px 10px rgba(0,0,0,.45); }
  .hud.top { top: 44px; bottom: auto; }
  .act { font-size: 22px; font-weight: 600; } .sep { width: 1px; height: 30px; background: rgba(255,255,255,.14); }
  .say { display: flex; align-items: center; gap: 10px; font-size: 20px; color: #e7e5e4; } .say b { font-size: 12px; font-weight: 700; letter-spacing: .12em; color: #c4b5fd; }
  .card { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; gap: 16px; background: #141416; color: #fff; }
  .card h1 { font-size: 72px; font-weight: 700; letter-spacing: -.02em; } .card p { font-size: 30px; color: #a1a1aa; } .card .tag { font-size: 20px; color: #c4b5fd; letter-spacing: .14em; text-transform: uppercase; font-weight: 700; }`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: OW, height: OH } });
const shot = async (html, file, transparent) => { await page.setContent(`<style>${CSS}</style>${html}`); await page.screenshot({ path: file, omitBackground: transparent }); };
const hudHtml = ([keys, act, says], top) => `<div class="hud${top ? ' top' : ''}">${keys.length ? `<div class="keys">${keys.map((k) => `<kbd>${k}</kbd>`).join('')}</div>` : ''}<div class="act">${act}</div>${says ? `<div class="sep"></div><div class="say"><b>JAWS</b>“${says}”</div>` : ''}</div>`;

// One finished part: a title card, or a stretch of the recording (sped up, or zoomed with the HUD).
let n = 0;
const parts = [];
// A card plays its narration; several ids play one after another, half a second apart.
async function card(id, title, sub, tag, secs) {
  const png = `${out}/parts/card${n}.png`, cs = [].concat(id).map((k) => clips[k]).filter(Boolean);
  let c = cs[0];
  if (cs.length > 1) {
    c = { f: `${out}/parts/narr${n}.wav`, d: cs.reduce((a, x) => a + x.d, 0) + 0.5 * (cs.length - 1) };
    ff(...cs.flatMap((x) => ['-i', x.f]), '-filter_complex', `${cs.map((_, i) => `[${i}:a]${i < cs.length - 1 ? 'apad=pad_dur=0.5' : 'anull'}[a${i}]`).join(';')};${cs.map((_, i) => `[a${i}]`).join('')}concat=n=${cs.length}:v=0:a=1`, c.f);
  }
  secs = Math.ceil(Math.max(secs, c ? c.d + 0.8 : 0) * FPS) / FPS;
  await shot(`<div class="card">${tag ? `<div class="tag">${tag}</div>` : ''}<h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>`, png, false);
  const f = `${out}/parts/${String(n++).padStart(2, '0')}.mp4`;
  ff('-loop', '1', '-t', String(secs), '-i', png, ...(c ? ['-i', c.f] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']),
    '-vf', `fps=${FPS},format=yuv420p,fade=in:st=0:d=0.3,fade=out:st=${secs - 0.3}:d=0.3`, '-af', `${A},adelay=300:all=1,apad`, '-t', String(secs), '-c:v', 'libx264', '-crf', '18', '-c:a', 'aac', f);
  parts.push(f);
}
// A real-time clock, top right, so 3x parts and holds never hide how long things really took. It reads the
// source's own time, so it runs 3x in the before parts and stops while a hold is frozen.
const PILL = `${out}/parts/clock.png`;
await shot('<div class="hud" style="top:40px;bottom:auto;left:auto;right:56px;translate:none;width:236px;height:60px"><div class="say"><b>REAL TIME</b></div></div>', PILL, true);
const CLOCK = (v, o) => `movie=${PILL},format=rgba[pill${n}];${v}[pill${n}]overlay,drawtext=fontfile='/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf':fontsize=38:fontcolor=white:x=W-56-24-tw:y=40+(60-th)/2:text='%{eif\\:trunc(t/60)\\:d}\\:%{eif\\:mod(trunc(t)\\,60)\\:d\\:2}'${o}`;
// Before parts: 3x, with a plain caption for each stage of the hunt.
async function fast(t0, t1, prefix) {
  const steps = marks.filter((m) => m.t >= t0 && m.t < t1 && m.label.startsWith(prefix));
  const inputs = [], overlays = [];
  for (const [i, m] of steps.entries()) {
    const png = `${out}/parts/hud${n}-${i}.png`, text = m.label.slice(prefix.length);
    await shot(hudHtml([[], text[0].toUpperCase() + text.slice(1), '']), png, true);
    const s = (m.t - t0) / 3, d = Math.max(((steps[i + 1]?.t ?? t1) - m.t) / 3, 1);
    inputs.push('-loop', '1', '-t', String(d), '-i', png);
    overlays.push({ s, d });
  }
  let fc = `[0:v]scale=${OW}:${OH}:flags=lanczos:force_original_aspect_ratio=decrease,pad=${OW}:${OH}:(ow-iw)/2:(oh-ih)/2:color=0x141416[s${n}];${CLOCK(`[s${n}]`, `,setpts=PTS/3,fps=${FPS},format=yuv420p[v0]`)}`;
  overlays.forEach(({ s, d }, i) => {
    fc += `;[${i + 2}:v]format=rgba,fade=in:st=0:d=0.2:alpha=1,fade=out:st=${(d - 0.2).toFixed(2)}:d=0.2:alpha=1,setpts=PTS+${s.toFixed(3)}/TB[h${i}];[v${i}][h${i}]overlay=enable='between(t,${s.toFixed(3)},${(s + d).toFixed(3)})'[v${i + 1}]`;
  });
  const f = `${out}/parts/${String(n++).padStart(2, '0')}.mp4`;
  ff('-ss', String(t0), '-to', String(t1), '-i', `${src}/screen.mkv`, '-ss', String(t0), '-to', String(t1), '-i', `${src}/jaws.wav`, ...inputs,
    '-filter_complex', `${fc};[1:a]atempo=1.5,atempo=2,${A}[a]`, '-map', `[v${overlays.length}]`, '-map', '[a]', '-c:v', 'libx264', '-crf', '18', '-c:a', 'aac', f);
  parts.push(f);
}
async function zoomed(t0, t1) {
  const cam = camera(t0, t1);
  writeFileSync(`${out}/parts/cam${n}.txt`, cam.map((c) => `${c.t.toFixed(3)} crop w ${c.w}, crop h ${c.h}, crop x ${c.x}, crop y ${c.y};`).join('\n'));
  const acts = marks.filter((m) => m.t >= t0 && m.t < t1 && HUD[m.label]);
  // A keyed action holds on its frame (h frames, crop and HUD kept) while JAWS says the key, then the take carries on.
  const inputs = [], overlays = [], holds = [];
  let held = 0;
  for (const [i, m] of acts.entries()) {
    const png = `${out}/parts/hud${n}-${i}.png`, c = clips[HUD[m.label][0].join(' ')];
    // The HUD goes on top when the frame reaches the screen's bottom edge, where the message box is.
    const cf = cam[Math.min(cam.length - 1, Math.round((m.t + 1.2 - t0) * FPS))], low = cf.y + cf.h >= SH - 8;
    await shot(hudHtml(HUD[m.label], low), png, true);
    const fr = Math.round((m.t - t0) * FPS), h = c ? Math.round((c.d + 0.3) * FPS) : 0;
    const s = (fr + held) / FPS, d = Math.min(Math.max((acts[i + 1]?.t ?? t1) - m.t, 1.5), 6) + h / FPS;
    if (h) holds.push({ fr, at: fr + held, h, f: c.f });
    held += h;
    inputs.push('-loop', '1', '-t', String(d), '-i', png);
    overlays.push({ s, d });
  }
  overlays.forEach((o, i) => { if (overlays[i + 1]) o.d = Math.min(o.d, overlays[i + 1].s - o.s); }); // one HUD at a time
  let fc = `[0:v]sendcmd=f=${out}/parts/cam${n}.txt,crop=${SW}:${SH}:0:0,scale=${OW}:${OH}:flags=lanczos,fps=${FPS}[s${n}];${CLOCK(`[s${n}]`, '')},format=yuv420p${holds.map((o) => `,loop=loop=${o.h}:size=1:start=${o.at}`).join('')}[v0]`;
  overlays.forEach(({ s, d }, i) => {
    fc += `;[${i + 2}:v]format=rgba,fade=in:st=0:d=0.25:alpha=1,fade=out:st=${(d - 0.25).toFixed(2)}:d=0.25:alpha=1,setpts=PTS+${s.toFixed(3)}/TB[h${i}];[v${i}][h${i}]overlay=enable='between(t,${s.toFixed(3)},${(s + d).toFixed(3)})'[v${i + 1}]`;
  });
  // Audio: the take cut at each hold, with the key's clip padded to the hold between the pieces.
  const cuts = [0, ...holds.map((o) => o.fr / FPS)];
  fc += `;[1:a]${A},asplit=${cuts.length}${cuts.map((_, j) => `[x${j}]`).join('')}`;
  cuts.forEach((c, j) => (fc += `;[x${j}]atrim=start=${c}${j < holds.length ? `:end=${cuts[j + 1]}` : ''},asetpts=PTS-STARTPTS[y${j}]`));
  holds.forEach((o, j) => (fc += `;[${2 + overlays.length + j}:a]${A},apad,atrim=end=${o.h / FPS}[c${j}]`));
  fc += `;${cuts.map((_, j) => `[y${j}]${j < holds.length ? `[c${j}]` : ''}`).join('')}concat=n=${cuts.length + holds.length}:v=0:a=1[a]`;
  const f = `${out}/parts/${String(n++).padStart(2, '0')}.mp4`;
  ff('-ss', String(t0), '-to', String(t1), '-i', `${src}/screen.mkv`, '-ss', String(t0), '-to', String(t1), '-i', `${src}/jaws.wav`, ...inputs, ...holds.flatMap((o) => ['-i', o.f]),
    '-filter_complex', fc, '-map', `[v${overlays.length}]`, '-map', '[a]', '-c:v', 'libx264', '-crf', '18', '-c:a', 'aac', f);
  parts.push(f);
}

await card('title', 'JAWDE', 'claude.ai with the JAWS screen reader', '', 3.5);
await card(['before', 'begin'], 'Before', 'Plain JAWS in Chrome, in a ten-message chat', 'Chrome · 3× speed', 2.8);
await fast(at('before'), at('after'), 'before: ');
await card('after', 'After', 'The same question, with JAWDE', 'Chrome', 2.5);
await zoomed(at('after'), at('desktop before') ?? at('end'));
if (at('desktop before') !== undefined) {
  await card('desktop before', 'Before', 'Plain JAWS in the Claude desktop app', 'Desktop · 3× speed', 2.8);
  await fast(at('desktop before'), at('desktop after'), 'desktop before: ');
  await card('desktop after', 'After', "With JAWDE's JAWS scripts", 'Desktop', 2.5);
  await zoomed(at('desktop after'), at('end'));
}
await card('end', 'Eight keys, all Alt+Shift', 'M message · L latest reply · D dictate · X stop · N new chat · C chats · P projects · H help', 'github.com/zpg6/jawde', 5);
await browser.close();
writeFileSync(`${out}/parts.txt`, parts.map((p) => `file '${p}'`).join('\n'));
ff('-f', 'concat', '-safe', '0', '-i', `${out}/parts.txt`, '-c', 'copy', '-movflags', '+faststart', `${out}/jawde-demo.mp4`);
console.log(JSON.stringify({ screen: [SW, SH], marks: marks.length, track: track.length, parts: parts.length }));
