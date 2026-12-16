// Loads the real unpacked extension into Chromium and drives it on a stand-in claude.ai.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const app = readFileSync(new URL('./fixture/app.html', import.meta.url), 'utf8');
// A frozen copy of a real claude.ai chat (December 2026): its markup, without scripts or styles.
const live = readFileSync(new URL('./fixture/claude-live.html', import.meta.url), 'utf8');
const hour = 3600e3;
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();
const CHATS = [
  { uuid: 'c1', name: 'Trip plan', updated_at: iso(2 * hour), project: null },
  { uuid: 'c2', name: 'Soup recipe', updated_at: iso(50 * hour), project: null },
  { uuid: 'c3', name: 'Tomato care', updated_at: iso(5 * 60e3), project: { uuid: 'p1', name: 'Garden' } },
];
const PROJECTS = [
  { uuid: 'p1', name: 'Garden', updated_at: iso(hour), archived_at: null },
  { uuid: 'p2', name: 'Taxes', updated_at: iso(24 * hour), archived_at: null },
  { uuid: 'p3', name: 'Old stuff', updated_at: iso(0), archived_at: '2026-01-01T00:00:00Z' },
];

let ctx;
let apiDown = false;
let apiDelay = 0;

before(async () => {
  ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
  });
  // Record what JAWS could hear: text put into JAWDE's live regions while nothing hides them.
  await ctx.addInitScript(() => {
    window.__heard = [];
    new MutationObserver((recs) => {
      for (const r of recs) {
        const region = r.target.closest?.('#jawde-live, #jawde-dialog [role="status"]');
        const text = region?.textContent;
        if (!text) continue;
        const dialogOpen = document.querySelector('#jawde-dialog')?.open;
        const hidden = !!region.closest('[aria-hidden="true"], [inert]') || (dialogOpen && !region.closest('dialog'));
        if (!hidden) window.__heard.push(text);
      }
    }).observe(document, { subtree: true, childList: true });
    window.__focusCount = 0;
    // Registered before JAWDE's own listener, so it sees every key; read after dispatch.
    window.__keys = [];
    window.addEventListener('keydown', (e) => setTimeout(() => window.__keys.push(`${e.code}:${e.repeat}:${e.defaultPrevented}`)), true);
    document.addEventListener('focusin', () => window.__focusCount++);
  });
  await ctx.route('https://claude.ai/**', async (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return route.fulfill({ contentType: 'text/html', body: url.pathname === '/chat/live' ? live : app });
    if (apiDelay) await new Promise((r) => setTimeout(r, apiDelay));
    if (apiDown) return route.fulfill({ status: 403, body: '{}' });
    const json = (v) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(v) });
    const p = url.pathname;
    if (p === '/api/organizations') return json([{ uuid: 'org1' }]);
    if (p === '/api/organizations/org1/chat_conversations_v2') return json({ data: CHATS });
    if (p === '/api/organizations/org1/projects') return json(PROJECTS);
    return route.fulfill({ status: 404, body: '{}' });
  });
});
after(() => ctx?.close());
beforeEach(() => { apiDown = false; apiDelay = 0; });

