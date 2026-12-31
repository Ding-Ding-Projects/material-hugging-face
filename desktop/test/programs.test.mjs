import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPrograms, fromZip, judge, PINS, UV, shellAt } from '../src/hf/programs.mjs';

/** A small ZIP with one packed and one plain file. */
export function zip(files) {
  const parts = [], list = []; let at = 0;
  for (const [name, text, packed] of files) {
    const raw = Buffer.from(text), data = packed ? deflateRawSync(raw) : raw, n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(packed ? 8 : 0, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(packed ? 8 : 0, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); list.push(c, n); at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(list), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, e]);
}
const config = { changed: () => ({ HF_HOME: '/somewhere' }) };
const ended = (events, key) => new Promise((ok) => { const t = setInterval(() => { const e = events.find((x) => x.key === key && x.type === 'end'); if (e) { clearInterval(t); ok(e); } }, 20); });

test('one file is read out of a ZIP and a damaged one is refused', () => {
  const z = zip([['a/readme', 'hi', false], ['x.data/scripts/uv', 'program'.repeat(100), true]]);
  assert.equal(fromZip(z, (n) => n.endsWith('/scripts/uv')).toString(), 'program'.repeat(100));
  assert.throws(() => fromZip(z, (n) => n === 'no'), /not in/);
  assert.throws(() => fromZip(Buffer.alloc(50), () => true), /not a ZIP/);
});

test('looking runs at once, changing asks, and what needs a terminal is not started', () => {
  assert.deepEqual(judge('hf', ['repos', 'list'], 'repos list'), { ok: true, asks: false });
  assert.equal(judge('hf', ['repos', 'delete', 'a/b'], 'repos delete').asks, true);
  assert.equal(judge('hf', ['repos', 'delete', 'list'], 'repos list').ok, false);
  assert.equal(judge('hf', ['auth', 'token'], 'auth token').ok, false);
  assert.equal(judge('hf', ['auth', 'token'], 'auth').ok, false);
  assert.equal(judge('hf', ['models', 'list', '--token=x'], 'models list').ok, false);
  assert.equal(judge('uv', ['run', 'x.py']).asks, true);
  assert.equal(judge('uv', ['pip', 'install', 'x']).ok, false);
  assert.equal(judge('sh', ['-c', 'ls']).ok, false);
  assert.deepEqual(judge('hf', ['spaces', 'ssh', 'tea/space'], 'spaces ssh'), { ok: true, asks: true });
});

