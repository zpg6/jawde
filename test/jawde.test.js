// Loads the real unpacked extension into Chromium and drives it on a stand-in claude.ai.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const app = readFileSync(new URL('./fixture/app.html', import.meta.url), 'utf8');
const hour = 3600e3;
const CHATS = [
  { uuid: 'c1', name: 'Trip plan', updated_at: new Date(Date.now() - 2 * hour).toISOString(), project_uuid: null },
  { uuid: 'c2', name: 'Soup recipe', updated_at: new Date(Date.now() - 50 * hour).toISOString(), project_uuid: null },
  { uuid: 'c3', name: 'Tomato care', updated_at: new Date(Date.now() - 5 * 60e3).toISOString(), project_uuid: 'p1', project: { name: 'Garden' } },
];
const PROJECTS = [
  { uuid: 'p1', name: 'Garden', updated_at: new Date(Date.now() - hour).toISOString(), archived_at: null },
  { uuid: 'p2', name: 'Taxes', updated_at: new Date(Date.now() - 24 * hour).toISOString(), archived_at: null },
  { uuid: 'p3', name: 'Old stuff', updated_at: new Date().toISOString(), archived_at: '2026-01-01T00:00:00Z' },
];

let ctx;
let apiDown = false;
let apiCalls = [];

before(async () => {
  ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
  });
  await ctx.route('https://claude.ai/**', (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return route.fulfill({ contentType: 'text/html', body: app });
    apiCalls.push(url.pathname);
    if (apiDown) return route.fulfill({ status: 403, body: '{}' });
    const json = (v) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(v) });
    const p = url.pathname;
    if (p === '/api/organizations') return json([{ uuid: 'org1' }]);
    if (p === '/api/organizations/org1/chat_conversations') return json(CHATS);
    if (p === '/api/organizations/org1/projects') return json(PROJECTS);
    if (p === '/api/organizations/org1/projects/p1/conversations') return json(CHATS.filter((c) => c.project_uuid === 'p1'));
    return route.fulfill({ status: 404, body: '{}' });
  });
});
after(() => ctx?.close());
beforeEach(() => { apiDown = false; apiCalls = []; });

async function open(path) {
  const page = await ctx.newPage();
  await page.goto(`https://claude.ai${path}`);
  await page.waitForSelector('#jawde-panel');
  await page.waitForTimeout(300);
  return page;
}
const spoken = (page) => page.$$eval('#jawde-log li', (lis) => lis.map((li) => li.textContent));
async function heard(page, pattern, timeout = 5000) {
  const end = Date.now() + timeout;
  for (;;) {
    const said = await spoken(page);
    const hit = said.find((s) => pattern.test(s));
    if (hit) return hit;
    if (Date.now() > end) assert.fail(`never heard ${pattern}; heard: ${JSON.stringify(said)}`);
    await page.waitForTimeout(100);
  }
}
// What a screen reader would land on: the focused element's text and role.
const focused = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return { tag: a.tagName, text: a.textContent.trim(), testid: a.dataset.testid || '', inDialog: !!a.closest('dialog') };
});
const keys = (page, k) => page.keyboard.press(`Alt+Shift+${k}`);

test('panel and live regions come first in the page, with a button per key', async () => {
  const page = await open('/new');
  const first = await page.evaluate(() => document.body.firstElementChild.id);
  assert.equal(first, 'jawde-root');
  const buttons = await page.$$eval('#jawde-panel .jawde-buttons button', (bs) => bs.map((b) => b.dataset.action));
  assert.deepEqual(buttons, ['message', 'send', 'dictate', 'latest', 'read', 'prev', 'next', 'stop', 'newChat', 'chats', 'projects', 'where', 'autoRead', 'panel', 'help']);
  const regions = await page.$$eval('#jawde-root [aria-live]', (rs) => rs.map((r) => r.getAttribute('aria-live')));
  assert.deepEqual(regions, ['polite', 'assertive']);
  await heard(page, /JAWDE is ready/);
  await page.close();
});

