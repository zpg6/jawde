// For the demo's auto-zoom: logs, five times a second, where the action is on screen (CI only).
// node test/jaws/track.mjs <out.jsonl> [port]   One JSON line per sample: { t, box: [x, y, w, h] | null, kind }
// Priority: an open list or help, then what has focus, then the reply JAWDE outlined.
import { appendFileSync } from 'node:fs';

const [out, port = 9222] = process.argv.slice(2);
const EXPR = `(() => {
  const vx = screenX + (outerWidth - innerWidth) / 2, vy = screenY + (outerHeight - innerHeight);
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width && r.height ? [vx + r.left, vy + r.top, r.width, r.height].map(Math.round) : null; };
  const a = document.activeElement;
  const dialog = document.querySelector('#jawde-dialog[open]');
  if (dialog) return { box: box(dialog), kind: 'list' };
  if (a && a !== document.body && a !== document.documentElement) return { box: box(a.closest('[role=article]') || a), kind: a.matches('[contenteditable], input, textarea') ? 'typing' : 'focus' };
  return { box: box(document.querySelector('.jawde-current')), kind: 'reply' };
})()`;

let ws = null;
async function connect() {
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page = pages.find((p) => p.type === 'page' && p.url.startsWith('http'));
  if (!page) return;
  ws = new WebSocket(page.webSocketDebuggerUrl);
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.result?.result?.value) appendFileSync(out, `${JSON.stringify({ t: Date.now(), ...m.result.result.value })}\n`); };
  ws.onclose = () => { ws = null; };
  await new Promise((r) => { ws.onopen = r; });
}
let id = 0;
setInterval(async () => {
  try {
    if (!ws) await connect();
    ws?.send(JSON.stringify({ id: ++id, method: 'Runtime.evaluate', params: { expression: EXPR, returnByValue: true } }));
  } catch { ws = null; }
}, 200);