test('a shell at Hugging Face is talked to line by line', { skip: process.platform === 'win32' }, async (t) => {
  assert.deepEqual(shellAt("hint\nssh -i 'C:\\My keys\\id' -p 2222 job-1@ssh.hf.example\n"), { to: 'job-1@ssh.hf.example', port: '2222' }); assert.deepEqual(shellAt('ssh tea-space@ssh.hf.space'), { to: 'tea-space@ssh.hf.space', port: undefined });
  for (const bad of ['', 'ssh -oProxyCommand=x', 'ssh a@-oProxyCommand=x', 'curl a@b']) assert.equal(shellAt(bad), undefined);
  const dir = mkdtempSync(join(tmpdir(), 'mhf-shell-')), events = []; for (const [n, s] of [['hf', '#!/bin/sh\nfor a; do [ "$a" = --dry-run ] && echo "ssh -p 2222 tea@ssh.example" && exit 0; done\nexit 9\n'], ['ssh', '#!/bin/sh\necho "ssh $*"\nexec sh\n']]) { writeFileSync(join(dir, n), s); chmodSync(join(dir, n), 0o755); }
  const p = createPrograms({ dir, config, env: { PATH: `${dir}:/usr/bin:/bin`, HOME: dir }, emit: (e) => events.push(e) }), said = () => events.filter((e) => e.text).map((e) => e.text).join('');
  t.after(() => p.stopAll()); assert.equal(p.say({ key: 'a', text: 'ls' }).ok, false); await p.run({ key: 'a', kind: 'hf', args: ['jobs', 'ssh', 'tea', '-i', '/keys/one'], command: 'jobs ssh' });
  for (let i = 0; i < 200 && !events.some((e) => e.type === 'talk'); i++) await new Promise((ok) => setTimeout(ok, 20)); assert.equal(p.say({ key: 'a', text: 'echo "tea $((40+2))"' }).ok, true); for (let i = 0; i < 200 && !/tea 42/.test(said()); i++) await new Promise((ok) => setTimeout(ok, 20));
  assert.match(said(), /ssh -T -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -i \/keys\/one -p 2222 tea@ssh\.example/); assert.match(said(), /^> echo "tea/m); assert.match(said(), /^tea 42$/m); p.say({ key: 'a', end: true }); assert.equal((await ended(events, 'a')).code, 0);
});

test('uv is fetched once, checked and kept, and a wrong sum is refused', { skip: process.platform === 'win32' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mhf-programs-')), events = [], script = '#!/bin/sh\necho "args: $*"\necho "home: $HF_HOME"\necho "token: $HF_TOKEN"\nexit 3\n';
  const z = zip([[`uv-${UV}.data/scripts/uv`, script, true]]), sum = createHash('sha256').update(z).digest('hex');
  let asked = 0;
  const make = (pin) => createPrograms({ dir, config, token: () => 'hf_secretsecret', env: { PATH: '/usr/bin:/bin', HOME: dir }, emit: (e) => events.push(e), pins: { [`${process.platform}-${process.arch}`]: ['uv.whl', pin] }, fetch: async () => { asked++; return new Response(z); } });
  const bad = make('0'.repeat(64));
  await bad.run({ key: 'a', kind: 'hf', args: ['env'], command: 'env' });
  assert.match((await ended(events, 'a')).error, /sum/);
  assert.equal(existsSync(join(dir, 'programs', `uv-${UV}`, 'uv')), false);
  const good = make(sum);
  await good.run({ key: 'b', kind: 'hf', args: ['env'], command: 'env' });
  assert.equal((await ended(events, 'b')).code, 3);
  const said = events.filter((e) => e.key === 'b' && e.type === 'out').map((e) => e.text).join('');
  assert.match(said, /args: tool run --from huggingface_hub==[\d.]+ hf env/);
  assert.match(said, /home: \/somewhere/);
  assert.match(said, /token: \[token\]/);
  await good.run({ key: 'c', kind: 'hf', args: ['env'], command: 'env' }); await ended(events, 'c');
  assert.equal(asked, 2);
  assert.equal(good.status().own, true);
});

test('nothing starts when the person says no, and a running one can be stopped', { skip: process.platform === 'win32' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mhf-programs-')), events = [], mark = join(dir, 'ran'), f = join(dir, 'hf');
  writeFileSync(f, `#!/bin/sh\necho ran > ${mark}\necho one\nsleep 30 &\nwait\n`); chmodSync(f, 0o755);
  const p = createPrograms({ dir, config, env: { PATH: `${dir}:/usr/bin:/bin`, HOME: dir }, emit: (e) => events.push(e) });
  const seen = [];
  assert.deepEqual(await p.run({ key: 'a', kind: 'hf', args: ['repos', 'delete', "it's"], command: 'repos delete' }, async (x) => { seen.push(x.line); return false; }), { ok: false, cancelled: true });
  assert.deepEqual(seen, ["hf repos delete 'it'\\''s'"]);
  assert.equal(existsSync(mark), false);
  await p.run({ key: 'a', kind: 'hf', args: ['version'], command: 'version' });
  await new Promise((ok) => { const t = setInterval(() => { if (events.some((e) => e.type === 'out')) { clearInterval(t); ok(); } }, 20); });
  assert.equal(readFileSync(mark, 'utf8'), 'ran\n');
  p.stop('a');
  assert.equal((await ended(events, 'a')).stopped, true);
});

test('every kind of computer the app is built for has a sum', () => { for (const k of ['win32-x64', 'linux-x64']) assert.match(PINS[k][1], /^[0-9a-f]{64}$/); });
