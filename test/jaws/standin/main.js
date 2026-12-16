// A stand-in for the Claude desktop app: Electron renamed to Claude.exe, showing the claude.ai stand-in,
// so JAWS loads JAWDE's claude scripts for it. CI only; the real app needs a sign-in.
const { app, BrowserWindow } = require('electron');
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 1280, height: 900, title: 'Claude' });
  win.loadURL(process.env.STANDIN_URL || 'http://127.0.0.1:8123/chat/c1');
});
