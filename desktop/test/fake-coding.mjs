// Made-up coding sessions on disk, for pictures and for looking at the page without an agent.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function writeSessions(dir, { now = Date.now(), folder = process.platform === 'win32' ? 'C:\\Work' : '/work' } = {}) {
  const sep = process.platform === 'win32' ? '\\' : '/', model = { what: { kind: 'ollama', model: 'qwen3-coder:30b' }, label: 'Qwen3-Coder 30B', context: 65_536 };
  const write = (id, about, items = []) => { const d = join(dir, 'sessions', id); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'about.json'), JSON.stringify({ id, model, rights: 'ask', state: 'idle', at: now, made: now - 4e5, seq: items.length + 1, ran: 0, turns: [], ...about, folder: `${folder}${sep}${about.folder}` })); writeFileSync(join(d, 'items.json'), JSON.stringify(items.map((i, n) => ({ id: `i${n}`, seq: n + 1, at: now - 3e5 + n * 2e4, ...i })))); };
  const diff = '@@ -11,3 +11,4 @@\n export function dateOf(menu) {\n-  return menu.date.slice(0, 5);\n+  const day = new Date(menu.date);\n+  return day.toLocaleDateString(menu.language);\n }\n';
  write('s-0000000000a1', { tool: 'codex', title: 'Fix the date in the menu', folder: 'menu-site', named: true, ran: 2, tokens: { in: 41_200, out: 1900, now: 18_100, window: 65_536 }, plan: [{ text: 'Find where the date is written', state: 'done' }, { text: 'Change it to a full date', state: 'done' }, { text: 'Run the tests', state: 'done' }, { text: 'Say what changed', state: 'done' }], files: [{ path: 'src/menu.js', how: 'edit', add: 2, del: 1 }, { path: 'test/menu.test.js', how: 'edit', add: 14, del: 0 }] }, [
    { kind: 'you', mine: true, text: 'The date on the menu shows only the month and the day. Show the whole date in the language of the menu.' }, { kind: 'text', text: 'The date is cut off in one place. This looks at how it is used first.' }, { kind: 'use', name: 'read', about: 'src/menu.js', state: 'done' },
    { kind: 'change', state: 'done', files: [{ path: 'src/menu.js', how: 'edit', add: 2, del: 1, diff }] }, { kind: 'run', line: 'npm test', state: 'done', code: 0, took: 4100, output: '> menu-site test\n> node --test\n\npass 23\nfail 0\n', credit: 1 }, { kind: 'text', text: 'The menu now shows the **whole date** in its own language, and all 23 tests pass.' },
  ]);
  write('s-0000000000a2', { tool: 'opencode', title: 'Tidy the photo script', folder: 'photo-tools', named: true, at: now - 8e6 }); write('s-0000000000a3', { tool: 'opencode', title: 'Explain how orders are saved', folder: 'tea-shop', named: true, rights: 'read', at: now - 9e7 });
}
