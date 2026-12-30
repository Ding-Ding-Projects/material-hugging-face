import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, rm, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeHub } from './fake-hub.mjs';
import { createHub } from '../src/hf/hub.mjs';
import { room } from '../src/hf/fits.mjs';
import { diskOf } from '../src/local/disks.mjs';
import { createReady, ollamaShelf, originals } from '../src/local/ready.mjs';

/** A program that stands in for llama.cpp: fetched, then started with a file it really reads, then a chat server. */
function fakeLlama() {
  const box = { own: false, list: [], job: undefined, asked: [], bad: false, servers: [] };
  const ops = {
    'llama-state': () => ({ can: true, kinds: ['card', 'processor'], own: box.own, job: box.job, list: box.list }),
    'llama-get': () => { box.job = { state: 'running', done: 5, total: 10 }; setTimeout(() => { box.own = true; box.job = { state: 'done', done: 10, total: 10 }; }, 30); return {}; },
    'llama-cancel': () => ({}),
    'llama-start': async (o) => {
      await stat(o.path); box.asked.push(o); const r = { id: `r${box.asked.length}`, path: o.path, name: 'packed', state: 'starting' }; box.list.push(r);
      if (box.bad && o.settings.layers !== 0) { setTimeout(() => { r.state = 'failed'; r.error = 'no card'; }, 5); return r; }
      const s = http.createServer((_q, res) => { res.setHeader('content-type', 'text/event-stream'); res.end('data: {"choices":[{"delta":{"content":"ready"}}]}\n\ndata: [DONE]\n\n'); }); box.servers.push(s);
      await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); r.url = `http://127.0.0.1:${s.address().port}`; setTimeout(() => { r.state = 'running'; }, 20); return r;
    },
  };
  box.run = async (o) => { try { return { ok: true, output: JSON.stringify(await ops[o.op](o)) }; } catch (e) { return { ok: false, output: '', error: e.message }; } };
  return box;
}
async function setup(t, o = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'ready-')), fake = createFakeHub(), base = await fake.listen(), heard = [];
  const hub = await createHub({ dir: join(dir, 'app'), home: dir, env: { HF_TEST_HOST: base, HF_HOME: join(dir, 'hf') }, emit: (n, v) => heard.push([n, v]) });
  const l = fakeLlama(), og = { running: false, installed: false, models: [], did: [] };
  const ollama = async ({ op, name }) => { og.did.push(op); const ok = (v = {}) => ({ ok: true, output: JSON.stringify(v) });
    if (op === 'ollama-status') return ok({ running: og.running, installed: og.installed, models: og.models }); if (op === 'ollama-start') { og.running = true; return ok(); } if (op === 'ollama-get') { og.installed = og.running = true; return ok(); }
    if (op === 'ollama-pull') { og.models.push({ name: `${name}:latest`, size: 5 }); return ok(); } if (op === 'ollama-downloads') return ok([]); return ok(); };
  const r = createReady({ ollama, llama: () => l, hub: () => hub, computer: async () => o.pc ?? ({ memory: 16e9, free: 8e9, cards: o.cards ?? [], threads: 8 }), disk: async () => ({ bus: 'USB', slow: true }), shelf: async () => [{ name: 'kept:1b', size: 9 }], cardsNow: async () => o.now ?? [], every: 10 });
  t.after(async () => { hub.close(); for (const s of l.servers) s.close(); await fake.close(); await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); });
  const run = async (op, more = {}) => { const x = await r.run({ op, ...more }); if (!x.ok) throw new Error(x.error); return JSON.parse(x.output); };
  const wait = async (what) => { let j = await run('here-go', { what }); const steps = [j.step]; while (j.state === 'running') { await new Promise((k) => setTimeout(k, 5)); j = (await run('here-state')).find((x) => x.key === j.key); if (j.step !== steps.at(-1)) steps.push(j.step); } return { ...j, steps }; };
  return { hub, l, og, run, wait, heard, fake, dir };
}

