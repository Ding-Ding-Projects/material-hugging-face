// The pretend subscription for models of this computer: what counts, when new work waits, and what it would have cost.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { createLoad } from '../src/local/load.mjs';
import { createBridge, spent } from '../src/local/bridge-server.mjs';
import { createStreams } from '../src/hf/streams.mjs';
import { createServer } from 'node:http';
import { createPlan, plainName, PLANS, readPrices, weekFrom } from '../src/local/plan.mjs';

const MIN = 60_000, HOUR = 60 * MIN, LIST = [{ id: 'tea/leaf-8B', providers: [{ provider: 'dear', pricing: { input: 1, output: 3 } }, { provider: 'fair', pricing: { input: 0.1, output: 0.4 } }, { provider: 'none' }] }, { id: 'tea/pot-70B', providers: [{ provider: 'fair', pricing: { input: 2, output: 2 } }] }, { id: 'tea/free', providers: [{ provider: 'gift', pricing: { input: 0, output: 0 } }] }];
async function setup(t, more = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'plan-')), o = { at: new Date(2026, 11, 30, 9, 0).getTime(), cpu: 0.5, gpu: 1, began: 0, rested: 0, busy: false };
  const load = { begin: () => { o.began++; }, end: () => { o.began--; }, read: () => ({ cpu: o.cpu, card: o.gpu }), stop() {} };
  const make = () => createPlan({ file: join(dir, 'plan.json'), now: () => o.at, load, prices: async () => { if (o.offline) throw new Error('no net'); return { list: LIST, source: 'https://router.huggingface.co/v1/models' }; }, card: async () => true, rest: async () => { o.rested++; }, busy: async () => o.busy, tick: 1e9, slow: 0, ...more });
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  /** Work for some minutes. The clock is moved in small steps, as the real one looks every two seconds. */
  const work = async (p, mins, end = {}, info = {}) => { const k = await p.enter({ name: 'leaf-8B-Q4_K_M', model: 'tea/leaf-8B', ...info }); if (!k.ok) return k; o.at += mins * MIN; await k.done(end); return k; };
  return { dir, o, make, work, p: make() };
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);

