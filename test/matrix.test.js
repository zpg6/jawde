// Combinations a JAWS user meets on claude.ai beyond the happy path: keys pressed while Claude replies,
// while a list or a claude.ai menu is open, after a reload or history move, in long chats and while reading.
// Real keys go through page.keyboard; what she hears and where she is come from the JAWS model in tools/jaws-sim.js.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const app = readFileSync(new URL('./fixture/app.html', import.meta.url), 'utf8');
const iso = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const api = { delay: 0, failOnce: 0 };
let ctx;

before(async () => {
  ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true,
    args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
  });
  await ctx.addInitScript({ path: new URL('../tools/jaws-sim.js', import.meta.url).pathname });
  await ctx.addInitScript(() => localStorage.setItem('jawde:greeted', '1'));
  await ctx.route('https://claude.ai/**', async (route) => {
    const p = new URL(route.request().url()).pathname;
    const json = (v) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(v) });
    if (!p.startsWith('/api/')) return route.fulfill({ contentType: 'text/html', body: app });
    if (api.delay) await new Promise((r) => setTimeout(r, api.delay));
    if (p === '/api/organizations') return json([{ uuid: 'org1' }]);
    if (p.endsWith('/chat_conversations_v2')) {
      if (api.failOnce && api.failOnce--) return route.fulfill({ status: 502, body: '{}' });
      return json({ data: [{ uuid: 'c1', name: 'Trip plan', updated_at: iso(2), project: null }, { uuid: 'c3', name: 'Tomato care', updated_at: iso(5), project: { uuid: 'p1', name: 'Garden' } }] });
    }
    if (p.endsWith('/projects')) return json([{ uuid: 'p1', name: 'Garden', updated_at: iso(1), archived_at: null }]);
    return route.fulfill({ status: 404, body: '{}' });
  });
});
after(() => ctx?.close());
beforeEach(() => { api.delay = 0; api.failOnce = 0; });

async function open(path) {
  const page = await ctx.newPage();
  await page.goto(`https://claude.ai${path}`);
  await page.waitForSelector('#jawde-root', { state: 'attached' });
  await page.waitForTimeout(1800);
  return page;
}

const jaws = (page, cmd) => page.evaluate((c) => __jaws.press(c)?.text ?? null, cmd);
const key = (page, k) => page.keyboard.press(`Alt+Shift+${k}`);
const mark = (page) => page.evaluate(() => __jaws.heard.length);
// What she heard since a mark, as JAWS would say it: focus moves, live regions (JAWDE's or the page's), cursor moves.
const heard = (page, from = 0) => page.evaluate((n) => __jaws.heard.slice(n).map((h) => ({ kind: h.kind, by: h.by, text: h.text, full: h.full })), from);
// What JAWDE said, in full even where her next key cut it short.
const jawdeSaid = async (page, from = 0) => (await heard(page, from)).filter((h) => h.by === 'jawde').map((h) => h.full ?? h.text);
async function hears(page, re, from = 0, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const all = await heard(page, from);
    if (all.some((h) => re.test(h.full ?? h.text))) return; // what was said, even if her next key cut it short
    if (Date.now() > end) assert.fail(`never heard ${re}; heard: ${JSON.stringify(all.map((h) => h.text))}`);
    await page.waitForTimeout(100);
  }
}
// Where she is: what JAWS says for the focused element, forms or virtual mode, and which message it sits in.
const where = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return {
    says: a === document.body ? '(page)' : __jaws.speak(a), mode: __jaws.mode,
    box: a.matches('#composer [data-testid="chat-input"]'), heading: __jaws.role(a) === 'heading',
    pos: a.closest('[role="article"]')?.getAttribute('aria-posinset') || '', inList: !!a.closest('#jawde-dialog'),
    id: a.id, value: a.value ?? '',
  };
});
async function ask(page, text) {
  await key(page, 'M');
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await page.waitForSelector('[aria-label="Stop response"]');
}
const idle = (page) => page.waitForSelector('[aria-label="Stop response"]', { state: 'detached', timeout: 15000 });
const onHeading = (page, pos) => page.waitForFunction((p) => {
  const a = document.activeElement;
  return __jaws.role(a) === 'heading' && a.closest('[role="article"]')?.getAttribute('aria-posinset') === p;
}, pos, { timeout: 8000 });