async function open(path, { fresh = false } = {}) {
  const page = await ctx.newPage();
  await page.goto(`https://claude.ai${path}`);
  if (!fresh) await page.evaluate(() => localStorage.setItem('jawde:greeted', '1'));
  await page.waitForSelector('#jawde-root', { state: 'attached' });
  await page.waitForTimeout(300);
  return page;
}
const heardAll = (page) => page.evaluate(() => window.__heard);
async function heard(page, pattern, timeout = 5000) {
  const end = Date.now() + timeout;
  for (;;) {
    const all = await heardAll(page);
    const hit = all.find((s) => pattern.test(s));
    if (hit) return hit;
    if (Date.now() > end) assert.fail(`never heard ${pattern}; heard: ${JSON.stringify(all)}`);
    await page.waitForTimeout(100);
  }
}
async function neverHeard(page, pattern) {
  const all = await heardAll(page);
  assert.ok(!all.some((s) => pattern.test(s)), `should not hear ${pattern}; heard: ${JSON.stringify(all)}`);
}
// Where JAWS would be after a focus move.
const focused = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return {
    tag: a.tagName, role: a.getAttribute('role') || '', text: a.textContent.trim(), label: a.getAttribute('aria-label') || '',
    testid: a.dataset.testid || '', hidden: !!a.closest('.opacity-0'), inDialog: !!a.closest('dialog'),
    pos: a.closest('[role="article"]')?.getAttribute('aria-posinset') || '',
  };
});
const keys = (page, k) => page.keyboard.press(`Alt+Shift+${k}`);
async function ask(page, text) {
  await keys(page, 'M');
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await page.waitForSelector('[aria-label="Stop response"]');
}
const idle = (page) => page.waitForSelector('[aria-label="Stop response"]', { state: 'detached', timeout: 10000 });

test('first visit greets once; JAWDE sits at the end of the page and the strip is hidden from JAWS', async () => {
  const page = await ctx.newPage();
  await page.goto('https://claude.ai/new');
  await page.evaluate(() => localStorage.removeItem('jawde:greeted'));
  await page.reload();
  await heard(page, /^JAWDE ready\. Alt Shift H for help\.$/);
  const layout = await page.evaluate(() => ({
    last: [...document.body.children].slice(-2).map((e) => e.id),
    live: document.querySelector('#jawde-live').getAttribute('aria-live'),
    strip: document.querySelector('#jawde-strip').getAttribute('aria-hidden'),
    tabbable: [...document.querySelectorAll('#jawde-root a, #jawde-root button, #jawde-root input')].filter((e) => e.tabIndex >= 0).length,
  }));
  assert.deepEqual(layout, { last: ['jawde-root', 'jawde-dialog'], live: 'polite', strip: 'true', tabbable: 0 });
  await page.reload();
  await heard(page, /^New chat\.$/);
  await page.close();
});

test('opening a chat says its name and size; the spoken words are cleared after a while', async () => {
  const page = await open('/chat/c1');
  await page.reload();
  await heard(page, /^Trip plan, 4 messages\.$/);
  await page.waitForFunction(() => document.querySelector('#jawde-live').textContent === '', null, { timeout: 9000 });
  assert.match(await page.$eval('#jawde-strip .jawde-said', (e) => e.textContent), /Trip plan/);
  await page.close();
});

test('Alt+Shift+L lands on the latest reply\'s own heading, and again on a second press', async () => {
  const page = await open('/chat/c1');
  await keys(page, 'L');
  const f = await focused(page);
  assert.deepEqual([f.tag, f.pos, f.label], ['H2', '4', 'Claude responded']);
  assert.ok(await page.$eval('.jawde-current', (el) => el.textContent.includes('Cheaper plan')));
  const before = await page.evaluate(() => window.__focusCount);
  await keys(page, 'L');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.__focusCount), before + 1, 'JAWS needs a fresh focus event to move back');
  assert.equal(await page.$eval('#jawde-strip .jawde-key', (e) => e.textContent), 'Alt+Shift+L · Latest reply');
  await page.close();
});

test('headings inside replies drop below level 2; claude.ai\'s own headings stay level 2', async () => {
  const page = await open('/chat/c1');
  const levels = await page.$$eval('.font-claude-response :is(h1,h2)', (hs) => hs.map((x) => `${x.tagName}:${x.getAttribute('aria-level')}`));
  assert.deepEqual(levels, ['H1:3', 'H2:3'], 'each reply\'s top headings are level 3');
  assert.deepEqual(await page.$$eval('[role="article"] > h2', (hs) => hs.map((x) => x.getAttribute('aria-level'))), [null, null, null, null]);
  await page.close();
});

