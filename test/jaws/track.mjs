// For the demo's auto-zoom: logs, five times a second, where the action is on screen (CI only).
// node test/jaws/track.mjs <out.jsonl> [port]   One JSON line per sample, boxes [x, y, w, h] in screen pixels:
//   { t, kind, focus, dialog, arts }  kind: 'dialog', 'typing', 'focus' or null; focus: what has focus, or the
//   message it is in; dialog: an open JAWDE dialog or claude.ai modal; arts: the last 3 messages, oldest first,
//   each clipped to the viewport or null when off it (JAWS's virtual cursor moves without moving focus).
import { appendFileSync } from 'node:fs';

const [out, port = 9222] = process.argv.slice(2);
// The window's side border is as wide as its bottom one, which outerHeight also counts.
const EXPR = `(() => {
  const bx = (outerWidth - innerWidth) / 2, vx = screenX + bx, vy = screenY + outerHeight - innerHeight - bx;
  const box = (el) => {
    const r = el?.getBoundingClientRect();
    if (!r) return null;
    const x = Math.max(r.left, 0), y = Math.max(r.top, 0), w = Math.min(r.right, innerWidth) - x, h = Math.min(r.bottom, innerHeight) - y;
    return w > 0 && h > 0 ? [vx + x, vy + y, w, h].map(Math.round) : null;
  };
  const a = document.activeElement, on = a && a !== document.body && a !== document.documentElement;
  const dialog = [...document.querySelectorAll('dialog[open], [role=dialog], [role=alertdialog]')].find((d) => d.checkVisibility());
  return {
    kind: dialog ? 'dialog' : !on ? null : a.matches('[contenteditable], input, textarea') ? 'typing' : 'focus',
    focus: on ? box(a.closest('[role=article]') || a) : null,
    dialog: box(dialog),
    arts: [...document.querySelectorAll('[role=article]')].slice(-3).map(box),
  };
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
