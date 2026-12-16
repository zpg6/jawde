// JAWDE: makes claude.ai simple to drive with the JAWS screen reader.
// Eight Alt+Shift keys, a short word when something changes, and plain lists of chats and projects.
// JAWDE never moves focus on its own: only a key she pressed does.
(() => {
  'use strict';
  if (document.getElementById('jawde-root')) return;

  // claude.ai markup changes often. Every page hook lives here so a fix is one line.
  const SEL = {
    feed: '[role="feed"]',
    article: '[role="feed"] [role="article"]',
    user: '[data-testid="user-message"]',
    reply: '[data-testid="assistant-message"], div[data-is-streaming]',
    replyText: '.standard-markdown, .progressive-markdown, .font-claude-response, .font-claude-response-body',
    streaming: '[data-is-streaming="true"], [role="article"][aria-label="Currently streaming message"]',
    // Lists are tried in order, so the first entry wins over an edit box earlier in the page.
    composer: ['[data-testid="chat-input"]', 'div.ProseMirror[contenteditable="true"]', '[contenteditable="true"][aria-label*="prompt" i]', 'main textarea'],
    stop: ['button[aria-label="Stop response" i]'],
    // claude.ai's dictation button changes its name with its state.
    dictate: ['button[aria-label="Dictate" i]', 'button[aria-label="Stop dictation" i]', 'button[aria-label="Turn on microphone" i]',
      'button[aria-label^="Connecting" i]', 'button[aria-label^="Finishing dictation" i]'],
    title: '[data-testid="page-header"]',
    // A message's hidden heading is h2 or h3 depending on where the chat sits; JAWDE reads them all as level 2.
    heading: 'h2, h3, [role="heading"]',
    named: /^(you said|claude responded)/i,
  };
  // claude.ai's own spoken status. While it talks, JAWDE stays quiet.
  const NATIVE = {
    responding: /claude is responding|claude is thinking|still working on it|still creating a response|checking for a response/i,
    // Its wording changes between builds ("You stopped Claude's response", "…was interrupted."), so match the gist.
    finished: /claude finished|stopped|interrupted|couldn.t finish|with an error/i,
  };

  const KEYS = new Map(globalThis.JAWDE_KEYS.map((k) => [k.code, k]));
  const ours = (n) => !!n.closest?.('#jawde-root, #jawde-dialog');
  const shown = (el) => el.isConnected && !el.closest('[aria-hidden="true"], [inert]')
    && (el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : el.getClientRects().length > 0);
  const find = (sels) => {
    for (const sel of [].concat(sels)) {
      const el = [...document.querySelectorAll(sel)].find((x) => !ours(x) && shown(x));
      if (el) return el;
    }
    return null;
  };
  const h = (tag, { attrs = {}, ...props } = {}, ...kids) => {
    const el = Object.assign(document.createElement(tag), props);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    el.append(...kids);
    return el;
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- speech ----------
  // One live region, present from page load: JAWS only speaks regions it already knows.
  const live = h('div', { id: 'jawde-live', className: 'jawde-sr', attrs: { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' } });
  const said = h('span', { className: 'jawde-said' });
  const pressed = h('span', { className: 'jawde-key' });
  let token = 0;
  let held = null;
  function say(text) {
    said.textContent = text;
    // A modal list or a claude.ai menu hides everything else from JAWS; speak where she can hear it.
    const region = dialog.open ? dialogStatus : live;
    if (region === live && root.closest('[aria-hidden="true"]')) { held = text; return; }
    const t = ++token;
    region.textContent = '';
    setTimeout(() => { if (t === token) region.textContent = text; }, 50);
    // Clear later so reading from the top of the page never finds old words.
    if (region === live) setTimeout(() => { if (t === token) live.textContent = ''; }, 6000);
  }

  // ---------- the page ----------
  // The claude.ai popup or menu in her way: the one focus is in, or a visible one hiding the message box.
  function popup() {
    const a = document.activeElement;
    const sel = '[role="dialog"]:not([aria-modal="false"]), [role="alertdialog"], [role="menu"]';
    const inOne = a && !ours(a) && a.closest(sel);
    if (inOne) return inOne;
    const boxHidden = document.querySelector(SEL.composer[0])?.closest('[aria-hidden="true"], [inert]');
    return boxHidden ? [...document.querySelectorAll(sel)].find((d) => !ours(d) && shown(d)) || null : null;
  }
  // claude.ai is usable: nothing in her way, and on a chat page its message box is there.
  const usable = () => !popup() && (!!composer() || !/^\/(new|chat\/|project\/)/.test(location.pathname));
  const outermost = (els, sel) => els.filter((el) => !el.parentElement?.closest(sel));
  function units() {
    const arts = [...document.querySelectorAll(SEL.article)];
    const els = arts.length ? arts
      : outermost([...document.querySelectorAll(`${SEL.user}, ${SEL.reply}`)].filter((el) => !ours(el)), `${SEL.user}, ${SEL.reply}`);
    return els.map((el) => ({ el, reply: el.matches(SEL.reply) || !!el.querySelector(SEL.reply) }));
  }
  const busy = () => !!document.querySelector(SEL.streaming) || !!find(SEL.stop);
  const composer = () => find(SEL.composer);

  // claude.ai's hidden heading for a message: the nearest one in an ancestor that holds no other message.
  // Without one, the message itself is the target.
  function target(u, all) {
    for (let a = u.el; a && a !== document.body; a = a.parentElement) {
      if (a !== u.el && all.some((o) => o.el !== u.el && a.contains(o.el))) break;
      const hds = [...a.querySelectorAll(SEL.heading)].filter((x) => !ours(x) && !x.closest(`${SEL.replyText}, [aria-hidden="true"]`));
      const hd = hds.find((x) => SEL.named.test(x.textContent.trim())) || hds[0];
      if (hd) return hd;
    }
    return u.el;
  }

  function scroller(el) {
    for (let a = el; a; a = a.parentElement) {
      const { overflowY } = getComputedStyle(a);
      if (/(auto|scroll)/.test(overflowY) && a.scrollHeight > a.clientHeight) return a;
    }
    return document.scrollingElement;
  }

  // In a virtual list only nearby rows exist, so scroll to the end and wait for the last one.
  async function lastRowMounted() {
    const feed = document.querySelector(SEL.feed);
    if (!feed) return;
    const sc = scroller(feed);
    for (const end = Date.now() + 2000; Date.now() < end; await wait(50)) {
      sc.scrollTop = sc.scrollHeight;
      const rows = feed.querySelectorAll('[role="article"]');
      const last = rows[rows.length - 1];
      if (!last || !last.hasAttribute('aria-setsize') || last.getAttribute('aria-posinset') === last.getAttribute('aria-setsize')) return;
    }
  }

  let marked = null;
  // Focus even when it is already there: JAWS only follows a focus change.
  // then: what to do once focus is there. Focus already on el is moved off and back after a beat: a screen
  // reader hears nothing from focusing the same element again, and JAWS stays out of forms mode.
  function refocus(el, then) {
    if (!el.hasAttribute('tabindex') && !el.matches('a, button, input, textarea, [contenteditable]')) el.setAttribute('tabindex', '-1');
    if (document.activeElement !== el) return void (el.focus(), then?.());
    el.blur();
    // A key she presses meanwhile brings focus back at once, so the letter lands in the box.
    const back = () => { clearTimeout(t); removeEventListener('keydown', back, true); el.focus(); then?.(); };
    const t = setTimeout(back, 100);
    addEventListener('keydown', back, true);
  }

  // stamp: the key count when this was asked for. Any key since then means she has moved on.
  async function goToLatest(stamp = acts) {
    await lastRowMounted();
    if (stamp !== acts) return;
    const all = units();
    // Her own message is the newest and Claude isn't on it: it got no reply. She lands on it, where
    // claude.ai says why and offers Retry, never on an older answer that would sound like the new one.
    const failed = !!all.length && !all.at(-1).reply && !busy();
    const u = failed ? all.at(-1) : all.findLast((x) => x.reply);
    if (!u) return say('No reply yet.');
    const t = target(u, all);
    // A preview in the heading would be read twice, once on the heading and again in the reply.
    if (!failed && t.matches(SEL.heading) && t.textContent.trim().split(/\s+/).length > 6) t.setAttribute('aria-label', 'Claude responded');
    marked?.classList.remove('jawde-current');
    (marked = u.el).classList.add('jawde-current');
    u.el.scrollIntoView({ block: 'start' });
    refocus(t);
    if (failed) say('Your last message has no reply.');
    else said.textContent = 'On the latest reply.'; // for the helper; JAWS reads the heading itself
  }

  const pageTitle = () => find(SEL.title)?.innerText.split('\n')[0].trim()
    || document.title.replace(/\s*[-|–]\s*Claude\s*$/i, '').replace(/^Claude$/, '').trim();
  function place() {
    const p = location.pathname;
    if (p === '/new' || p === '/') return 'New chat.';
    if (p.startsWith('/chat/')) {
      const first = document.querySelector(SEL.article);
      const n = +(first?.getAttribute('aria-setsize') || units().length);
      return `${pageTitle() || 'Chat'}${n ? `, ${n} message${n === 1 ? '' : 's'}` : ''}.`;
    }
    if (p.startsWith('/project/')) return `Project ${document.querySelector('main h1')?.textContent.trim() || pageTitle()}.`;
    if (/^\/(cowork\/)?projects/.test(p)) return 'Projects page.';
    if (p.startsWith('/recents')) return 'Chats page.';
    return `${pageTitle() || 'Claude'}.`;
  }

  // ---------- keys ----------
  let armed = false; // L pressed while Claude replies: go to the reply when it is done.
  let landing = null; // the key count when she picked a chat from the list; it opens at its latest reply
  let acts = 0; // JAWDE keys pressed so far
  let sentAt = 0; // when she last sent a message, until Claude's reply to it is over
  const sendPending = () => sentAt && Date.now() - sentAt < 10000;
  const actions = {
    message() {
      armed = false;
      const box = composer();
      if (!box) return say('No message box.');
      said.textContent = 'In the message box.';
      // Already in it: JAWS may name only the window on the way back, so JAWDE names the box itself.
      const there = document.activeElement === box;
      // The caret goes after the last word, inside the editor's last paragraph.
      refocus(box, () => {
        if (there) {
          const t = setTimeout(() => say('In the message box.'), 300); // unless she's already typing or moved on
          addEventListener('keydown', () => clearTimeout(t), { capture: true, once: true });
        }
        if (!box.isContentEditable) return;
        let n = box;
        while (n.lastChild && n.lastChild.nodeName !== 'BR') n = n.lastChild;
        getSelection().collapse(n, n.nodeType === 3 ? n.length : n.childNodes.length - (n.lastChild ? 1 : 0));
      });
    },
    latest() {
      if (!busy() && !sendPending()) return goToLatest();
      armed = true;
      say('Waiting.');
    },
    async dictate() {
      // Dictated words land in the message box, so she does too, ready to press Enter.
      if (!composer()?.contains(document.activeElement)) actions.message();
      const b = find(SEL.dictate);
      if (!b) return say('No dictation here. Windows+H dictates.');
      if (b.disabled || b.getAttribute('aria-disabled') === 'true') return say('Dictation is off here. Windows+H dictates.');
      b.click();
      // Starting and stopping pass through "Connecting…" and "Finishing dictation…".
      let now;
      for (const end = Date.now() + 3000; Date.now() < end;) {
        await wait(150);
        now = find(SEL.dictate);
        if (!/connecting|finishing/i.test(now?.getAttribute('aria-label') || '')) break;
      }
      const label = now?.getAttribute('aria-label') || '';
      if (/turn on microphone/i.test(label)) return say('Allow the microphone. Alt Shift A.');
      say(now?.getAttribute('aria-pressed') === 'true' || /^stop/i.test(label) ? 'Dictating.' : 'Dictation off.');
    },
    stop() {
      const b = find(SEL.stop);
      if (!b) return say('Not replying.');
      if (episode) episode.stopped = true;
      b.click();
      const at = Date.now();
      afterNative(at, 'Stopped.');
    },
    newChat() { go('/new', false); },
    chats() { list('chats'); },
    projects() { list('projects'); },
    help() { openHelp(); },
  };

  window.addEventListener('keydown', (e) => {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
    const k = KEYS.get(e.code);
    if (!k) return;
    // Chrome binds several Alt+Shift letters itself; a held key must not fall through to it.
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    acts++;
    pressed.textContent = `Alt+Shift+${k.key} · ${k.label}`;
    said.textContent = '';
    // Any other key is a new errand; only Alt+Shift+L keeps her waiting for the reply.
    if (k.action !== 'latest') armed = false;
    if (dialog.open && k.action !== 'chats' && k.action !== 'projects') closeDialog(false);
    // A claude.ai popup or menu she is in hides the rest of the page, sometimes JAWDE too:
    // close it as Escape would, or else act once it closes, unless she has pressed another key by then.
    const covered = () => !!root.closest('[aria-hidden="true"], [inert]') || !!popup();
    if (!covered()) return actions[k.action]();
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    const stamp = acts;
    (async () => {
      for (const end = Date.now() + 10000; covered() && Date.now() < end;) await wait(100);
      if (!covered() && stamp === acts) actions[k.action]();
    })();
  }, true);

  document.addEventListener('keydown', (e) => {
    const box = e.target.closest?.(SEL.composer.join());
    // Enter sends, unless her setting makes it a new line; the box empties when it sends.
    // claude.ai may change the address before Claude visibly starts.
    if (!box || e.key !== 'Enter' || e.shiftKey || !box.textContent.trim()) return;
    sentAt = Date.now();
    setTimeout(() => { if (box.textContent.trim()) sentAt = 0; }, 400);
  }, true);
  // Writing the next message, typed or dictated, means she is not waiting on the reply any more.
  document.addEventListener('input', (e) => { if (armed && e.target.closest?.(SEL.composer.join())) armed = false; }, true);
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-testid="chat-input-send"]')) sentAt = Date.now(); }, true);

  function go(path, land) {
    closeDialog(false);
    if (path === location.pathname) return land ? goToLatest() : say(place());
    landing = land ? acts : null;
    const link = [...document.querySelectorAll(`a[href="${path}"]`)].find((a) => !ours(a));
    if (link) return link.click();
    // A full page load forgets everything; leave a note for the next page.
    if (land) sessionStorage.setItem('jawde:land', path);
    location.assign(path);
  }

  // ---------- chats and projects ----------
  let orgPromise = null;
  async function api(path) {
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(`/api${path}`, { credentials: 'include', headers: { accept: 'application/json' } }).catch(() => null);
      if (r?.ok) return r.json();
      if (attempt || (r && r.status < 500)) throw new Error(String(r?.status));
    }
  }
  function org() {
    const cookie = document.cookie.match(/(?:^|;\s*)lastActiveOrg=([^;]+)/)?.[1];
    if (cookie) return Promise.resolve(decodeURIComponent(cookie));
    return (orgPromise ||= api('/organizations').then((o) => o[0].uuid).catch((e) => { orgPromise = null; throw e; }));
  }
  const rows = (r) => (Array.isArray(r) ? r : r.data);
  function ago(iso) {
    const s = (Date.now() - Date.parse(iso)) / 1000;
    if (!(s >= 0)) return '';
    for (const [unit, n] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
      const v = Math.floor(s / n);
      if (v >= 1) return `${v} ${unit}${v > 1 ? 's' : ''} ago`;
    }
    return 'just now';
  }

  const SOURCES = {
    chats: {
      title: 'Recent chats', noun: 'chat', page: '/recents', pageName: 'Chats page',
      load: async (o) => rows(await api(`/organizations/${o}/chat_conversations_v2?limit=100&offset=0`)).map((c) => ({
        path: `/chat/${c.uuid}`, name: c.name || 'Untitled chat', land: true,
        note: [c.project?.name && `in ${c.project.name}`, ago(c.updated_at)].filter(Boolean).join(', '),
      })),
    },
    projects: {
      title: 'Projects', noun: 'project', pageName: 'Projects page',
      // Wherever claude.ai's own sidebar says its Projects page is (it has moved before).
      get page() { return document.querySelector('nav a[href$="/projects"]')?.getAttribute('href') || '/projects'; },
      load: async (o) => rows(await api(`/organizations/${o}/projects?include_harmony_projects=true&limit=100&order_by=latest_chat`))
        .filter((p) => !p.archived_at)
        .map((p) => ({ path: `/project/${p.uuid}`, name: p.name, note: ago(p.updated_at) })),
    },
  };

  // ---------- the list dialog ----------
  // Its parts are made once: JAWS only speaks a status region that was already there.
  // The title names the dialog; JAWS says that name on entry, so the heading itself stays silent.
  const dialogTitle = h('h1', { id: 'jawde-dialog-title', attrs: { 'aria-hidden': 'true' } });
  const dialogStatus = h('p', { attrs: { role: 'status' } });
  const dialogBody = h('div');
  const dialog = h('dialog', { id: 'jawde-dialog', attrs: { 'aria-labelledby': 'jawde-dialog-title' } },
    dialogTitle, dialogBody, dialogStatus,
    h('button', { type: 'button', className: 'jawde-close', textContent: 'Close', onclick: () => closeDialog(true) }));
  let restoreTo = null;
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); closeDialog(true); });

  function openDialog(title, ...body) {
    if (!dialog.open) restoreTo = document.activeElement;
    dialogTitle.textContent = title;
    dialogStatus.textContent = '';
    dialogBody.replaceChildren(...body);
    if (!dialog.open) dialog.showModal();
  }
  function closeDialog(restore) {
    if (!dialog.open) return;
    const back = restoreTo;
    restoreTo = null;
    dialog.close();
    if (restore && back?.isConnected) back.focus();
  }

  async function list(kind) {
    const src = SOURCES[kind];
    const filter = h('input', { type: 'search', id: 'jawde-filter', autocomplete: 'off' });
    const ul = h('ul', { attrs: { 'aria-label': src.title } });
    openDialog(src.title, h('label', { htmlFor: 'jawde-filter', textContent: 'Filter by name ' }), filter, ul);
    let items;
    try {
      items = await src.load(await org());
    } catch {
      if (!dialog.open || !ul.isConnected) return;
      ul.replaceChildren(h('li', {}, link(src.page, src.pageName, '')));
      ul.querySelector('a').focus();
      return say(`${src.title} didn't load.`);
    }
    // She may have closed or replaced the list while it loaded.
    if (!dialog.open || !ul.isConnected) return;
    const fill = () => {
      const q = filter.value.trim().toLowerCase();
      const hits = items.filter((it) => !q || it.name.toLowerCase().includes(q));
      ul.replaceChildren(...hits.map((it) => h('li', {}, link(it.path, it.name, it.note, it.land))));
      say(hits.length ? `${hits.length} ${src.noun}${hits.length === 1 ? '' : 's'}.` : q ? 'No match.' : `No ${src.noun}s.`);
    };
    filter.addEventListener('input', fill);
    fill();
    // If she already started typing a filter, she stays in it.
    if (!filter.value) (ul.querySelector('a') || filter).focus();
  }
  const link = (path, name, note, land = false) => h('a', { href: path, onclick: (e) => { e.preventDefault(); go(path, land); } },
    h('span', { className: 'jawde-name', textContent: name }), note ? h('span', { className: 'jawde-note', textContent: `, ${note}` }) : '');

  function openHelp() {
    const keys = globalThis.JAWDE_KEYS.map((k) => h('li', { textContent: `Alt Shift ${k.key}: ${k.help}` }));
    keys[0].tabIndex = -1;
    openDialog('JAWDE keys', h('ul', {}, ...keys),
      // A label, not a heading: JAWS reads a dialog's first heading as it opens, and this one would come out of context.
      h('p', {}, h('b', { textContent: 'Reading with JAWS' })),
      h('ul', {},
        h('li', { textContent: 'After Alt Shift L, Down Arrow reads the reply line by line. Say All reads it all: Insert+Down Arrow, or Caps Lock+A on a laptop.' }),
        h('li', { textContent: 'Every message starts with a level 2 heading. 2 moves to the next message, Shift+2 to the one before. Insert+F6 lists them.' }),
        h('li', { textContent: 'To copy a reply: Alt Shift L, then B until JAWS says Copy, then Enter. Copy to clipboard copies only a code block.' }),
        h('li', { textContent: 'To attach a file: Alt Shift M, Tab to Add files, connectors, and more, Enter, then Enter on Upload or add files.' }),
        h('li', { textContent: 'Control stops speech. Escape closes this list.' }),
        h('li', { textContent: 'If a key does nothing, press Insert+3 (Caps Lock+3 on a laptop) and then the key.' }),
        h('li', { textContent: 'The first time you dictate, Chrome asks to use the microphone. Alt Shift A goes to that question.' })));
    keys[0].focus();
  }

  // ---------- helper's strip: what JAWDE last said, for the person sitting beside her ----------
  const legend = h('ul', { className: 'jawde-legend' },
    ...globalThis.JAWDE_KEYS.map((k) => h('li', {}, h('kbd', { textContent: `Alt+Shift+${k.key}` }), ` ${k.label}`)));
  const strip = h('div', { id: 'jawde-strip', attrs: { 'aria-hidden': 'true' } },
    h('b', { textContent: 'JAWDE' }), h('span', { className: 'jawde-line' }, pressed, said),
    h('button', { type: 'button', tabIndex: -1, textContent: 'Keys', onclick: () => strip.classList.toggle('jawde-open') }),
    legend);
  const root = h('div', { id: 'jawde-root' }, live, strip);
  document.body.append(root, dialog);

  // The strip sits in the widest empty stretch of claude.ai's header, clear of the title and buttons,
  // or just under the header when there is no room.
  function fitStrip() {
    strip.style.visibility = 'hidden';
    let best = [0, 0];
    for (let x = 0, start = null; x <= innerWidth; x += 8) {
      const el = x < innerWidth && document.elementFromPoint(x, 22);
      const taken = !el || !!el.closest('button, a, input, h1, h2, [role="heading"], [role="button"], nav, aside');
      if (!taken && start === null) start = x;
      if ((taken || x >= innerWidth) && start !== null) {
        if (x - start > best[1] - best[0]) best = [start, x];
        start = null;
      }
    }
    strip.style.visibility = '';
    const room = best[1] - best[0] - 24;
    const fits = room >= 280 && innerWidth > 760;
    strip.classList.toggle('jawde-below', !fits);
    strip.style.left = fits ? `${(best[0] + best[1]) / 2}px` : '';
    strip.style.width = fits ? `${Math.min(576, room)}px` : '';
  }
  addEventListener('resize', () => { clearTimeout(fitStrip.t); fitStrip.t = setTimeout(fitStrip, 200); });

  // ---------- watching ----------
  let episode = null; // one reply, from Claude starting to finishing
  let finishing = 0;
  let lastPath = location.pathname;
  let noticed = null; // the claude.ai notice JAWDE already spoke about
  let pending = 0;

  // When claude.ai's own status last changed to each of its messages. Only a change is spoken by JAWS.
  // `any`: the last time claude.ai's status said anything she could hear.
  const nativeAt = { responding: 0, finished: 0, any: 0 };
  function heardNative(records) {
    for (const r of records) {
      const s = (r.target.nodeType === 3 ? r.target.parentElement : r.target)?.closest('[role="status"], [aria-live]');
      if (!s || ours(s) || s.getAttribute('aria-live') === 'off' || s.closest('[aria-hidden="true"]') || !s.textContent.trim()) continue;
      if (dialog.open) continue; // behind JAWDE's open list, JAWS can't hear it
      nativeAt.any = Date.now();
      for (const k in NATIVE) if (NATIVE[k].test(s.textContent)) nativeAt[k] = Date.now();
    }
  }
  // claude.ai announces a reply's end itself, up to 2 s after it; JAWDE speaks only if it doesn't.
  // Behind JAWDE's open list claude.ai can't be heard, so JAWDE speaks at once.
  const afterNative = (since, text) => (dialog.open ? say(text)
    : setTimeout(() => { if (nativeAt.finished < since && !episode) say(text); }, 2300));

  function tick() {
    pending = 0;
    // A rebuilt page can drop JAWDE's nodes; without them she would hear nothing.
    if (!root.isConnected) document.body.append(root, dialog);
    if (held && !root.closest('[aria-hidden="true"]')) { const t = held; held = null; say(t); }
    // A claude.ai notice that takes focus (a promotion, a what's-new): JAWS reads it; JAWDE says how out, once.
    // Never said late: once it has closed, the advice would be wrong.
    const pop = popup();
    if (pop && pop !== noticed && !pop.matches('[role="menu"]') && !root.closest('[aria-hidden="true"], [inert]')) say('Escape closes it.');
    noticed = pop;
    const now = busy();
    if (location.pathname !== lastPath) {
      const from = lastPath;
      lastPath = location.pathname;
      setTimeout(fitStrip, 1000);
      // Sending from a new chat or a project opens the conversation at its own address: same chat.
      // The address can change before any tick has seen Claude start, so ask busy() too.
      const sameChat = (episode || now || sendPending()) && !from.startsWith('/chat/') && lastPath.startsWith('/chat/');
      if (!sameChat) {
        episode = null;
        armed = false;
        if (landing !== null) land(landing);
        else { const stamp = acts; setTimeout(() => stamp === acts && say(place()), 1200); }
        landing = null;
      }
    }
    // Messages are level 2, so 2 and Shift+2 step through the chat; headings inside a reply sit below them.
    const all = units();
    for (const u of all) {
      const t = target(u, all);
      if (t !== u.el && (t.getAttribute('aria-level') || t.tagName[1] || '2') !== '2') t.setAttribute('aria-level', '2');
    }
    // A reply's top headings become level 3, whatever level claude.ai drew them at.
    for (const box of document.querySelectorAll(SEL.replyText)) {
      if (box.parentElement?.closest(SEL.replyText)) continue;
      const hs = [...box.querySelectorAll('h1, h2, h3, h4, h5, h6')];
      const top = Math.min(...hs.map((x) => +x.tagName[1]));
      for (const x of hs) {
        const lvl = String(Math.min(6, 3 + +x.tagName[1] - top));
        if (x.getAttribute('aria-level') !== lvl) x.setAttribute('aria-level', lvl);
      }
    }
    // Claude started again before the last reply was wrapped up: this is a new reply.
    if (now && episode && finishing) { clearTimeout(finishing); finishing = 0; episode.started = episode.nudged = Date.now(); }
    if (now && !episode) {
      const ep = episode = { started: Date.now(), nudged: Date.now() };
      setTimeout(() => { if (episode === ep && nativeAt.responding < ep.started - 1000) say('Replying.'); }, 1000);
    }
    // Armed, but nothing is coming: no reply running and none just sent.
    // Waiting, but nothing came: say so where it happened.
    if (armed && !episode && !now && !sendPending()) { armed = false; goToLatest(); }
    if (!episode) return;
    if (now && Date.now() - Math.max(episode.nudged, nativeAt.any) > 30000) { episode.nudged = Date.now(); say('Still working.'); }
    if (!now && !finishing) finishing = setTimeout(finish, 700);
  }

  async function land(stamp = acts) {
    const path = location.pathname;
    for (const end = Date.now() + 4000; !units().length && Date.now() < end;) await wait(100);
    if (stamp === acts && path === location.pathname) goToLatest(stamp);
  }

  function finish() {
    finishing = 0;
    if (busy() || !episode) return;
    const ep = episode;
    episode = null;
    sentAt = 0;
    if (armed) { armed = false; goToLatest(); }
    else if (!ep.stopped) afterNative(ep.started, 'Reply ready. Alt Shift L.');
  }

  new MutationObserver((records) => {
    heardNative(records);
    if (pending || records.every((r) => ours(r.target) && r.attributeName !== 'aria-hidden')) return;
    pending = setTimeout(tick, 250);
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-is-streaming', 'aria-label', 'aria-hidden'], characterData: true });
  // Long silent thinking makes no page changes, but "Still working" must still come.
  // The sidebar can open or close without a resize, so the strip is refitted now and then too.
  setInterval(() => { if (!pending) tick(); fitStrip(); }, 5000);
  setTimeout(fitStrip, 1000);
  tick();

  // Said once the page settles, unless she is already busy with something.
  const greeted = localStorage.getItem('jawde:greeted');
  localStorage.setItem('jawde:greeted', '1');
  const loaded = location.pathname;
  const landOnLoad = sessionStorage.getItem('jawde:land') === loaded;
  sessionStorage.removeItem('jawde:land');
  if (landOnLoad) land();
  // Not while a claude.ai notice is in the way or the page is still coming: wait until she can use it.
  (async () => {
    await wait(1500);
    for (const end = Date.now() + 20000; !usable() && Date.now() < end;) await wait(250);
    if (landOnLoad || !usable()) return;
    if (episode || dialog.open || location.pathname !== loaded || pressed.textContent) return;
    say(greeted ? place() : 'JAWDE ready. Alt Shift H for help.');
  })();
})();
