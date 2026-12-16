// The JAWS model in tools/jaws-sim.js: first proven against Chrome's own accessibility tree and on its own
// rules, then used to score JAWDE's tasks the way a JAWS user would do them, under each forms mode setting.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const app = readFileSync(new URL('./fixture/app.html', import.meta.url), 'utf8');
const live = readFileSync(new URL('./fixture/claude-live.html', import.meta.url), 'utf8');
const iso = (h) => new Date(Date.now() - h * 3600e3).toISOString();
let ctx;

before(async () => {
  ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true,
    args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
  });
  await ctx.addInitScript({ path: new URL('../tools/jaws-sim.js', import.meta.url).pathname });
  await ctx.addInitScript(() => localStorage.setItem('jawde:greeted', '1'));
  await ctx.route('https://claude.ai/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    const json = (v) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(v) });
    if (!p.startsWith('/api/')) return route.fulfill({ contentType: 'text/html', body: p === '/chat/live' ? live : app });
    if (p === '/api/organizations') return json([{ uuid: 'org1' }]);
    if (p.endsWith('/chat_conversations_v2')) return json({ data: [{ uuid: 'c1', name: 'Trip plan', updated_at: iso(2), project: null }, { uuid: 'c3', name: 'Tomato care', updated_at: iso(5), project: { uuid: 'p1', name: 'Garden' } }] });
    if (p.endsWith('/projects')) return json([{ uuid: 'p1', name: 'Garden', updated_at: iso(1), archived_at: null }]);
    return route.fulfill({ status: 404, body: '{}' });
  });
});
after(() => ctx?.close());

// Keys the model passes on to the page are real, trusted keys.
async function open(path) {
  const page = await ctx.newPage();
  await page.exposeFunction('__jawsKey', (k) => page.keyboard.press(k));
  await page.exposeFunction('__jawsType', (t) => page.keyboard.type(t));
  await page.goto(`https://claude.ai${path}`);
  await page.waitForSelector('#jawde-root', { state: 'attached' });
  await page.waitForTimeout(1800);
  return page;
}
const quiet = (page) => page.waitForFunction(() => __jaws.idle(), null, { timeout: 15000 });
const mark = async (page) => { await quiet(page); return page.evaluate(() => __jaws.heard.length); };
const since = (page, n) => page.evaluate((i) => __jaws.heard.slice(i).map(({ key, ...h }) => h), n);

// ---------- the buffer, in document order, against Chrome's accessibility tree ----------
const ITEM = Object.fromEntries(['heading', 'link', 'button', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'option', 'slider', 'textbox', 'searchbox', 'combobox', 'spinbutton']
  .map((r) => [r, r]).concat([['image', 'img'], ['DisclosureTriangle', 'button']]));
const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
// Runs of text compare without whitespace: Chrome splits text per DOM node, JAWS per line.
const joinText = (xs) => xs.reduce((out, x) => {
  if (x.startsWith('text|') && out.at(-1)?.startsWith('text|')) out[out.length - 1] += x.slice(5);
  else out.push(x);
  return out;
}, []).map((x) => (x.startsWith('text|') ? x.replace(/\s+/g, '') : x)).filter((x) => x !== 'text|');

async function chromeOrder(page) {
  const cdp = await ctx.newCDPSession(page);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  await cdp.detach();
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const out = [];
  const walk = (n) => {
    const r = n.role?.value;
    if (!n.ignored) {
      if (r === 'ListMarker') return;
      if (ITEM[r]) return void out.push(`${ITEM[r]}|${norm(n.name?.value)}|${n.properties?.find((p) => p.name === 'level')?.value.value ?? ''}`);
      if (r === 'StaticText') return void out.push(`text|${n.name?.value ?? ''}`);
      if (r === 'article') out.push(`article|${norm(n.name?.value)}`);
      if (r === 'list') out.push(`list|list of ${(n.childIds || []).filter((id) => byId.get(id)?.role?.value === 'listitem' && !byId.get(id).ignored).length} items`);
    }
    for (const id of n.childIds || []) if (byId.has(id)) walk(byId.get(id));
  };
  walk(nodes.find((n) => !n.parentId));
  return joinText(out);
}
const modelOrder = async (page, spoil) => joinText(await page.evaluate((how) => {
  const out = __jaws.buffer().map((x) => (x.role === 'text' || x.role === 'list' ? `${x.role}|${x.text}` : x.role === 'article' ? `article|${x.name}` : `${x.role}|${x.name}|${x.level ?? ''}`));
  if (how === 'reverse') out.reverse();
  if (how === 'droptext') out.splice(out.findLastIndex((x) => x.startsWith('text|')), 1);
  return out;
}, spoil));
// Chrome updates its tree a frame after the page changes, so a mismatch is retried before it counts.
async function sameOrder(page) {
  let model, chrome;
  for (let i = 0; i < 4; i++, await page.waitForTimeout(250)) {
    [model, chrome] = [await modelOrder(page), await chromeOrder(page)];
    if (JSON.stringify(model) === JSON.stringify(chrome)) break;
  }
  assert.deepEqual(model, chrome);
  assert.ok(model.some((x) => x.startsWith('text|')), 'the comparison covers text');
  return chrome;
}

