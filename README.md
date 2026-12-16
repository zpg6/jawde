# JAWDE

My neighbor is blind, and I wanted to help her use Claude. She uses JAWS, and claude.ai was hard to use with it: getting to Claude's latest reply alone took her many steps. JAWS (Job Access With Speech) reads the screen aloud and lets you run the computer from the keyboard. It has been around since 1989, and it is the most used screen reader: in [WebAIM's 2026 survey](https://webaim.org/projects/screenreadersurvey11/) of 1,780 screen reader users, 55% named JAWS as their main one.

JAWDE (JAWS + Claude) is a Chrome extension that makes [claude.ai](https://claude.ai) easier to use with the JAWS screen reader. It gives you eight keys for the things you do all the time: write, dictate, get to Claude's reply, stop Claude, start a chat, open an older chat, and open a project. Otherwise it stays quiet. It never moves you unless you press one of its keys, and it doesn't talk over claude.ai's own announcements.

JAWDE runs only on claude.ai, asks for no browser permissions and sends nothing anywhere. The chat and project lists come from claude.ai, using your existing sign-in.

## Keys

Every key is Alt+Shift plus one letter. They work in the message box (forms mode) and while reading (virtual cursor).

| Keys | What it does |
| --- | --- |
| Alt+Shift+M | **Message box.** Type, or dictate, and press Enter to send. |
| Alt+Shift+L | **Latest reply.** Takes you to the heading of Claude's newest reply. If Claude is still replying, you hear "Waiting." and JAWDE takes you there when the reply is done. |
| Alt+Shift+D | **Dictate.** Starts or stops claude.ai dictation ("Dictating." / "Dictation off.") and takes you to the message box, so Enter sends what you said. |
| Alt+Shift+X | **Stop** Claude while it is replying. |
| Alt+Shift+N | **New chat.** |
| Alt+Shift+C | **Chats.** Lists your recent chats. Enter opens one at its latest reply. |
| Alt+Shift+P | **Projects.** Lists your projects. Enter opens one. |
| Alt+Shift+H | **Help.** Lists these keys and the reading tips below. |

Pressing a key again repeats it. Alt+Shift+L a second time brings you back to the top of the reply, and Alt+Shift+M a second time turns forms mode back on.

## A conversation

1. **Alt+Shift+N**, then **Alt+Shift+M**. Type your message, or press **Alt+Shift+D** to dictate it. Press **Enter**.
2. Press **Alt+Shift+L**. JAWS says "Waiting." When Claude finishes, you land on the reply's heading.
3. Press **Down Arrow** to read line by line, or Say All to hear the whole reply: Insert+Down Arrow, or Caps Lock+A on a laptop. Control stops speech.
4. **Alt+Shift+M** to write the next message.

If you start typing instead of waiting, JAWDE stays out of your way. When the reply is done, claude.ai says "Claude finished the response", and Alt+Shift+L takes you to it. On long replies, JAWDE says "Still working." if 30 seconds pass with nothing said.

To pick up an older chat, press **Alt+Shift+C**. Arrow to the chat and press Enter; you land on its latest reply. The filter box is one Shift+Tab above the first chat. To work in a project, press **Alt+Shift+P** and press Enter on it. On the project page, Alt+Shift+M starts a chat in that project. Escape closes a list.

## JAWS tips

- Each message starts with a level 2 heading, "You said" or "Claude responded". 2 moves to the next message, Shift+2 to the previous one, and Insert+F6 lists them. In a long chat claude.ai keeps only the nearby messages on the page; a "Load earlier messages" button above the first one brings in more. JAWDE moves the headings inside Claude's replies down to level 3 and below, so 2 skips over them.
- If JAWS takes one of these keys for itself, press Insert+3 (Caps Lock+3 on a laptop) and then the key. Insert+1 followed by the key tells you whether JAWS already uses it.
- The first time you dictate, Chrome asks for the microphone. Alt+Shift+A takes you to that question.
- If claude.ai has no Dictate button, Alt+Shift+D takes you to the message box and reminds you that Windows+H starts Windows voice typing.
- If you have more than one keyboard language installed in Windows, Alt+Shift by itself may switch languages. Pressing Alt+Shift together with a letter is usually fine.

## For the helper

![The JAWDE strip above a chat, with Claude's latest reply outlined in violet](docs/helper-strip.png)

A one-line strip at the top center of the page shows the last JAWDE key and what JAWDE just said, so you can see what she heard. **Keys** opens a list of all eight keys. The reply JAWS was sent to gets a violet outline. JAWS can't see the strip, so it adds nothing to what she hears. It works in light and dark themes, in Windows High Contrast, and at 400% zoom.

![The chats list: a filter box, then chats with their project and age](docs/chats-list.png)

## Install

JAWDE isn't in the Chrome Web Store yet, so Chrome loads it from a folder. It takes about five minutes, once.

### With JAWS, by keyboard (Windows)

1. **Download.** In Chrome, press Ctrl+L, type `github.com/zpg6/jawde/releases/latest/download/jawde.zip` and press Enter. Chrome saves `jawde.zip` to your Downloads folder.
2. **Unzip.** Press Windows+E to open File Explorer, then Alt+D, type `Downloads` and press Enter. Find `jawde.zip` in the list (type J to jump to it), press the Applications key and choose **Extract All**. Press Enter to accept the folder it offers, which is Downloads\jawde. Keep this folder: Chrome runs JAWDE from it.
3. **Open Chrome's extensions page.** In Chrome, press Ctrl+L, type `chrome://extensions` and press Enter.
4. **Turn on Developer mode.** Press Tab until JAWS says "Developer mode, toggle button, not pressed", then press Space. You only do this once.
5. **Load JAWDE.** Press Tab until JAWS says "Load unpacked, button", then press Enter. In the folder dialog, press Alt+D to go to the address bar, type `%USERPROFILE%\Downloads\jawde` and press Enter, then Tab to **Select Folder** and press Enter.
6. **Check it.** Go to claude.ai (Ctrl+L, `claude.ai`, Enter). After a moment JAWS says "JAWDE ready. Alt Shift H for help." That is said only the first time.

### For a sighted helper

Download [jawde.zip](https://github.com/zpg6/jawde/releases/latest/download/jawde.zip) and extract it. Go to `chrome://extensions`, switch on **Developer mode** (top right), choose **Load unpacked** and pick the extracted folder, the one with `manifest.json` in it. The JAWDE card appears. Open claude.ai and press Alt+Shift+H to check it.

### Updating

Download and extract the new `jawde.zip` over the same folder, replacing the files, then press **Reload** on JAWDE's card in `chrome://extensions` (Tab to "Reload, button", Enter).

### If something is off

- **No "JAWDE ready."** You hear it only the first time. Press Alt+Shift+H on claude.ai; the JAWDE keys list should open.
- **A key does nothing.** Something else uses that key. Press Insert+3 (Caps Lock+3 in the laptop layout), then the key.
- **Typing jumps around the page after Alt+Shift+M.** JAWS didn't switch to forms mode, which can happen with its "Semi-Auto Forms Mode" setting. Press Enter once in the message box, then type.

## How it works

One content script, [src/content.js](src/content.js), runs on claude.ai. Every claude.ai element it relies on is listed in the `SEL` table at the top, so when claude.ai changes its page, the fix usually goes there. [tools/live-check.js](tools/live-check.js), pasted into the DevTools console on a claude.ai chat, shows which of those elements it finds.

- **Messages.** claude.ai puts each message in a `role="feed"` list of `role="article"` rows, each with a hidden heading. claude.ai makes it level 2 or 3 depending on the page; JAWDE sets them all to level 2 and adds no headings of its own. If a message has no heading, Alt+Shift+L lands on the message itself.
- **Long chats.** claude.ai keeps only the messages near the screen on the page. Alt+Shift+L scrolls to the end, waits for the last message to appear, and then focuses it. If claude.ai redraws that message right afterwards, JAWDE puts focus back on it.
- **Replying and done.** Claude is replying while a message has `data-is-streaming="true"` or a Stop button is showing. When claude.ai's own status says "Claude is responding", JAWDE says nothing. When there's no such status, JAWDE says "Replying." and "Reply ready."
- **Speech.** JAWDE speaks through one polite live region that is on the page from the start. JAWS only speaks regions that were there before they changed. While a list is open, JAWDE speaks through the list's own status line. If a claude.ai menu hides the rest of the page, JAWDE waits and speaks when the menu closes.
- **Keys.** Chrome on Windows uses several Alt+Shift letters itself, such as D for duplicate tab and N for split view. A page may override them, so JAWDE blocks Chrome's action for its eight keys, including when a key is held down. When focus is outside the page, in the address bar for example, Chrome's own actions apply.

## Tests

```bash
npm install
npx playwright install chromium
npm test
```

The tests load the real extension into Chromium and run it on a stand-in claude.ai, [test/fixture/app.html](test/fixture/app.html). The stand-in follows claude.ai's December 2026 markup:

- a virtual `role="feed"` that only renders nearby messages
- hidden headings at level 2 or 3, with variants where they're missing, hidden or appear late
- claude.ai's own status region, with a variant without it
- the tiptap message box, plus the hidden copy claude.ai keeps
- the `chat-input-send`, Dictate and "Stop response" buttons
- replies that stream in, with the address changing before, during or after the reply starts
- claude.ai's status going stale, an edit box above the message box, and a chat with no sidebar link (opened by a full page load)

The tests record speech the way JAWS would hear it: text set in a live region that isn't hidden at that moment. They cover:

- every key, including pressing it twice and holding it down
- the wait-for-reply flow, and typing that cancels it
- that JAWDE never takes focus on its own
- the lists: their failure path, a slow load she has already left, picking the chat she is in, and closing them
- held speech, virtual-list scrolling and redraws
- an axe scan of JAWDE's lists

### A model of JAWS

[tools/jaws-sim.js](tools/jaws-sim.js) models how JAWS reads a page in Chrome:
- the virtual buffer, which skips hidden content and everything outside an open dialog;
- what it says when focus moves;
- forms mode turning on in edit boxes, where quick keys go to the page instead;
- the 1 to 6, H, B and E quick keys, Say All, and the Insert+F6 and Insert+F7 lists;
- live regions, which it speaks only if they were on the page before they changed.

A test checks that it sees the same headings, links, buttons and edit boxes as Chrome's own accessibility tree.

It also runs each task the way a JAWS user would and scores it: keys pressed, words heard (and how many of them were JAWDE's), anything announced twice, and how long after a reply finishes she lands on it. It runs on the stand-in in the tests, and the same file can be pasted into the DevTools console on the live claude.ai (`await __jaws.task('ask')`, then `__jaws.report()`).

| Task | Keys | Words from JAWDE | Result |
| --- | --- | --- | --- |
| Get to the message box from anywhere | 1 | 0 | edit box, forms mode on |
| Send, then go to the reply | 2 | 1 ("Waiting.") | on the reply's heading 0.8 s after it finishes |
| The same with plain JAWS, from the message box | 3 or more | | Escape, then Shift+H once per heading in the reply |
| Open an older chat | 2 | 2 | on its latest reply |
| Open a project and start writing | 3 | 2 | in the project's message box |
| Stop Claude | 1 | 1 | stopped |

I broke each behavior on purpose, one at a time, to confirm a test fails for each. Three of those breaks first went unnoticed, and the stronger tests that replaced them caught real bugs, now fixed.

## Limits

- **Not yet tested with JAWS itself or on the live claude.ai.** Everything is checked in Chromium against a model of claude.ai built from current open-source tools that read its page. The live check comes next. When something isn't found, JAWDE says so ("No message box.").
- **Left as claude.ai has them:** file uploads, artifacts, model choice and settings.
