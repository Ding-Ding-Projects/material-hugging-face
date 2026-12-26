import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runSessions } from '../src/local/agent-sessions.mjs';

test('finds the sessions of the known agents, names them by what was asked, and reads only those', async () => {
  const home = await mkdtemp(join(tmpdir(), 'sessions-'));
  await mkdir(join(home, '.claude/projects/one'), { recursive: true });
  await mkdir(join(home, '.codex/sessions/2026/12'), { recursive: true });
  await writeFile(join(home, 'private.jsonl'), '{"role":"user","content":"mine"}');
  const lines = (...l) => l.map((x) => JSON.stringify(x)).join('\n');
  await writeFile(join(home, '.claude/projects/one/a.jsonl'), lines({ type: 'user', isMeta: true, message: { role: 'user', content: 'not this' } }, { type: 'user', message: { role: 'user', content: '<command>nor this' } }, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Mend the test\nplease' }] } }));
  await writeFile(join(home, '.codex/sessions/2026/12/b.jsonl'), lines({ type: 'session_meta', payload: {} }, { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Add names' }] } }));
  await writeFile(join(home, '.claude/projects/one/notes.txt'), 'no');
  await symlink(join(home, 'private.jsonl'), join(home, '.claude/projects/one/link.jsonl')).catch(() => {});
  const r = await runSessions({ op: 'trace-find' }, { home }), found = JSON.parse(r.output);
  assert.deepEqual(found.folders, [{ from: 'Claude Code', count: 1 }, { from: 'Codex', count: 1 }]);
  assert.deepEqual(found.list.map((x) => x.title).sort(), ['Add names', 'Mend the test']);
  assert.ok(!r.output.includes('path') && found.names.includes(home));
  const one = found.list.find((x) => x.title === 'Add names');
  assert.match((await runSessions({ op: 'trace-read', key: one.key })).output, /Add names/);
  for (const key of ['s999999', join(home, 'private.jsonl'), undefined]) assert.equal((await runSessions({ op: 'trace-read', key })).ok, false);
});
