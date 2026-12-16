// bench.json as a markdown table: for each task, chat length and way, the keys pressed and the words JAWS
// said to get there, Chrome and the desktop app side by side.   node test/jaws/bench-table.mjs bench.json
import { readFileSync } from 'node:fs';

const runs = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
const apps = [...new Set(runs.map((r) => r.app))];
// Capped: the key ran out before JAWS said the place. Unheard: one key, and JAWS never said where she was.
const cell = (r) => !r ? ' | ' : r.error ? 'error | ' : r.capped ? `> ${r.keys} | > ${r.words}` : !r.hit ? `${r.keys}, unheard | ${r.words}`
  : r.ok ? `${r.keys} | ${r.words}` : `${r.keys}, not done | ${r.words}`;
const tasks = [...new Set(runs.map((r) => r.task))], who = ['Typical', 'Expert', 'JAWDE'];
runs.sort((a, b) => tasks.indexOf(a.task) - tasks.indexOf(b.task) || a.messages - b.messages || who.indexOf(a.who) - who.indexOf(b.who));
const rows = new Map();
for (const r of runs) { const k = [r.task, r.messages, r.who, r.way].join(' | '); rows.set(k, [...rows.get(k) || [], r]); }
console.log([
  `| Task | Messages | Who | Way | ${apps.map((a) => `${a} keys | ${a} words`).join(' | ')} |`,
  `|${' --- |'.repeat(4 + 2 * apps.length)}`,
  ...[...rows].map(([k, rs]) => `| ${k} | ${apps.map((a) => cell(rs.find((r) => r.app === a))).join(' | ')} |`),
].join('\n'));
