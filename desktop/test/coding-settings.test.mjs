import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hide, HIDDEN, nodeAt, shorten, unhide } from '../src/coding/schema.mjs';
import { createSettings } from '../src/coding/settings.mjs';
import { createNotes } from '../src/coding/notes.mjs';
import { createCommands, readHelp, risks } from '../src/coding/commands.mjs';

const known = (id) => JSON.parse(readFileSync(new URL(`../src/coding/known/${id}.json`, import.meta.url), 'utf8'));
const place = () => { const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'conf-'))), env = { CODEX_HOME: join(base, '.codex'), XDG_CONFIG_HOME: join(base, 'config'), PATH: process.env.PATH }; mkdirSync(env.CODEX_HOME); mkdirSync(join(env.XDG_CONFIG_HOME, 'opencode'), { recursive: true }); return { base, env, dir: join(base, 'app') }; };
const none = { look: async (id) => ({ name: id }) };

test('the list of what both can be set to is complete enough to draw a control for each', () => {
  for (const id of ['codex', 'opencode']) {
    const k = known(id), seen = new Set(); let n = 0; assert.match(k.version, /^\d+\.\d+\.\d+/);
    const walk = (x, deep) => { assert.ok('bsniclmgoar'.includes(x.t), JSON.stringify(x)); n++; if (x.t === 'r') { assert.ok(k.settings.defs[x.n], x.n); if (!seen.has(x.n)) { seen.add(x.n); walk(k.settings.defs[x.n], deep); } } if (x.t === 'c') assert.ok(x.c.length); for (const y of [x.i, x.x, ...(x.o ?? []), ...Object.values(x.f ?? {})]) if (y) walk(y, deep + 1); };
    walk(k.settings.root, 0); assert.ok(n > 200, `${id} ${n}`); assert.ok(k.commands.commands.length > 10); assert.ok(k.slash.length > 20);
  }
  const c = known('codex').settings; assert.deepEqual(nodeAt(c, ['sandbox_mode']).c.map(([v]) => v), ['read-only', 'workspace-write', 'danger-full-access']); assert.equal(nodeAt(c, ['tui', 'animations']).t, 'b'); assert.equal(nodeAt(c, ['tea_mode']), undefined);
});

test('a description is made short, with choices, limits and own names', () => {
  const s = shorten({ definitions: { Mode: { oneOf: [{ enum: ['a'], description: 'First' }, { enum: ['b'] }] }, Loop: { type: 'object', properties: { again: { $ref: '#/definitions/Loop' } } } }, type: 'object', properties: { mode: { allOf: [{ $ref: '#/definitions/Mode' }], description: 'Which' }, n: { type: ['integer', 'null'], minimum: 1 }, by: { type: 'object', additionalProperties: { type: 'boolean' } }, loop: { $ref: '#/definitions/Loop' }, any: {} }, additionalProperties: false });
  assert.deepEqual(s.root.f.mode, { t: 'c', c: [['a', 'First'], ['b']], d: 'Which' }); assert.deepEqual(s.root.f.n, { t: 'i', lo: 1 }); assert.deepEqual(s.root.f.by, { t: 'm', x: { t: 'b' } }); assert.equal(s.root.f.any.t, 'a'); assert.equal(nodeAt(s, ['loop', 'again', 'again']).t, 'g');
});

test('keys and passwords stay out of the page and come back unharmed', () => {
  const v = { a: { apiKey: 'sk-1', bearer_token_env_var: 'TEA' }, http_headers: { X: 'one', Authorization: 'Bearer z' }, model_max_output_tokens: 5, list: [{ token: 't' }], ok: '{env:TEA}' }, h = hide(v);
  assert.equal(h.a.apiKey, HIDDEN); assert.equal(h.a.bearer_token_env_var, 'TEA'); assert.equal(h.http_headers.X, HIDDEN); assert.equal(h.list[0].token, HIDDEN); assert.doesNotMatch(JSON.stringify(h), /sk-1|Bearer z|"one"/); assert.deepEqual(unhide(h, v), v); assert.throws(() => unhide({ token: HIDDEN }, {}), /again/);
});