for (const [what, path, setup] of [
  ['a chat', '/chat/c1', null],
  ['real claude.ai markup', '/chat/live', null],
  ['a chat with h3 reply headings', '/chat/c1?h3', null],
  ['a long chat with only nearby messages mounted', '/chat/c1?virtual', null],
  ['the chats list open', '/chat/c1', (p) => p.keyboard.press('Alt+Shift+C')],
  ['the help open', '/new', (p) => p.keyboard.press('Alt+Shift+H')],
  ['mid-reply, with the reply heading hidden while it streams', '/chat/c1?h3&speed=3000', async (p) => {
    await p.keyboard.press('Alt+Shift+M');
    await p.keyboard.type('Hello');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.querySelector('[data-is-streaming="true"]')?.textContent.includes('Sure.'));
  }],
]) {
  test(`the JAWS buffer reads in Chrome's order: ${what}`, async () => {
    const page = await open(path);
    if (setup) { await setup(page); await page.waitForTimeout(800); }
    const chrome = await sameOrder(page);
    if (setup && path.includes('speed')) assert.ok(await page.$('[data-is-streaming="true"]'), 'still streaming when compared');
    for (const spoil of ['reverse', 'droptext']) assert.notDeepEqual(await modelOrder(page, spoil), chrome, `a ${spoil} buffer must fail the comparison`);
    await page.close();
  });
}

// ---------- the model's own rules ----------
test('speech is one queue: polite, assertive and alert wait their turn; a key cuts what plays and drops the rest', async () => {
  const page = await open('/new');
  await page.evaluate(() => {
    for (const [id, attr, v] of [['q1', 'role', 'status'], ['q2', 'aria-live', 'assertive'], ['q3', 'role', 'alert']]) {
      const d = document.createElement('div');
      d.id = id;
      d.setAttribute(attr, v);
      document.body.append(d);
    }
  });
  let n = await mark(page);
  await page.evaluate(async () => {
    q1.textContent = 'one two three four five';
    q2.textContent = 'assertive words';
    await new Promise((r) => setTimeout(r, 100));
    q3.textContent = 'alert words';
  });
  await quiet(page);
  const queued = await since(page, n);
  assert.deepEqual(queued.map((h) => [h.text, !!h.cut]), [['one two three four five', false], ['assertive words', false], ['alert words', false]]);
  assert.ok(queued[1].t - queued[0].t >= 950 && queued[2].t - queued[1].t >= 350, `each waits for the one before: ${queued.map((h) => h.t)}`);

  n = await mark(page);
  const lost = await page.evaluate(() => __jaws.lost.length);
  await page.evaluate(() => { q1.textContent = 'alpha beta gamma delta epsilon zeta'; q2.textContent = 'never heard'; });
  await page.waitForTimeout(500);
  await page.evaluate(() => __jaws.press('control'));
  const [cut] = await since(page, n);
  assert.equal(cut.cut, true);
  assert.equal(cut.full, 'alpha beta gamma delta epsilon zeta');
  assert.match(cut.text, /^alpha beta( gamma( delta)?)?$/, 'she heard the first words only');
  assert.deepEqual(await page.evaluate((i) => __jaws.lost.slice(i).map((h) => h.text), lost), ['never heard']);

  n = await mark(page);
  await page.evaluate(() => { q1.textContent = 'one two three four'; q2.textContent = 'dropped by focus'; });
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelector('a[href="/projects"]').focus());
  await quiet(page);
  assert.deepEqual((await since(page, n)).map((h) => [h.kind, h.text, !!h.cut]), [['live', 'one two', true], ['focus', 'Projects, link', false]]);
  assert.equal(await page.evaluate(() => __jaws.lost.at(-1).text), 'dropped by focus');
  await page.close();
});

