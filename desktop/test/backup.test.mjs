// The whole way of a backup, there and back, against a stand-in for Docker Hub.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createBackups } from '../src/backup/backups.mjs';
import { layerSize, lockAll, locker, lockedSize, newLock, openAll, openLock, opener, PIECE, tarHead, weak } from '../src/backup/lock.mjs';
import { startRegistry } from './fake-registry.mjs';

const MIB = 1 << 20, cost = { N: 1 << 14, r: 8, p: 1 }, PASSWORD = 'correct horse battery 7', sizes = { part: 2 * MIB, chunk: 700_000, pad: MIB, atOnce: 2, still: 2000 };
const sha = (b) => createHash('sha256').update(b).digest('hex'), git = (b) => createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
const until = async (f, ms = 20_000) => { for (const end = Date.now() + ms; ;) { const r = await f(); if (r) return r; if (Date.now() > end) throw new Error('It took too long.'); await new Promise((ok) => setTimeout(ok, 15)); } };
const vaultOf = (m = new Map(), on = true) => ({ available: () => on, put: async (k, v) => { m.set(k, v); return true; }, get: async (k) => m.get(k) ?? null, remove: async (k) => m.delete(k), m });

/** A model in the shared cache, the way Hugging Face tools leave it. */
async function model(cache, repo = 'acme/tiny-chat', files = { 'config.json': Buffer.from('{"a":1}'), 'model.gguf': randomBytes(5 * MIB + 12345), 'sub/copy.json': Buffer.from('{"a":1}'), empty: Buffer.alloc(0) }) {
  const root = join(cache, `models--${repo.replace('/', '--')}`), commit = 'a'.repeat(40);
  await mkdir(join(root, 'refs'), { recursive: true }); await writeFile(join(root, 'refs', 'main'), commit); await mkdir(join(root, 'blobs'), { recursive: true });
  for (const [p, b] of Object.entries(files)) { const oid = b.length > 1000 ? sha(b) : git(b), at = join(root, 'snapshots', commit, p); await writeFile(join(root, 'blobs', oid), b); await mkdir(dirname(at), { recursive: true }); await symlink(join(p.includes('/') ? '../../..' : '../..', 'blobs', oid), at); }
  return { root, commit, files };
}
async function setup(t, o = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'backup-')), hub = await startRegistry(o.registry), cache = join(dir, 'hub'), vault = o.vault ?? vaultOf();
  await mkdir(cache, { recursive: true });
  const make = (more = {}) => createBackups({ dir: join(dir, 'app'), vault, fetch, cache: () => cache, downloads: async () => o.downloads ?? [], ollama: join(dir, 'ollama'), env: { MHF_IMAGE_REGISTRY: hub.base, MHF_IMAGE_HUB: hub.base }, sizes, cost, wait: () => new Promise((ok) => setTimeout(ok, 5)), ...more });
  const b = make(); t.after(async () => { b.stopAll(); hub.close(); await new Promise((ok) => setTimeout(ok, 50)); await rm(dir, { recursive: true, force: true }); });
  assert.deepEqual(await b.signIn({ user: hub.user, token: hub.token }), { ok: true, user: 'mei' });
  return { dir, hub, cache, vault, b, make };
}
const jobOf = async (b, id) => (await b.now()).jobs.find((j) => j.id === id);
const ended = (b, id) => until(async () => { const j = await jobOf(b, id); return ['done', 'failed', 'paused'].includes(j?.state) && j; });
const start = async (b, name = 'acme/tiny-chat', repo = 'mei/model-backups') => { const m = (await b.models()).models.find((x) => x.name === name); const r = await b.begin({ id: m.id, repo }, PASSWORD); assert.equal(r.error, undefined); return r.id; };

test('a lock opens with its password only, and notices every change', async () => {
  const { key, head } = await newLock(PASSWORD, cost);
  assert.deepEqual(await openLock(PASSWORD, head), key);
  await assert.rejects(openLock(`${PASSWORD}.`, head), /does not open/);
  await assert.rejects(openLock(PASSWORD, { ...head, id: 'other' }), /does not open/);
  await assert.rejects(openLock(PASSWORD, { ...head, N: 2 ** 30 }), /does not know/);
  const plain = randomBytes(PIECE * 2 + 7), locked = lockAll(key, '1', plain);
  assert.equal(locked.length, lockedSize(plain.length)); assert.deepEqual(openAll(key, '1', locked), plain);
  assert.throws(() => openAll(key, '2', locked), /damaged/, 'a part in the place of another');
  assert.throws(() => openAll(key, '1', locked.subarray(0, 16 + PIECE + 16)), /damaged/, 'a part that ends early');
  const bad = Buffer.from(locked); bad[PIECE] ^= 1; assert.throws(() => openAll(key, '1', bad), /damaged/);
  const swapped = Buffer.concat([locked.subarray(0, 16), locked.subarray(16 + PIECE + 16, 16 + 2 * (PIECE + 16)), locked.subarray(16, 16 + PIECE + 16), locked.subarray(16 + 2 * (PIECE + 16))]);
  assert.throws(() => openAll(key, '1', swapped), /damaged/, 'two pieces that changed places');
  const l = locker(key, '1', locked.subarray(0, 16)); assert.deepEqual(l.next(plain.subarray(0, PIECE), false), locked.subarray(16, 32 + PIECE), 'the same bytes again, so an upload can go on');
  assert.deepEqual(opener(key, '1', locked.subarray(0, 16), 1)(locked.subarray(16 + PIECE + 16, 16 + 2 * (PIECE + 16)), false), plain.subarray(PIECE, 2 * PIECE));
  assert.equal(tarHead('part-0000', 5).length, 512); assert.equal(layerSize(5) % 512, 0);
});

