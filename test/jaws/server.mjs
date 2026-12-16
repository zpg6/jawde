// Serves the claude.ai stand-in (test/fixture/app.html) and its chat and project lists on port 8123.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../fixture/app.html', import.meta.url));
const live = readFileSync(new URL('../fixture/claude-live.html', import.meta.url), 'utf8');
// Benchmark chats (/chat/b<n>): the live snapshot's 4 messages as is, or its first exchange and then its
// second, repeated with new words in each message, up to n messages. Its Dictate button turns on.
const rows = live.match(/<div data-testid="transcript-row">.*?<\/article><\/div>/gs);
const at = live.indexOf(rows[0]), end = live.indexOf(rows[3]) + rows[3].length;
const dictate = `<script>addEventListener('click', (e) => { const b = e.target.closest('button[aria-label="Dictate"]'); if (b) { b.ariaLabel = 'Stop dictation'; b.ariaPressed = 'true'; } }, true);</script></body>`;
function bench(n) {
  const all = n === 4 ? rows : [rows[0], rows[1]];
  for (let k = 2; all.length < n; k++) all.push(rows[2].replaceAll('Make it gluten free,', `Make it gluten free for guest ${k},`), rows[3].replaceAll('To make it gluten free,', `Answer ${k}: to make it gluten free,`));
  const msgs = all.map((r, i) => r.replace(/tabindex="-?\d" aria-setsize="\d+" aria-posinset="\d+" aria-label="Message \d+ of \d+"/,
    `tabindex="${i === n - 1 ? 0 : -1}" aria-setsize="${n}" aria-posinset="${i + 1}" aria-label="Message ${i + 1} of ${n}"`));
  return (live.slice(0, at) + msgs.join('') + live.slice(end)).replace('</body>', dictate);
}
const projects = '<!doctype html><title>Projects - Claude</title><main><h1>Projects</h1><a href="/project/p1">Garden</a> <a href="/project/p2">Taxes</a></main>';
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const API = {
  '/api/organizations': [{ uuid: 'org1' }],
  '/api/organizations/org1/chat_conversations_v2': { data: [{ uuid: 'c1', name: 'Trip plan', updated_at: ago(2), project: null }, { uuid: 'c3', name: 'Tomato care', updated_at: ago(5), project: { uuid: 'p1', name: 'Garden' } }] },
  '/api/organizations/org1/projects': [{ uuid: 'p1', name: 'Garden', updated_at: ago(1), archived_at: null }],
};
createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  const b = path.match(/^\/chat\/b(\d+)$/);
  if (!path.startsWith('/api/')) return res.writeHead(200, { 'content-type': 'text/html' }).end(b ? bench(+b[1]) : path === '/cowork/projects' ? projects : path === '/chat/live' ? live : app);
  if (!(path in API)) return res.writeHead(404).end('{}');
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(API[path]));
}).listen(8123, '127.0.0.1');
