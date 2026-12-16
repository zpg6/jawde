// Evaluates an expression in the test Chromium's claude.ai tab, through its DevTools port (CI only).
// node test/jaws/cdp.mjs "<expression>"
const pages = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = pages.find((p) => p.type === 'page' && p.url.includes('127.0.0.1:8123'));
if (!page) { console.log('no claude.ai page'); process.exit(0); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: process.argv[2], returnByValue: true } }));
ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id === 1) { console.log(JSON.stringify(m.result.result.value)); process.exit(0); } };
setTimeout(() => { console.log('timeout'); process.exit(0); }, 5000);