test('a person with no account, no program and no model presses once and gets an answer', async (t) => {
  const w = await setup(t);
  const j = await w.wait({ kind: 'repo', repo: 'tiny/chat-7b-GGUF' });
  assert.equal(j.state, 'done', j.error); assert.deepEqual(j.steps, ['look', 'program', 'model', 'start']);
  assert.match(j.file, /Q8_0-00001-of-00002/); assert.equal((await w.hub.downloads.list()).length, 1, 'the file is in the list of downloads');
  const id = w.hub.streams.chat({ server: j.answer.url, model: j.answer.model, messages: [{ role: 'user', content: 'hi' }] }).id;
  for (let i = 0; i < 200 && !w.heard.some(([n, v]) => n === 'stream' && v.type === 'end' && v.id === id); i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(w.heard.find(([n, v]) => n === 'stream' && v.type === 'end')[1].message.content, 'ready');
  // Asking again starts nothing twice, and the model is listed as one that is here.
  await w.wait(j.answer.what); assert.equal(w.l.asked.length, 1);
  const l = await w.run('here-list'); assert.ok(l.find((x) => x.what.kind === 'file' && x.running && x.repo === 'tiny/chat-7b-GGUF')); assert.ok(l.find((x) => x.name === 'kept:1b' && !x.running));
});
test('a model published for other programs runs in a version made from it', async (t) => {
  const w = await setup(t), f = await w.run('here-find', { repo: 'tiny/chat-7b' });
  assert.equal(f.repo, 'tiny/chat-7b-GGUF'); assert.equal(f.from, 'tiny/chat-7b');
  await assert.rejects(w.run('here-find', { repo: 'tiny/painter' }), /Nobody has published/);
});
test('a paused download holds the start, and going on finishes it', async (t) => {
  const w = await setup(t); w.fake.state.slow = 30; const p = w.wait({ kind: 'repo', repo: 'tiny/chat-7b-GGUF', file: 'chat-7b-Q4_K_M.gguf' });
  let d; for (let i = 0; i < 400 && !(d?.done > 30_000); i++) { await new Promise((r) => setTimeout(r, 5)); d = (await w.hub.downloads.list())[0]; }
  await w.hub.downloads.pause(d.id); for (let i = 0; i < 100 && !(await w.run('here-state'))[0].held; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal((await w.run('here-state'))[0].held, true); w.fake.state.slow = 0; await w.hub.downloads.resume(d.id);
  const j = await p; assert.equal(j.state, 'done', j.error); assert.equal(j.file, 'chat-7b-Q4_K_M.gguf');
});
test('where the graphics card cannot do it, the processor does', async (t) => {
  const w = await setup(t); w.l.bad = true; const j = await w.wait({ kind: 'repo', repo: 'tiny/chat-7b-GGUF' });
  assert.equal(j.state, 'done', j.error); assert.equal(w.l.asked.length, 2); assert.equal(w.l.asked[1].settings.layers, 0); assert.equal(w.l.asked[0].settings.layers, undefined);
});
test('a model of Ollama gets the program, a start and the model, as far as each is missing', async (t) => {
  const w = await setup(t); const j = await w.wait({ kind: 'ollama', model: 'demo' }); assert.equal(j.state, 'done', j.error); assert.equal(j.answer.model, 'demo:latest'); assert.ok(w.og.did.includes('ollama-get') && w.og.did.includes('ollama-pull'));
  w.og.did.length = 0; await w.wait({ kind: 'ollama', model: 'demo' }); assert.ok(!w.og.did.includes('ollama-pull') && !w.og.did.includes('ollama-start'));
  w.og.running = false; w.og.did.length = 0; assert.equal((await w.wait({ kind: 'ollama', model: 'demo' })).state, 'done'); assert.ok(w.og.did.includes('ollama-start') && !w.og.did.includes('ollama-pull'));
});
test('a stop is a stop, and a refusal says why', async (t) => {
  const w = await setup(t); w.fake.state.slow = 50; const p = w.wait({ kind: 'repo', repo: 'tiny/chat-7b-GGUF' }); await new Promise((r) => setTimeout(r, 120)); await w.run('here-stop', { key: 'repo tiny/chat-7b-GGUF ' }); assert.equal((await p).state, 'stopped'); for (let i = 0; i < 100 && (await w.hub.downloads.list())[0].state === 'running'; i++) await new Promise((r) => setTimeout(r, 50)); assert.equal((await w.hub.downloads.list())[0].state, 'paused');
  assert.match((await w.wait({ kind: 'repo', repo: 'no/such' })).error, /No repository has that name/); assert.match((await w.wait({ kind: 'file', path: '/no/where.gguf' })).error, /no longer there/);
});
/** Puts a repository into the shared cache as another program leaves it there. */
async function cached(w, repo, files) { const dir = join(w.hub.config.cache(), `models--${repo.replace('/', '--')}`, 'snapshots', 'c'.repeat(40)); await mkdir(dir, { recursive: true }); for (const [n, v] of Object.entries(files)) await writeFile(join(dir, n), v); return dir; }
test('a model another program put into the shared cache answers without fetching it again', async (t) => {
  const w = await setup(t), dir = await cached(w, 'tiny/chat-7b-GGUF', { 'chat-7b-Q5_K_M.gguf': 'GGUF, large', 'mmproj-F16.gguf': 'GGUF' }), hits = () => w.hub.downloads.list();
  const j = await w.wait({ kind: 'repo', repo: 'tiny/chat-7b-GGUF' }); assert.equal(j.state, 'done', j.error); assert.equal(j.answer.what.path, join(dir, 'chat-7b-Q5_K_M.gguf')); assert.equal((await hits()).length, 0); assert.ok(!j.steps.includes('model')); const f = await w.run('here-find', { repo: 'tiny/chat-7b' }); assert.deepEqual([f.here, f.quant], [true, 'Q5_K_M']);
  // The model it was made from leads to the same file. Another version asked for by name is still fetched.
  assert.equal((await w.wait({ kind: 'repo', repo: 'tiny/chat-7b' })).answer.what.path, join(dir, 'chat-7b-Q5_K_M.gguf')); assert.equal((await hits()).length, 0);
  assert.equal((await w.run('here-find', { repo: 'maker/chat-7b' })).here, true, 'somebody\'s packing of it counts');
  assert.equal((await w.wait({ kind: 'repo', repo: 'tiny/chat-7b-GGUF', file: 'chat-7b-Q4_K_M.gguf' })).state, 'done'); assert.equal((await hits()).length, 1);
});
test('a cached model in the form for other programs is listed as such, and half of one is not used', async (t) => {
  const w = await setup(t); await cached(w, 'tiny/chat-7b', { 'config.json': '{}', 'chat_template.jinja': 'x', 'model-00001-of-00002.safetensors': 'weights' }); await cached(w, 'tiny/ears', { 'config.json': '{}', 'model.safetensors': 'weights' }); await cached(w, 'tiny/helped-GGUF', { 'mtp-helped-Q8_0.gguf': 'GGUF' }); await cached(w, 'tiny/half-GGUF', { 'half-Q4_K_M-00001-of-00002.gguf': 'GGUF' });
  const root = join(w.hub.config.cache(), 'models--tiny--chat-7b'), at = join(root, 'snapshots', 'c'.repeat(40)), all = () => originals(w.hub.config.cache()); await mkdir(join(root, 'blobs')); await writeFile(join(root, 'blobs', 'ab.incomplete'), 'half');
  assert.deepEqual(await all(), [{ repo: 'tiny/chat-7b', size: 11, half: true }], 'a stopped download says so');
  await writeFile(join(at, 'model.safetensors.index.json'), JSON.stringify({ weight_map: { a: 'model-00001-of-00002.safetensors', b: 'model-00002-of-00002.safetensors' } })); assert.equal((await all())[0].half, true);
  await rm(join(at, 'model-00001-of-00002.safetensors')); assert.deepEqual(await all(), [{ repo: 'tiny/chat-7b', size: 4, half: true }], 'nothing but its settings came');
  { // Stopped earlier still: not even the list of parts came, or no settings at all.
    const early = join(w.hub.config.cache(), 'models--tiny--early'), bare = join(w.hub.config.cache(), 'models--tiny--bare'); await mkdir(join(early, 'blobs'), { recursive: true }); await mkdir(join(early, 'snapshots', 'd'.repeat(40)), { recursive: true }); await writeFile(join(early, 'snapshots', 'd'.repeat(40), 'config.json'), '{}'); await writeFile(join(early, 'blobs', 'x.incomplete'), 'part'); await mkdir(join(bare, 'blobs'), { recursive: true }); await writeFile(join(bare, 'blobs', 'y.incomplete'), 'p');
    assert.deepEqual((await all()).filter((o) => /early|bare/.test(o.repo)).sort((a, b) => a.repo.localeCompare(b.repo)), [{ repo: 'tiny/bare', size: 1, half: true }, { repo: 'tiny/early', size: 4, half: true }]); await rm(early, { recursive: true }); await rm(bare, { recursive: true });
  }
  { const k = (await w.run('here-list')).find((v) => v.original); assert.equal(k.half, true); assert.equal((await w.run('here-find', { repo: 'tiny/chat-7b' })).repo, 'tiny/chat-7b-GGUF', 'the packed version is offered, not the rest of this one'); }
  await writeFile(join(at, 'model-00001-of-00002.safetensors'), 'weights'); await writeFile(join(at, 'model-00002-of-00002.safetensors'), 'weights'); assert.deepEqual(await all(), [{ repo: 'tiny/chat-7b', size: 14 }]);
  const l = await w.run('here-list'), x = l.find((k) => k.original); assert.deepEqual([x.repo, x.what, x.running], ['tiny/chat-7b', { kind: 'repo', repo: 'tiny/chat-7b' }, false]); assert.ok(!l.some((k) => /half|mtp/.test(k.name)));
  const j = await w.wait(x.what); assert.equal(j.state, 'done', j.error); assert.equal(j.repo, 'tiny/chat-7b-GGUF');
});
test('an Ollama that is installed but stopped is only started, and the computer says what it has', async (t) => {
  const w = await setup(t, { pc: { memory: 80e9, free: 38e9, threads: 32, cards: [{ name: 'card', memory: 8.59e9, free: 7e9 }] } }); w.og.installed = true;
  const j = await w.wait({ kind: 'ollama', model: 'demo' }); assert.equal(j.state, 'done', j.error); assert.ok(!w.og.did.includes('ollama-get') && w.og.did.includes('ollama-start'));
  const c = await w.run('here-computer'); assert.ok(c.disk > 0 && c.slow === true && c.room > 21e9);
});
test('the kind of disk is read from what Windows says', async () => {
  const at = (said) => diskOf('D:\\models', { platform: 'win32', run: async (_f, a) => { assert.match(a.at(-1), /-DriveLetter D /); return said; } });
  assert.deepEqual(await at('NVMe|SSD\r\n'), { bus: 'NVMe', slow: false }); assert.deepEqual(await at('USB|Unspecified'), { bus: 'USB', slow: true }); assert.equal((await at('USB|SSD')).slow, false); assert.equal((await at('SATA|HDD')).slow, true); assert.equal(await at(''), undefined); assert.equal(await diskOf('/data', { platform: 'linux' }), undefined);
  if (process.platform === 'win32') assert.ok((await diskOf(tmpdir()))?.bus, 'this computer tells too');
});
test('the shelf of Ollama is read while it does not run', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'shelf-')); t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [p, n] of [['registry.ollama.ai/library/demo/1b', 10], ['hf.co/tiny/chat-GGUF/Q4_K_M', 20]]) { await mkdir(join(dir, 'manifests', ...p.split('/').slice(0, -1)), { recursive: true }); await writeFile(join(dir, 'manifests', ...p.split('/')), JSON.stringify({ layers: [{ size: n }] })); }
  assert.deepEqual((await ollamaShelf(dir)).sort((a, b) => a.size - b.size), [{ name: 'demo:1b', size: 10 }, { name: 'hf.co/tiny/chat-GGUF:Q4_K_M', size: 20 }]); assert.deepEqual(await ollamaShelf(join(dir, 'none')), []);
  assert.ok(room({ memory: 16e9, cards: [] }) < 7e9 && room({ memory: 16e9, cards: [{ memory: 24e9 }] }) > 18e9);
});

test('a model about as large as the free room on the card has the card for itself', async (t) => {
  const roomy = await setup(t, { now: [{ name: 'A card', memory: 8e9, free: 7.9e9 }] }); assert.equal((await roomy.wait({ kind: 'repo', repo: 'tiny/chat-7b-GGUF' })).state, 'done'); assert.equal(roomy.l.asked[0].settings.spare, undefined);
  const tight = await setup(t, { now: [{ name: 'A card', memory: 8e9, free: 1e9 }] }); await tight.wait({ kind: 'repo', repo: 'tiny/chat-7b-GGUF' }); assert.equal(tight.l.asked[0].settings.spare, 512); assert.equal(tight.l.asked[0].settings.together, 1);
});
