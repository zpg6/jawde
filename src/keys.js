// Every JAWDE command is Alt+Shift plus one key. Shared by the page script and the help popup.
globalThis.JAWDE_KEYS = [
  { code: 'KeyM', key: 'M', action: 'message', label: 'Message box', help: 'Go to the message box to type or dictate.' },
  { code: 'KeyS', key: 'S', action: 'send', label: 'Send', help: 'Send what is in the message box. Enter also sends.' },
  { code: 'KeyD', key: 'D', action: 'dictate', label: 'Dictate', help: 'Start or stop Claude dictation.' },
  { code: 'KeyL', key: 'L', action: 'latest', label: 'Latest reply', help: "Go to Claude's latest reply. Then Down Arrow reads it line by line, or Insert+Down Arrow reads it all." },
  { code: 'KeyR', key: 'R', action: 'read', label: 'Read reply aloud', help: "Read Claude's latest reply aloud without moving. Press Control to stop speech." },
  { code: 'ArrowUp', key: 'Up Arrow', action: 'prev', label: 'Previous message', help: 'Go to the previous message.' },
  { code: 'ArrowDown', key: 'Down Arrow', action: 'next', label: 'Next message', help: 'Go to the next message.' },
  { code: 'KeyX', key: 'X', action: 'stop', label: 'Stop Claude', help: 'Stop Claude while it is replying.' },
  { code: 'KeyN', key: 'N', action: 'newChat', label: 'New chat', help: 'Start a new chat.' },
  { code: 'KeyC', key: 'C', action: 'chats', label: 'Chats', help: 'List your recent chats. Inside a project, lists that project\'s chats.' },
  { code: 'KeyP', key: 'P', action: 'projects', label: 'Projects', help: 'List your projects.' },
  { code: 'KeyW', key: 'W', action: 'where', label: 'Where am I', help: 'Say which chat or project is open and whether Claude is replying.' },
  { code: 'KeyO', key: 'O', action: 'autoRead', label: 'Auto-read on or off', help: 'Turn automatic reading of new replies on or off.' },
  { code: 'KeyJ', key: 'J', action: 'panel', label: 'JAWDE buttons', help: 'Go to the JAWDE buttons.' },
  { code: 'KeyH', key: 'H', action: 'help', label: 'Help', help: 'List these keys.' },
];
