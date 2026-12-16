# JAWDE

I wanted to teach my neighbor to use Claude. She's blind and uses JAWS. The desktop app was even harder for her, so we switched to the browser. Even there, in a ten-message chat, it took her about a minute to find Claude's latest reply. She'd press H or the down arrow, the page would scroll up and down, and she'd lose track of which message was the newest. Getting to the message box, dictation and her projects was hard too, and Ctrl+D for dictation only works in the desktop app.

JAWS reads the screen aloud and lets you use the computer from the keyboard. It's been around since 1989, and more people use it than any other screen reader.<sup>1</sup>

JAWDE (JAWS + Claude) adds eight keys to Claude, for writing, dictating, jumping to Claude's reply, stopping, starting a new chat, opening older chats and projects, and help. In Chrome it's an extension for claude.ai. In the Claude desktop app it's a set of JAWS scripts with the same keys. It never moves you unless you press one of its keys, and it doesn't talk over Claude. It doesn't send anything anywhere.

**Turn the sound on.** GitHub starts this player muted, and the sound is the point: it's what she hears.

https://github.com/user-attachments/assets/67704d20-7f1b-44c3-91f1-c3d4aab186f6

Jump to: [Before (0:04)](https://zpg6.github.io/jawde/#t=0:04) · [After, in Chrome (2:08)](https://zpg6.github.io/jawde/#t=2:08) · [Chats and help (4:50)](https://zpg6.github.io/jawde/#t=4:50) · [The desktop app (5:34)](https://zpg6.github.io/jawde/#t=5:34)

JAWS 2027 on Windows, recorded as it ran, in real time, with JAWS's own voice at its default speed. The same ten-message chat and the same question, first with plain JAWS, then with JAWDE in Chrome and in the desktop app. The desktop part runs JAWDE's JAWS scripts in a stand-in for Claude's app: the same page in its own window. JAWS also reads the title cards and says each key. [Watch it on GitHub Pages](https://zpg6.github.io/jawde/), or read [what's said, step by step](docs/demo.md).

## Measured with JAWS

Keys pressed, and words JAWS says on the way, to get somewhere in a chat. Chrome numbers; the desktop app takes the same keys. "Her way" is what most JAWS users do and what she did. "Expert" is the shortest way a practiced JAWS user knows.

| To get to | Her way | Expert JAWS | JAWDE |
| --- | --- | --- | --- |
| Claude's latest reply, 10-message chat | 17 keys, 278 words (H from the top) | 2 keys, 38 words (Esc, Shift+H) | **1 key, 13 words** |
| Claude's latest reply, 30-message chat | 37 keys, 808 words | 2 keys, 38 words | **1 key, 13 words** |
| The message box, while reading a reply | over 40 keys, over 456 words (Tab, all the way around the page) | 2 keys, 7 words (E, Enter) | **1 key, 15 words** |
| Dictation, from the message box | 3 keys, 31 words (Tab, Tab, Enter) | 4 keys, 21 words (Esc, B, B, Enter) | **1 key, 1 word** |
| Projects, from the message box | 15 keys, 64 words (Ctrl+Home, Down, Enter) | 3 keys, 59 words (Insert+F7, P, Enter) | **1 key, 14 words** |

An expert gets close: within two keys everywhere, and E then Enter says less than JAWDE does. What JAWDE changes is that one key is all she has to know, the same in Chrome and the desktop app, and Alt+Shift+L waits while Claude is still replying, where Shift+H lands on the reply before it.

JAWS 2027 ran every key on a Windows machine, in chats of 4, 10 and 30 messages made from a copy of claude.ai's page. The counts come from what JAWS said. [All the numbers](docs/bench.md), Chrome and desktop app, and [how they're measured](test/jaws/bench.ps1).

## Keys

Every key is Alt+Shift plus a letter, and works both in the message box and while reading.

| Keys | What it does |
| --- | --- |
| Alt+Shift+M | **Message box.** Type or dictate, then Enter sends. |
| Alt+Shift+L | **Latest reply.** Takes you to the heading of Claude's newest reply. If Claude is still replying, you hear "Waiting." and land there when it's done. If your last message got no reply, you hear "Your last message has no reply." and land on it. |
| Alt+Shift+D | **Dictate.** Starts or stops dictation. Moves you to the message box first. |
| Alt+Shift+X | **Stop** Claude. |
| Alt+Shift+N | **New chat.** |
| Alt+Shift+C | **Chats.** Your recent chats. Enter opens one at its latest reply. |
| Alt+Shift+P | **Projects.** Enter opens one. |
| Alt+Shift+H | **Help.** These keys and the tips below. |

Artifacts, model choice and settings work as Claude has them.

## A conversation

1. **Alt+Shift+N**, then **Alt+Shift+M**. Type, or **Alt+Shift+D** to dictate. Press **Enter**.
2. **Alt+Shift+L**. You hear "Waiting.", then land on Claude's reply when it's done.
3. **Down Arrow** reads line by line; Say All (Insert+Down Arrow, or Caps Lock+A on a laptop) reads it all. Control stops speech.
4. **Alt+Shift+M** to write the next message.

In the chats or projects list, arrow to one and press Enter. Shift+Tab reaches a filter box. Escape closes the list.

## JAWS tips

- Every message starts with a level 2 heading, "You said" or "Claude responded", so 2 and Shift+2 step through the chat, and Insert+F6 lists them. Headings inside a reply start at level 3.
- If a key does nothing, JAWS may be using it: press Insert+3 (Caps Lock+3 on a laptop), then the key.
- To copy a reply: Alt+Shift+L, then B until JAWS says Copy, then Enter. ("Copy to clipboard" copies only a code block.)
- To attach a file: Alt+Shift+M, Tab to "Add files, connectors, and more", Enter, then Enter on "Upload or add files".
- The first time you dictate, Chrome asks for the microphone. Alt+Shift+A takes you to that question. Without claude.ai dictation, Windows+H dictates.

## For the helper

In Chrome, the strip at the top shows the last JAWDE key pressed and what JAWDE said; **Keys** lists all eight. The violet outline marks the reply JAWS was taken to. JAWS can't see either, so they add nothing to what the JAWS user hears. Both work in dark mode, Windows High Contrast and at 400% zoom.

![JAWDE's chats list over a claude.ai chat: a filter box, then each chat with its age.](docs/chats-list.jpg)

When claude.ai changes its page, the fix usually goes in the `SEL` table at the top of [src/content.js](src/content.js).

## Install

[Install steps](INSTALL.md) for Chrome and the Claude desktop app, by keyboard with JAWS or for a sighted helper. About five minutes.

<sup>1</sup> 55% of 1,780 screen reader users named JAWS their main one in [WebAIM's 2026 survey](https://webaim.org/projects/screenreadersurvey11/).