test('where claude.ai makes reply headings h3, they still read as level 2 and Alt+Shift+L lands on one', async () => {
  const page = await open('/chat/c1?h3');
  await page.waitForTimeout(400);
  assert.deepEqual(await page.$$eval('[role="article"] > :is(h2,h3)', (hs) => hs.map((x) => `${x.tagName}:${x.getAttribute('aria-level')}`)),
    ['H2:null', 'H3:2', 'H2:null', 'H3:2']);
  assert.deepEqual(await page.$$eval('.standard-markdown :is(h1,h2)', (hs) => hs.map((x) => x.getAttribute('aria-level'))), ['3', '3']);
  await keys(page, 'L');
  const f = await focused(page);
  assert.deepEqual([f.tag, f.pos, f.label], ['H3', '4', 'Claude responded']);
  await page.close();
});

test('a reply heading claude.ai hides from JAWS is never the landing spot', async () => {
  const page = await open('/chat/c1?h3');
  await page.$eval('[aria-posinset="4"] h3', (h) => h.setAttribute('aria-hidden', 'true'));
  await keys(page, 'L');
  const f = await focused(page);
  assert.deepEqual([f.role, f.pos], ['article', '4']);
  await page.close();
});

test('with no hidden headings, Alt+Shift+L lands on the message itself', async () => {
  const page = await open('/chat/c1?bare');
  await keys(page, 'L');
  const f = await focused(page);
  assert.deepEqual([f.role, f.pos], ['article', '4']);
  assert.equal(await page.$$eval('main h2', (hs) => hs.filter((x) => !x.closest('.font-claude-response')).length), 0, 'JAWDE adds no headings of its own');
  await page.close();
});

test('in a long chat that only renders nearby messages, Alt+Shift+L scrolls to the end first', async () => {
  const page = await open('/chat/c1?virtual');
  await page.evaluate(() => { document.getElementById('scroller').scrollTop = 0; });
  await page.waitForTimeout(100);
  assert.equal(await page.$('[aria-posinset="20"]'), null, 'the last message is not rendered yet');
  await keys(page, 'L');
  await page.waitForFunction(() => document.activeElement.closest('[role="article"]'));
  assert.equal((await focused(page)).pos, '20');
  await page.close();
});

test('after Alt+Shift+L, a redraw never makes JAWDE move her again: she may already have moved on', async () => {
  const page = await open('/chat/c1');
  await keys(page, 'L');
  const before = await page.evaluate(() => window.__focusCount);
  await page.evaluate(() => window.__rerender());
  await page.waitForTimeout(1000);
  assert.equal(await page.evaluate(() => window.__focusCount), before);
  await page.close();
});

test('a message that got no reply: Alt+Shift+L says so and puts her on her own message, not an older answer', async () => {
  const page = await open('/chat/c1?fail');
  await keys(page, 'M');
  await page.keyboard.type('Is this working?');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  await keys(page, 'L');
  await heard(page, /^Waiting\.$/);
  // Nothing comes: once the send is over, the wait ends where it happened.
  await heard(page, /^Your last message has no reply\.$/, 14000);
  let f = await focused(page);
  assert.deepEqual([f.pos, /^You said: Is this working/.test(f.text)], ['5', true]);
  await keys(page, 'M');
  await keys(page, 'L');
  f = await focused(page);
  assert.equal(f.pos, '5', 'pressed again later, the same');
  await page.close();
});

test('Enter sends; JAWDE stays quiet when claude.ai announces itself, and never moves her', async () => {
  const page = await open('/new');
  await ask(page, 'Hello Claude');
  await idle(page);
  await page.waitForTimeout(1200);
  // The new chat's address is the same conversation, not a page she moved to.
  await neverHeard(page, /Replying|Reply ready|New one/);
  assert.equal((await focused(page)).testid, 'chat-input');
  assert.equal(new URL(page.url()).pathname, '/chat/new1');
  await page.close();
});

