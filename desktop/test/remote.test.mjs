// Web control in the desktop app: what it asks of Docker, who may ask what of this computer, and
// joining, against the real server of the page and a stand-in for Docker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRemote as createServer } from '../../remote/server/app.mjs';
import { scramble } from '../../remote/shared/words.mjs';
import { createRemote } from '../src/remote/index.mjs';
import { createHosting, lan } from '../src/remote/host.mjs';
import { image, start } from '../src/remote/host-commands.mjs';

const WORD = 'warm-dumplings-at-noon', wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const until = async (what, f, ms = 20_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(15)) { const v = await f(); if (v) return v; } assert.fail(`Waited too long: ${what}`); };
const files = { server: fileURLToPath(new URL('../../remote', import.meta.url)), dist: '', ui: '' };
const memory = () => { const m = new Map(); return { m, put: async (k, v) => { m.set(k, v); return true; }, get: async (k) => m.get(k) ?? null, remove: async (k) => m.delete(k) }; };

async function make(t, o = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'mhf-web-')), web = join(dir, 'web'), server = await createServer({ dir: join(dir, 'data'), web, version: '1', log: () => {} }), p = await server.listen({ here: 0, far: 0, host: '127.0.0.1' }), calls = [];
  // Docker is left out: the page's server runs right here and is asked the same questions.
  const hosting = { calls, place: (w) => w || '', names: () => ['127.0.0.1'], desk: async (_w, q) => { calls.push(q); return { ok: true, ...(await server.manage(q)) }; }, look: async () => ({ docker: 'running', box: { state: 'running', here: p.here, far: 0 }, state: { ok: true, ...(await server.manage({ do: 'state' })) } }), host: async (q, job) => { calls.push({ do: 'host', ...q }); job.steps = [{ id: 'start', state: 'done' }]; if (q.owner && !(await server.manage({ do: 'state' })).owner) await server.manage({ do: 'owner', ...q.owner }); return { here: p.here, far: 0, state: await server.manage({ do: 'state' }) }; }, open: async () => ({ here: p.here, far: p.far }), start: async () => {}, stop: async () => {}, remove: async () => { calls.push({ do: 'remove' }); } };
  const computer = async (name, c = {}) => { const d = await mkdtemp(join(dir, 'pc-')), out = [], vault = memory(), r = createRemote({ dir: d, files, vault, coding: () => c.coding, need: async () => {}, version: '9', emit: (x) => { out.push(x); if (x.ask) c.answer?.(x.ask, r); }, hosting, pace: { first: 40, most: 200, quiet: 3000, together: 5 } }); await r.start(); all.push(r); return { r, out, vault, dir: d, name, run: async (op, v = {}) => { const a = await r.run({ op, ...v }); return a.ok ? a.value : Promise.reject(Object.assign(new Error(a.error), a)); } }; };
  const all = []; t.after(async () => { for (const r of all) r.close(); await server.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); }); void o;
  const ask = (id, op, args = {}) => server.computers.ask(id, op, args, { name: 'Owner' });
  return { server, port: p.here, address: `http://127.0.0.1:${p.here}`, hosting, computer, ask };
}
const fake = () => { let hear; const said = [], s = { id: 'a', tool: 'codex', title: 'Menu', folder: '/w', model: { label: 'oss' }, state: 'asking', rights: 'ask', at: 1, seq: 3 }; const o = { said, s, tell: (e) => hear?.(e), tools: async () => ({ ok: true, tools: [{ id: 'codex', name: 'Codex', ready: true }] }), models: async () => ({ ok: true, models: [{ id: 'x', label: 'oss' }] }), folders: async () => ({ ok: true, folders: ['/w'] }), list: async () => ({ ok: true, sessions: [s] }), read: async () => ({ ok: true, session: s, seq: 3, items: [{ id: 'i', kind: 'ask', open: true, line: 'npm test' }] }), on: (f) => { hear = f; return () => { hear = undefined; }; }, start: async (v) => { said.push(['start', v]); return { ok: true, id: 'b' }; }, answer: async (...v) => { said.push(['answer', ...v]); return { ok: true }; }, stop: async (id) => { said.push(['stop', id]); return { ok: true }; }, say: async () => ({ ok: false, needs: 'yolo', error: 'no' }), giveYes: async (id, n) => { said.push(['yes', id, n]); return { ok: true, left: n }; } }; return o; };

