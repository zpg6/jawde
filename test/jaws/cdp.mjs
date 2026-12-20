// Talks to the test Chromium's claude.ai tab through its DevTools port (CI only).
//   node test/jaws/cdp.mjs open <url>    load JAWDE's own files with every page, then open the url
//                                        (a start-up url stays pending while the DevTools port is open)
//   node test/jaws/cdp.mjs go <url>      open the url without JAWDE
//   node test/jaws/cdp.mjs keys M         Alt+Shift+M as trusted key events in the page (keys Escape: Escape)
//   node test/jaws/cdp.mjs type "<text>"  type text a letter at a time, then Enter
//   node test/jaws/cdp.mjs "<expression>"  print the expression's value
import { readFileSync } from 'node:fs';

// CDP_PORT picks the browser: 9222 is Chromium; the demo's stand-in Claude.exe listens on 9223; the setup film's
// Google Chrome on 9224. CDP_MATCH picks the page by its url (default: the claude.ai stand-in).
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || 9222}/json`)).json();
const page = pages.find((p) => p.type === 'page' && (process.argv[2] === 'open' || process.argv[2] === 'go' || p.url.includes(process.env.CDP_MATCH || '127.0.0.1:8123')));
if (!page) { console.log(`no claude.ai page; open: ${pages.map((p) => `${p.type} ${p.url}`).join(', ')}`); process.exit(0); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const call = (method, params) => new Promise((done) => {
  const my = ++id;
  ws.addEventListener('message', function on({ data }) { const m = JSON.parse(data); if (m.id === my) { ws.removeEventListener('message', on); done(m.result); } });
  ws.send(JSON.stringify({ id: my, method, params }));
});
ws.onopen = async () => {
  const arg = process.argv[2];
  if (arg === 'open') {
    const css = JSON.stringify(readFileSync('src/content.css', 'utf8'));
    const code = `(() => { const go = () => { if (document.getElementById('jawde-root')) return; const s = document.createElement('style'); s.textContent = ${css}; document.head.append(s);\n${readFileSync('src/keys.js', 'utf8')}\n${readFileSync('src/content.js', 'utf8')}\n}; document.readyState === 'loading' ? addEventListener('DOMContentLoaded', go) : go(); })();`;
    await call('Page.enable');
    await call('Page.addScriptToEvaluateOnNewDocument', { source: code });
    await call('Page.navigate', { url: process.argv[3] });
    console.log(`opened ${process.argv[3]} with JAWDE`);
  } else if (arg === 'go') {
    // Plain claude.ai, no JAWDE: for the "before" video.
    await call('Page.navigate', { url: process.argv[3] });
    console.log(`opened ${process.argv[3]}`);
  } else if (arg === 'keys') {
    const k = process.argv[3];
    const PLAIN = { Escape: 27, Enter: 13, ArrowDown: 40 };
    const ev = k in PLAIN ? { key: k, code: k, windowsVirtualKeyCode: PLAIN[k] } : { modifiers: 1 | 8, key: k, code: `Key${k}`, windowsVirtualKeyCode: k.charCodeAt(0) };
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...ev });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', ...ev });
    console.log(`pressed ${k in PLAIN ? '' : 'Alt+Shift+'}${k}`);
  } else if (arg === 'type') {
    // A letter at a time, at a typing pace, so it looks like typing on video.
    for (const ch of process.argv[3]) { await call('Input.insertText', { text: ch }); await new Promise((r) => setTimeout(r, ch === ' ' ? 120 + Math.random() * 80 : 45 + Math.random() * 70)); }
    const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...enter });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', ...enter });
    console.log('typed and sent');
  } else {
    const r = await call('Runtime.evaluate', { expression: arg, returnByValue: true });
    console.log(JSON.stringify(r.result.value ?? r.exceptionDetails?.text));
  }
  process.exit(0);
};
setTimeout(() => { console.log('timeout'); process.exit(0); }, 8000);