test('without claude.ai\'s own status, JAWDE says Replying and Reply ready', async () => {
  const page = await open('/new?nostatus');
  await ask(page, 'Hi');
  await heard(page, /^Replying\.$/);
  await heard(page, /^Reply ready\. Alt Shift L\.$/);
  assert.equal((await focused(page)).testid, 'chat-input');
  await page.close();
});

test('Alt+Shift+L while Claude replies waits, then lands on the finished reply', async () => {
  const page = await open('/new?latenav');
  await ask(page, 'Tell me something');
  await keys(page, 'L');
  await heard(page, /^Waiting\.$/);
  await idle(page);
  await page.waitForFunction(() => document.activeElement.tagName === 'H2');
  const f = await focused(page);
  assert.match(f.text, /^Claude responded: Sure\./);
  assert.equal(new URL(page.url()).pathname, '/chat/new1');
  await page.close();
});

test('Alt+Shift+L right after sending from a new chat waits too', async () => {
  const page = await open('/new');
  await ask(page, 'Quick one');
  await keys(page, 'L');
  await idle(page);
  await page.waitForFunction(() => document.activeElement.tagName === 'H2');
  assert.match((await focused(page)).text, /^Claude responded: Sure\./);
  await page.close();
});

test('the same works for a chat started inside a project', async () => {
  const page = await open('/project/p1?latenav');
  await ask(page, 'Garden question');
  await keys(page, 'L');
  await idle(page);
  await page.waitForFunction(() => document.activeElement.tagName === 'H2');
  assert.match((await focused(page)).text, /^Claude responded: Sure\./);
  await page.close();
});

test('typing a new message after Alt+Shift+L cancels the wait, so focus is never taken from her', async () => {
  const page = await open('/new?speed=300');
  await ask(page, 'One');
  await keys(page, 'L');
  await heard(page, /^Waiting\.$/);
  // Focus never left the box, so she just keeps typing.
  await page.keyboard.type('next question');
  await idle(page);
  await page.waitForTimeout(1200);
  assert.equal((await focused(page)).testid, 'chat-input');
  assert.equal(await page.$eval('#composer [data-testid="chat-input"]', (e) => e.textContent), 'next question');
  await page.close();
});

test('Alt+Shift+X stops a reply, and says so when there is nothing to stop', async () => {
  const page = await open('/new?speed=400&nostatus');
  await ask(page, 'Long one');
  await keys(page, 'X');
  await heard(page, /^Stopped\.$/);
  await idle(page);
  await keys(page, 'X');
  await heard(page, /^Not replying\.$/);
  await page.close();
});

test('Alt+Shift+M finds the real message box, not claude.ai\'s hidden copy, and refocuses on a second press', async () => {
  const page = await open('/new');
  await keys(page, 'M');
  const f = await focused(page);
  assert.deepEqual([f.testid, f.hidden], ['chat-input', false]);
  await page.keyboard.type('draft');
  const before = await page.evaluate(() => window.__focusCount);
  await keys(page, 'M');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.__focusCount), before + 1);
  await page.keyboard.type(' more');
  assert.equal(await page.$eval('#composer [data-testid="chat-input"]', (e) => e.textContent), 'draft more');
  await page.close();
});

test('Alt+Shift keys never type into the box, and a held key never reaches Chrome', async () => {
  const page = await open('/new');
  await keys(page, 'M');
  await page.keyboard.type('abc');
  await page.keyboard.down('Alt');
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyD');
  await page.keyboard.down('KeyD');
  await page.keyboard.up('KeyD');
  await page.keyboard.up('Shift');
  await page.keyboard.up('Alt');
  await page.waitForTimeout(50);
  const d = (await page.evaluate(() => window.__keys)).filter((s) => s.startsWith('KeyD'));
  assert.deepEqual(d, ['KeyD:false:true', 'KeyD:true:true']);
  await page.waitForTimeout(400);
  assert.equal(await page.$eval('#composer [data-testid="chat-input"]', (e) => e.textContent), 'abc');
  await page.close();
});

