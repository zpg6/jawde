# JAWDE

JAWDE (JAWS + Claude) is a Chrome extension that makes [claude.ai](https://claude.ai) easier to use with the JAWS screen reader. It does three things:

- **Short keys for the few things you need.** Every command is Alt+Shift plus one key: go to the message box, send, dictate, jump to Claude's latest reply, have it read aloud, stop Claude, start a new chat, and open a plain list of your chats or projects.
- **Spoken status.** JAWDE tells you when Claude starts replying, says "Claude is still working" every 30 seconds on long replies, and reads the reply aloud when it finishes. You can turn auto-read off.
- **Fewer things in the way.** Each message starts with one level 2 heading. Headings inside Claude's replies are moved below level 2, so the 2 key goes from message to message. The copy and retry buttons that repeat under every message are hidden from JAWS (Simple mode, on by default).

JAWDE doesn't send anything anywhere. It runs only on claude.ai, has no extension permissions, and reads your chat and project lists from claude.ai itself.

![The JAWDE panel next to a chat, with the latest reply outlined](docs/panel.png)

## Keys

All keys work in the message box (forms mode) and while reading (virtual cursor).

| Keys | What it does |
| --- | --- |
| Alt+Shift+M | Go to the message box to type or dictate |
| Alt+Shift+S | Send the message (Enter also sends) |
| Alt+Shift+D | Start or stop Claude dictation. If claude.ai has no dictation button, JAWDE puts you in the message box and reminds you that Windows key+H starts Windows voice typing. |
| Alt+Shift+L | Go to Claude's latest reply. Then Down Arrow reads line by line, or Say All (Insert+Down Arrow) reads it all. |
| Alt+Shift+R | Read Claude's latest reply aloud without moving. Control stops speech. |
| Alt+Shift+Up Arrow | Previous message |
| Alt+Shift+Down Arrow | Next message |
| Alt+Shift+X | Stop Claude while it is replying |
| Alt+Shift+N | New chat |
| Alt+Shift+C | List recent chats. Inside a project, lists that project's chats. |
| Alt+Shift+P | List projects |
| Alt+Shift+W | Where am I: the open chat or project, how many messages, whether Claude is replying |
| Alt+Shift+O | Turn reading replies aloud on or off |
| Alt+Shift+J | Go to the JAWDE buttons |
| Alt+Shift+H | Help: list these keys |

## A typical conversation

1. Alt+Shift+N for a new chat. You land in the message box.
2. Type, or press Alt+Shift+D to dictate. Press Enter to send.
3. JAWS says "Claude is replying." When Claude finishes, JAWS reads the reply. Press Control to stop the speech at any time.
4. To read it again with full control, press Alt+Shift+L, then Down Arrow, or Say All.
5. Alt+Shift+M takes you back to the message box for the next message.

To continue an older chat, press Alt+Shift+C, arrow down the list, and press Enter on the one you want. To work in a project, press Alt+Shift+P and pick the project. In the project, Alt+Shift+M starts a chat in it and Alt+Shift+C lists its chats. Each list has a filter box just before it: Shift+Tab to it from the first chat and type part of a name. Escape closes a list.

## JAWS tips

- **Messages as headings.** Each message starts with a level 2 heading, "You said" or "Claude responded". Press 2 for the next message and Shift+2 for the previous one. Insert+F6 lists all headings, which works as a table of contents for the chat.
- **The JAWDE panel** is a region at the top of the page. R moves between regions, and Insert+Control+R lists them.
- **Typing does nothing or jumps around?** JAWS is in virtual cursor mode. Press Alt+Shift+M, or press Enter on the message box, to switch to forms mode.
- **A key doesn't work?** If JAWS ever keeps one of these keys for itself, press Insert+3 first. That passes the next key straight to the page.

## For the helper

The orange JAWDE panel in the bottom left shows every key, so you can see what she pressed and point her to the right command. The message JAWS is on gets an orange outline. "Hide panel" collapses it for sighted use; the buttons stay available to JAWS either way. Two checkboxes in the panel control auto-read and Simple mode, and both are remembered.

## Install

JAWDE is not in the Chrome Web Store yet, so it installs as an unpacked extension:

1. Download this repository: the green **Code** button on GitHub, then **Download ZIP**, then unzip it somewhere permanent such as Documents\JAWDE.
2. In Chrome, go to `chrome://extensions`.
3. Turn on **Developer mode** (a switch at the top right).
4. Choose **Load unpacked** and select the unzipped folder, the one that has `manifest.json` in it.
5. Open or reload claude.ai. After a couple of seconds JAWS says "JAWDE is ready. Press Alt Shift H for the list of keys."

To update, replace the folder's contents with the new download and press the reload arrow on JAWDE's card in `chrome://extensions`.

## How it works

One content script ([src/content.js](src/content.js)) runs on claude.ai. Each claude.ai element it uses is listed in the `SEL`, `TESTID` and `LABEL` tables at its top, so when claude.ai changes its markup, the fix usually goes there.

- **Messages.** Each user message and reply turn becomes one message. If claude.ai already has a hidden heading for it ("You said: …", "Claude responded: …"), JAWDE reuses that heading so JAWS doesn't hear two. If not, it adds one.
- **Replying or done.** Claude is replying while a turn has `data-is-streaming="true"` or a Stop button is on screen. When that ends, JAWDE speaks through a live region it created at page load. JAWS only speaks live regions that were already on the page.
- **Chats and projects lists.** These come from claude.ai's own `/api` endpoints, the same ones the sidebar uses, using your existing sign-in. If those fail, the lists fall back to the chat and project links on the page.
- **Settings** are saved in the browser's local storage for claude.ai.

## Tests

```bash
npm install
npx playwright install chromium
npm test
```

The tests load the real unpacked extension into Chromium. They run it against a stand-in page ([test/fixture/app.html](test/fixture/app.html)) built from claude.ai's markup, with a reply that streams in word by word, a Stop button, a dictation button, the sidebar and mocked chat and project lists. The 24 tests cover every key, what JAWS would be told (read from the live-region log), focus moving where JAWS needs it, keys that never type into the message box, re-rendered transcripts, the API fallback, settings that survive a reload, and an axe accessibility scan of JAWDE's own panel and lists.

## Limits

- Tested in Chromium against a model of claude.ai's markup, not yet with JAWS itself. claude.ai changes often; if a key stops finding something, JAWDE says so out loud ("There is no message box on this page"), and the fix is usually one line in `SEL`.
- File uploads, artifacts, model choice and settings are left as claude.ai has them.