test('weak passwords are not taken', () => {
  for (const p of ['', 'short', 'aaaaaaaaaaaaaaaa', 'abcabcabcabcabc', 'MyPassword12345']) assert.ok(weak(p), p);
  for (const p of [PASSWORD, 'k3fd9-xw2mp-7hqzt-aaaab-cdefg', '一二三四五六七八九十十一']) assert.equal(weak(p), '', p);
});

test('a cached model goes to Docker Hub locked, is deleted here, and comes back the same', async (t) => {
  const { b, hub, cache, dir, vault } = await setup(t), m = await model(cache);
  const id = await start(b), j = await ended(b, id);
  assert.equal(j.state, 'done', j.error); assert.equal(j.open, true); assert.equal(j.done, j.total); assert.match(j.reference, /^sha256:/);
  // Nothing readable is out there: no name, no file name, no content.
  const r = hub.repos.get('mei/model-backups'), out = Buffer.concat([...r.blobs.values(), ...r.manifests.values()]).toString('latin1');
  for (const word of ['tiny-chat', 'acme', 'model.gguf', 'config.json', m.commit, PASSWORD]) assert.ok(!out.includes(word), word);
  assert.ok(!hub.seen.some((s) => /tiny-chat|acme/.test(s.path)));
  assert.equal(out.includes(m.files['model.gguf'].subarray(1000, 1040).toString('latin1')), false);
  // The password is nowhere on this computer, and the key is gone once the work is done.
  assert.ok(!(await readFile(join(dir, 'app', 'backups.json'), 'utf8')).includes(PASSWORD)); assert.ok(![...vault.m.values()].includes(PASSWORD)); assert.deepEqual([...vault.m.keys()], ['docker-hub']);
  // It is an ordinary image: each layer is a tar file whose hash is in the list.
  const config = JSON.parse([...r.blobs.values()].find((x) => x[0] === 123)), man = JSON.parse([...r.manifests.values()][0]); assert.deepEqual(config.rootfs.diff_ids, man.layers.map((l) => l.digest)); assert.ok([...r.blobs.values()].filter((x) => x[0] !== 123).every((x) => x.toString('latin1', 257, 262) === 'ustar'));
  assert.ok((await b.models()).models[0].made, 'the list says that it is backed up');

  await rm(m.root, { recursive: true });
  const f = await b.find('mei/model-backups'); assert.equal(f.found.length, 1); assert.equal(f.found[0].open, false);
  assert.match((await b.unlock([], 'not the password 1')).error, /does not open/); assert.equal((await b.restore({ repo: 'mei/model-backups', tag: f.found[0].tag })).needs, 'password');
  const u = await b.unlock([], PASSWORD); assert.equal(u.found[0].name, 'acme/tiny-chat'); assert.equal(u.found[0].files.length, 4);
  const back = await b.restore({ repo: 'mei/model-backups', tag: f.found[0].tag }), k = await ended(b, back.id); assert.equal(k.state, 'done', k.error);
  for (const [p, bytes] of Object.entries(m.files)) assert.deepEqual(await readFile(join(m.root, 'snapshots', m.commit, p)), bytes, p);
  assert.equal(await readFile(join(m.root, 'refs', 'main'), 'utf8'), m.commit); assert.deepEqual((await readdir(cache)).filter((x) => x.startsWith('.')), []);
  assert.deepEqual((await b.models()).models[0].half, false);
});

