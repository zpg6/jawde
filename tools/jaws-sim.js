// A model of how JAWS reads a page in Chrome, for checking JAWDE without JAWS.
// Load it into a claude.ai tab (DevTools console, or the test harness) after JAWDE:
//   __jaws.heard        everything JAWS would have said: focus changes, live regions, cursor moves
//   __jaws.press('2')   a JAWS command: h, 1-6 (Shift+ for back), b, e, down, up, ctrl+home, ctrl+end,
//                       escape (forms mode off), insert+down (Say All), insert+f6 / insert+f7 (lists)
//   await __jaws.task('ask')   one scored task; __jaws.tasks lists them; __jaws.report() sums them up
// It follows JAWS's documented behavior: the virtual buffer skips aria-hidden, inert and hidden content
// and everything outside an open modal dialog; focus on an edit box turns forms mode on, where quick
// keys go to the page; a live region speaks only if it was on the page before it changed (JAWS 2026+).
(() => {
  'use strict';
  if (window.__jaws) return;

  const EDIT = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton']);
  const ITEM = new Set(['heading', 'link', 'button', 'checkbox', 'radio', 'switch', 'img', 'tab', 'menuitem', 'option', 'slider', ...EDIT]);
  const FROM_CONTENT = new Set(['heading', 'link', 'button', 'tab', 'menuitem', 'option', 'checkbox', 'radio', 'switch', 'cell', 'listitem']);
  const TAGS = {
    BUTTON: 'button', SUMMARY: 'button', TEXTAREA: 'textbox', SELECT: 'combobox', NAV: 'navigation', MAIN: 'main',
    DIALOG: 'dialog', ARTICLE: 'article', UL: 'list', OL: 'list', LI: 'listitem', IMG: 'img',
    H1: 'heading', H2: 'heading', H3: 'heading', H4: 'heading', H5: 'heading', H6: 'heading',
  };
  const INPUTS = { search: 'searchbox', checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton', button: 'button', submit: 'button', reset: 'button', hidden: null };
  const LIVE = '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"]';

  function role(el) {
    const r = el.getAttribute('role')?.trim().split(/\s+/)[0];
    if (r === 'none' || r === 'presentation' || r === 'generic') return null;
    if (r) return r;
    if (el.contentEditable === 'true') return 'textbox';
    if (el.tagName === 'A') return el.hasAttribute('href') ? 'link' : null;
    if (el.tagName === 'INPUT') return el.type in INPUTS ? INPUTS[el.type] : 'textbox';
    return TAGS[el.tagName] || null;
  }
  const level = (el) => +el.getAttribute('aria-level') || +el.tagName[1] || 2;
  // What a screen reader can reach: not aria-hidden, inert, display:none or visibility:hidden.
  // Opacity and clipping (sr-only) do not hide anything from JAWS.
  function hiddenSelf(el) {
    if (el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('inert')) return true;
    if (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(el.tagName)) return true;
    const cs = getComputedStyle(el);
    return cs.display === 'none' || cs.visibility === 'hidden';
  }
  const modal = () => document.querySelector('dialog:modal') || [...document.querySelectorAll('[aria-modal="true"]')].find((d) => d.checkVisibility());
  function reachable(el) {
    const m = modal();
    if (m && !m.contains(el)) return false;
    for (let a = el; a && a.nodeType === 1; a = a.parentElement) if (hiddenSelf(a)) return false;
    return true;
  }
  function textOf(el) {
    let s = '';
    for (const c of el.childNodes) {
      if (c.nodeType === 3) s += c.data;
      else if (c.nodeType === 1 && !hiddenSelf(c)) {
        const lab = c.getAttribute('aria-label') || (c.tagName === 'IMG' ? c.getAttribute('alt') : '');
        const block = !getComputedStyle(c).display.startsWith('inline');
        s += (block ? ' ' : '') + (lab || textOf(c)) + (block ? ' ' : '');
      }
    }
    return s.replace(/\s+/g, ' ').trim();
  }
  function name(el, r = role(el)) {
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const t = by.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map(textOf).join(' ').trim();
      if (t) return t;
    }
    const lab = el.getAttribute('aria-label')?.trim();
    if (lab) return lab;
    if (el.tagName === 'IMG') return el.getAttribute('alt') || '';
    if (el.labels?.length) return [...el.labels].map(textOf).join(' ');
    if (FROM_CONTENT.has(r)) return textOf(el);
    return el.getAttribute('placeholder') || el.getAttribute('title') || '';
  }
  const value = (el) => ('value' in el && el.tagName !== 'BUTTON' ? el.value : el.contentEditable === 'true' ? el.innerText.trim() : '');
  // JAWS's wording, close enough to count words and compare: "Trip plan, link", "Claude responded, heading level 2".
  function speak(el, r = role(el)) {
    const bits = [name(el, r)];
    if (r === 'heading') bits.push(`heading level ${level(el)}`);
    else if (r === 'button') {
      const p = el.getAttribute('aria-pressed');
      bits.push(p ? 'toggle button' : 'button', p === 'true' ? 'pressed' : '');
      const x = el.getAttribute('aria-expanded');
      if (x) bits.push(x === 'true' ? 'expanded' : 'collapsed');
    } else if (EDIT.has(r)) bits.push('edit', value(el));
    else if (r) bits.push(r);
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') bits.push('unavailable');
    return bits.filter(Boolean).join(', ');
  }

  // The virtual buffer: one entry per control and per line of text, in page order.
  function buffer() {
    const out = [];
    let line = null;
    const flush = () => {
      if (line?.text.trim()) out.push({ role: 'text', text: line.text.replace(/\s+/g, ' ').trim(), el: line.el });
      line = null;
    };
    const visit = (n) => {
      if (n.nodeType === 3) {
        if (n.data.trim()) (line ||= { text: '', el: n.parentElement }).text += n.data;
        else if (line) line.text += ' ';
        return;
      }
      if (n.nodeType !== 1 || hiddenSelf(n)) return;
      const r = role(n);
      if (ITEM.has(r)) {
        flush();
        out.push({ role: r, name: name(n, r), level: r === 'heading' ? level(n) : undefined, text: speak(n, r), el: n });
        return;
      }
      const block = !getComputedStyle(n).display.startsWith('inline') && getComputedStyle(n).display !== 'contents';
      if (block) flush();
      if (r === 'list') {
        const items = [...n.children].filter((c) => role(c) === 'listitem' && !hiddenSelf(c)).length;
        out.push({ role: 'list', text: `list of ${items} items`, el: n });
      }
      for (const c of n.childNodes) visit(c);
      if (block) flush();
    };
    visit(modal() || document.body);
    flush();
    return out;
  }

  const heard = [];
  const t0 = performance.now();
  const hear = (kind, text, by) => { if (text) heard.push({ t: Math.round(performance.now() - t0), kind, text, ...(by && { by }) }); };
  let cursorEl = null;
  let mode = 'virtual';
  let lastDialog = null;

  // JAWS follows real focus changes and reads the new element; an edit box turns forms mode on.
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (el === document.body || !reachable(el)) return;
    const r = role(el);
    const dlg = el.closest('dialog, [role="dialog"], [role="alertdialog"]');
    const pre = dlg && dlg !== lastDialog ? `${name(dlg, 'dialog')}, dialog. ` : '';
    lastDialog = dlg;
    const was = mode;
    mode = EDIT.has(r) || el.isContentEditable ? 'forms' : 'virtual';
    hear('focus', pre + speak(el, r) + (mode === 'forms' && was !== 'forms' ? ' [forms mode on]' : ''));
    cursorEl = el;
  }, true);
  document.addEventListener('focusout', (e) => { if (!e.relatedTarget && !e.target.closest('dialog')) lastDialog = null; }, true);

  // Live regions: spoken when one that was already on the page changes and nothing hides it.
  const known = new WeakSet();
  document.querySelectorAll(LIVE).forEach((r) => known.add(r));
  let lastLive = { text: '', t: -1e9 };
  new MutationObserver((recs) => {
    const fresh = new Set();
    const changed = new Set();
    for (const rec of recs) {
      for (const n of rec.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.matches(LIVE)) fresh.add(n);
        n.querySelectorAll(LIVE).forEach((x) => fresh.add(x));
      }
      const t = rec.target.nodeType === 3 ? rec.target.parentElement : rec.target;
      const reg = t?.closest?.(LIVE);
      if (reg && known.has(reg) && !fresh.has(reg)) changed.add(reg);
    }
    for (const reg of changed) {
      if (!reachable(reg)) continue;
      const text = textOf(reg);
      const now = performance.now();
      if (!text || (text === lastLive.text && now - lastLive.t < 300)) continue;
      lastLive = { text, t: now };
      hear('live', text, reg.closest('#jawde-root, #jawde-dialog') ? 'jawde' : 'page');
    }
    fresh.forEach((r) => known.add(r));
    document.querySelectorAll(LIVE).forEach((r) => fresh.has(r) || known.add(r));
  }).observe(document, { subtree: true, childList: true, characterData: true });

  // Where the virtual cursor is in a fresh buffer: on the element, inside it, or the next thing after it.
  function at(buf) {
    if (!cursorEl?.isConnected) return -1;
    let i = buf.findIndex((x) => x.el === cursorEl || cursorEl.contains(x.el));
    if (i < 0) i = buf.findIndex((x) => cursorEl.compareDocumentPosition(x.el) & Node.DOCUMENT_POSITION_FOLLOWING) - 0.5;
    return i;
  }
  function move(pred, dir, what) {
    const buf = buffer();
    let i = at(buf);
    if (i === -1 && dir < 0) i = buf.length;
    for (let j = dir > 0 ? Math.floor(i) + 1 : Math.ceil(i) - 1; j >= 0 && j < buf.length; j += dir) {
      if (pred(buf[j])) { cursorEl = buf[j].el; hear('cursor', buf[j].text); return buf[j]; }
    }
    hear('cursor', dir > 0 ? `No more ${what}` : `No previous ${what}`);
    return null;
  }
  const QUICK = {
    h: [(x) => x.role === 'heading', 'headings'],
    b: [(x) => x.role === 'button', 'buttons'],
    e: [(x) => EDIT.has(x.role), 'edits'],
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [String(n), [(x) => x.role === 'heading' && x.level === n, `headings at level ${n}`]])),
  };
  function press(cmd) {
    cmd = cmd.toLowerCase();
    const back = cmd.startsWith('shift+');
    const k = back ? cmd.slice(6) : cmd;
    if (cmd === 'escape') { if (mode === 'forms') { mode = 'virtual'; hear('cursor', '[forms mode off]'); } return null; }
    if (cmd === 'insert+f6' || cmd === 'insert+f7') {
      const want = cmd.endsWith('f6') ? 'heading' : 'link';
      // JAWS lists come from the whole document, modal or not (FS #179 for links).
      return buffer().filter((x) => x.role === want).map((x) => (want === 'heading' ? `${x.name} : ${x.level}` : x.name));
    }
    if (mode === 'forms') { hear('typed', `"${k}" went to the page: forms mode is on`); return null; }
    if (QUICK[k]) return move(QUICK[k][0], back ? -1 : 1, QUICK[k][1]);
    if (cmd === 'down' || cmd === 'up') return move(() => true, cmd === 'down' ? 1 : -1, 'text');
    if (cmd === 'ctrl+home' || cmd === 'ctrl+end') {
      const buf = buffer();
      const x = buf[cmd === 'ctrl+home' ? 0 : buf.length - 1];
      cursorEl = x?.el;
      hear('cursor', x?.text);
      return x;
    }
    if (cmd === 'insert+down') return sayAll();
    throw new Error(`unknown JAWS command ${cmd}`);
  }
  // Say All from the cursor; `until` stops before the next heading at that level or higher,
  // `within` at the end of that element (for measuring; JAWS itself reads on until Control).
  function sayAll({ until = 0, within = null } = {}) {
    const buf = buffer();
    const i = Math.max(0, Math.ceil(at(buf)));
    const lines = [];
    for (let j = i; j < buf.length; j++) {
      if (until && j > i && buf[j].role === 'heading' && buf[j].level <= until) break;
      if (within && !within.contains(buf[j].el)) break;
      lines.push(buf[j].text);
    }
    const text = lines.join(' / ');
    hear('sayall', text);
    return { text, words: words(text) };
  }
  const words = (s) => (s.match(/[\p{L}\p{N}']+/gu) || []).length;

  // ---------- scored tasks ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, ms = 10000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) { const v = fn(); if (v) return v; }
    return null;
  }
  // Keys go to the focused element as JAWS passes them through. Alt+Shift keys pass in both modes.
  function key(code, k, mods = {}) {
    const t = document.activeElement || document.body;
    for (const type of ['keydown', 'keyup']) t.dispatchEvent(new KeyboardEvent(type, { key: k, code, bubbles: true, cancelable: true, composed: true, ...mods }));
  }
  const jawde = (letter) => key(`Key${letter}`, letter, { altKey: true, shiftKey: true });
  const busy = () => !!document.querySelector('[data-is-streaming="true"]') || [...document.querySelectorAll('button[aria-label="Stop response" i]')].some((b) => b.checkVisibility());
  const focusRole = () => role(document.activeElement);
  // Focus is on one of Claude's replies: its heading, or the message itself.
  const onReply = () => {
    const a = document.activeElement;
    const art = a?.closest('[role="article"]');
    return art?.querySelector('[data-testid="assistant-message"]') ? a : null;
  };
  const articles = () => [...document.querySelectorAll('[role="feed"] [role="article"]')].filter(reachable);
  const prompts = { ask: 'Reply with one short sentence about tea, under a heading.', stop: 'Write a 600 word story about a lighthouse keeper.' };

  async function step(row, label, fn) {
    const n = heard.length;
    const r = await fn();
    row.steps.push({ step: label, heard: heard.slice(n).map((h) => `${h.kind}: ${h.text}`) });
    return r;
  }
  const TASKS = {
    // From anywhere on the page to typing a message.
    async message(row) {
      document.activeElement?.blur();
      await step(row, 'Alt+Shift+M', async () => { jawde('M'); await until(() => mode === 'forms', 1500); });
      row.keys = 1;
      row.ok = mode === 'forms' && focusRole() === 'textbox' && !document.activeElement.closest('[aria-hidden="true"]');
    },
    // Type, send, Alt+Shift+L, then read the reply with Say All.
    async ask(row) {
      jawde('M'); await sleep(200);
      document.execCommand('insertText', false, prompts.ask);
      await step(row, 'Enter', async () => { key('Enter', 'Enter'); await until(busy, 15000); });
      let doneAt = 0;
      await step(row, 'Alt+Shift+L (while replying)', async () => {
        jawde('L');
        await until(() => { if (!doneAt && !busy()) doneAt = performance.now(); return onReply(); }, 120000);
      });
      row.landMs = doneAt ? Math.round(performance.now() - doneAt) : null;
      const landed = onReply();
      const read = await step(row, 'Insert+Down (Say All, to the end of the reply)', async () => sayAll({ within: landed?.closest('[role="article"]') }));
      row.keys = 2;
      row.replyWords = read.words;
      row.ok = !!landed && read.words > 3 && mode === 'virtual';
    },
    // Shift+2 back through the messages and 2 forward again, from the latest reply.
    async step(row) {
      jawde('L'); await until(onReply, 4000);
      const mounted = articles().length;
      const back = [];
      await step(row, 'Shift+2 until the first message', async () => {
        for (let i = 0; i < 60; i++) { const x = press('shift+2'); if (!x) break; back.push(x.el.closest('[role="article"]')?.getAttribute('aria-posinset')); }
      });
      const fwd = [];
      await step(row, '2 back to the end', async () => {
        for (let i = 0; i < 60; i++) { const x = press('2'); if (!x) break; fwd.push(x.el.closest('[role="article"]')?.getAttribute('aria-posinset')); }
      });
      // Past the first message, Shift+2 goes on to headings outside the chat, like the sidebar's.
      const inChat = (xs) => xs.filter(Boolean);
      const distinct = new Set(inChat(back)).size === inChat(back).length;
      row.keys = back.length + fwd.length;
      row.messages = `${inChat(back).length + 1} of ${mounted} mounted`;
      row.ok = distinct && inChat(back).length === mounted - 1 && inChat(fwd).at(-1) === articles().at(-1).getAttribute('aria-posinset');
    },
    // Without JAWDE's keys: from the message box, how far is the start of the latest reply?
    async baseline(row) {
      jawde('M'); await sleep(200);
      const all = articles();
      const last = all.findLast((a) => a.querySelector('[data-testid="assistant-message"]'));
      press('escape');
      let n = 1;
      await step(row, 'Escape, then Shift+H until the latest reply starts', async () => {
        for (; n < 60; n++) { const x = press('shift+h'); if (!x) break; if (x.el.closest('[role="article"]') === last && /claude responded/i.test(x.name)) break; }
      });
      row.keys = n + 1;
      row.ok = true;
    },
    // Alt+Shift+C, Enter on the first chat, and land on its latest reply.
    // Picking from a list may load a new page, which ends this model too; so a list task stops at
    // Enter and the `landed` or `project` task, run on the page that opens, checks where she is.
    async chats(row) {
      await step(row, 'Alt+Shift+C', async () => { jawde('C'); await until(() => document.querySelector('#jawde-dialog[open] a[href^="/chat/"]'), 8000); await sleep(300); });
      const first = document.activeElement;
      row.picked = first?.textContent;
      row.keys = 2;
      row.ok = !!first?.matches('#jawde-dialog a[href^="/chat/"]') && heard.some((h) => /dialog/.test(h.text));
      setTimeout(() => first.click(), 100); // Enter
    },
    async landed(row) {
      row.ok = !!(await until(onReply, 10000));
      row.on = document.activeElement && speak(document.activeElement);
    },
    async projects(row) {
      await step(row, 'Alt+Shift+P', async () => { jawde('P'); await until(() => document.querySelector('#jawde-dialog[open] a[href^="/project/"]'), 8000); await sleep(300); });
      const first = document.activeElement;
      row.picked = first?.textContent;
      row.keys = 2;
      row.ok = !!first?.matches('#jawde-dialog a[href^="/project/"]');
      setTimeout(() => first.click(), 100); // Enter
    },
    async project(row) {
      await until(() => location.pathname.startsWith('/project/'), 8000);
      await step(row, 'Alt+Shift+M', async () => { jawde('M'); await until(() => mode === 'forms', 1500); });
      row.keys = 1;
      row.ok = location.pathname.startsWith('/project/') && mode === 'forms';
    },
    async help(row) {
      const before = document.activeElement;
      await step(row, 'Alt+Shift+H', async () => { jawde('H'); await until(() => document.querySelector('#jawde-dialog[open]'), 2000); await sleep(200); });
      row.headings = press('insert+f6').length;
      await step(row, 'Escape', async () => { key('Escape', 'Escape'); document.querySelector('#jawde-dialog[open]')?.close(); await sleep(300); });
      row.keys = 2;
      row.ok = !document.querySelector('#jawde-dialog[open]') && document.activeElement === before;
    },
    async stop(row) {
      jawde('M'); await sleep(200);
      document.execCommand('insertText', false, prompts.stop);
      key('Enter', 'Enter');
      await until(busy, 15000);
      await sleep(1500);
      await step(row, 'Alt+Shift+X', async () => { jawde('X'); await until(() => !busy(), 5000); await sleep(1200); });
      row.keys = 1;
      row.ok = !busy();
    },
    async dictate(row) {
      const btn = () => [...document.querySelectorAll('button[aria-label="Dictate" i]')].find(reachable);
      row.button = !!btn();
      await step(row, 'Alt+Shift+D', async () => { jawde('D'); await sleep(800); });
      await step(row, 'Alt+Shift+D', async () => { jawde('D'); await sleep(800); });
      row.keys = 2;
      row.ok = row.button && mode === 'forms';
    },
  };

  const results = [];
  async function task(name) {
    const row = { task: name, ok: false, keys: 0, steps: [] };
    const n = heard.length;
    const start = performance.now();
    try { await TASKS[name](row); } catch (e) { row.error = String(e); }
    row.ms = Math.round(performance.now() - start);
    const said = heard.slice(n).filter((h) => h.kind !== 'sayall');
    row.wordsHeard = said.reduce((s, h) => s + words(h.text), 0);
    row.jawdeWords = said.filter((h) => h.by === 'jawde').reduce((s, h) => s + words(h.text), 0);
    // One event told twice, by JAWDE and by claude.ai, within 2 s: a reply starting, or one finishing.
    const EVENTS = [/^replying\.|is responding/i, /reply ready|finished the response/i];
    const live = said.filter((h) => h.kind === 'live');
    row.doubleTold = EVENTS.reduce((n, re) => n + live.filter((h, i) => re.test(h.text)
      && live.some((o, j) => j > i && re.test(o.text) && o.text !== h.text && o.t - h.t < 2000)).length, 0);
    results.push(row);
    return row;
  }
  function report() {
    return results.map(({ task, ok, keys, wordsHeard, jawdeWords, doubleTold, ms, landMs, replyWords, error }) =>
      ({ task, ok, keys, wordsHeard, jawdeWords, doubleTold, ms, ...(landMs != null && { landMs }), ...(replyWords != null && { replyWords }), ...(error && { error }) }));
  }

  window.__jaws = { heard, buffer, press, sayAll, speak, role, name, reachable, task, tasks: Object.keys(TASKS), results, report, get mode() { return mode; } };
})();
