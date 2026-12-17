// A stand-in for the Claude desktop app: Electron renamed to Claude.exe, showing the claude.ai stand-in,
// so JAWS loads JAWDE's claude scripts for it. CI only; the real app needs a sign-in.
// STANDIN_MAX: maximized and without Electron's menu, as the demo video shows it.
const { app, BrowserWindow } = require('electron');
app.whenReady().then(() => {
  const max = !!process.env.STANDIN_MAX;
  const win = new BrowserWindow({ width: 1280, height: 900, title: 'Claude', show: !max });
  if (max) { win.removeMenu(); win.maximize(); win.show(); }
  // The real app's window is always "Claude", whatever page it shows.
  win.on('page-title-updated', (e) => e.preventDefault());
  win.loadURL(process.env.STANDIN_URL || 'http://127.0.0.1:8123/chat/c1');
});
