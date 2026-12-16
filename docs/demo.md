# JAWDE demo: what JAWS says

The [video](https://zpg6.github.io/jawde/) is JAWS 2027 on Windows, recorded as it ran in [the JAWS workflow](../.github/workflows/jaws.yml) (`only=demo`), in real time. The sound is JAWS's own voice at its default speed; JAWS also reads the title cards and names each key. The page is a copy of claude.ai's chat page: a ten-message chat about chickpeas, and she asks one more question. Below is what she pressed and what JAWS said, taken from the recording.

From the page opening to Claude's reply took plain JAWS about 1 minute 50 seconds. With JAWDE it took about 35 seconds, most of it JAWS reading the page as it opened and Claude writing the reply.

## Before: plain JAWS in Chrome

**Tab, Tab, Tab…** for 23 seconds. JAWS reads each link on the way (Projects, Chats, Trip plan, Soup recipe…), then "Write your prompt to Claude, edit, type in text."

**She types her question and presses Enter.** "Claude is responding." Then "Claude finished the response."

**Escape, Ctrl+Home, then H, sixteen times**, 67 seconds. "Recents, heading level 2. Weeknight cooking, heading level 2. You said: What can I cook with chickpeas? Claude responded: Chickpeas are very flexible. Ideas…" and on through every message and every heading inside the replies, until "Claude responded: Potato leek soup…, heading level 2."

## After: JAWDE in Chrome

The same chat, opened again, and the same question.

**The page opens.** "Weeknight cooking, Claude, document. Page has 2 regions, 14 headings and 5 links… JAWDE ready. Alt Shift H for help."

**Alt+Shift+M.** "Write your prompt to Claude, edit, type in text."

**She types her question and presses Enter, then Alt+Shift+L.** "Claude is responding. Waiting." Claude replies. "Claude finished the response. Chat messages, message 10 of 10, article region. Claude responded, heading level 2." She is on the reply.

**Insert+Down Arrow** (Say All). "Potato leek soup is easy and filling. It takes about 40 minutes. You need, heading level 3, list of 4 items, 3 leeks, sliced…" through "Blend until smooth, then season with salt and pepper." JAWS reads on to the end of the page. As JAWS starts reading, Chrome scrolls the page to the top of the chat; the video holds the picture on the reply while JAWS reads it.

**Alt+Shift+M, "Make it vegan.", Enter, Alt+Shift+L.** "Write your prompt to Claude, edit. Claude is responding. Waiting. Claude finished the response. Message 12 of 12… Claude responded, heading level 2."

**Insert+Down Arrow.** "To make it vegan, use olive oil instead of butter and vegetable broth. A splash of oat milk at the end keeps it creamy."

**Alt+Shift+C.** "Recent chats, modal dialog. Filter by name. Recent chats, list with 2 items. Trip plan, 2 hours ago…"

**Enter.** The trip plan opens: "Trip plan, Claude, document… Claude responded, heading level 2."

**Alt+Shift+H.** "JAWDE keys, modal dialog, list with 8 items. Alt Shift M: Go to the message box. Type or dictate, then press Enter to send. 1 of 8."

**Escape.** Back on "Claude responded, heading level 2."

## The desktop app: JAWDE's JAWS scripts

The same chat and question in the desktop app. Plain JAWS there is the same hunt as in Chrome, so the video doesn't repeat it; [the benchmark](bench.md) has its numbers.

**Alt+Shift+M.** "Write your prompt to Claude, edit, type in text."

**She types her question and presses Enter, then Alt+Shift+L.** "Claude is responding. Waiting." Then "Claude finished the response. Claude responded: Potato leek soup is easy and f…, heading level 2."

**Shift+2.** "You said: What is an easy dinner with potatoes and leeks?"

**2.** "Claude responded: Potato leek soup…"

The desktop part runs in a stand-in for Claude's app: the same page in an Electron window, so the test can drive it. The keys go through JAWDE's JAWS scripts, as they would in Claude's app.
