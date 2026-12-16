# JAWDE

I wanted to teach my neighbor to use Claude. She's blind and uses JAWS. We gave up on the desktop app, which was even harder, but in the browser even a ten-message chat took her a minute to reach Claude's latest reply: she'd cycle through the page with H or Down Arrow as it scrolled up and down, losing track of which message was newest, and the message box, dictation (no Ctrl+D as in the desktop app) and her projects were just as hard to reach. JAWS (Job Access With Speech) reads the screen aloud and lets you run the computer from the keyboard. It has been around since 1989 and is the most used screen reader.<sup>1</sup>

JAWDE (JAWS + Claude) is a Chrome extension that gives claude.ai eight keys: write, dictate, go to Claude's reply, stop, new chat, older chats, projects and help. Otherwise it stays quiet: it never moves you unless you press one of its keys, and it doesn't talk over claude.ai's own announcements. It runs only on claude.ai, asks for no permissions and sends nothing anywhere.

![Demo on claude.ai: Alt+Shift+M to the message box, Enter, Alt+Shift+L says "Waiting." and lands on Claude's reply, Say All reads it, Alt+Shift+C opens an older chat at its latest reply, Alt+Shift+H lists the keys. Captions show each key and what JAWS says.](docs/demo.gif)

Real claude.ai, test chats, simulated JAWS speech. [Transcript](docs/demo.md), [video with audio](docs/demo.mp4).

## Keys

Every key is Alt+Shift plus a letter, and works both in the message box and while reading.

| Keys | What it does |
| --- | --- |
| Alt+Shift+M | **Message box.** Type or dictate, then Enter sends. |
| Alt+Shift+L | **Latest reply.** Takes you to the heading of Claude's newest reply. If Claude is still replying, you hear "Waiting." and land there when it's done. |
| Alt+Shift+D | **Dictate.** Starts or stops dictation. Moves you to the message box first. |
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

In the chats or projects list, arrow to one and press Enter. Shift+Tab reaches a filter box. Escape closes the list.

## JAWS tips

- Every message starts with a level 2 heading, "You said" or "Claude responded", so 2 and Shift+2 step through the chat, and Insert+F6 lists them. Headings inside a reply start at level 3.
- If a key does nothing, JAWS may be using it: press Insert+3 (Caps Lock+3 on a laptop), then the key.
- The first time you dictate, Chrome asks for the microphone. Alt+Shift+A takes you to that question. Without claude.ai dictation, Windows+H dictates.

## For the helper

The strip at the top shows the last JAWDE key pressed and what JAWDE said; **Keys** lists all eight. The violet outline marks the reply JAWS was taken to. JAWS can't see either, so they add nothing to what the JAWS user hears. Both work in dark mode, Windows High Contrast and at 400% zoom.

![JAWDE's chats list over a claude.ai chat: a filter box, then each chat with its age.](docs/chats-list.jpg)

## Install

JAWDE isn't in the Chrome Web Store yet. **[Install steps](INSTALL.md)**, by keyboard with JAWS or for a sighted helper, take about five minutes.

## Status

Tested on the live claude.ai in Chrome (December 2026), and against a model of how JAWS reads the page. A first session with JAWS itself is next. File uploads, artifacts, model choice and settings are left as claude.ai has them. When claude.ai changes its page, the fix usually goes in the `SEL` table at the top of [src/content.js](src/content.js).

<sup>1</sup> 55% of 1,780 screen reader users named JAWS their main one in [WebAIM's 2026 survey](https://webaim.org/projects/screenreadersurvey11/).