test('Alt+Shift+L lands on the heading of the latest reply, reusing claude.ai\'s own heading', async () => {
  const page = await open('/chat/c1');
  await keys(page, 'L');
  const f = await focused(page);
  assert.equal(f.tag, 'H2');
  assert.equal(f.text, 'Claude responded: reply');
  const injected = await page.$$('.jawde-msg-h');
  assert.equal(injected.length, 0, 'no duplicate headings when claude.ai has its own');
  const outlined = await page.$eval('.jawde-current', (el) => el.textContent.includes('Cheaper plan'));
  assert.ok(outlined);
  await page.close();
});

test('headings inside replies drop below level 2 so 2 walks message to message', async () => {
  const page = await open('/chat/c1');
  const levels = await page.$$eval('.font-claude-response :is(h1,h2)', (hs) => hs.map((x) => `${x.tagName}:${x.getAttribute('aria-level')}`));
  assert.deepEqual(levels, ['H1:3', 'H2:4']);
  const native = await page.$$eval('[data-testid="assistant-message"] > h2', (hs) => hs.map((x) => x.getAttribute('aria-level')));
  assert.deepEqual(native, [null, null]);
  await page.close();
});

test('Alt+Shift+Up and Down step through messages and stop at the ends', async () => {
  const page = await open('/chat/c1');
  await keys(page, 'ArrowUp');
  assert.equal((await focused(page)).text, 'Claude responded: reply');
  await keys(page, 'ArrowUp');
  assert.match((await focused(page)).text, /^You said: Make it cheaper/);
  await keys(page, 'ArrowUp');
  await keys(page, 'ArrowUp');
  assert.match((await focused(page)).text, /^You said: Plan a weekend/);
  await keys(page, 'ArrowUp');
  await heard(page, /first message/);
  await keys(page, 'ArrowDown');
  assert.equal((await focused(page)).text, 'Claude responded: reply');
  await page.close();
});

test('type, send, hear Claude reply read aloud with no buttons or hidden thinking', async () => {
  const page = await open('/new');
  await keys(page, 'M');
  assert.equal((await focused(page)).testid, 'chat-input');
  await page.keyboard.type('Hello Claude');
  await keys(page, 'S');
  await heard(page, /^Claude is replying\.$/);
  const said = await heard(page, /^Claude says:/);
  assert.match(said, /Sure\. Here is a short answer\./);
  assert.match(said, /Details/);
  assert.match(said, /Point one\./);
  assert.doesNotMatch(said, /Thought process|secret thinking|Copy|Claude responded/);
  assert.equal(new URL(page.url()).pathname, '/chat/new1');
  await page.close();
});

test('Enter sends too, and auto-read off says where to find the reply instead', async () => {
  const page = await open('/new');
  await keys(page, 'O');
  await heard(page, /^Auto-read off/);
  await keys(page, 'M');
  await page.keyboard.type('Hi');
  await page.keyboard.press('Enter');
  await heard(page, /Claude finished replying\. Press Alt Shift L/);
  assert.ok(!(await spoken(page)).some((s) => s.startsWith('Claude says:')));
  await keys(page, 'O');
  await heard(page, /^Auto-read on/);
  await page.close();
});

test('auto-read setting survives a reload', async () => {
  const page = await open('/new');
  await keys(page, 'O');
  await page.reload();
  await page.waitForSelector('#jawde-panel');
  const box = await page.$eval('#jawde-panel input[type=checkbox]', (c) => c.checked);
  assert.equal(box, false);
  await keys(page, 'O');
  await page.close();
});

test('Alt+Shift+X stops a reply; send while replying is refused', async () => {
  const page = await open('/new?speed=400');
  await keys(page, 'M');
  await page.keyboard.type('Long one');
  await keys(page, 'S');
  await heard(page, /^Claude is replying\.$/);
  await keys(page, 'S');
  await heard(page, /still replying\. Press Alt Shift X/);
  await keys(page, 'X');
  await heard(page, /^Stopped\.$/);
  await page.waitForSelector('[data-is-streaming="false"]');
  await keys(page, 'X');
  await heard(page, /not replying right now/);
  await page.close();
});