test('what Docker is asked for: no folder, no rights, no way to Docker, nothing of the password', () => {
  const l = start({ image: 'x', here: 8787, far: 8788, version: '1' }), text = l.join(' ');
  for (const w of ['--read-only', '--cap-drop ALL', '--security-opt no-new-privileges', '127.0.0.1:8787:8080']) assert.ok(text.includes(w), w); assert.ok(!/docker\.sock|--privileged|--network host|:\/host/.test(text)); assert.ok(!start({ image: 'x', here: 8787 }).join(' ').includes('8443'), 'the home network is shut unless it was opened');
  assert.deepEqual(image({ tag: 'a', dir: '/d', quiet: false }).slice(0, 3), ['build', '--progress', 'plain']);
  assert.deepEqual(lan({ 'vEthernet (WSL)': [{ family: 'IPv4', address: '172.20.0.1' }], Ethernet: [{ family: 'IPv4', address: '10.0.0.4' }, { family: 'IPv6', address: 'fe80::1' }], 'Wi-Fi': [{ family: 'IPv4', address: '192.168.1.9' }], lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }] }), ['192.168.1.9', '10.0.0.4']);
});

test('an address that is not at home is turned down before Docker is asked for anything', async () => {
  const h = createHosting({ files, need: async () => assert.fail('nothing is fetched'), version: '1', env: { PATH: '' } }), owner = { username: 'Owner', word: 'x' };
  for (const where of ['me@203.0.113.9', 'me@example.com', 'me@8.8.8.8:2222']) await assert.rejects(h.host({ where, owner }, { steps: [], tell() {} }), /not one at home/, where);
});

test('an owner typed in before hosting is handed over scrambled, and this computer joins by itself', async (t) => {
  const h = await make(t), a = await h.computer('Studio PC'); await assert.rejects(a.run('host', { owner: { username: 'Owner', password: 'short' } }), /10 characters/); await assert.rejects(a.run('host', { open: true }), /register first/);
  await a.run('host', { owner: { username: 'Owner', password: WORD } }); await until('it joined', () => a.r.view().link.is === 'joined'); const q = h.hosting.calls.find((c) => c.do === 'host'); assert.match(q.owner.word, /^scrypt\$/); assert.ok(!JSON.stringify([h.hosting.calls, a.out, a.r.view(), await readFile(join(a.dir, 'web-control-settings.json'), 'utf8')]).includes(WORD), 'the password is nowhere');
  const key = [...a.vault.m.values()][0]; assert.ok(key && !(await readFile(join(a.dir, 'web-control-settings.json'), 'utf8')).includes(key), 'the key is only in the vault');
  await a.run('host', { owner: { username: 'Other', password: `${WORD}2` } }); await until('done', () => a.r.view().job.done); assert.equal((await h.server.manage({ do: 'state' })).owner.name, 'Owner', 'an owner is never written over'); assert.equal((await h.server.manage({ do: 'state' })).computers.length, 1, 'and the computer is there once');
  const v = await a.run('now', { look: true }); assert.equal(v.seen.page.computers[0].me, true); assert.equal(v.seen.page.code.length, 6);
  // Where the system has no safe for keys, the computer that hosts the page gets a new one when the app starts.
  a.r.close(); a.vault.m.clear(); const again = createRemote({ dir: a.dir, files, vault: a.vault, coding: () => undefined, need: async () => {}, version: '9', emit: () => {}, hosting: h.hosting, pace: { first: 40, most: 200, quiet: 3000, together: 5 } }); t.after(() => again.close()); await again.start(); await until('it is back with a new key', () => again.view().link.is === 'joined'); assert.equal((await h.server.manage({ do: 'state' })).computers.length, 1); again.close(); await a.r.start();
  await a.run('remove'); assert.equal(a.r.view().page, null); assert.equal(a.vault.m.size, 0);
});

