// The JAWS model in tools/jaws-sim.js: first proven against Chrome's own accessibility tree,
// then used to score JAWDE's tasks the way a JAWS user would do them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const app = readFileSync(new URL('./fixture/app.html', import.meta.url), 'utf8');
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
    if (!p.startsWith('/api/')) return route.fulfill({ contentType: 'text/html', body: app });
    if (p === '/api/organizations') return json([{ uuid: 'org1' }]);
    if (p.endsWith('/chat_conversations_v2')) return json({ data: [{ uuid: 'c1', name: 'Trip plan', updated_at: iso(2), project: null }, { uuid: 'c3', name: 'Tomato care', updated_at: iso(5), project: { uuid: 'p1', name: 'Garden' } }] });
    if (p.endsWith('/projects')) return json([{ uuid: 'p1', name: 'Garden', updated_at: iso(1), archived_at: null }]);
    return route.fulfill({ status: 404, body: '{}' });
  });
});
after(() => ctx?.close());

async function open(path) {
  const page = await ctx.newPage();
  await page.goto(`https://claude.ai${path}`);
  await page.waitForSelector('#jawde-root', { state: 'attached' });
  await page.waitForTimeout(1800);
  return page;
}

// What Chrome hands screen readers, for the roles JAWS's quick keys and lists use.
const ROLES = ['heading', 'link', 'button', 'textbox', 'searchbox'];
async function chromeTree(page) {
  const cdp = await ctx.newCDPSession(page);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  await cdp.detach();
  return nodes.filter((n) => !n.ignored && ROLES.includes(n.role?.value))
    .map((n) => `${n.role.value}|${(n.name?.value || '').replace(/\s+/g, ' ').trim()}|${n.properties?.find((p) => p.name === 'level')?.value.value ?? ''}`).sort();
}
const simTree = (page) => page.evaluate((roles) => __jaws.buffer().filter((x) => roles.includes(x.role)).map((x) => `${x.role}|${x.name}|${x.level ?? ''}`).sort(), ROLES);

for (const [what, path, setup] of [
  ['a chat', '/chat/c1', null],
  ['a chat with h3 reply headings', '/chat/c1?h3', null],
  ['the chats list open', '/chat/c1', 'C'],
  ['the help open', '/new', 'H'],
]) {
  test(`the JAWS model sees what Chrome exposes: ${what}`, async () => {
    const page = await open(path);
    if (setup) { await page.keyboard.press(`Alt+Shift+${setup}`); await page.waitForTimeout(800); }
    assert.deepEqual(await simTree(page), await chromeTree(page));
    await page.close();
  });
}

test('the JAWS model: forms mode, quick keys and live regions', async () => {
  const page = await open('/chat/c1');
  await page.keyboard.press('Alt+Shift+M');
  assert.equal(await page.evaluate(() => __jaws.mode), 'forms');
  await page.evaluate(() => __jaws.press('h'));
  assert.match((await page.evaluate(() => __jaws.heard.at(-1))).text, /went to the page/);
  await page.evaluate(() => __jaws.press('escape'));
  const x = await page.evaluate(() => __jaws.press('shift+2')?.text);
  assert.equal(x, 'Claude responded: Cheaper plan: take the bus. S, heading level 2');
  await page.evaluate(() => { document.getElementById('native-status').textContent = 'Claude finished the response'; });
  await page.waitForTimeout(100);
  assert.deepEqual(await page.evaluate(() => __jaws.heard.filter((h) => h.kind === 'live').map((h) => h.text)), ['Trip plan, 4 messages.', 'Claude finished the response']);
  await page.close();
});

test('JAWDE scores: every task works in few keys, with little talk and nothing said twice', async () => {
  const rows = [];
  for (const [path, tasks] of [
    ['/chat/c1?h3', ['message', 'baseline', 'ask', 'step', 'help', 'dictate']],
    ['/chat/c1?nostatus', ['ask']],
    ['/chat/c1?speed=300', ['stop']],
    ['/new', ['chats', 'landed']],
    ['/new', ['projects', 'project']],
  ]) {
    const page = await open(path);
    for (const t of tasks) {
      if (t === 'landed' || t === 'project') await page.waitForTimeout(2500); // a picked page may have reloaded
      rows.push({ path, ...(await page.evaluate((t) => __jaws.task(t), t)) });
    }
    await page.close();
  }
  console.table(rows.map(({ steps, path, picked, on, button, ...r }) => r));
  const by = (t) => rows.find((r) => r.task === t);
  for (const r of rows) assert.ok(r.ok, `${r.task} failed: ${JSON.stringify(r)}`);
  for (const r of rows) assert.equal(r.doubleTold, 0, `${r.task} said something twice: ${JSON.stringify(r.steps)}`);
  assert.equal(by('message').keys, 1);
  assert.ok(by('ask').landMs < 1500, `landing took ${by('ask').landMs} ms after the reply finished`);
  assert.ok(by('baseline').keys > by('ask').keys, 'JAWDE should beat the plain JAWS route to the reply');
  assert.ok(by('ask').jawdeWords <= 1, `JAWDE talks too much while she asks: ${JSON.stringify(by('ask').steps)}`);
  assert.ok(rows.every((r) => r.jawdeWords <= 6), 'every JAWDE announcement is a few words');
});