test('send with an empty message box says so', async () => {
  const page = await open('/new');
  await keys(page, 'S');
  await heard(page, /Nothing to send/);
  await page.close();
});

test('Alt+Shift+R reads the latest reply without moving focus', async () => {
  const page = await open('/chat/c1');
  await keys(page, 'M');
  await keys(page, 'R');
  const said = await heard(page, /Cheaper plan/);
  assert.match(said, /Free museums/);
  assert.equal((await focused(page)).testid, 'chat-input');
  await page.close();
});

test('Alt+Shift keys never type into the message box', async () => {
  const page = await open('/new');
  await keys(page, 'M');
  await page.keyboard.type('abc');
  for (const k of ['W', 'O', 'O', 'R']) await keys(page, k);
  assert.equal(await page.$eval('[data-testid="chat-input"]', (e) => e.textContent), 'abc');
  await page.close();
});

test('chats list: focus lands on the first chat, filter narrows, Enter opens it', async () => {
  const page = await open('/new');
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  const f = await focused(page);
  assert.deepEqual([f.tag, f.text, f.inDialog], ['A', 'Trip plan', true]);
  const rows = await page.$$eval('#jawde-dialog li', (lis) => lis.map((li) => li.textContent));
  assert.deepEqual(rows, ['Trip plan, 2 hours ago', 'Soup recipe, 2 days ago', 'Tomato care, in Garden, 5 minutes ago']);
  assert.equal(await page.$eval('#jawde-dialog [role=status]', (s) => s.textContent), '3 chats.');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'jawde-filter');
  await page.fill('#jawde-filter', 'soup');
  assert.equal(await page.$eval('#jawde-dialog [role=status]', (s) => s.textContent), '1 chat.');
  await page.fill('#jawde-filter', 'zzz');
  assert.equal(await page.$eval('#jawde-dialog [role=status]', (s) => s.textContent), 'Nothing matches.');
  await page.fill('#jawde-filter', 'soup');
  await page.focus('#jawde-dialog a');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/chat/c2');
  assert.equal(await page.$('#jawde-dialog[open]'), null);
  await page.close();
});

test('Escape closes a list and puts focus back where it was', async () => {
  const page = await open('/new');
  await keys(page, 'M');
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  await page.keyboard.press('Escape');
  assert.equal(await page.$('#jawde-dialog[open]'), null);
  assert.equal((await focused(page)).testid, 'chat-input');
  await page.close();
});

test('projects list hides archived ones, opens a project, and lists that project\'s chats', async () => {
  const page = await open('/new');
  await keys(page, 'P');
  await page.waitForSelector('#jawde-dialog[open] a');
  const names = await page.$$eval('#jawde-dialog li a', (as) => as.map((a) => a.textContent));
  assert.deepEqual(names, ['Garden', 'Taxes']);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/project/p1');
  await heard(page, /^Project: Garden\. Alt Shift M to start a chat in this project/);
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  assert.equal(await page.$eval('#jawde-dialog h1', (x) => x.textContent), 'Chats in Garden');
  assert.deepEqual(await page.$$eval('#jawde-dialog li a', (as) => as.map((a) => a.textContent)), ['Tomato care']);
  await page.click('text=Show all chats');
  await page.waitForFunction(() => document.querySelector('#jawde-dialog h1')?.textContent === 'Recent chats');
  await page.close();
});

test('when the API is unreachable the lists fall back to links on the page', async () => {
  apiDown = true;
  const page = await open('/new');
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  assert.equal(await page.$eval('#jawde-dialog h1', (x) => x.textContent), 'Chats on this page');
  assert.deepEqual(await page.$$eval('#jawde-dialog li a', (as) => as.map((a) => a.getAttribute('href'))), ['/chat/c1', '/chat/c2']);
  assert.ok(apiCalls.length > 0);
  await page.close();
});

