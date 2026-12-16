// Every JAWDE command is Alt+Shift plus one key. Shared by the page script and the help popup.
globalThis.JAWDE_KEYS = [
  { code: 'KeyM', key: 'M', action: 'message', label: 'Message box', help: 'Go to the message box. Type or dictate, then press Enter to send.' },
  { code: 'KeyL', key: 'L', action: 'latest', label: 'Latest reply', help: "Go to Claude's latest reply. While Claude is still replying, it says Waiting and takes you there when the reply is done." },
  { code: 'KeyD', key: 'D', action: 'dictate', label: 'Dictate', help: 'Start or stop dictation. Takes you to the message box, so Enter sends.' },
  { code: 'KeyX', key: 'X', action: 'stop', label: 'Stop', help: 'Stop Claude while it is replying.' },
  { code: 'KeyN', key: 'N', action: 'newChat', label: 'New chat', help: 'Start a new chat.' },
  { code: 'KeyC', key: 'C', action: 'chats', label: 'Chats', help: 'List your recent chats. Enter opens one at its latest reply.' },
  { code: 'KeyP', key: 'P', action: 'projects', label: 'Projects', help: 'List your projects. Enter opens one.' },
  { code: 'KeyH', key: 'H', action: 'help', label: 'Help', help: 'List these keys.' },
];