test('live regions: an inserted alert speaks, an inserted status does not, a hidden one is learned once shown', async () => {
  const page = await open('/new');
  const n = await mark(page);
  await page.evaluate(async () => {
    const add = (html) => { const t = document.createElement('template'); t.innerHTML = html; document.body.append(t.content); };
    const tick = () => new Promise((r) => setTimeout(r, 50));
    add('<div role="alert">Inserted alert</div><div role="status">Inserted status</div><div role="status" id="later" hidden></div>');
    await tick();
    later.textContent = 'while hidden';
    await tick();
    later.hidden = false;
    await tick();
    later.textContent = 'now shown';
  });
  await quiet(page);
  assert.deepEqual((await since(page, n)).map((h) => h.text), ['Inserted alert', 'now shown']);
  await page.close();
});

test('forms mode follows the JAWS setting: Auto on any focus, Semi-Auto on Tab or Enter, Manual on Enter', async () => {
  const want = { auto: ['forms', 'forms', 'forms'], semi: ['virtual', 'forms', 'forms'], manual: ['virtual', 'forms', 'virtual'] };
  for (const forms of Object.keys(want)) {
    const page = await open('/chat/c1');
    await page.evaluate((f) => { __jaws.settings.forms = f; }, forms);
    const got = [];
    await page.keyboard.press('Alt+Shift+M');
    got.push(await page.evaluate(() => __jaws.mode));
    await page.evaluate(() => (__jaws.mode === 'forms' ? __jaws.press('escape') : null));
    await page.evaluate(() => __jaws.press('enter'));
    got.push(await page.evaluate(() => __jaws.mode));
    await page.evaluate(() => document.querySelector('button[aria-label="Dictate"]').focus());
    await page.evaluate(() => __jaws.press('shift+tab'));
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Write your prompt to Claude', 'Shift+Tab went back to the box');
    got.push(await page.evaluate(() => __jaws.mode));
    assert.deepEqual(got, want[forms], `${forms}: after Alt+Shift+M, Enter on the box, Shift+Tab into it`);
    await page.close();
  }
});

test('what focus says: an edit box its current line, a description after the role, a dialog its entry', async () => {
  const page = await open('/chat/c1');
  const focusSays = async (fn) => {
    const n = await mark(page);
    await page.evaluate(fn);
    return (await since(page, n)).find((h) => h.kind === 'focus')?.text;
  };
  await page.evaluate(() => {
    const box = document.querySelector('#composer [data-testid="chat-input"]');
    box.innerHTML = '<p>line one</p><p>line two</p>';
    document.querySelector('button[aria-label="Dictate"]').setAttribute('aria-description', 'Starts claude.ai dictation');
  });
  assert.equal(await focusSays(() => {
    const box = document.querySelector('#composer [data-testid="chat-input"]');
    getSelection().collapse(box.lastChild.firstChild, 4);
    box.focus();
  }), 'Write your prompt to Claude, edit, line two [forms mode on]');
  assert.equal(await focusSays(() => document.querySelector('button[aria-label="Dictate"]').focus()), 'Dictate, button, Starts claude.ai dictation');
  assert.equal(await focusSays(() => {
    const box = document.querySelector('#composer [data-testid="chat-input"]');
    getSelection().collapse(box, 0);
    box.focus();
  }), 'Write your prompt to Claude, edit, contains text [forms mode on]');
  assert.equal(await focusSays(() => {
    document.body.insertAdjacentHTML('beforeend', '<dialog aria-labelledby="pick"><h2 id="pick">Pick one</h2><p>Choose a color.</p><button>Red</button></dialog>');
    document.body.lastElementChild.showModal();
  }), 'Pick one, modal dialog, Pick one, Choose a color., Red, button');
  await page.close();
});

test('Insert+F6 lists the whole page with a modal open; O moves by article', async () => {
  const page = await open('/chat/c1');
  await page.keyboard.press('Alt+Shift+H');
  await page.waitForSelector('#jawde-dialog[open]');
  const list = await page.evaluate(() => __jaws.press('insert+f6'));
  assert.ok(list.includes('Recents : 2') && list.some((x) => /^Claude responded/.test(x)), JSON.stringify(list));
  assert.ok(!(await page.evaluate(() => __jaws.buffer().some((x) => x.name === 'Recents'))), 'the virtual cursor stays inside the dialog');
  await page.keyboard.press('Escape');
  await page.evaluate(() => __jaws.press('ctrl+home'));
  assert.equal(await page.evaluate(() => __jaws.press('o')?.text), 'Message 1 of 4, article');
  assert.equal(await page.evaluate(() => __jaws.press('o')?.text), 'Message 2 of 4, article');
  await page.close();
});