test('dictation from a reply presses claude.ai\'s Dictate button, says its state and leaves her in the message box', async () => {
  const page = await open('/chat/c1');
  await keys(page, 'L');
  await keys(page, 'D');
  await heard(page, /^Dictating\.$/);
  const before = await page.evaluate(() => window.__focusCount);
  await keys(page, 'D');
  await heard(page, /^Dictation off\.$/);
  assert.equal(await page.evaluate(() => window.__focusCount), before, 'stopping dictation does not move her again');
  assert.equal((await focused(page)).testid, 'chat-input');
  assert.equal(await page.$eval('#composer [data-testid="chat-input"]', (e) => e.textContent), 'dictated words');
  await page.close();
});

test('with no Dictate button, she lands in the message box and hears about Windows+H', async () => {
  const page = await open('/new?nodictation');
  await keys(page, 'D');
  await heard(page, /^No dictation here\. Windows\+H dictates\.$/);
  assert.equal((await focused(page)).testid, 'chat-input');
  await page.close();
});

test('Alt+Shift+N opens a new chat through the app\'s own link, without a reload', async () => {
  const page = await open('/chat/c1');
  await page.evaluate(() => { window.__sameDocument = true; });
  await keys(page, 'N');
  await page.waitForURL('**/new');
  assert.equal(await page.evaluate(() => window.__sameDocument), true);
  await heard(page, /^New chat\.$/);
  await page.close();
});

test('chats list: count spoken, first chat focused, filter one Shift+Tab away, Enter lands on the latest reply', async () => {
  const page = await open('/new');
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  const f = await focused(page);
  assert.deepEqual([f.tag, f.inDialog], ['A', true]);
  assert.match(f.text, /^Trip plan/);
  assert.deepEqual(await page.$$eval('#jawde-dialog li', (lis) => lis.map((li) => li.textContent)),
    ['Trip plan, 2 hours ago', 'Soup recipe, 2 days ago', 'Tomato care, in Garden, 5 minutes ago']);
  await heard(page, /^3 chats\.$/);
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'jawde-filter');
  await page.keyboard.type('trip');
  await heard(page, /^1 chat\.$/);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/chat/c1');
  await page.waitForFunction(() => document.activeElement.tagName === 'H2');
  assert.equal((await focused(page)).pos, '4');
  assert.equal(await page.$('#jawde-dialog[open]'), null);
  await page.close();
});

test('Escape closes a list and puts her back where she was', async () => {
  const page = await open('/new');
  await keys(page, 'M');
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  await page.keyboard.press('Escape');
  assert.equal(await page.$('#jawde-dialog[open]'), null);
  assert.equal((await focused(page)).testid, 'chat-input');
  await page.close();
});

test('any other JAWDE key closes an open list and does its own job', async () => {
  const page = await open('/chat/c1');
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  await keys(page, 'M');
  assert.equal(await page.$('#jawde-dialog[open]'), null);
  assert.equal((await focused(page)).testid, 'chat-input');
  await keys(page, 'P');
  await page.waitForSelector('#jawde-dialog[open] a');
  await keys(page, 'L');
  assert.equal((await focused(page)).pos, '4');
  await page.close();
});

test('projects list leaves out archived ones and opens the project', async () => {
  const page = await open('/new');
  await keys(page, 'P');
  await page.waitForSelector('#jawde-dialog[open] a');
  assert.deepEqual(await page.$$eval('#jawde-dialog li a', (as) => as.map((a) => a.firstChild.textContent)), ['Garden', 'Taxes']);
  await heard(page, /^2 projects\.$/);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/project/p1');
  await heard(page, /^Project Garden\.$/);
  await page.close();
});

