// Serves the claude.ai stand-in (test/fixture/app.html) and its chat and project lists on port 8123.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../fixture/app.html', import.meta.url));
const live = readFileSync(new URL('../fixture/claude-live.html', import.meta.url));
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const API = {
  '/api/organizations': [{ uuid: 'org1' }],
  '/api/organizations/org1/chat_conversations_v2': { data: [{ uuid: 'c1', name: 'Trip plan', updated_at: ago(2), project: null }, { uuid: 'c3', name: 'Tomato care', updated_at: ago(5), project: { uuid: 'p1', name: 'Garden' } }] },
  '/api/organizations/org1/projects': [{ uuid: 'p1', name: 'Garden', updated_at: ago(1), archived_at: null }],
};
createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (!path.startsWith('/api/')) return res.writeHead(200, { 'content-type': 'text/html' }).end(path === '/chat/live' ? live : app);
  if (!(path in API)) return res.writeHead(404).end('{}');
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(API[path]));
}).listen(8123, '127.0.0.1');