test('without claude.ai\'s hidden headings, JAWDE adds its own before each message', async () => {
  const page = await open('/chat/c1?bare');
  const hs = await page.$$eval('.jawde-msg-h', (hs) => hs.map((x) => `${x.tagName}:${x.textContent}:${x.nextElementSibling.matches('[data-testid="user-message"], [data-testid="assistant-message"]')}`));
  assert.deepEqual(hs, ['H2:You said:true', 'H2:Claude said:true', 'H2:You said:true', 'H2:Claude said:true']);
  await keys(page, 'L');
  assert.equal((await focused(page)).text, 'Claude said');
  await page.close();
});

test('headings rebind after the transcript is re-rendered, with no strays left', async () => {
  const page = await open('/chat/c1?bare');
  await page.evaluate(() => window.__rerender());
  await page.waitForTimeout(600);
  assert.equal((await page.$$('.jawde-msg-h')).length, 4);
  await keys(page, 'L');
  assert.equal((await focused(page)).text, 'Claude said');
  await page.close();
});

test('simple mode makes the per-message action bars inert, and can be turned off', async () => {
  const page = await open('/chat/c1');
  const inert = () => page.$$eval('[data-testid="message-actions"]', (bs) => bs.map((b) => b.inert));
  assert.deepEqual(await inert(), [true, true]);
  await page.click('#jawde-panel label:has-text("Simple mode") input');
  await page.waitForTimeout(100);
  assert.deepEqual(await inert(), [false, false]);
  await page.click('#jawde-panel label:has-text("Simple mode") input');
  await page.waitForTimeout(100);
  assert.deepEqual(await inert(), [true, true]);
  await page.close();
});

test('dictation: presses claude.ai\'s button and says its new state', async () => {
  const page = await open('/new?dictation');
  await keys(page, 'D');
  await heard(page, /^Stop dictation\.$/);
  await keys(page, 'D');
  await heard(page, /^Start dictation\.$/);
  assert.equal(await page.$eval('[data-testid="chat-input"]', (e) => e.textContent), 'dictated words');
  await page.close();
});

test('dictation: with no button, goes to the message box and points to Windows voice typing', async () => {
  const page = await open('/new');
  await keys(page, 'D');
  await heard(page, /Windows key plus H/);
  assert.equal((await focused(page)).testid, 'chat-input');
  await page.close();
});

test('Alt+Shift+N opens a new chat through the app\'s own link (no reload)', async () => {
  const page = await open('/chat/c1');
  await page.evaluate(() => { window.__sameDocument = true; });
  await keys(page, 'N');
  await page.waitForURL('**/new');
  assert.equal(await page.evaluate(() => window.__sameDocument), true);
  await page.close();
});

test('where am I names the chat, the count and the state', async () => {
  const page = await open('/chat/c1');
  await keys(page, 'W');
  await heard(page, /^Chat: Trip plan\. 4 messages\. Claude is ready\. auto-read is on\.$/);
  await page.close();
});

test('help lists every key and the panel buttons work like the keys', async () => {
  const page = await open('/new');
  await keys(page, 'H');
  const items = await page.$$eval('#jawde-dialog ul:first-of-type li', (lis) => lis.length);
  assert.equal(items, 15);
  await page.keyboard.press('Escape');
  await page.click('#jawde-panel button[data-action="message"]');
  assert.equal((await focused(page)).testid, 'chat-input');
  await keys(page, 'J');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.action), 'message');
  await page.close();
});

test('JAWDE\'s own controls pass axe accessibility checks', async () => {
  const page = await open('/new');
  const panel = await new AxeBuilder({ page }).include('#jawde-root').analyze();
  assert.deepEqual(panel.violations.map((v) => v.id), []);
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  const dialog = await new AxeBuilder({ page }).include('#jawde-dialog').analyze();
  assert.deepEqual(dialog.violations.map((v) => v.id), []);
  await page.close();
});