test('a broken upload goes on where it stopped, also after a pause and a restart', async (t) => {
  const { b, hub, cache, make } = await setup(t); await model(cache);
  hub.state.breakAfter = 200_000; let id = await start(b), j = await ended(b, id); assert.equal(j.state, 'done', `a short break mends itself: ${j.error}`);
  hub.repos.clear(); hub.state.slow = 60; id = await start(b); await until(async () => { const x = await jobOf(b, id); return x?.step === 'send' && x.done > 1_000_000; }); await b.pause(id); j = await ended(b, id); assert.equal(j.state, 'paused'); assert.ok(j.done > 0 && j.done < j.total);
  const before = hub.seen.length; await new Promise((ok) => setTimeout(ok, 150)); b.stopAll(); const again = make(); await again.ready(); assert.equal((await jobOf(again, id)).state, 'paused', 'it is still in the list');
  assert.equal((await again.resume(id)).error, undefined); j = await ended(again, id); assert.equal(j.state, 'done', j.error); again.stopAll();
  assert.ok(hub.seen.slice(before).some((s) => s.method === 'GET' && /uploads/.test(s.path)), 'it asked how far the part was');
});

test('a file that changed since the pause is not mixed with what was sent', async (t) => {
  const { b, cache, hub } = await setup(t), m = await model(cache); hub.state.slow = 60; const id = await start(b); await until(async () => { const x = await jobOf(b, id); return x?.step === 'send' && x.done > 500_000; }); await b.pause(id); await ended(b, id);
  await writeFile(join(m.root, 'snapshots', m.commit, 'model.gguf'), randomBytes(m.files['model.gguf'].length)); await b.resume(id); const j = await ended(b, id); assert.equal(j.state, 'failed'); assert.match(j.error, /changed/);
});

test('a broken download goes on, and a changed part is refused', async (t) => {
  const { b, hub, cache } = await setup(t), m = await model(cache), j = await ended(b, await start(b)); await rm(m.root, { recursive: true });
  await b.find(j.repo); await b.unlock([], PASSWORD); hub.state.cutBlob = 1_300_000;
  let k = await ended(b, (await b.restore({ repo: j.repo, tag: j.tag })).id); assert.equal(k.state, 'done', k.error); assert.deepEqual(await readFile(join(m.root, 'snapshots', m.commit, 'model.gguf')), m.files['model.gguf']);
  await rm(m.root, { recursive: true }); const r = hub.repos.get(j.repo), big = [...r.blobs].find(([, x]) => x.length > 2 * MIB); big[1][900_000] ^= 1;
  k = await ended(b, (await b.restore({ repo: j.repo, tag: j.tag })).id); assert.equal(k.state, 'failed'); assert.match(k.error, /damaged/); assert.equal(await stat(m.root).catch(() => null), null, 'nothing half is put in the cache');
  await b.remove(k.id); await until(async () => !(await jobOf(b, k.id))); assert.deepEqual((await readdir(cache)).filter((x) => x.startsWith('.')), []);
});

test('models of Ollama and of a folder come back to where such models live', async (t) => {
  const downloads = [], { b, dir } = await setup(t, { downloads }), root = join(dir, 'ollama'), weights = randomBytes(MIB + 5), config = Buffer.from('{"model_format":"gguf"}');
  const put = async (p, x) => { await mkdir(dirname(join(root, p)), { recursive: true }); await writeFile(join(root, p), x); }, man = 'manifests/registry.ollama.ai/library/tiny/1b', list = JSON.stringify({ config: { digest: `sha256:${sha(config)}`, size: config.length }, layers: [{ digest: `sha256:${sha(weights)}`, size: weights.length }] });
  await put(man, list); await put(`blobs/sha256-${sha(config)}`, config); await put(`blobs/sha256-${sha(weights)}`, weights);
  downloads.push({ id: 'd1', type: 'model', repo: 'acme/loose', commit: 'b'.repeat(40), revision: 'main', dir: join(dir, 'mine', 'loose'), state: 'done', files: [{ path: 'a/x.bin' }] }); await mkdir(join(dir, 'mine', 'loose', 'a'), { recursive: true }); await writeFile(join(dir, 'mine', 'loose', 'a', 'x.bin'), weights);
  assert.deepEqual((await b.models()).models.map((m) => m.name).sort(), ['acme/loose', 'tiny:1b']);
  const one = await ended(b, await start(b, 'tiny:1b')), two = await ended(b, await start(b, 'acme/loose')); assert.equal(one.state, 'done', one.error); assert.equal(two.state, 'done', two.error);
  await rm(root, { recursive: true }); await b.find(one.repo); assert.equal((await b.unlock([], PASSWORD)).good, 2);
  let k = await ended(b, (await b.restore({ repo: one.repo, tag: one.tag })).id); assert.equal(k.state, 'done', k.error); assert.equal(await readFile(join(root, man), 'utf8'), list); assert.deepEqual(await readFile(join(root, `blobs/sha256-${sha(weights)}`)), weights);
  k = await ended(b, (await b.restore({ repo: two.repo, tag: two.tag, into: 'folder', folder: join(dir, 'mine') })).id); assert.equal(k.state, 'done', k.error); assert.equal(k.path, join(dir, 'mine', 'loose-2'), 'what is there is not written over'); assert.deepEqual(await readFile(join(k.path, 'a', 'x.bin')), weights);
});

