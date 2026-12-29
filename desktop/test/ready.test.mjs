import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, rm, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeHub } from './fake-hub.mjs';
import { createHub } from '../src/hf/hub.mjs';
import { createReady, ollamaShelf, room } from '../src/local/ready.mjs';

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
  const r = createReady({ ollama, llama: () => l, hub: () => hub, computer: async () => ({ memory: 16e9, free: 8e9, cards: o.cards ?? [], threads: 8 }), shelf: async () => [{ name: 'kept:1b', size: 9 }], every: 10 });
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
test('the shelf of Ollama is read while it does not run', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'shelf-')); t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [p, n] of [['registry.ollama.ai/library/demo/1b', 10], ['hf.co/tiny/chat-GGUF/Q4_K_M', 20]]) { await mkdir(join(dir, 'manifests', ...p.split('/').slice(0, -1)), { recursive: true }); await writeFile(join(dir, 'manifests', ...p.split('/')), JSON.stringify({ layers: [{ size: n }] })); }
  assert.deepEqual((await ollamaShelf(dir)).sort((a, b) => a.size - b.size), [{ name: 'demo:1b', size: 10 }, { name: 'hf.co/tiny/chat-GGUF:Q4_K_M', size: 20 }]); assert.deepEqual(await ollamaShelf(join(dir, 'none')), []);
  assert.ok(room({ memory: 16e9, cards: [] }) < 7e9 && room({ memory: 16e9, cards: [{ memory: 24e9 }] }) > 18e9);
});
