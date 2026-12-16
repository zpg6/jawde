# JAWDE

I wanted to teach my neighbor to use Claude. She is blind and uses JAWS, and claude.ai turned out to be hard to use with it: getting to Claude's latest reply alone took her many steps. JAWS (Job Access With Speech) reads the screen aloud and lets you run the computer from the keyboard. It has been around since 1989 and is the most used screen reader.[^1]

JAWDE (JAWS + Claude) is a Chrome extension that gives claude.ai eight simple keys: write, dictate, get to Claude's reply, stop, new chat, older chats, and projects. Otherwise it stays quiet: it never moves you unless you press one of its keys, and it doesn't talk over claude.ai's own announcements. It runs only on claude.ai, asks for no permissions and sends nothing anywhere.

![A claude.ai chat. The JAWDE strip at the top says "Alt+Shift+L, Latest reply: On the latest reply." Claude's reply below is outlined in violet.](docs/helper-strip.jpg)

## Keys

Every key is Alt+Shift plus a letter, and works both in the message box and while reading.

| Keys | What it does |
| --- | --- |
| Alt+Shift+M | **Message box.** Type or dictate, then Enter sends. |
| Alt+Shift+L | **Latest reply.** Takes you to the heading of Claude's newest reply. If Claude is still replying, you hear "Waiting." and land there when it's done. |
| Alt+Shift+D | **Dictate.** Starts or stops dictation, in the message box. |
| Alt+Shift+X | **Stop** Claude. |
| Alt+Shift+N | **New chat.** |
| Alt+Shift+C | **Chats.** Your recent chats. Enter opens one at its latest reply. |
| Alt+Shift+P | **Projects.** Enter opens one. |
| Alt+Shift+H | **Help.** These keys and the tips below. |

## A conversation

1. **Alt+Shift+N**, then **Alt+Shift+M**. Type, or **Alt+Shift+D** to dictate. Press **Enter**.
2. **Alt+Shift+L**. You hear "Waiting.", then land on Claude's reply when it's done.
3. **Down Arrow** reads line by line; Say All (Insert+Down Arrow, or Caps Lock+A on a laptop) reads it all. Control stops speech.
4. **Alt+Shift+M** to write the next message.

In a list, arrow to a chat or project and press Enter. Escape closes it.

## JAWS tips

- Every message starts with a level 2 heading, "You said" or "Claude responded", so 2 and Shift+2 step through the chat. Headings inside a reply start at level 3.
- If a key does nothing, JAWS may be using it: press Insert+3 (Caps Lock+3 on a laptop), then the key.
- The first time you dictate, Chrome asks for the microphone. Alt+Shift+A takes you to that question.

## For the helper

The strip at the top shows the last JAWDE key she pressed and what JAWDE said; **Keys** lists all eight. The violet outline marks the reply she was taken to. JAWS can't see either, so they add nothing to what she hears. Both work in dark mode, Windows High Contrast and at 400% zoom.

![JAWDE's chats list over a claude.ai chat: a filter box, then each chat with its age.](docs/chats-list.png)

## Install

JAWDE isn't in the Chrome Web Store yet, so Chrome loads it from a folder. It takes about five minutes, once.

**With JAWS, by keyboard (Windows):**

1. **Download.** In Chrome, Ctrl+L, type `github.com/zpg6/jawde/releases/latest/download/jawde.zip`, Enter. It saves to Downloads.
2. **Unzip.** Windows+E, Alt+D, type `Downloads`, Enter. Press J to reach `jawde.zip`, then the Applications key, **Extract All**, Enter. Keep the Downloads\jawde folder it makes.
3. **Extensions page.** In Chrome, Ctrl+L, type `chrome://extensions`, Enter.
4. **Developer mode.** Tab to "Developer mode, toggle button", Space. Only needed once.
5. **Load it.** Tab to "Load unpacked, button", Enter. In the folder dialog, Alt+D, type `%USERPROFILE%\Downloads\jawde`, Enter, then Tab to **Select Folder**, Enter.
6. **Check.** Open claude.ai. JAWS says "JAWDE ready. Alt Shift H for help." (only the first time).

**Sighted helper:** extract [jawde.zip](https://github.com/zpg6/jawde/releases/latest/download/jawde.zip), go to `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick the folder with `manifest.json` in it.

**Updating:** extract the new zip over the same folder, then **Reload** on JAWDE's card in `chrome://extensions`.

**If typing jumps around after Alt+Shift+M**, JAWS didn't switch to forms mode (its "Semi-Auto Forms Mode" setting does this). Press Enter once in the message box, then type.

## Status

Tested on the live claude.ai in Chrome (December 2026), and against a model of how JAWS reads the page. A first session with JAWS itself is next. File uploads, artifacts, model choice and settings are left as claude.ai has them. When claude.ai changes its page, the fix usually goes in the `SEL` table at the top of [src/content.js](src/content.js).

[^1]: In [WebAIM's 2026 survey](https://webaim.org/projects/screenreadersurvey11/) of 1,780 screen reader users, 55% named JAWS as their main desktop screen reader.