test('a half downloaded or damaged model is not backed up', async (t) => {
  const { b, cache, hub } = await setup(t), part = randomBytes(2000), m = await model(cache, 'acme/half', { 'model-00001-of-00002.safetensors': part });
  assert.equal((await b.models()).models[0].half, true); assert.match((await b.begin({ id: (await b.models()).models[0].id, repo: 'mei/x-y' }, PASSWORD)).error, /not fully downloaded/);
  await rm(m.root, { recursive: true }); const w = await model(cache); await writeFile(join(w.root, 'blobs', sha(w.files['model.gguf'])), randomBytes(w.files['model.gguf'].length));
  const j = await ended(b, await start(b)); assert.equal(j.state, 'failed'); assert.match(j.error, /damaged/); assert.equal(hub.repos.size, 0, 'nothing was sent');
});

test('a registry without pieces, without a way to make repositories, and with a pause in it', async (t) => {
  const { b, hub, cache } = await setup(t, { registry: { pieces: false, mayCreate: false } }); await model(cache); hub.state.status = 429; const j = await ended(b, await start(b)); assert.equal(j.state, 'done', j.error); assert.equal(j.open, true);
});

test('sign-in: a wrong token is told, names are checked, and without a safe place the password is asked again', async (t) => {
  const { b, hub, cache, make } = await setup(t); await model(cache);
  assert.equal((await b.signIn({ user: 'mei', token: 'no' })).needs, 'signin'); const m = (await b.models()).models[0];
  for (const repo of ['just-one', 'a/b/c', 'mei/..', 'mei/x']) assert.match((await b.begin({ id: m.id, repo }, PASSWORD)).error, /name\/repository/, repo);
  assert.match((await b.begin({ id: m.id, repo: 'mei/backups' }, 'short')).error, /12/);
  const plain = make({ dir: join(cache, '..', 'other'), vault: vaultOf(new Map(), false) }); await plain.signIn({ user: hub.user, token: hub.token }); hub.state.slow = 60; const id = await start(plain); await until(async () => { const x = await jobOf(plain, id); return x?.step === 'send' && x.done > 300_000; }); await plain.pause(id); await ended(plain, id); plain.stopAll();
  const later = make({ dir: join(cache, '..', 'other'), vault: vaultOf(new Map(), false) }); await later.ready(); assert.equal((await later.resume(id)).needs, 'password'); assert.match((await later.resume(id, 'wrong password 12')).error, /does not open/);
  await later.signIn({ user: hub.user, token: hub.token }); assert.equal((await later.resume(id, PASSWORD)).error, undefined); const j = await ended(later, id); assert.equal(j.state, 'done', j.error); later.stopAll();
  assert.equal((await b.signOut()).ok, true); assert.equal((await b.begin({ id: m.id, repo: 'mei/backups' }, PASSWORD)).needs, 'signin');
  assert.equal((await make({ dir: join(cache, '..', 'third'), vault: vaultOf() }).find('mei/model-backups')).found.length, 1, 'a public backup is found without an account');
});

test('the whole way against the registry program that Docker Hub is made from', { skip: process.env.MHF_TEST_REGISTRY ? false : 'no registry given' }, async (t) => {
  const { hub, cache, make, vault } = await setup(t), own = { env: { MHF_IMAGE_REGISTRY: process.env.MHF_TEST_REGISTRY, MHF_IMAGE_HUB: hub.base }, dir: join(cache, '..', 'real'), vault }, repo = 'mei/model-backups';
  const m = await model(cache), a = make(own); assert.equal((await a.signIn({ user: hub.user, token: hub.token })).error, undefined);
  const id = await start(a); await until(async () => { const x = await jobOf(a, id); return x?.state !== 'running' || (x.step === 'send' && x.done > 700_000); }); await a.pause(id); const at = await jobOf(a, id); assert.equal(at.state, 'paused', at.error); assert.ok(at.done < at.total); await new Promise((ok) => setTimeout(ok, 150)); a.stopAll();
  const b = make(own); await b.ready(); assert.equal((await b.resume(id)).error, undefined); const j = await ended(b, id); assert.equal(j.state, 'done', j.error);
  await rm(m.root, { recursive: true }); const f = await b.find(repo); assert.ok(f.found.some((x) => x.tag === j.tag), JSON.stringify(f)); assert.match((await b.unlock([j.tag], 'not the password 1')).error, /does not open/); assert.equal((await b.unlock([j.tag], PASSWORD)).error, undefined);
  const k = await ended(b, (await b.restore({ repo, tag: j.tag })).id); assert.equal(k.state, 'done', k.error); for (const [p, bytes] of Object.entries(m.files)) assert.deepEqual(await readFile(join(m.root, 'snapshots', m.commit, p)), bytes, p); b.stopAll();
});