test('settings of OpenCode are changed in place, with its comments, and can be put back', async () => {
  const { base, env, dir } = place(), f = join(env.XDG_CONFIG_HOME, 'opencode', 'opencode.json'), was = '{\n  // mine\n  "model": "a/b",\n  "provider": { "x": { "options": { "apiKey": "sk-1" } } },\n}\n'; writeFileSync(f, was);
  const s = createSettings({ dir, env, home: base, agents: none }), look = await s.look({ id: 'opencode' }); assert.equal(look.values.provider.x.options.apiKey, HIDDEN); assert.equal(look.version, known('opencode').version);
  const r = await s.set({ id: 'opencode', file: 'look', edits: [{ key: ['theme'], value: 'tea' }, { key: ['keybinds', 'app_exit'], value: 'ctrl+q' }] }); assert.equal(r.values.theme, 'tea'); assert.ok(existsSync(join(env.XDG_CONFIG_HOME, 'opencode', 'tui.json')));
  await assert.rejects(s.set({ id: 'opencode', edits: [{ key: ['share'], value: 'auto' }] }), (e) => e.needs === 'agent'); assert.equal(readFileSync(f, 'utf8'), was, 'nothing is written that was not tried first');
  await assert.rejects(s.set({ id: 'opencode', edits: [{ key: ['__proto__', 'x'], value: 1 }] }), /not a change/); await assert.rejects(s.set({ id: 'opencode', folder: 'here', edits: [{ key: ['a'], value: 1 }] }), /not there/);
  const { list } = await s.olds({ id: 'opencode' }); assert.equal(list.length, 1); assert.equal(list[0].empty, true); await s.putBack({ name: list[0].name }); assert.ok(!existsSync(join(env.XDG_CONFIG_HOME, 'opencode', 'tui.json'))); await assert.rejects(s.putBack({ name: '../x' }), /not there/);
});

test('a file with a mistake is said so with its line, and is mended here as text', async () => {
  const { base, env, dir } = place(), f = join(env.CODEX_HOME, 'config.toml'); writeFileSync(f, 'model = "a"\nsandbox_mode = \n'); const s = createSettings({ dir, env, home: base, agents: none });
  assert.match((await s.look({ id: 'codex' })).wrong, /line 2/); await assert.rejects(s.set({ id: 'codex', edits: [{ key: ['model'], value: 'b' }] }), /mistake/); await assert.rejects(s.mend({ id: 'codex', text: 'still = ' }), /mistake/);
  const r = await s.mend({ id: 'codex', text: 'model = "a"\n' }); assert.equal(r.values.model, 'a'); await assert.rejects(s.broken({ id: 'codex' }), /no mistake/); assert.equal((await s.olds({ id: 'codex' })).list.length, 1);
});

test('helpers, skills, commands and standing words are files that can be made, changed and put back', async () => {
  const { base, env, dir } = place(), settings = createSettings({ dir, env, home: base, agents: none }), n = createNotes({ settings, dir, env, home: base }), folder = join(base, 'work'); mkdirSync(folder);
  await n.set({ id: 'codex', kind: 'helper', name: 'reviewer', fields: { name: 'reviewer', description: 'Looks', developer_instructions: 'Look.\nWell.' } }); await n.set({ id: 'opencode', folder, kind: 'skill', name: 'tea', text: '---\nname: tea\n---\nHot.' }); await n.set({ id: 'opencode', kind: 'command', name: 'team/check', text: 'Check $ARGUMENTS' }); await n.set({ id: 'codex', folder, kind: 'rules', text: 'Be brief.' });
  assert.equal((await n.list({ id: 'codex' })).kinds.helper[0].fields.developer_instructions, 'Look.\nWell.'); assert.equal((await n.list({ id: 'opencode' })).kinds.command[0].name, 'team/check'); assert.equal(readFileSync(join(folder, 'AGENTS.md'), 'utf8'), 'Be brief.');
  for (const name of ['../out', '/etc/x', 'a/../../b', 'con', '', 'a b', 'C:x']) await assert.rejects(n.set({ id: 'opencode', kind: 'command', name, text: 'x' }), /letters, numbers/, name); await assert.rejects(n.set({ id: 'opencode', folder, kind: 'skill', name: 'tea', text: 'x', fresh: true }), /already/); await assert.rejects(n.set({ id: 'codex', folder, kind: 'command', name: 'x', text: 'x' }), /not known/);
  const { kept } = await n.drop({ id: 'opencode', folder, kind: 'skill', name: 'tea' }); assert.equal((await n.list({ id: 'opencode', folder })).kinds.skill.length, 0); assert.match(readFileSync(join(kept, 'SKILL.md'), 'utf8'), /Hot/);
});