test('only the time a model works is counted, as much as each part was busy, and it is there after a restart', async (t) => {
  const w = await setup(t, { tick: 60 * MIN });
  assert.deepEqual([(await w.p.now()).five.cpu, (await w.p.now()).five.ends], [0, undefined], 'nothing began yet');
  await w.work(w.p, 10); let n = await w.p.now(); near(n.five.gpu, 600); near(n.five.cpu, 300); near(n.week.gpu, 600); assert.equal(n.five.ends, w.o.at - 10 * MIN + 5 * HOUR); assert.equal(w.o.began, 0, 'nothing is read while no model works');
  w.o.at += 30 * MIN; assert.equal((await w.p.now()).five.gpu, n.five.gpu, 'resting is free');
  n = await w.make().now(); near(n.five.gpu, 600); assert.equal(n.list.length, 1);
  w.o.at += 5 * HOUR; n = await w.p.now(); assert.equal(n.five.gpu, 0, 'five hours later it is empty'); near(n.week.gpu, 600); w.o.at += 7 * 24 * HOUR; assert.equal((await w.p.now()).week.gpu, 0);
});
test('a limit holds new work back until it resets, and lets what runs end', async (t) => {
  const w = await setup(t, { tick: 60 * MIN }), heard = []; w.p.on((e) => heard.push(e)); assert.equal((await w.p.now()).plan, '', 'nobody is held back without choosing a plan');
  await w.work(w.p, 50); assert.equal((await w.p.enter({})).ok, true); await w.p.stop(); const p = w.make(); p.on((e) => heard.push(e)); await p.set({ plan: 'breeze' }); assert.equal(PLANS.breeze.five.gpu, 45);
  const no = await p.enter({ name: 'x' }); assert.equal(no.ok, false); assert.equal(no.needs, 'plan'); assert.deepEqual([no.held.span, no.held.chip], ['five', 'gpu']); assert.match(no.error, /5-hour limit of your own AI plan is reached. It resets on Wednesday/);
  await p.pass(15); const k = await p.enter({ name: 'once more' }); assert.equal(k.ok, true); w.o.at += 16 * MIN; assert.equal((await p.enter({})).ok, false, 'the extra minutes are over'); await k.done({ in: 5, out: 5 }); assert.equal(heard.at(-1).type, 'limit'); assert.deepEqual(heard.at(-1).working.map((x) => x.name), ['once more']); assert.ok(w.o.rested >= 1, 'the memory is freed once nothing works');
  w.o.at = no.held.resets + 1; assert.equal((await p.enter({})).ok, true); await p.set({ plan: '' }); assert.equal((await p.now()).held, undefined);
});
test('what runs is only cut short where the person chose that, and a long job never is', async (t) => {
  const w = await setup(t, { tick: 60 * MIN }); await w.p.set({ plan: 'own', own: { five: { gpu: 10, cpu: 999 }, week: { gpu: 'x' } }, atLimit: 'cut' }); assert.deepEqual((await w.p.now()).own, { five: { cpu: 300, gpu: 10 }, week: { cpu: 1200, gpu: 1200 } });
  const cut = [], chat = await w.p.enter({ stop: () => cut.push('chat') }), job = await w.p.enter({ kind: 'job', stop: () => cut.push('job') }), third = await w.p.enter({ kind: 'chat' }); w.o.at += 11 * MIN; await third.done(); assert.deepEqual(cut, ['chat']); await chat.done(); await job.done();
});
test('a week can begin on a day of its own', async (t) => {
  const monday = weekFrom(new Date(2026, 11, 30, 9).getTime(), 1); assert.deepEqual([new Date(monday).getDay(), new Date(monday).getDate(), new Date(monday).getHours()], [1, 28, 0]); assert.equal(weekFrom(monday, 1), monday); assert.equal(new Date(weekFrom(monday, 0)).getDate(), 27);
  const w = await setup(t, { tick: 60 * MIN }); await w.work(w.p, 10); const n = await w.p.set({ weekDay: 1 }); near(n.week.gpu, 600); assert.equal(new Date(n.week.ends).getDay(), 1); w.o.at = n.week.ends; assert.equal((await w.p.now()).week.gpu, 0);
});
test('the price comes from the published list, with its date, and a model without one asks for another to compare', async (t) => {
  assert.deepEqual(Object.keys(readPrices(LIST)), ['tea/leaf-8B', 'tea/pot-70B'], 'free offers are no price'); assert.deepEqual(readPrices({}), {});
  const w = await setup(t, { tick: 60 * MIN }); await w.p.priceList(); await w.work(w.p, 1, { in: 2e6, out: 1e6 }); let n = await w.p.now(); near(n.all.usd, 0.6); near(n.five.spent.usd, 0.6); assert.deepEqual([n.list[0].price.provider, n.list[0].price.model, n.prices.source], ['fair', 'tea/leaf-8B', 'https://router.huggingface.co/v1/models']); assert.equal(n.prices.at, w.o.at - MIN);
  await w.work(w.p, 1, { in: 1e6, out: 0 }, { name: 'homemade-2B', model: 'homemade-2B' }); n = await w.p.now(); assert.equal(n.all.bare, 1e6); assert.equal(n.unpriced.length, 1); near(n.all.usd, 0.6);
  n = await w.p.set({ compare: { family: n.unpriced[0].family, id: 'tea/pot-70B' } }); assert.equal(n.all.bare, 0); near(n.all.usd, 2.6); n = await w.p.set({ offer: 'dearest' }); await w.work(w.p, 1, { in: 1e6, out: 0 }); near((await w.p.now()).all.usd, 3.6);
  w.o.offline = true; w.o.at += 48 * HOUR; const q = w.make(); await q.now(); await new Promise((r) => setTimeout(r, 20)); assert.ok((await q.now()).prices.at < w.o.at - 24 * HOUR, 'without internet the last prices stay, with their own date'); assert.equal((await q.now()).prices.count, 2);
});
test('play credits go down with use, stop new work when they are gone, and may carry on past a limit', async (t) => {
  const w = await setup(t, { tick: 60 * MIN }); await w.p.priceList(); await w.work(w.p, 1, { in: 1e6, out: 0 }); assert.equal((await w.p.now()).credits.balance, 0); assert.equal((await w.p.enter({})).ok, true, 'they are off until the first top-up'); await w.p.stop();
  const p = w.make(); await p.top({ usd: 1 }); await w.work(p, 1, { in: 5e6, out: 0 }); let n = await p.now(); near(n.credits.balance, 0.5); await w.work(p, 1, { in: 9e6, out: 0 }); n = await p.now(); assert.equal(n.credits.balance, 0); assert.deepEqual(n.held, { why: 'credits' }); assert.match((await p.enter({})).error, /cost nothing/);
  await p.top({ to: 20 }); n = await p.now(); assert.deepEqual(n.credits.tops.map((x) => [x.usd, !!x.set]), [[1, false], [20, true]]); await p.set({ plan: 'own', own: { five: { gpu: 1, cpu: 1 } } }); assert.equal((await p.enter({})).ok, false, 'a limit still holds'); await p.set({ credits: { over: true } }); assert.equal((await p.enter({})).ok, true); await assert.rejects(p.top({ usd: -1 }), /amount/);
});
test('a server that works for another program is counted too, and rests at a limit', async (t) => {
  const w = await setup(t, { tick: 0 }); w.o.busy = { name: 'leaf' }; await w.p.look(); assert.equal((await w.p.now()).working[0].kind, 'server'); w.o.at += 1; w.o.busy = false; await w.p.look(); assert.equal((await w.p.now()).working.length, 0);
});
test('how busy the card is comes from one program that goes on telling, started only while a model works', async () => {
  const made = [], start = (f, a) => { const c = new EventEmitter(); c.stdout = new EventEmitter(); c.kill = () => { c.dead = true; c.emit('close'); }; made.push([f, a, c]); return c; }; let n = { all: 0, idle: 0 };
  const l = createLoad({ start, cpu: () => ({ ...n }) }); assert.equal(made.length, 0); l.begin(); l.begin(); assert.equal(made.length, 1); assert.match(made[0][1].join(' '), /utilization\.gpu.* -l 2/); assert.equal(l.read().card, undefined);
  made[0][2].stdout.emit('data', '12\r\n87\r\n'); n = { all: 100, idle: 25 }; assert.deepEqual(l.read(), { cpu: 0.75, card: 0.87 }); l.end(); assert.equal(made[0][2].dead, undefined); l.end(); assert.equal(made[0][2].dead, true);
  const none = createLoad({ start: () => { const c = new EventEmitter(); c.kill = () => {}; setTimeout(() => c.emit('error', new Error('ENOENT')), 1); return c; }, cpu: () => ({ all: 1, idle: 1 }) }); none.begin(); for (let i = 0; i < 6; i++) { await new Promise((r) => setTimeout(r, 4)); assert.equal(none.read().card, undefined); } none.end();
});