test('when the lists cannot load, she hears so and gets a link to claude.ai\'s own page', async () => {
  apiDown = true;
  const page = await open('/new');
  await keys(page, 'C');
  await heard(page, /^Recent chats didn't load\.$/);
  const f = await focused(page);
  assert.deepEqual([f.text, f.inDialog], ['Chats page', true]);
  apiDown = false;
  await keys(page, 'C');
  await heard(page, /^3 chats\.$/);
  await page.close();
});

test('speech held while a claude.ai menu hides JAWDE is spoken when the menu closes', async () => {
  const page = await open('/new');
  await page.evaluate(() => document.getElementById('jawde-root').setAttribute('aria-hidden', 'true'));
  await keys(page, 'X');
  await page.waitForTimeout(300);
  await neverHeard(page, /Not replying/);
  await page.evaluate(() => document.getElementById('jawde-root').removeAttribute('aria-hidden'));
  await heard(page, /^Not replying\.$/);
  await page.close();
});

test('with a claude.ai notice open on load, JAWDE says only how to close it, and greets once it is closed', async () => {
  const page = await open('/new?promo');
  await page.waitForTimeout(3000);
  assert.deepEqual(await heardAll(page), ['Escape closes it.']);
  await page.keyboard.press('Escape');
  await heard(page, /^New chat\.$/);
  assert.deepEqual(await heardAll(page), ['Escape closes it.', 'New chat.']);
  await page.close();
});

test('a claude.ai dialog that leaves the message box usable is not in her way', async () => {
  const page = await open('/new');
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('div'), { role: 'dialog', textContent: 'Artifact' })));
  await keys(page, 'M');
  await page.waitForFunction(() => document.activeElement.ariaLabel === 'Write your prompt to Claude', null, { timeout: 1000 });
  await neverHeard(page, /Escape closes it/);
  await page.close();
});

test('a JAWDE key pressed in a claude.ai popup closes it and then does its job', async () => {
  const page = await open('/new?promo');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('role')), 'dialog');
  await keys(page, 'M');
  await page.waitForFunction(() => document.activeElement.dataset.testid === 'chat-input');
  assert.equal(await page.$('[role="dialog"]:not(#jawde-dialog)'), null);
  await page.waitForTimeout(300);
  await neverHeard(page, /No message box/);
  await page.close();
});

test('after a stop claude.ai announces itself, JAWDE adds nothing, and no "Reply ready" follows', async () => {
  const page = await open('/new?speed=400');
  await ask(page, 'Long one');
  await keys(page, 'X');
  await page.waitForTimeout(3500);
  await neverHeard(page, /Stopped|Reply ready/);
  await page.close();
});

test('claude.ai announcing the end 2 s late is not doubled by "Reply ready"', async () => {
  const page = await open('/new?statusdelay=2000');
  await ask(page, 'Hi');
  await idle(page);
  await page.waitForTimeout(4000);
  await neverHeard(page, /Reply ready/);
  await page.close();
});

