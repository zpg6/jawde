document.getElementById('keys').append(...globalThis.JAWDE_KEYS.map((k) => {
  const li = document.createElement('li');
  li.append(Object.assign(document.createElement('kbd'), { textContent: `Alt+Shift+${k.key}` }), ` ${k.help}`);
  return li;
}));
