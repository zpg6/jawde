// JAWDE: makes claude.ai simple to drive with the JAWS screen reader.
// Adds one heading per message, a short set of Alt+Shift keys, spoken status
// while Claude replies, and plain lists of chats and projects.
(() => {
  'use strict';
  if (document.getElementById('jawde-root')) return;

  // claude.ai markup changes often. Every page hook lives here so a fix is one line.
  const SEL = {
    user: '[data-testid="user-message"]',
    // A reply turn, else its text block. The outermost match wins, so one turn is one message.
    claude: '[data-testid="assistant-message"], div[data-is-streaming], .font-claude-response, .font-claude-message',
    // The reply text without claude.ai's hidden heading or the thinking toggle.
    claudeText: '.font-claude-response, .font-claude-message',
    streaming: '[data-is-streaming="true"]',
    // claude.ai's own hidden heading on each message, reused so JAWS does not hear two.
    nativeHeading: /^(you said|claude (responded|said))\b/i,
    title: '[data-testid="page-header"]',
    composer: [
      '[data-testid="chat-input"]',
      'div.ProseMirror[contenteditable="true"]',
      '[contenteditable="true"][aria-label*="prompt" i]',
      '[data-testid="chat-input"]',
      'fieldset [contenteditable="true"]',
      'main [contenteditable="true"]',
      'main textarea',
    ],
    // Per-message toolbars and promos that crowd the virtual cursor. Simple mode makes them inert.
    clutter: [
      '[data-testid="action-bar-copy"]',
      '[data-testid="action-bar-retry"]',
      '[data-testid="message-actions"]',
    ],
  };
  const TESTID = { send: 'send-button', stop: 'stop-button', dictate: 'dictation-button' };
  const LABEL = {
    send: [/^send( message)?$/i],
    stop: [/^stop( response| generating| claude)?$/i],
    dictate: [/dictat/i, /speech to text/i, /^(start|stop) (recording|voice input)/i],
  };

  const KEYS = new Map(globalThis.JAWDE_KEYS.map((k) => [k.code, k]));
  const SETTINGS_KEY = 'jawde:settings';
  const settings = Object.assign({ autoRead: true, simple: true, panelOpen: true },
    JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
  const save = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

  const ours = (n) => !!n.closest?.('#jawde-root, .jawde-msg-h, #jawde-dialog');
  const visible = (el) => !!el && el.isConnected && el.getClientRects().length > 0;
  const h = (tag, { attrs = {}, ...props } = {}, ...kids) => {
    const el = Object.assign(document.createElement(tag), props);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    el.append(...kids);
    return el;
  };

  // ---------- speech ----------
  const polite = h('div', { className: 'jawde-sr', attrs: { 'aria-live': 'polite', 'aria-atomic': 'true', role: 'status' } });
  const assertive = h('div', { className: 'jawde-sr', attrs: { 'aria-live': 'assertive', 'aria-atomic': 'true' } });
  const log = h('ol', { id: 'jawde-log', hidden: true });
  let speakTimer;
  function say(text, urgent = false) {
    const region = urgent ? assertive : polite;
    polite.textContent = assertive.textContent = '';
    clearTimeout(speakTimer);
    // JAWS only speaks a live region when its text changes after it is in the page.
    speakTimer = setTimeout(() => { region.textContent = text; }, 60);
    log.append(h('li', { textContent: text }));
    while (log.childElementCount > 50) log.firstElementChild.remove();
  }

  // ---------- page reading ----------
  function messages() {
    const all = [...document.querySelectorAll(`${SEL.user}, ${SEL.claude}`)].filter((el) => !ours(el));
    return all
      .filter((el) => !all.some((o) => o !== el && o.contains(el)))
      .map((el) => ({ el, claude: el.matches(SEL.claude) || !!el.querySelector(SEL.claude) }));
  }
  const busy = () => !!document.querySelector(SEL.streaming) || !!button('stop');

  function composer() {
    for (const s of SEL.composer) {
      const el = [...document.querySelectorAll(s)].find((e) => visible(e) && !ours(e));
      if (el) return el;
    }
    return null;
  }

  function button(kind) {
    const all = [...document.querySelectorAll('button, [role="button"]')].filter((b) => !ours(b) && visible(b));
    const byId = all.find((b) => b.dataset.testid === TESTID[kind]);
    if (byId) return byId;
    for (const re of LABEL[kind]) {
      const b = all.find((b) => re.test((b.getAttribute('aria-label') || b.title || b.textContent || '').trim()));
      if (b) return b;
    }
    return null;
  }

  // Reply text without buttons, icons or hidden bits, keeping paragraph breaks.
  function textOf(el) {
    const parts = el.matches(SEL.claudeText) ? [el] : [...el.querySelectorAll(SEL.claudeText)];
    if (parts.length > 1) return parts.map(textOf).join('\n\n');
    const copy = (parts[0] || el).cloneNode(true);
    copy.querySelectorAll('button, svg, style, script, [aria-hidden="true"], .jawde-sr').forEach((n) => n.remove());
    const box = h('div', { className: 'jawde-measure' }, copy);
    root.append(box);
    const text = box.innerText.replace(/\n{3,}/g, '\n\n').trim();
    box.remove();
    return text;
  }

  const pageTitle = () => document.querySelector(SEL.title)?.innerText.split('\n')[0].trim()
    || document.title.replace(/\s*[-|–]\s*Claude\s*$/i, '').replace(/^Claude$/, '').trim();
  function place() {
    const p = location.pathname;
    if (p === '/new' || p === '/') return { kind: 'new', text: 'New chat' };
    if (p.startsWith('/chat/')) return { kind: 'chat', text: `Chat: ${pageTitle() || 'untitled'}` };
    if (p.startsWith('/project/')) return { kind: 'project', id: p.split('/')[2], text: `Project: ${projectName() || pageTitle()}` };
    if (p.startsWith('/projects')) return { kind: 'projects', text: 'Projects page' };
    if (p.startsWith('/recents')) return { kind: 'recents', text: 'Recent chats page' };
    return { kind: 'other', text: pageTitle() || 'Claude' };
  }
  const projectName = () => document.querySelector('main h1')?.textContent.trim();

  // ---------- structure: one level-2 heading per message ----------
  const headingFor = new WeakMap();
  let current = null;

  // claude.ai's own heading for a message: the nearest one in an ancestor that holds no other message.
  function nativeHeading(el, all) {
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      if (all.some((o) => o !== el && a.contains(o))) return null;
      const hd = [...a.querySelectorAll('h2, [role="heading"]')]
        .find((x) => !ours(x) && SEL.nativeHeading.test(x.textContent.trim()));
      if (hd) return hd;
    }
    return null;
  }

  function structure() {
    const list = messages();
    const els = list.map((m) => m.el);
    const keep = new Set();
    list.forEach((m) => {
      let hd = headingFor.get(m.el);
      if (!hd?.isConnected || (hd.classList.contains('jawde-msg-h') && hd.nextElementSibling !== m.el)) {
        if (hd?.classList.contains('jawde-msg-h')) hd.remove();
        hd = nativeHeading(m.el, els);
        if (!hd) {
          hd = h('h2', { className: 'jawde-msg-h jawde-sr', textContent: m.claude ? 'Claude said' : 'You said' });
          m.el.before(hd);
        }
        if (hd.getAttribute('tabindex') !== '-1') hd.setAttribute('tabindex', '-1');
        headingFor.set(m.el, hd);
      }
      keep.add(hd);
      // Headings inside a message sit below level 2 so the 2 key walks message to message.
      for (const inner of m.el.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
        if (inner === hd) continue;
        const lvl = String(Math.min(6, +inner.tagName[1] + 2));
        if (inner.getAttribute('aria-level') !== lvl) inner.setAttribute('aria-level', lvl);
      }
    });
    document.querySelectorAll('.jawde-msg-h').forEach((hd) => keep.has(hd) || hd.remove());
    return list;
  }

  function simplify() {
    const [find, on] = settings.simple ? [SEL.clutter.join(), true] : ['[data-jawde-inert]', false];
    for (const el of document.querySelectorAll(find)) {
      if (el.hasAttribute('data-jawde-inert') === on) continue;
      el.inert = on;
      el.toggleAttribute('data-jawde-inert', on);
    }
  }

  function mark(el) {
    current?.classList.remove('jawde-current');
    current = el;
    el.classList.add('jawde-current');
  }

  function focusMessage(m) {
    const hd = headingFor.get(m.el);
    if (!hd) return;
    mark(m.el);
    m.el.scrollIntoView({ block: 'start' });
    hd.focus();
  }

  // ---------- actions ----------
  const actions = {
    message() {
      const box = composer();
      if (!box) return say('There is no message box on this page. Press Alt Shift N for a new chat.', true);
      box.focus();
      if (box.isContentEditable) {
        const r = document.createRange();
        r.selectNodeContents(box);
        r.collapse(false);
        getSelection().removeAllRanges();
        getSelection().addRange(r);
      }
    },
    send() {
      if (busy()) return say('Claude is still replying. Press Alt Shift X to stop it first.', true);
      const b = button('send');
      if (!b) return say('Nothing to send. The message box is empty.', true);
      if (b.disabled || b.getAttribute('aria-disabled') === 'true') return say('Nothing to send yet.', true);
      b.click();
    },
    dictate() {
      const b = button('dictate');
      if (!b) {
        actions.message();
        return say('Claude dictation is not available here. You are in the message box. Press Windows key plus H to dictate with Windows voice typing.', true);
      }
      const before = (b.getAttribute('aria-label') || b.textContent).trim();
      b.click();
      setTimeout(() => {
        const after = button('dictate');
        const label = after && (after.getAttribute('aria-label') || after.textContent).trim();
        say(label && label !== before ? `${label}.` : 'Dictation button pressed.', true);
      }, 400);
    },
    latest() {
      const list = structure();
      const m = list.findLast((x) => x.claude);
      if (!m) return say(list.length ? 'Claude has not replied yet.' : 'No messages in this chat yet.', true);
      focusMessage(m);
    },
    read() {
      const m = messages().findLast((x) => x.claude);
      if (!m) return say('Claude has not replied yet.', true);
      say((busy() ? 'Claude is still replying. So far: ' : '') + textOf(m.el), true);
    },
    prev() { step(-1); },
    next() { step(1); },
    stop() {
      const b = button('stop');
      if (!b) return say('Claude is not replying right now.', true);
      b.click();
      say('Stopped.', true);
    },
    newChat() { go('/new'); },
    chats() { chooser('chats'); },
    projects() { chooser('projects'); },
    where() {
      const n = messages().length;
      const parts = [place().text, n ? `${n} message${n === 1 ? '' : 's'}` : 'no messages yet',
        busy() ? 'Claude is replying' : 'Claude is ready', `auto-read is ${settings.autoRead ? 'on' : 'off'}`];
      say(parts.join('. ') + '.', true);
    },
    autoRead() {
      settings.autoRead = !settings.autoRead;
      save();
      renderToggles();
      say(`Auto-read ${settings.autoRead ? 'on. New replies will be read aloud.' : "off. Press Alt Shift L to go to Claude's reply."}`, true);
    },
    simple() {
      settings.simple = !settings.simple;
      save();
      renderToggles();
      simplify();
      say(`Simple mode ${settings.simple ? 'on' : 'off'}.`, true);
    },
    panel() { panel.querySelector('.jawde-buttons button').focus(); },
    help() { openHelp(); },
  };

  function step(dir) {
    const list = structure();
    if (!list.length) return say('No messages in this chat yet.', true);
    const at = document.activeElement;
    let i = list.findIndex((m) => headingFor.get(m.el) === at || m.el.contains(at));
    if (i < 0) i = list.findIndex((m) => m.el === current);
    const j = i < 0 ? (dir < 0 ? list.length - 1 : 0) : i + dir;
    if (j < 0) return say('This is the first message.', true);
    if (j >= list.length) return say('This is the last message.', true);
    focusMessage(list[j]);
  }

  function go(path) {
    closeDialog();
    // Use the app's own link when there is one so the page does not reload.
    const link = [...document.querySelectorAll(`a[href="${path}"]`)].find((a) => !ours(a));
    if (link) link.click();
    else location.assign(path);
  }

  // ---------- chats and projects lists ----------
  async function api(path) {
    const r = await fetch(`/api${path}`, { credentials: 'include', headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json();
  }
  let orgPromise;
  function org() {
    const cookie = document.cookie.match(/(?:^|;\s*)lastActiveOrg=([^;]+)/)?.[1];
    if (cookie) return Promise.resolve(decodeURIComponent(cookie));
    orgPromise ||= api('/organizations').then((orgs) => orgs[0].uuid);
    return orgPromise;
  }

  const ago = (iso) => {
    const s = (Date.now() - Date.parse(iso)) / 1000;
    if (!(s >= 0)) return '';
    for (const [unit, n] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
      const v = Math.floor(s / n);
      if (v >= 1) return `${v} ${unit}${v > 1 ? 's' : ''} ago`;
    }
    return 'just now';
  };

  // Links the page already shows, for when the API cannot be reached.
  function pageLinks(pattern) {
    const seen = new Map();
    for (const a of document.querySelectorAll('a[href]')) {
      if (ours(a)) continue;
      const path = new URL(a.href, location.href).pathname;
      const name = (a.getAttribute('aria-label') || a.textContent).trim().replace(/\s+/g, ' ');
      if (pattern.test(path) && name && !seen.has(path)) seen.set(path, { path, name, note: '' });
    }
    return [...seen.values()];
  }

  async function chatItems(all) {
    const here = place();
    const inProject = here.kind === 'project' && !all;
    try {
      const o = await org();
      const rows = inProject
        ? await api(`/organizations/${o}/projects/${here.id}/conversations?limit=100`)
          .catch(() => api(`/organizations/${o}/chat_conversations?limit=200`).then((r) => r.filter((c) => c.project_uuid === here.id)))
        : await api(`/organizations/${o}/chat_conversations?limit=100`);
      return {
        title: inProject ? `Chats in ${here.text.replace(/^Project: /, '')}` : 'Recent chats',
        inProject,
        items: rows.map((c) => ({
          path: `/chat/${c.uuid}`,
          name: c.name || 'Untitled chat',
          note: [!inProject && c.project?.name && `in ${c.project.name}`, ago(c.updated_at)].filter(Boolean).join(', '),
        })),
      };
    } catch {
      return { title: 'Chats on this page', inProject, items: pageLinks(/^\/chat\/[\w-]+$/) };
    }
  }

  async function projectItems() {
    try {
      const o = await org();
      const rows = await api(`/organizations/${o}/projects`);
      return {
        title: 'Projects',
        items: rows.filter((p) => !p.archived_at)
          .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
          .map((p) => ({ path: `/project/${p.uuid}`, name: p.name, note: ago(p.updated_at) })),
      };
    } catch {
      return { title: 'Projects on this page', items: pageLinks(/^\/project\/[\w-]+$/) };
    }
  }

  // ---------- dialog ----------
  const dialog = h('dialog', { id: 'jawde-dialog', attrs: { 'aria-labelledby': 'jawde-dialog-title' } });
  dialog.addEventListener('close', () => { restoreTo?.isConnected && restoreTo.focus(); restoreTo = null; });
  let restoreTo = null;

  function openDialog(title, ...body) {
    if (!dialog.open) restoreTo = document.activeElement;
    dialog.replaceChildren(
      h('h1', { id: 'jawde-dialog-title', textContent: title }),
      ...body,
      h('button', { type: 'button', className: 'jawde-close', textContent: 'Close', onclick: closeDialog }),
    );
    if (!dialog.open) dialog.showModal();
  }
  function closeDialog() { if (dialog.open) dialog.close(); }

  async function chooser(kind, all = false) {
    say(kind === 'projects' ? 'Loading projects.' : 'Loading chats.');
    const data = kind === 'projects' ? await projectItems() : await chatItems(all);
    const list = h('ul', { className: 'jawde-list', attrs: { 'aria-label': data.title } });
    const count = h('p', { attrs: { role: 'status' } });
    const filter = h('input', { type: 'search', id: 'jawde-filter', autocomplete: 'off' });
    const extra = [];
    if (kind === 'chats' && data.inProject) {
      extra.push(h('button', { type: 'button', textContent: 'Show all chats', onclick: () => chooser('chats', true) }));
    }
    if (kind === 'projects' || data.inProject) {
      extra.push(h('button', { type: 'button', textContent: 'Start a new chat', onclick: () => go('/new') }));
    }
    const fill = () => {
      const q = filter.value.trim().toLowerCase();
      const shown = data.items.filter((it) => !q || it.name.toLowerCase().includes(q));
      list.replaceChildren(...shown.map((it) => h('li', {},
        h('a', { href: it.path, textContent: it.name, onclick: (e) => { e.preventDefault(); go(it.path); } }),
        it.note ? h('span', { className: 'jawde-note', textContent: `, ${it.note}` }) : '')));
      count.textContent = shown.length ? `${shown.length} ${kind === 'projects' ? 'project' : 'chat'}${shown.length === 1 ? '' : 's'}.`
        : q ? 'Nothing matches.' : `No ${kind} found.`;
    };
    filter.addEventListener('input', fill);
    fill();
    // The filter sits just before the list, so Shift+Tab from the first chat reaches it.
    openDialog(data.title,
      h('label', { htmlFor: 'jawde-filter', textContent: 'Filter by name ' }), filter,
      count, list,
      ...extra);
    (list.querySelector('a') || filter).focus();
  }

  function openHelp() {
    const items = globalThis.JAWDE_KEYS.map((k) => h('li', { textContent: `Alt Shift ${k.key}: ${k.help}` }));
    openDialog('JAWDE keys',
      h('p', { textContent: 'Every JAWDE command is Alt plus Shift plus one key. They work in the message box and while reading.' }),
      h('ul', {}, ...items),
      h('h2', { textContent: 'Reading a conversation' }),
      h('ul', {},
        h('li', { textContent: 'Each message starts with a level 2 heading, "You said" or "Claude said". Press 2 to jump to the next message and Shift+2 for the previous one.' }),
        h('li', { textContent: 'Insert+F6 lists all the headings, so it works as a list of the messages.' }),
        h('li', { textContent: 'After Alt Shift L, press Down Arrow to read the reply line by line, or Insert+Down Arrow to read it all.' }),
        h('li', { textContent: 'Press Control to stop speech. Press Escape to close this help.' }),
        h('li', { textContent: 'If JAWS ever swallows one of these keys, press Insert+3 first to pass the next key through.' })));
    dialog.querySelector('p').tabIndex = -1;
    dialog.querySelector('p').focus();
  }

  // ---------- panel (the visible strip the helper can see) ----------
  const panel = h('section', { id: 'jawde-panel', attrs: { 'aria-labelledby': 'jawde-panel-title' } });
  const toggles = h('div', { className: 'jawde-toggles' });
  function renderToggles() {
    const box = (label, on, action) => h('label', {},
      h('input', { type: 'checkbox', checked: on, onchange: () => actions[action]() }), ` ${label}`);
    toggles.replaceChildren(
      box('Read replies aloud', settings.autoRead, 'autoRead'),
      box('Simple mode', settings.simple, 'simple'));
    panel.classList.toggle('jawde-closed', !settings.panelOpen);
  }
  panel.append(
    h('div', { className: 'jawde-bar' },
      h('h1', { id: 'jawde-panel-title', textContent: 'JAWDE' }),
      h('button', {
        type: 'button', className: 'jawde-hide', textContent: 'Hide panel', attrs: { 'aria-hidden': 'true', tabindex: '-1' },
        onclick: (e) => { settings.panelOpen = !settings.panelOpen; save(); renderToggles(); e.target.textContent = settings.panelOpen ? 'Hide panel' : 'Show panel'; },
      })),
    h('div', { className: 'jawde-buttons' }, ...globalThis.JAWDE_KEYS.map((k) => h('button', {
      type: 'button', attrs: { 'aria-keyshortcuts': `Alt+Shift+${k.code.replace(/^Key/, '')}`, 'data-action': k.action },
      onclick: () => actions[k.action](),
    }, k.label, h('kbd', { textContent: ` Alt+Shift+${k.key}` })))),
    toggles);
  renderToggles();
  if (!settings.panelOpen) panel.querySelector('.jawde-hide').textContent = 'Show panel';

  const root = h('div', { id: 'jawde-root' }, panel, polite, assertive, log);
  document.body.prepend(root);
  document.body.append(dialog);

  // ---------- keys ----------
  window.addEventListener('keydown', (e) => {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.repeat) return;
    const k = KEYS.get(e.code);
    if (!k) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    actions[k.action]();
  }, true);

  // ---------- watching the page ----------
  let wasBusy = busy();
  let busyPath = location.pathname;
  let lastNudge = 0;
  let lastPath = location.pathname;
  let pending = 0;

  function tick() {
    pending = 0;
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      setTimeout(arrived, 1500);
    }
    structure();
    simplify();
    const now = busy();
    if (now && !wasBusy) { lastNudge = Date.now(); busyPath = lastPath; say('Claude is replying.'); }
    if (now && Date.now() - lastNudge > 30000) { lastNudge = Date.now(); say('Claude is still working.'); }
    // A chat started from /new moves to /chat/<id> while Claude replies; any other move is a different chat.
    if (!now && wasBusy && (busyPath === lastPath || busyPath === '/new')) setTimeout(finished, 700);
    wasBusy = now;
  }

  function finished() {
    if (busy()) return;
    structure();
    const m = messages().findLast((x) => x.claude);
    if (!m) return;
    if (settings.autoRead) say(`Claude says: ${textOf(m.el)}`);
    else say("Claude finished replying. Press Alt Shift L to go to the reply.");
  }

  function arrived() {
    if (busy()) return;
    const here = place();
    const n = messages().length;
    const hint = here.kind === 'chat' ? (n ? 'Alt Shift L for the latest reply, Alt Shift M for the message box.' : '')
      : here.kind === 'project' ? 'Alt Shift M to start a chat in this project, Alt Shift C for its chats.'
      : here.kind === 'new' ? 'Alt Shift M for the message box.' : '';
    say(`${here.text}. ${n ? `${n} messages. ` : ''}${hint}`);
  }

  new MutationObserver((records) => {
    if (pending || records.every((r) => ours(r.target))) return;
    pending = setTimeout(tick, 250);
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-is-streaming', 'aria-label'] });
  setInterval(() => pending || tick(), 1000);
  tick();

  const greeted = sessionStorage.getItem('jawde:greeted');
  sessionStorage.setItem('jawde:greeted', '1');
  setTimeout(() => (greeted ? arrived() : say('JAWDE is ready. Press Alt Shift H for the list of keys.')), 2000);
})();
