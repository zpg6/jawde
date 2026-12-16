// Talks to the test Chromium's claude.ai tab through its DevTools port (CI only).
//   node test/jaws/cdp.mjs open <url>    load JAWDE's own files with every page, then open the url
//                                        (a start-up url stays pending while the DevTools port is open)
//   node test/jaws/cdp.mjs "<expression>"  print the expression's value
import { readFileSync } from 'node:fs';

const pages = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = pages.find((p) => p.type === 'page' && (process.argv[2] === 'open' || p.url.includes('127.0.0.1:8123')));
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
  } else {
    const r = await call('Runtime.evaluate', { expression: arg, returnByValue: true });
    console.log(JSON.stringify(r.result.value ?? r.exceptionDetails?.text));
  }
  process.exit(0);
};
setTimeout(() => { console.log('timeout'); process.exit(0); }, 8000);