test('the helper strip sits in the header\'s empty stretch, clear of the title and buttons, or under the header', async () => {
  const page = await open('/chat/c1');
  await page.setViewportSize({ width: 1300, height: 800 });
  const overlaps = () => page.evaluate(() => {
    const s = document.getElementById('jawde-strip').getBoundingClientRect();
    return [...document.querySelectorAll('#hdr-title, #hdr-share')].filter((e) => {
      const b = e.getBoundingClientRect();
      return b.left < s.right && s.left < b.right && b.top < s.bottom && s.top < b.bottom;
    }).map((e) => e.id);
  });
  // A header like claude.ai's: a long title on the left, Share on the right.
  await page.evaluate(() => {
    const bar = Object.assign(document.createElement('div'), { style: 'position:fixed;top:0;left:240px;right:0;height:44px;background:#eee' });
    bar.innerHTML = '<h2 id="hdr-title" style="position:absolute;left:10px;top:8px;margin:0;width:420px">A long chat title here</h2><button id="hdr-share" style="position:absolute;right:20px;top:8px">Share</button>';
    document.body.prepend(bar);
    dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(500);
  assert.deepEqual(await overlaps(), []);
  assert.equal(await page.$eval('#jawde-strip', (e) => e.classList.contains('jawde-below')), false, 'there is room in the header');
  // No room left between them: the strip moves under the header.
  await page.evaluate(() => { document.getElementById('hdr-title').style.width = '860px'; dispatchEvent(new Event('resize')); });
  await page.waitForTimeout(500);
  assert.deepEqual(await overlaps(), []);
  assert.equal(await page.$eval('#jawde-strip', (e) => e.classList.contains('jawde-below')), true);
  await page.close();
});

test('the strip keeps clear of a chat title marked as a heading', async () => {
  const page = await open('/chat/k1?demo');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.evaluate(() => dispatchEvent(new Event('resize')));
  await page.waitForTimeout(500);
  const hit = await page.evaluate(() => {
    const s = document.getElementById('jawde-strip').getBoundingClientRect();
    const r = document.createRange(); r.selectNodeContents(document.querySelector('[data-testid="page-header"]'));
    const t = r.getBoundingClientRect();
    return t.left < s.right && s.left < t.right && t.top < s.bottom && s.top < t.bottom;
  });
  assert.equal(hit, false);
  await page.close();
});

test('the lists open centered, even under claude.ai\'s style reset', async () => {
  const page = await open('/chat/c1');
  await page.setViewportSize({ width: 1300, height: 800 });
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog a');
  const { x, y } = await page.$eval('#jawde-dialog', (d) => { const b = d.getBoundingClientRect(); return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 }; });
  assert.ok(Math.abs(x - 650) < 4 && Math.abs(y - 400) < 4, `centered at ${x},${y}`);
  await page.close();
});

test('on real claude.ai markup: four messages, Alt+Shift+L lands on the newest reply at level 2, Alt+Shift+M finds the real box', async () => {
  const page = await open('/chat/live');
  assert.equal(await page.$$eval('[role="feed"] [role="article"]', (a) => a.length), 4);
  await keys(page, 'L');
  const f = await focused(page);
  assert.deepEqual([f.tag, f.pos], ['H3', '4']);
  assert.match(f.text, /^Claude responded: To make it gluten free/);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-level')), '2');
  assert.deepEqual(await page.$$eval('[role="article"] h3.sr-only', (hs) => hs.map((h) => h.getAttribute('aria-level'))), ['2', '2', '2', '2']);
  await keys(page, 'M');
  const m = await focused(page);
  assert.deepEqual([m.testid, m.hidden], ['chat-input', false]);
  await page.close();
});

test('help lists the eight keys and the JAWS reading tips', async () => {
  const page = await open('/new');
  await keys(page, 'H');
  assert.equal(await page.$eval('#jawde-dialog h1', (x) => x.textContent), 'JAWDE keys');
  assert.equal(await page.$$eval('#jawde-dialog ul:first-of-type li', (lis) => lis.length), 8);
  assert.equal((await focused(page)).inDialog, true);
  await page.close();
});

test('JAWDE\'s own lists pass an axe accessibility scan', async () => {
  const page = await open('/new');
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  const r = await new AxeBuilder({ page }).include('#jawde-dialog').analyze();
  assert.deepEqual(r.violations.map((v) => v.id), []);
  await keys(page, 'H');
  const help = await new AxeBuilder({ page }).include('#jawde-dialog').analyze();
  assert.deepEqual(help.violations.map((v) => v.id), []);
  await page.close();
});

test('picking the chat she is already in takes her to its latest reply and leaves nothing pending', async () => {
  const page = await open('/chat/c1');
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement.tagName === 'H2');
  assert.equal((await focused(page)).pos, '4');
  await keys(page, 'N');
  await heard(page, /^New chat\.$/);
  await page.waitForTimeout(4500);
  await neverHeard(page, /No reply yet/);
  await page.close();
});

