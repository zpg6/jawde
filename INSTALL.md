# Installing JAWDE

JAWDE isn't in the Chrome Web Store yet, so Chrome loads it from a folder. It takes about five minutes, once.

## With JAWS, by keyboard (Windows)

1. **Download.** In Chrome, Ctrl+L, type `github.com/zpg6/jawde/releases/latest/download/jawde.zip`, Enter. It saves to Downloads, often without JAWS saying so; Ctrl+J lists your downloads and Ctrl+W closes that list. Delete any older `jawde.zip` first, or the new one is saved as `jawde (1).zip`.
2. **Unzip.** Windows+E, Alt+D, type `%USERPROFILE%\Downloads`, Enter. Press J until JAWS says "jawde, Compressed (zipped) Folder". Press the Applications key (or Shift+F10), arrow to **Extract All**, Enter, and Enter again to extract into Downloads\jawde. A window opens on the new folder; Alt+F4 closes it. Keep this folder: Chrome runs JAWDE from it.
3. **Extensions page.** In Chrome, Ctrl+L, type `chrome://extensions`, Enter.
4. **Developer mode.** Tab until JAWS says "Developer mode". If it is off, press Space. Leave it on: turning it off turns JAWDE off too.
5. **Load it.** Tab to "Load unpacked, button", Enter. In the folder dialog, Alt+D, type `%USERPROFILE%\Downloads`, Enter. Press J until JAWS says "jawde" (the folder, not the zip), then Tab to "Select Folder, button", Enter.
6. **Check.** Open claude.ai and sign in, or press F5 if it was already open. The first time, JAWS says "JAWDE ready. Alt Shift H for help."

## Sighted helper

1. Download [jawde.zip](https://github.com/zpg6/jawde/releases/latest/download/jawde.zip) and extract it.
2. Go to `chrome://extensions` and turn on **Developer mode** (top right).
3. Choose **Load unpacked** and pick the folder with `manifest.json` in it.

## Updating

Extract the new zip over the same folder, then press **Reload** on JAWDE's card in `chrome://extensions`.

## If typing jumps around after Alt+Shift+M

JAWS didn't switch to forms mode; its "Semi-Auto Forms Mode" setting does this. Press Enter once in the message box, then type.

## Claude desktop app

In the Claude desktop app, JAWDE is a set of JAWS scripts with the same Alt+Shift keys. Claude itself isn't changed. JAWS loads the scripts whenever Claude is in front.

1. **Download.** In Chrome, Ctrl+L, type `github.com/zpg6/jawde/releases/latest/download/jawde-jaws.zip`, Enter.
2. **Unzip.** As in step 2 above, but for `jawde-jaws`. It extracts into Downloads\jawde-jaws.
3. **Install.** In that folder, press I until JAWS says "install", then Enter. If Windows says it protected your PC, choose **More info**, then **Run anyway**. A window says "JAWS 2027: installed."; press any key to close it. JAWS must have been started at least once.
4. **Check.** Switch to Claude (Alt+Tab away and back) and press Alt+Shift+H.

Differences from Chrome: Alt+Shift+C lists the chats in Claude's sidebar, and there is no helper strip.