// ---------- P1: likely and bad ----------

test('dictating the next message while waiting for a reply keeps her in the message box', async () => {
  const page = await open('/chat/c1?speed=400');
  await ask(page, 'Plan a picnic');
  await key(page, 'L');
  await hears(page, /^Waiting\.$/);
  const m = await mark(page);
  await key(page, 'D');
  await hears(page, /^Dictating\.$/, m);
  await idle(page);
  await page.waitForTimeout(1500);
  const f = await where(page);
  assert.deepEqual([f.box, f.mode], [true, 'forms'], `the finished reply took her out of the box mid-dictation: ${JSON.stringify(f)}; heard ${JSON.stringify(await heard(page, m))}`);
  await page.close();
});

test('a reply that finishes while a JAWDE list is open is announced in the list; Escape brings her back to the box', async () => {
  const page = await open('/chat/c1?speed=300');
  await ask(page, 'Plan a picnic');
  await key(page, 'L');
  await hears(page, /^Waiting\.$/);
  await key(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  const m = await mark(page);
  await idle(page);
  await page.waitForTimeout(1500);
  const inList = await where(page);
  const during = await heard(page, m);
  await page.keyboard.press('Escape');
  const back = await where(page);
  assert.equal(inList.inList, true, 'focus stays in the list while it is open');
  assert.ok(during.some((h) => /reply ready|finished/i.test(h.text)), `nothing told her the reply was done: ${JSON.stringify(during)}`);
  assert.deepEqual([back.box, back.mode], [true, 'forms']);
  await page.close();
});

test('typing a filter before the chats list has loaded keeps her in the filter', async () => {
  api.delay = 1200;
  const page = await open('/new');
  await key(page, 'C');
  await page.waitForSelector('#jawde-dialog[open]');
  assert.equal((await where(page)).id, 'jawde-filter', 'the open list starts in its filter box');
  await page.keyboard.type('tom');
  await page.waitForSelector('#jawde-dialog[open] a', { timeout: 8000 });
  await page.waitForTimeout(300);
  const f = await where(page);
  await hears(page, /^1 chat\.$/);
  assert.deepEqual([f.id, f.value, f.mode], ['jawde-filter', 'tom', 'forms'], `the list loading moved her while she typed: now on ${f.says}`);
  await page.close();
});

test('Alt+Shift+M from an open claude.ai menu takes her to the message box, and never says there is none', async () => {
  const page = await open('/chat/c1?menu');
  await page.focus('button[aria-haspopup="menu"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[role="menu"]');
  const m = await mark(page);
  await key(page, 'M');
  await page.waitForTimeout(600);
  const f = await where(page);
  if (await page.$('[role="menu"]')) await page.keyboard.press('Escape');
  await page.waitForTimeout(1000);
  const all = await heard(page, m);
  assert.ok(!all.some((h) => /No message box/.test(h.text)), `she was told there is no message box: ${JSON.stringify(all)}`);
  assert.deepEqual([f.box, f.mode], [true, 'forms'], `Alt+Shift+M from the menu left her on ${f.says}`);
  await page.close();
});

test('in a long chat, sending and Alt+Shift+L lands on the new reply at the very end', async () => {
  const page = await open('/chat/c1?virtual');
  await ask(page, 'One more');
  await key(page, 'L');
  await hears(page, /^Waiting\.$/);
  await idle(page);
  await onHeading(page, '22');
  const f = await where(page);
  assert.equal(f.says, 'Claude responded, heading level 2');
  assert.match(await page.$eval('[aria-posinset="22"]', (a) => a.textContent), /Sure\. Here is a short answer\./);
  assert.equal(f.mode, 'virtual');
  await page.close();
});

test('a reply that pauses mid-way (thinking, tool use) does not end the wait early', async () => {
  const page = await open('/chat/c1?pause=2500');
  await ask(page, 'Look it up');
  await key(page, 'L');
  await hears(page, /^Waiting\.$/);
  await page.waitForFunction(() => !document.querySelector('[data-is-streaming="true"]'));
  await page.waitForTimeout(1500); // past JAWDE's 0.7 s settle, still inside the pause
  const mid = await where(page);
  assert.deepEqual([mid.box, mid.mode], [true, 'forms'], `landed while Claude was still working: ${mid.says}`);
  await idle(page);
  await onHeading(page, '6');
  const read = await page.evaluate(() => __jaws.sayAll({ within: document.activeElement.closest('[role="article"]') }).text);
  assert.match(read, /Point one/, 'she lands on the whole reply');
  assert.ok(!(await jawdeSaid(page)).some((t) => /Reply ready|Replying/.test(t)));
  await page.close();
});

test('Alt+Shift+X, then Alt+Shift+L, lands on what Claude had written so far', async () => {
  const page = await open('/chat/c1?speed=400');
  await ask(page, 'Long answer please');
  await page.waitForTimeout(1000);
  const m = await mark(page);
  await key(page, 'X');
  await hears(page, /^(Stopped\.|You stopped Claude’s response)$/, m);
  await key(page, 'L');
  await onHeading(page, '6');
  assert.match((await where(page)).says, /^Claude responded: Sure\./);
  assert.ok(!(await jawdeSaid(page, m)).includes('No reply yet.'));
  await page.close();
});

test('an older chat from the list: she lands on its latest reply, asks again and lands on the new one, with little talk', async () => {
  const page = await open('/new');
  const m = await mark(page);
  await key(page, 'C');
  await hears(page, /^2 chats\.$/, m);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/chat/c1');
  await onHeading(page, '4');
  await ask(page, 'And dinner?');
  await key(page, 'L');
  await idle(page);
  await onHeading(page, '6');
  assert.equal((await where(page)).mode, 'virtual');
  assert.deepEqual(await jawdeSaid(page, m), ['2 chats.', 'Waiting.']);
  await page.close();
});

test('reading the reply with arrows and Say All, then Alt+Shift+M puts her back in the box', async () => {
  const page = await open('/chat/c1');
  const m = await mark(page);
  await key(page, 'L');
  assert.equal(await jaws(page, 'down'), 'Thought process, button');
  const all = await page.evaluate(() => __jaws.press('insert+down').text);
  assert.match(all, /Cheaper plan: take the bus\. \/ Sunday, heading level 3 \/ Free museums\./);
  assert.doesNotMatch(all, /secret thinking/);
  assert.equal(await jaws(page, '2'), null, 'no later message');
  assert.equal(await jaws(page, 'shift+2'), 'Claude responded, heading level 2');
  assert.equal(await jaws(page, 'shift+2'), 'You said: Make it cheaper., heading level 2');
  await key(page, 'M');
  const f = await where(page);
  assert.deepEqual([f.box, f.mode], [true, 'forms']);
  const said = await heard(page, m);
  assert.equal(said.at(-1).text, 'Write your prompt to Claude, edit [forms mode on]');
  assert.deepEqual(said.filter((h) => h.by === 'jawde'), [], 'JAWDE says nothing while she reads');
  await page.close();
});

// ---------- P2: likely, milder ----------

test('Alt+Shift+X with a list open stops Claude, closes the list and puts her back in the box', async () => {
  const page = await open('/chat/c1?speed=400');
  await ask(page, 'Long answer please');
  await key(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  await key(page, 'X');
  await hears(page, /^(Stopped\.|You stopped Claude’s response)$/);
  assert.equal(await page.$('#jawde-dialog[open]'), null);
  const f = await where(page);
  assert.deepEqual([f.box, f.mode], [true, 'forms'], `after stopping she is on ${f.says}`);
  await page.close();
});

test('history back and forward (Alt+Left, Alt+Right) say where she is, and the keys work there', async () => {
  const page = await open('/chat/c1');
  await key(page, 'L');
  await key(page, 'N');
  await hears(page, /^New chat\.$/);
  let m = await mark(page);
  await page.goBack();
  await hears(page, /^Trip plan, 4 messages\.$/, m);
  await key(page, 'L');
  await onHeading(page, '4');
  m = await mark(page);
  await page.goForward();
  await hears(page, /^New chat\.$/, m);
  await key(page, 'M');
  assert.equal((await where(page)).mode, 'forms');
  await page.close();
});

test('after a reload she hears the chat, and L and M work from the bare page', async () => {
  const page = await open('/chat/c1');
  await key(page, 'M');
  await page.keyboard.type('draft');
  await page.reload();
  await page.waitForSelector('#jawde-root', { state: 'attached' });
  await page.waitForTimeout(1800);
  assert.equal((await where(page)).says, '(page)');
  assert.deepEqual(await page.evaluate(() => __jaws.heard.filter((h) => h.by === 'jawde').map((h) => h.full ?? h.text)), ['Trip plan, 4 messages.']);
  await key(page, 'L');
  await onHeading(page, '4');
  await key(page, 'M');
  const f = await where(page);
  assert.deepEqual([f.box, f.mode], [true, 'forms']);
  await page.close();
});

test('a project chat: open the project, write, send and land on the reply', async () => {
  const page = await open('/new');
  await key(page, 'P');
  await hears(page, /^1 project\.$/);
  // The project has no sidebar link, so it opens by a full page load and the JAWS model starts over.
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')]);
  await page.waitForSelector('#jawde-root', { state: 'attached' });
  const m = 0;
  await hears(page, /^Project Garden\.$/, m);
  await ask(page, 'When do I plant beans?');
  await key(page, 'L');
  await idle(page);
  await onHeading(page, '2');
  assert.equal((await where(page)).says, 'Claude responded, heading level 2');
  assert.equal(new URL(page.url()).pathname, '/chat/new1');
  assert.deepEqual(await jawdeSaid(page, m), ['Project Garden.', 'Waiting.']);
  await page.close();
});

test('sending while dictation is still on, then L, lands on the reply to what she said', async () => {
  const page = await open('/chat/c1?livedictation');
  await key(page, 'M');
  await key(page, 'D');
  await hears(page, /^Dictating\.$/);
  await page.keyboard.press('Enter');
  await page.waitForSelector('[aria-label="Stop response"]');
  await key(page, 'L');
  await hears(page, /^Waiting\.$/);
  await idle(page);
  await onHeading(page, '6');
  assert.match(await page.$eval('[aria-posinset="5"]', (a) => a.textContent), /dictated words/);
  await page.close();
});

test('Alt+Shift+L pressed twice while Claude replies lands once', async () => {
  const page = await open('/chat/c1?speed=300');
  await ask(page, 'Twice');
  await key(page, 'L');
  await page.waitForTimeout(400);
  await key(page, 'L');
  const m = await mark(page);
  await idle(page);
  await onHeading(page, '6');
  await page.waitForTimeout(800);
  const moves = (await heard(page, m)).filter((h) => h.kind === 'focus');
  assert.equal(moves.length, 1, `focus moved ${moves.length} times: ${JSON.stringify(moves)}`);
  await page.close();
});

test('a chats list that fails once with a server error loads on the retry', async () => {
  api.failOnce = 1;
  const page = await open('/new');
  await key(page, 'C');
  await hears(page, /^2 chats\.$/);
  const f = await where(page);
  assert.deepEqual([f.inList, f.says.startsWith('Trip plan')], [true, true], f.says);
  await page.close();
});