test('this computer decides what may be asked of it', async (t) => {
  const c = fake(), h = await make(t); await h.server.manage({ do: 'owner', username: 'Owner', word: await scramble(WORD) }); const asked = [], a = await h.computer('PC', { coding: c, answer: (q, r) => { asked.push(q.op); void r.run({ op: 'answer', id: q.id, value: { ok: true, was: q.op } }); } });
  const seen = await a.run('look', { address: h.address }); await assert.rejects(a.run('join', { address: h.address, print: seen.print, username: 'Owner', password: 'not-the-password' }), /do not go together/); assert.equal(a.r.view().page, null);
  await a.run('join', { address: h.address, print: seen.print, username: 'owner', password: WORD, name: 'Kitchen', level: 'control' }); const [pc] = await until('it is there', () => { const l = h.server.computers.list(); return l[0]?.online && l; }); assert.equal(pc.name, 'Kitchen'); assert.ok(!JSON.stringify(a.r.view()).includes(WORD));
  assert.equal((await h.ask(pc.id, 'chat.send', { id: '1', text: 'x' })).was, 'chat.send'); assert.equal((await h.ask(pc.id, 'agents.choices')).tools[0].id, 'codex'); assert.equal((await h.ask(pc.id, 'agents.read', { id: 'a' })).session.model, 'oss');
  assert.equal((await h.ask(pc.id, 'agents.start', { tool: 'codex', folder: '/w', model: 'x', text: 'go', rights: 'yolo' })).code, 'app', 'yolo is never started from the page'); assert.equal((await h.ask(pc.id, 'agents.say', { id: 'a', text: 'x' })).code, 'yolo'); assert.equal((await h.ask(pc.id, 'agents.yes', { id: 'a', n: 26 })).ok, false); assert.equal((await h.ask(pc.id, 'agents.yes', { id: 'a', n: 5 })).left, 5);
  for (const op of ['agents.rights', 'agents.constructor', 'vault.get', 'bridge.run', 'chat.__proto__', 'settings', 'host']) assert.equal((await h.ask(pc.id, op)).code, 'app', op); assert.deepEqual(asked, ['chat.send']);
  await until('the question is told', () => h.server.computers.list()[0].brief?.asking[0]?.text === 'npm test');
  await a.run('level', { level: 'look' }); assert.equal((await h.ask(pc.id, 'chat.send', {})).code, 'look'); assert.equal((await h.ask(pc.id, 'agents.stop', { id: 'a' })).code, 'look'); assert.equal((await h.ask(pc.id, 'chat.read', { id: '1' })).ok, true); await a.run('level', { level: 'off' }); assert.equal((await h.ask(pc.id, 'chat.read', {})).code, 'off'); assert.equal((await a.r.run({ op: 'level', level: 'all' })).ok, false);
  await a.run('level', { level: 'control' }); assert.equal(a.r.keeps(), true); await a.run('keep', { on: false }); assert.equal(a.r.keeps(), false); assert.equal((await h.ask(pc.id, 'agents.stop', { id: 'a' })).ok, true); assert.deepEqual(c.said.at(-1), ['stop', 'a']);
});

test('it comes back after the app was closed, leaves, and is told when it was removed', async (t) => {
  const h = await make(t); await h.server.manage({ do: 'owner', username: 'Owner', word: await scramble(WORD) }); const a = await h.computer('PC'); await a.run('join', { address: h.address, print: 'here', username: 'Owner', password: WORD, name: 'One' }); await until('joined', () => a.r.view().link.is === 'joined'); a.r.close();
  const again = createRemote({ dir: a.dir, files, vault: a.vault, coding: () => undefined, need: async () => {}, version: '9', emit: () => {}, hosting: h.hosting, pace: { first: 40, most: 200, quiet: 3000, together: 5 } }); t.after(() => again.close()); await again.start(); await until('joined again without a password', () => again.view().link.is === 'joined');
  const [pc] = h.server.computers.list(); await h.server.computers.remove(pc.id); await until('it knows that it was removed', () => again.view().link.is === 'removed' && !again.view().page); assert.equal(a.vault.m.size, 0); assert.equal((await again.run({ op: 'look', address: 'ftp://x' })).ok, false); void basename;
  const lost = createRemote({ dir: join(a.dir, 'none'), files, vault: memory(), coding: () => undefined, need: async () => {}, version: '9', emit: () => {}, hosting: h.hosting }); await lost.start(); assert.equal(lost.keeps(), false); assert.equal(lost.joined(), false, 'nothing happens before it was set up'); lost.close();
});