// Where work of this computer goes through: each asks first, and says afterwards what was used.
const asked = (held) => { const box = { asks: [], done: [], held }; return { box, enter: async (o) => { box.asks.push(o); return box.held ? { ok: false, needs: 'plan', held: { why: 'limit' }, error: 'The limit is reached.' } : { ok: true, done: async (n) => { box.done.push(n); } }; } }; };
test('a chat with a model of this computer asks the plan, and one at Hugging Face does not', async () => {
  const p = asked(), said = [], reply = (o) => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: 'tea' } }], ...o })}\n\ndata: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } }), usage = { usage: { prompt_tokens: 7, completion_tokens: 3 } };
  const s = createStreams({ client: { raw: async (u) => reply(/8080/.test(u) ? usage : {}) }, config: { hosts: () => ({ router: 'https://r.example' }), billTo: () => '' }, token: () => 'hf_x', emit: (e) => said.push(e), plan: p }), ask = async (server) => { const { id } = s.chat({ ...(server ? { server } : {}), model: 'leaf', messages: [{ role: 'user', content: 'x' }] }); for (let i = 0; i < 100 && !said.some((e) => e.id === id && e.type === 'end'); i++) await new Promise((r) => setTimeout(r, 5)); return said.find((e) => e.id === id && e.type === 'end'); };
  assert.equal((await ask('http://127.0.0.1:8080')).ok, true); assert.deepEqual(p.box.done, [{ in: 7, out: 3 }]); assert.equal((await ask()).ok, true); assert.equal((await ask('https://a.endpoints.huggingface.cloud')).ok, true); assert.equal(p.box.asks.length, 1, 'work elsewhere is not counted');
  await ask('http://localhost:1234'); assert.equal(p.box.done[1].out, 1, 'a server that does not count is counted by length'); p.box.held = true; const no = await ask('http://127.0.0.1:8080'); assert.deepEqual([no.ok, no.needs, no.error], [false, 'plan', 'The limit is reached.']);
});
test('other apps that are connected are held back the same way, and their tokens are read from the reply', async (t) => {
  const p = asked(), up = createServer((q, r) => { q.resume(); r.writeHead(200, { 'content-type': 'text/event-stream' }); r.write('data: {"type":"message_start","message":{"usage":{"input_tokens":120,"output_tokens":1}}}\n\n'); r.end('data: {"type":"message_delta","usage":{"output_tokens":45}}\n\n'); }); await new Promise((ok) => up.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${up.address().port}`, b = createBridge({ links: () => [{ app: 'claude', key: 'k'.repeat(40), models: [{ id: 'a', label: 'Here', source: 'here', model: 'leaf', url }, { id: 'b', label: 'There', source: 'hub', model: 'x/y' }] }], hub: () => ({ base: url, token: 't', headers: {} }), port: 47_951, plan: () => p }); await b.start(); t.after(async () => { await b.stop(); up.close(); });
  const ask = (model) => fetch(`${b.address()}/v1/messages`, { method: 'POST', headers: { authorization: `Bearer ${'k'.repeat(40)}` }, body: JSON.stringify({ model, messages: [] }) });
  assert.match(await (await ask('a')).text(), /message_delta/); await new Promise((r) => setTimeout(r, 20)); assert.deepEqual(p.box.done, [{ in: 120, out: 45 }]); await (await ask('b')).text(); assert.equal(p.box.asks.length, 1);
  p.box.held = true; const no = await ask('a'); assert.equal(no.status, 429); assert.deepEqual((await no.json()).error, { type: 'rate_limit_error', message: 'The limit is reached.' }); assert.deepEqual(spent('{"usage":{"input_tokens":3,"output_tokens":4}}'), { in: 3, out: 4 });
});
test('a program that trains here waits at a limit, and the commands that only move files do not', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'plan-run-')), p = asked(true), made = []; t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  const { createPrograms } = await import('../src/hf/programs.mjs'), own = createPrograms({ dir, plan: p, config: { changed: () => ({}) }, env: { ...process.env, HOME: dir }, emit: (e) => made.push(e), spawn: () => { const c = new EventEmitter(); c.pid = 1; for (const k of ['stdout', 'stderr']) { c[k] = new EventEmitter(); c[k].setEncoding = () => {}; } setTimeout(() => c.emit('close', 0), 5); return c; } });
  const no = await own.run({ key: '1', kind: 'uv', args: ['run', 'train.py'] }); assert.deepEqual([no.ok, no.needs], [false, 'plan']); await own.run({ key: '2', kind: 'hf', args: ['env'], command: 'env' }); assert.equal(p.box.asks.length, 1); assert.equal(p.box.asks[0].kind, 'job');
});
test('the names of Ollama and of packed files meet the names of the price list, and others do not', () => {
  const same = (a, b) => plainName(a) === plainName(b);
  assert.ok(same('llama3.1:8b', 'meta-llama/Llama-3.1-8B-Instruct')); assert.ok(same('gpt-oss:20b', 'openai/gpt-oss-20b')); assert.ok(same('llama3.1:8b-instruct-q4_K_M', 'meta-llama/Llama-3.1-8B-Instruct')); assert.ok(same('gemma3:4b', 'google/gemma-3-4b-it'));
  assert.ok(!same('qwen3:8b', 'Qwen/Qwen3-14B')); assert.ok(!same('deepseek-r1:8b', 'deepseek-ai/DeepSeek-R1'));
});
