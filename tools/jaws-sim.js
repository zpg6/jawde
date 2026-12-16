// A model of how JAWS reads a page in Chrome, for checking JAWDE without JAWS.
// Load it into a claude.ai tab (DevTools console, or the test harness) after JAWDE:
//   __jaws.heard        what she heard, in order: { t, kind, text, by, cut, full }. An utterance joins when it starts; if a key
//                       or focus change cuts it, `text` shrinks to the words she heard and `full` keeps the rest
//   __jaws.lost         speech that was queued and dropped before she heard a word of it
//   __jaws.press('2')   one key as JAWS gets it: quick keys h b e o 1-6 (shift+ goes back), down, up, ctrl+home, ctrl+end,
//                       enter, tab, shift+tab, escape, control, insert+down (Say All), insert+f6, insert+f7, alt+shift+<letter>
//   __jaws.settings     { forms: 'auto' | 'semi' | 'manual', rate: words per minute, scroll: the virtual cursor scrolls the page }
//   await __jaws.task('ask')   one scored task; __jaws.tasks lists them; __jaws.report() sums them up
// Keys JAWS passes on to the page are real when the harness defines window.__jawsKey(name) and window.__jawsType(text)
// (Playwright's page.keyboard), and synthetic otherwise. A synthetic Escape cannot close a <dialog>.
//
// What it follows:
// - The virtual buffer skips aria-hidden, inert and hidden content, and everything outside an open modal dialog.
//   Insert+F6 and Insert+F7 list the whole document even with a modal open (FS standards-support #179).
// - Speech is one queue at `rate`. A key or a focus change cuts what is playing and drops what is queued.
//   In Chrome, JAWS 2026 speaks assertive and alert regions as polite (Adrian Roselli, January 2026).
// - A live region speaks when it changes after JAWS has seen it on the page and reachable. An inserted
//   role=alert speaks (FS #696); an inserted role=status does not.
// - Forms mode: Auto turns on at any focus on an edit box; Semi-Auto only on Tab or Shift+Tab focus, or Enter
//   on the box; Manual only on Enter.
// - Entering a dialog: its name, "modal dialog", its first heading and paragraph, then the focused control
//   (Tetralogical's JAWS dialog tests). An edit box says its label, "edit", then its current line.
(() => {
  'use strict';
  if (window.__jaws) return;
  const settings = { forms: 'auto', rate: 300, scroll: true };

  const EDIT = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton']);
  const ITEM = new Set(['heading', 'link', 'button', 'checkbox', 'radio', 'switch', 'img', 'tab', 'menuitem', 'option', 'slider', ...EDIT]);
  const CLICK = new Set(['link', 'button', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'option']);
  const FROM_CONTENT = new Set([...CLICK, 'heading', 'cell', 'listitem']);
  const TAGS = {
    BUTTON: 'button', SUMMARY: 'button', TEXTAREA: 'textbox', SELECT: 'combobox', NAV: 'navigation', MAIN: 'main',
    DIALOG: 'dialog', ARTICLE: 'article', UL: 'list', OL: 'list', LI: 'listitem', IMG: 'img', P: 'paragraph',
    H1: 'heading', H2: 'heading', H3: 'heading', H4: 'heading', H5: 'heading', H6: 'heading',
  };
  const INPUTS = { search: 'searchbox', checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton', button: 'button', submit: 'button', reset: 'button', hidden: null };
  const LIVE = '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"]';
  const DIALOG = 'dialog, [role="dialog"], [role="alertdialog"]';

  function role(el) {
    const r = el.getAttribute('role')?.trim().split(/\s+/)[0];
    if (r === 'none' || r === 'presentation' || r === 'generic') return null;
    if (r) return r;
    if (el.contentEditable === 'true') return 'textbox';
    if (el.tagName === 'A') return el.hasAttribute('href') ? 'link' : null;
    if (el.tagName === 'INPUT') return el.type in INPUTS ? INPUTS[el.type] : 'textbox';
    return TAGS[el.tagName] || null;
  }
  const isEdit = (el) => el?.nodeType === 1 && (EDIT.has(role(el)) || el.isContentEditable);
  const level = (el) => +el.getAttribute('aria-level') || +el.tagName[1] || 2;
  // Opacity and clipping (sr-only) hide nothing from JAWS.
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
        const block = !/^(inline|contents)$/.test(getComputedStyle(c).display); // Chrome spaces out inline-block too
        s += (block ? ' ' : '') + (lab || textOf(c)) + (block ? ' ' : '');
      }
    }
    return s.replace(/\s+/g, ' ').trim();
  }
  const byIds = (ids) => (ids || '').split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map(textOf).join(' ').trim();
  function name(el, r = role(el)) {
    const t = byIds(el.getAttribute('aria-labelledby'));
    if (t) return t;
    const lab = el.getAttribute('aria-label')?.trim();
    if (lab) return lab;
    if (el.tagName === 'IMG') return el.getAttribute('alt') || '';
    if (el.labels?.length) return [...el.labels].map(textOf).join(' ');
    if (FROM_CONTENT.has(r)) return textOf(el);
    return el.getAttribute('placeholder') || el.getAttribute('title') || '';
  }
  // An edit box reads the line the caret is on, never the whole draft.
  function currentLine(el) {
    const v = typeof el.value === 'string' ? el.value : el.innerText || '';
    if (!v.trim()) return '';
    if (typeof el.selectionStart === 'number') return v.slice(v.lastIndexOf('\n', el.selectionStart - 1) + 1).split('\n')[0];
    const lines = v.split('\n').filter((s) => s.trim());
    if (lines.length === 1) return lines[0].trim();
    for (let b = getSelection().focusNode; b && b !== el && el.contains(b); b = b.parentElement) {
      if (b.nodeType === 1 && !getComputedStyle(b).display.startsWith('inline')) return b.innerText.trim();
    }
    return 'contains text';
  }
  // JAWS's wording, close enough to count words and compare: "Trip plan, link", "Claude responded, heading level 2".
  function speak(el, r = role(el)) {
    const bits = [name(el, r) || (!r || r === 'paragraph' ? textOf(el) : '')];
    if (r === 'heading') bits.push(`heading level ${level(el)}`);
    else if (r === 'button') {
      const p = el.getAttribute('aria-pressed');
      bits.push(p ? 'toggle button' : 'button', p === 'true' ? 'pressed' : '');
      const x = el.getAttribute('aria-expanded');
      if (x) bits.push(x === 'true' ? 'expanded' : 'collapsed');
    } else if (isEdit(el)) bits.push('edit', currentLine(el));
    else if (r && r !== 'paragraph' && r !== 'listitem') bits.push(r);
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') bits.push('unavailable');
    return bits.filter(Boolean).join(', ');
  }
  const description = (el) => byIds(el.getAttribute('aria-describedby')) || el.getAttribute('aria-description') || '';

  // The virtual buffer: one entry per control, article, list and line of text, in page order.
  function buffer({ whole = false } = {}) {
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
      const d = getComputedStyle(n).display;
      const block = !d.startsWith('inline') && d !== 'contents';
      if (block) flush();
      if (r === 'list') {
        flush();
        out.push({ role: 'list', text: `list of ${[...n.children].filter((c) => role(c) === 'listitem' && !hiddenSelf(c)).length} items`, el: n });
      } else if (r === 'article') {
        flush();
        out.push({ role: 'article', name: name(n, r), text: speak(n, r), el: n });
      }
      for (const c of n.childNodes) visit(c);
      if (block) flush();
    };
    visit(whole ? document.body : modal() || document.body);
    flush();
    return out;
  }

  // ---------- speech: one queue, in real time ----------
  const heard = [];
  const lost = [];
  const t0 = performance.now();
  const clock = () => Math.round(performance.now() - t0);
  const WORD = /[\p{L}\p{N}']+/gu;
  const sounds = (s) => s.replace(/\[[^\]]*\]/g, (m) => ' '.repeat(m.length)); // [forms mode on] is a tone, not words
  const words = (s) => (sounds(s || '').match(WORD) || []).length;
  const msPerWord = () => 60000 / settings.rate;
  const queue = [];
  let playing = null;
  let timer = 0;
  function utter(kind, text, extra) {
    if (!text) return;
    queue.push({ kind, text, ...extra });
    if (!playing) next();
  }
  function next() {
    playing = queue.shift() || null;
    if (!playing) return;
    playing.t = clock();
    heard.push(playing);
    timer = setTimeout(next, words(playing.text) * msPerWord());
  }
  function interrupt() {
    clearTimeout(timer);
    const u = playing;
    playing = null;
    if (u) {
      const n = Math.ceil((clock() - u.t) / msPerWord());
      if (n < words(u.text)) {
        const end = n ? [...sounds(u.text).matchAll(WORD)][n - 1] : null;
        Object.assign(u, { full: u.text, text: end ? u.text.slice(0, end.index + end[0].length) : '', cut: true });
      }
    }
    lost.push(...queue.splice(0).map((q) => ({ ...q, t: clock() })));
  }
  const idle = () => !playing && !queue.length;

  // ---------- focus, forms mode and the virtual cursor ----------
  let mode = 'virtual';
  let cursor = null; // { el, text, pos }: where the virtual cursor is, and how to find it again after a redraw
  let lastDialog = null;
  let lastKey = { key: '', t: -1e9 };
  const posOf = (el) => el?.closest?.('[role="article"]')?.getAttribute('aria-posinset') ?? null;
  const ids = new WeakMap();
  let lastId = 0;
  const idOf = (el) => ids.get(el) ?? ids.set(el, `#${++lastId}`).get(el);
  const via = (key) => lastKey.key === key && clock() - lastKey.t < 300;

  addEventListener('keydown', (e) => {
    if (/^(Shift|Alt|Control|Meta|CapsLock)$/.test(e.key)) return;
    lastKey = { key: e.key, t: clock() };
    interrupt();
  }, true);

  function dialogEntry(dlg) {
    const first = (sel, ok) => [...dlg.querySelectorAll(sel)].find((x) => ok(x) && reachable(x) && textOf(x));
    const h = first('h1, h2, h3, h4, h5, h6, [role="heading"]', (x) => role(x) === 'heading');
    const p = first('p, [role="paragraph"]', (x) => role(x) === 'paragraph');
    return [`${name(dlg, 'dialog')}, ${dlg.matches('dialog:modal, [aria-modal="true"]') ? 'modal dialog' : 'dialog'}`, h && textOf(h), p && textOf(p)];
  }
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (el === document.body || !reachable(el)) return;
    interrupt();
    const dlg = el.closest(DIALOG);
    const pre = dlg && dlg !== lastDialog ? dialogEntry(dlg) : [];
    lastDialog = dlg;
    const was = mode;
    if (!isEdit(el)) mode = 'virtual';
    else if (settings.forms === 'auto' || via('Enter') || (settings.forms === 'semi' && via('Tab'))) mode = 'forms';
    const text = speak(el);
    cursor = { el, text, pos: posOf(el) };
    utter('focus', [...pre, text, description(el)].filter(Boolean).join(', ') + (mode === 'forms' && was !== 'forms' ? ' [forms mode on]' : ''),
      { key: `${text}@${cursor.pos ?? idOf(el)}` });
  }, true);
  document.addEventListener('focusout', (e) => { if (!lastDialog?.contains(e.relatedTarget)) lastDialog = null; }, true);

  // ---------- live regions ----------
  const known = new WeakSet();
  new MutationObserver((recs) => {
    const say = new Set();
    for (const rec of recs) {
      for (const n of rec.addedNodes) {
        if (n.nodeType !== 1) continue;
        for (const a of [n, ...n.querySelectorAll('[role="alert"]')]) if (a.matches('[role="alert"]')) say.add(a);
      }
      if (rec.type === 'attributes') continue;
      const reg = (rec.target.nodeType === 3 ? rec.target.parentElement : rec.target)?.closest?.(LIVE);
      if (reg && known.has(reg)) say.add(reg);
    }
    for (const reg of say) if (reachable(reg)) utter('live', textOf(reg), { by: reg.closest('#jawde-root, #jawde-dialog') ? 'jawde' : 'page' });
    for (const reg of document.querySelectorAll(LIVE)) if (!known.has(reg) && reachable(reg)) known.add(reg);
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['open', 'hidden', 'inert', 'aria-hidden', 'style', 'class'] });

  // ---------- keys ----------
  let keys = 0;
  const NAMES = { down: 'ArrowDown', up: 'ArrowUp', enter: 'Enter', escape: 'Escape', tab: 'Tab', home: 'Home', end: 'End', alt: 'Alt', shift: 'Shift', ctrl: 'Control' };
  function toPage(cmd) {
    const mods = cmd.split('+');
    const k = mods.pop();
    const key = NAMES[k] || (mods.includes('shift') ? k.toUpperCase() : k);
    if (typeof window.__jawsKey === 'function') return window.__jawsKey([...mods.map((m) => NAMES[m]), key].join('+'));
    const t = document.activeElement || document.body;
    const init = {
      key, code: /^[a-z]$/.test(k) ? `Key${k.toUpperCase()}` : /^\d$/.test(k) ? `Digit${k}` : key,
      altKey: mods.includes('alt'), shiftKey: mods.includes('shift'), ctrlKey: mods.includes('ctrl'), bubbles: true, cancelable: true, composed: true,
    };
    // A synthetic Tab moves nothing, so move focus as Chrome would.
    if (t.dispatchEvent(new KeyboardEvent('keydown', init)) && key === 'Tab') {
      const all = [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]')]
        .filter((x) => x.tabIndex >= 0 && !x.disabled && reachable(x) && x.checkVisibility());
      const i = all.indexOf(t);
      all.at(i < 0 ? (init.shiftKey ? -1 : 0) : (i + (init.shiftKey ? -1 : 1)) % all.length)?.focus();
    }
    t.dispatchEvent(new KeyboardEvent('keyup', init));
  }
  async function type(text) {
    if (mode !== 'forms') return false; // in virtual mode her letters are JAWS quick keys
    if (typeof window.__jawsType === 'function') await window.__jawsType(text);
    else document.execCommand('insertText', false, text);
    return true;
  }

  // Where the virtual cursor is in a fresh buffer: on the element, inside it, or the next thing after it.
  function at(buf) {
    if (!cursor) return -1;
    const { el } = cursor;
    if (!el.isConnected) return buf.findIndex((x) => x.text === cursor.text && posOf(x.el) === cursor.pos);
    const i = buf.findIndex((x) => x.el === el || el.contains(x.el));
    return i >= 0 ? i : buf.findIndex((x) => el.compareDocumentPosition(x.el) & Node.DOCUMENT_POSITION_FOLLOWING) - 0.5;
  }
  function land(x) {
    cursor = { el: x.el, text: x.text, pos: posOf(x.el) };
    if (settings.scroll) x.el.scrollIntoView({ block: 'nearest' });
    utter('cursor', x.text);
    return x;
  }
  function move(pred, dir, what) {
    const buf = buffer();
    let i = at(buf);
    if (i === -1 && dir < 0) i = buf.length;
    for (let j = dir > 0 ? Math.floor(i) + 1 : Math.ceil(i) - 1; j >= 0 && j < buf.length; j += dir) if (pred(buf[j])) return land(buf[j]);
    utter('cursor', dir > 0 ? `No more ${what}` : `No previous ${what}`);
    return null;
  }
  const QUICK = {
    h: [(x) => x.role === 'heading', 'headings'],
    b: [(x) => x.role === 'button', 'buttons'],
    e: [(x) => EDIT.has(x.role), 'edits'],
    o: [(x) => x.role === 'article', 'articles'],
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [String(n), [(x) => x.role === 'heading' && x.level === n, `headings at level ${n}`]])),
  };
  // Enter in virtual mode: forms mode on an edit box, a click on a control, else the key goes to the page.
  function enter() {
    const el = cursor?.el.isConnected ? cursor.el : null;
    if (isEdit(el)) {
      lastKey = { key: 'Enter', t: clock() };
      if (document.activeElement !== el) el.focus();
      if (mode !== 'forms') { mode = 'forms'; utter('mode', '[forms mode on]'); }
      return null;
    }
    if (el && CLICK.has(role(el))) return void el.click();
    return toPage('enter');
  }
  // Every key she presses goes through here and is counted. `later` presses it after that many ms, for a key
  // that may load a new page and so must come after a task has reported.
  function press(cmd, later) {
    keys++;
    cmd = cmd.toLowerCase();
    if (later) return void setTimeout(() => act(cmd), later);
    return act(cmd);
  }
  function act(cmd) {
    interrupt();
    if (cmd.startsWith('alt+shift+')) return toPage(cmd);
    if (cmd === 'control') return null;
    if (cmd === 'insert+down') return sayAll();
    if (cmd === 'insert+f6') return buffer({ whole: true }).filter((x) => x.role === 'heading').map((x) => `${x.name} : ${x.level}`);
    if (cmd === 'insert+f7') return buffer({ whole: true }).filter((x) => x.role === 'link').map((x) => x.name);
    if (mode === 'forms') {
      if (cmd !== 'escape') return toPage(cmd);
      mode = 'virtual';
      utter('mode', '[forms mode off]');
      return null;
    }
    if (cmd === 'enter') return enter();
    if (/^(escape|(shift\+)?tab)$/.test(cmd)) return toPage(cmd);
    const back = cmd.startsWith('shift+');
    const q = QUICK[back ? cmd.slice(6) : cmd];
    if (q) return move(q[0], back ? -1 : 1, q[1]);
    if (cmd === 'down' || cmd === 'up') return move(() => true, cmd === 'down' ? 1 : -1, 'text');
    if (cmd === 'ctrl+home' || cmd === 'ctrl+end') {
      const buf = buffer();
      const x = buf[cmd === 'ctrl+home' ? 0 : buf.length - 1];
      return x ? land(x) : null;
    }
    throw new Error(`unknown JAWS command ${cmd}`);
  }
  // Say All from the cursor; JAWS reads on until a key stops it. `until` and `within` shorten what is spoken and
  // returned, for measuring: stop before the next heading at that level or higher, or at the element's end.
  function sayAll({ until = 0, within = null } = {}) {
    interrupt();
    const buf = buffer();
    const i = Math.max(0, Math.ceil(at(buf)));
    const lines = [];
    for (let j = i; j < buf.length; j++) {
      if (until && j > i && buf[j].role === 'heading' && buf[j].level <= until) break;
      if (within && !within.contains(buf[j].el)) break;
      lines.push(buf[j].text);
    }
    const text = lines.join(' / ');
    utter('sayall', text);
    return { text, words: words(text) };
  }

  // ---------- what counts as being told twice ----------
  // claude.ai's status strings and JAWDE's words, grouped by the event they tell.
  const MEANING = [
    ['responding', /claude is responding|^replying\./i],
    ['working', /still creating a response|still working|checking for a response/i],
    ['finished', /claude finished the response|^reply ready/i],
    ['stopped', /response was interrupted|^stopped\./i],
    ['failed', /stopped with an error|couldn.t finish this response/i],
    ['waiting', /^waiting\./i],
    ['dictating', /^dictating\./i],
    ['dictation off', /^dictation off\./i],
  ];
  const SAME_EVENT_MS = 20000; // under JAWDE's 30 s "Still working." nudge, so each nudge is its own event
  function doubles(list) {
    const last = new Map();
    let n = 0;
    for (const h of list) {
      if (h.kind === 'sayall' || !h.text) continue;
      const g = MEANING.find(([, re]) => re.test(h.text))?.[0];
      for (const [k, ms] of [[g, SAME_EVENT_MS], [h.kind === 'focus' && h.key, 2000]]) {
        if (!k) continue;
        if (last.has(k) && h.t - last.get(k) < ms) n++;
        last.set(k, h.t);
      }
    }
    return n;
  }

  // ---------- scored tasks ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, ms = 10000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) { const v = fn(); if (v) return v; }
    return null;
  }
  // Wait while she hears `n` words of what is playing, or all of it.
  const listen = (n = Infinity, ms = 8000) => until(() => idle() || (playing && clock() - playing.t >= n * msPerWord()), ms);
  const busy = () => !!document.querySelector('[data-is-streaming="true"]') || [...document.querySelectorAll('button[aria-label="Stop response" i]')].some((b) => b.checkVisibility());
  const replyOf = (el) => { const a = el?.closest?.('[role="article"]'); return a?.querySelector('[data-testid="assistant-message"]') ? a : null; };
  const onReply = () => replyOf(document.activeElement) && document.activeElement;
  const newest = (a) => !!a && a.getAttribute('aria-posinset') === a.getAttribute('aria-setsize');
  const inBox = () => isEdit(document.activeElement) && reachable(document.activeElement);
  const prompts = { ask: 'Reply with one short sentence about tea, under a heading.', stop: 'Write a 600 word story about a lighthouse keeper.' };
  // Outside Auto, focus put on an edit box leaves forms mode off; she hears "edit" and presses Enter.
  function forms(row) {
    if (mode === 'forms' || !inBox()) return;
    press('enter');
    row.needs = `Enter for forms mode (${settings.forms})`;
  }
  async function write(row, text) {
    await until(inBox, 1500);
    forms(row);
    if (await type(text)) return true;
    row.why = 'typed with forms mode off: her letters went to JAWS';
    return false;
  }
  async function uncounted(fn) { const k = keys; await fn(); keys = k; }

  const TASKS = {
    // From reading somewhere on the page to typing a message.
    async message(row) {
      await uncounted(async () => { document.activeElement?.blur(); mode = 'virtual'; cursor = null; });
      await press('alt+shift+m');
      await until(inBox, 1500);
      forms(row);
      row.ok = inBox() && mode === 'forms';
    },
    // Type, send, Alt+Shift+L while Claude replies, then Say All through the reply and Control.
    async ask(row) {
      await press('alt+shift+m');
      if (!(await write(row, prompts.ask))) return;
      await press('enter');
      if (!(await until(busy, 15000))) return void (row.why = 'Enter did not send');
      const k = keys;
      let doneAt = 0;
      await press('alt+shift+l');
      const on = await until(() => { if (!doneAt && !busy()) doneAt = performance.now(); return onReply(); }, 120000);
      row.toReply = keys - k;
      if (!on) return void (row.why = 'never landed on a reply');
      if (!doneAt) return void (row.why = 'landed while Claude was still replying');
      row.landMs = Math.round(performance.now() - doneAt);
      const art = replyOf(on);
      if (!newest(art)) return void (row.why = `landed on message ${art.getAttribute('aria-posinset')} of ${art.getAttribute('aria-setsize')}`);
      const buf = buffer();
      const from = Math.max(0, Math.ceil(at(buf)));
      const end = buf.findIndex((x, j) => j > from && !art.contains(x.el));
      const part = buf.slice(from, end < 0 ? buf.length : end);
      await press('insert+down');
      await sleep(words(part.map((x) => x.text).join(' ')) * msPerWord() + 150);
      await press('control');
      const read = heard.findLast((h) => h.kind === 'sayall')?.text || '';
      row.replyWords = part.slice(1).filter((x) => /^(text|heading|list)$/.test(x.role) && read.includes(x.text)).reduce((s, x) => s + words(x.text), 0);
      row.ok = row.replyWords > 3 && mode === 'virtual';
      if (!row.ok) row.why = 'Say All read nothing of the reply beyond its heading';
    },
    // From the latest reply, Shift+2 back to the first message and 2 forward again, hearing the start of each.
    async step(row) {
      await press('alt+shift+l');
      const size = +(replyOf(await until(onReply, 4000))?.getAttribute('aria-setsize') || 0);
      await listen();
      const walk = async (cmd) => {
        const seen = [];
        for (let x; seen.length < 100 && (x = press(cmd))?.el; await listen(2)) seen.push(posOf(x.el));
        return seen.filter(Boolean).map(Number);
      };
      const back = await walk('shift+2');
      const fwd = await walk('2');
      const all = new Set([...back, ...fwd]);
      row.reach = `${all.size} of ${size}`;
      const steady = (xs, d) => xs.every((p, i) => !i || p - xs[i - 1] === d);
      row.ok = all.size === size && steady(back, -1) && steady(fwd, 1) && fwd.at(-1) === size;
      if (!row.ok) row.why = `back ${back.join(' ')}; forward ${fwd.join(' ')}`;
    },
    // Plain JAWS from the message box to the newest reply: Escape, then Shift+2 or Shift+O, whichever is fewer.
    async baseline(row) {
      await uncounted(async () => { await press('alt+shift+m'); await until(inBox, 1500); forms({}); });
      const box = { ...cursor };
      // Moving the virtual cursor leaves focus in the box, so each route starts from there in forms mode.
      const route = async (quick, there) => {
        [cursor, mode] = [{ ...box }, 'forms'];
        const k = keys;
        await press('escape');
        for (let i = 0; i < 60 && !there(); i++) if (!press(quick)?.el) break;
        return there() ? keys - k : Infinity;
      };
      const reply = () => newest(replyOf(cursor?.el));
      row.viaHeadings = await route('shift+2', () => reply() && role(cursor.el) === 'heading');
      row.viaArticles = await route('shift+o', () => reply() && role(cursor.el) === 'article');
      row.keys = Math.min(row.viaHeadings, row.viaArticles);
      row.blind = 'when the reply finished';
      row.ok = row.keys < Infinity;
    },
    // Alt+Shift+C, then Enter on the first chat. Enter may load a new page, which ends this model too, so it is
    // pressed after the row reports, and the `landed` task, run on the page that opens, checks where she is.
    async chats(row) {
      await press('alt+shift+c');
      const first = await until(() => document.activeElement?.matches('#jawde-dialog[open] a[href^="/chat/"]') && document.activeElement, 8000);
      await listen();
      if (!first) return void (row.why = 'no chat to pick');
      sessionStorage.setItem('jaws:picked', first.getAttribute('href'));
      row.picked = first.textContent;
      row.ok = heard.some((h) => /recent chats|\bchats?\./i.test(h.text));
      if (!row.ok) row.why = 'she never heard that this is the chats list';
      row.then = 'enter';
    },
    async landed(row) {
      const want = sessionStorage.getItem('jaws:picked');
      const on = await until(onReply, 10000);
      row.ok = !!on && location.pathname === want && newest(replyOf(on));
      if (!row.ok) row.why = `wanted ${want}, on ${location.pathname} at ${on ? speak(on) : 'no reply'}`;
    },
    async projects(row) {
      await press('alt+shift+p');
      const first = await until(() => document.activeElement?.matches('#jawde-dialog[open] a[href^="/project/"]') && document.activeElement, 8000);
      await listen();
      if (!first) return void (row.why = 'no project to pick');
      sessionStorage.setItem('jaws:picked', first.getAttribute('href'));
      row.picked = first.textContent;
      row.ok = true;
      row.then = 'enter';
    },
    async project(row) {
      const want = sessionStorage.getItem('jaws:picked');
      await until(() => location.pathname === want, 8000);
      await press('alt+shift+m');
      await until(inBox, 1500);
      forms(row);
      row.ok = location.pathname === want && inBox() && mode === 'forms';
    },
    async help(row) {
      const before = document.activeElement;
      await press('alt+shift+h');
      await until(() => document.querySelector('#jawde-dialog[open]'), 2000);
      await listen();
      const entry = heard.some((h) => /JAWDE keys, modal dialog/.test(h.text));
      await press('escape');
      const closed = await until(() => !document.querySelector('#jawde-dialog[open]'), 1500);
      row.ok = entry && !!closed && document.activeElement === before;
      if (!row.ok) row.why = !entry ? 'she never heard the help open' : !closed ? `Escape left it open${typeof window.__jawsKey === 'function' ? '' : ' (synthetic keys cannot close a <dialog>)'}` : 'focus did not go back';
    },
    async stop(row) {
      await press('alt+shift+m');
      if (!(await write(row, prompts.stop))) return;
      await press('enter');
      await until(busy, 15000);
      await sleep(1500);
      await press('alt+shift+x');
      await until(() => !busy(), 5000);
      await sleep(1200);
      row.ok = !busy();
    },
    // Start and stop dictation, then Enter sends what she said.
    async dictate(row) {
      row.button = !![...document.querySelectorAll('button[aria-label="Dictate" i]')].find(reachable);
      await press('alt+shift+d');
      await sleep(400);
      await listen();
      await press('alt+shift+d');
      await sleep(400);
      await listen();
      forms(row);
      await press('enter');
      row.ok = row.button && !!(await until(busy, 3000));
      if (!row.ok) row.why = row.button ? 'Enter did not send' : 'no Dictate button';
    },
  };

  const results = [];
  async function task(id) {
    const row = { task: id, forms: settings.forms, ok: false };
    const n = heard.length;
    const l = lost.length;
    const k = keys;
    const start = performance.now();
    try { await TASKS[id](row); } catch (e) { row.error = String(e); }
    row.ms = Math.round(performance.now() - start);
    await until(idle, 10000);
    if (row.then) press(row.then, 100);
    row.keys ??= keys - k;
    const said = heard.slice(n).filter((h) => h.kind !== 'sayall');
    const dropped = lost.slice(l).filter((h) => h.kind !== 'sayall');
    row.wordsHeard = said.reduce((s, h) => s + words(h.text), 0);
    row.jawdeWords = said.filter((h) => h.by === 'jawde').reduce((s, h) => s + words(h.text), 0);
    row.cut = said.filter((h) => h.cut).length;
    row.lost = dropped.length;
    row.jawdeMissed = said.filter((h) => h.by === 'jawde' && h.cut).length + dropped.filter((h) => h.by === 'jawde').length;
    row.doubles = doubles(said);
    row.heard = [...said.map((h) => `${h.kind}${h.cut ? ' (cut)' : ''}: ${h.text}`), ...dropped.map((h) => `lost ${h.kind}: ${h.text}`)];
    results.push(row);
    return row;
  }
  const report = () => results.map(({ heard: _, picked, button, then, ...r }) => r);

  window.__jaws = {
    heard, lost, settings, buffer, press, type, sayAll, speak, role, name, reachable, doubles, idle, task, tasks: Object.keys(TASKS), results, report,
    get mode() { return mode; }, get keys() { return keys; },
  };
})();