test('commands come from the help, run without a terminal, and ask before what cannot be undone', async () => {
  const { base, env, dir } = place(), program = join(base, 'tea.mjs'); mkdirSync(dir);
  writeFileSync(program, `const a=process.argv.slice(2);if(a.includes('--help')){console.log(a.length>1?'Pours tea\\n\\nUsage: codex pour [OPTIONS] <CUP>\\n\\nArguments:\\n  <CUP>\\n          Which cup\\n\\nOptions:\\n      --hot\\n          Very hot\\n\\n  -s, --sugar <LUMPS>\\n          How sweet\\n          \\n          [possible values: none, one]\\n\\n  -h, --help\\n          Print help':'Tea\\n\\nUsage: codex <COMMAND>\\n\\nCommands:\\n  pour    Pours tea\\n  delete  Throws it away\\n  help    Print this\\n\\nOptions:\\n  -h, --help\\n          Print help')}else if(a[0]==='pour'&&a.includes('slow'))setInterval(()=>{},1e3);else{console.log(JSON.stringify(a));process.exit(a.includes('bad')?3:0)}`);
  const agents = { look: async () => ({ name: 'Tea', program: process.execPath, running: '9.9.9' }) }, { startTree } = await import('../src/coding/tree.mjs');
  const run = join(base, process.platform === 'win32' ? 'tea.cmd' : 'tea'); if (process.platform === 'win32') return; writeFileSync(run, `#!/bin/sh\nexec "${process.execPath}" "${program}" "$@"\n`, { mode: 0o755 });
  const h = await readHelp(run, 'codex', ['pour'], process.env); assert.deepEqual(h.args.map((a) => [a.name, a.must]), [['CUP', true]]); assert.deepEqual(h.options.map((o) => [o.flags, o.takes, o.choices]), [[['--hot'], undefined, undefined], [['--sugar', '-s'], 'LUMPS', [['none'], ['one']]]]);
  const c = createCommands({ agents: { look: async () => ({ ...(await agents.look()), program: run }) }, env: { ...process.env, ...env }, home: base, start: startTree }), until = async (id) => { for (let i = 0; i < 200; i++) { const r = c.read({ run: id }); if (r.state !== 'running') return r; await new Promise((ok) => setTimeout(ok, 25)); } throw new Error('late'); };
  assert.deepEqual((await c.list({ id: 'codex' })).commands.commands.map((x) => x.name), ['pour', 'delete']);
  const r = await until((await c.run({ id: 'codex', words: ['pour'], options: [{ flag: '--sugar', value: 'one' }, { flag: '--hot' }], args: ['--odd cup'] })).id); assert.equal(r.output.trim(), '["pour","--sugar=one","--hot","--","--odd cup"]'); assert.equal(r.state, 'done'); assert.equal((await until((await c.run({ id: 'codex', words: ['pour'], args: ['bad'] })).id)).code, 3);
  await assert.rejects(c.run({ id: 'codex', words: ['delete'] }), (e) => e.needs === 'sure'); await assert.rejects(c.run({ id: 'codex', words: ['pour'], options: [{ flag: '--cold' }] }), /not known/); await assert.rejects(c.run({ id: 'codex', words: ['brew'] }), /not known/);
  const s = await c.run({ id: 'codex', words: ['pour'], args: ['slow'] }); assert.equal(c.busy(), true); await c.stop({ run: s.id }); assert.equal(c.read({ run: s.id }).state, 'stopped'); assert.equal(c.busy(), false);
  assert.deepEqual(risks(['exec'], [{ flag: '--dangerously-bypass-approvals-and-sandbox' }]), ['trust']); assert.deepEqual(risks(['session', 'delete'], []), ['change']); assert.deepEqual(risks(['exec'], [{ flag: '--sandbox', value: 'danger-full-access' }]), ['trust']);
});