test('told twice: one event in claude.ai and JAWDE words, or the same focus again within 2 s', async () => {
  const page = await open('/chat/c1');
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div role="status" id="d1"></div><div role="status" id="d2"></div>'));
  const n = await mark(page);
  await page.evaluate(async () => {
    const tick = () => new Promise((r) => setTimeout(r, 50));
    d1.textContent = 'Claude finished the response';
    await tick();
    d2.textContent = 'Reply ready. Alt Shift L.';
  });
  await quiet(page);
  await page.evaluate(async () => {
    const tick = () => new Promise((r) => setTimeout(r, 300));
    const a = document.querySelector('a[href="/projects"]');
    a.focus(); await tick(); a.blur(); a.focus(); await tick();
  });
  await quiet(page);
  assert.equal(await page.evaluate((i) => __jaws.doubles(__jaws.heard.slice(i)), n), 2);
  await page.close();
});

test('in a long chat, Shift+2 pressed right after landing keeps her where she moved', async () => {
  const page = await open('/chat/c1?virtual');
  await page.keyboard.press('Alt+Shift+L');
  await page.waitForFunction(() => document.activeElement.closest('[role="article"]')?.getAttribute('aria-posinset') === '20');
  const went = await page.evaluate(async () => {
    const at = [];
    for (let i = 0; i < 3; i++, await new Promise((r) => setTimeout(r, 120))) at.push(__jaws.press('shift+2')?.el.closest('[role="article"]')?.getAttribute('aria-posinset'));
    return at;
  });
  await page.waitForTimeout(1000);
  const n = await page.evaluate(() => __jaws.heard.length);
  const next = await page.evaluate(() => __jaws.press('shift+2')?.el.closest('[role="article"]')?.getAttribute('aria-posinset'));
  assert.equal(next, String(went.at(-1) - 1), `after ${went} she was moved; heard ${JSON.stringify(await since(page, n - 3))}`);
  await page.close();
});

// ---------- JAWDE's tasks, scored ----------
const ROUTES = [
  ['/chat/c1?h3', ['message', 'baseline', 'ask', 'step', 'help', 'dictate']],
  ['/chat/c1?nostatus', ['ask']],
  ['/chat/c1?virtual', ['step']],
  ['/chat/c1?speed=300', ['stop']],
  ['/new', ['chats', 'landed']],
  ['/new', ['projects', 'project']],
];
for (const forms of ['auto', 'semi']) {
  test(`JAWDE scores with forms mode ${forms}: every task works, in few keys, with little talk, all of it heard once`, async () => {
    const rows = [];
    for (const [path, tasks] of ROUTES) {
      const page = await open(path);
      for (const t of tasks) {
        if (t === 'landed' || t === 'project') await page.waitForTimeout(2500); // the pick may have loaded a new page
        rows.push({ path, ...(await page.evaluate(([t, f]) => { __jaws.settings.forms = f; return __jaws.task(t); }, [t, forms])) });
      }
      await page.close();
    }
    console.table(rows.map(({ heard, path, picked, button, then, forms: _, ...r }) => r));
    const by = (t, path) => rows.find((r) => r.task === t && (!path || r.path === path));
    const show = (r) => JSON.stringify(r, null, 1);
    for (const r of rows) assert.ok(r.ok, `${r.task} on ${r.path} failed: ${show(r)}`);
    for (const r of rows) assert.equal(r.doubles, 0, `${r.task} told her something twice: ${show(r.heard)}`);
    for (const r of rows) assert.equal(r.jawdeMissed, 0, `${r.task}: JAWDE spoke and she did not hear it all: ${show(r.heard)}`);
    for (const r of rows) assert.ok(r.jawdeWords <= 6, `${r.task}: JAWDE talks too much: ${show(r.heard)}`);
    if (forms === 'auto') assert.deepEqual(rows.filter((r) => r.needs).map((r) => r.task), [], 'nothing needs an extra Enter in Auto');
    assert.equal(by('message').keys, forms === 'auto' ? 1 : 2);
    assert.equal(by('ask').toReply, 1);
    assert.ok(by('ask').landMs < 1500, `landing took ${by('ask').landMs} ms after the reply finished`);
    assert.ok(by('baseline').keys > by('ask').toReply, 'JAWDE should beat the plain JAWS route to the reply');
    assert.ok(by('ask', '/chat/c1?h3').jawdeWords <= 1, `JAWDE talks too much while she asks: ${show(by('ask').heard)}`);
    assert.equal(by('step', '/chat/c1?virtual').reach, '20 of 20');
  });
}