test('a chat with no sidebar link opens by full page load and still lands on its latest reply', async () => {
  const page = await open('/new');
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  await page.click('#jawde-dialog a[href="/chat/c3"]');
  await page.waitForURL('**/chat/c3');
  await page.waitForFunction(() => document.activeElement.tagName === 'H2', null, { timeout: 8000 });
  assert.match((await focused(page)).text, /^Claude responded: Uneven watering/);
  await page.close();
});

test('a key pressed while a chat is still opening cancels the landing', async () => {
  const page = await open('/new');
  await keys(page, 'C');
  await page.waitForSelector('#jawde-dialog[open] a');
  await page.click('#jawde-dialog a[href="/chat/c2"]'); // a chat with no messages yet: landing keeps waiting
  await page.waitForURL('**/chat/c2');
  await keys(page, 'M');
  await page.waitForTimeout(4800);
  assert.equal((await focused(page)).testid, 'chat-input');
  await neverHeard(page, /No reply yet/);
  await page.close();
});

test('when the address changes well before Claude starts, it is still the same chat, and L still waits', async () => {
  const page = await open('/new?earlynav');
  await keys(page, 'M');
  await page.keyboard.type('Early');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/chat/new1');
  await keys(page, 'L');
  await heard(page, /^Waiting\.$/);
  await page.waitForSelector('[aria-label="Stop response"]');
  await idle(page);
  await page.waitForFunction(() => document.activeElement.tagName === 'H2');
  await neverHeard(page, /New one|No reply yet/);
  await page.close();
});

test('a list that finishes loading after she left it stays silent', async () => {
  apiDelay = 1200;
  const page = await open('/new');
  await keys(page, 'C');
  await keys(page, 'M');
  await page.keyboard.type('hello');
  await page.waitForTimeout(3500); // two API calls at 1.2 s each, then some
  await neverHeard(page, /chats\./);
  assert.equal((await focused(page)).testid, 'chat-input');
  await page.close();
});

test('claude.ai status text stuck from an earlier reply does not silence JAWDE', async () => {
  const page = await open('/new?stalestatus');
  await ask(page, 'Hi');
  await heard(page, /^Replying\.$/);
  await heard(page, /^Reply ready\. Alt Shift L\.$/);
  await page.close();
});

test('a finished status left from an earlier reply does not silence the next one', async () => {
  const page = await open('/new');
  await ask(page, 'First');
  await idle(page);
  await page.evaluate(() => window.__quiet());
  await ask(page, 'Second');
  await heard(page, /^Reply ready\. Alt Shift L\.$/);
  await page.close();
});

test('Alt+Shift+M from inside the box leaves it for a beat, so JAWS hears it again; letters typed at once still land', async () => {
  const page = await open('/new');
  await keys(page, 'M');
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    window.__gap = null;
    document.addEventListener('focusout', () => { window.__out = performance.now(); }, { once: true });
    document.addEventListener('focusin', () => { window.__gap = performance.now() - window.__out; }, { once: true });
  });
  await keys(page, 'M');
  await page.waitForTimeout(200);
  // In one go, blur and focus reach JAWS as no change at all: she'd hear nothing and stay out of forms mode.
  assert.ok((await page.evaluate(() => window.__gap)) >= 50, 'focus is off the box long enough to count');
  await keys(page, 'M');
  await page.keyboard.type('fast');
  assert.equal(await page.$eval('#composer [data-testid="chat-input"]', (e) => e.textContent), 'fast');
  await page.close();
});

test('an edit box earlier in the page never wins over the message box', async () => {
  const page = await open('/chat/c1?editbox');
  await keys(page, 'M');
  assert.equal((await focused(page)).testid, 'chat-input');
  await page.close();
});

test('if the page drops JAWDE\'s nodes, they come back and speech still works', async () => {
  const page = await open('/new');
  await page.evaluate(() => document.getElementById('jawde-root').remove());
  await page.evaluate(() => document.body.append(document.createElement('div')));
  await page.waitForSelector('#jawde-root', { state: 'attached' });
  await keys(page, 'X');
  await heard(page, /^Not replying\.$/);
  await page.close();
});
