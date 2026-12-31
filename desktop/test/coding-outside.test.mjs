import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCoding } from '../src/coding/index.mjs';
import { createFollow, itemsOf } from '../src/coding/follow.mjs';

const room = () => realpathSync.native(mkdtempSync(join(tmpdir(), 'outside-'))), tick = () => new Promise((r) => setTimeout(r, 30));
function setUp() {
  const dir = room(), opened = [], lent = [];
  const act = async (o) => { const f = { 'here-list': [{ what: { kind: 'file', path: '/secret/place/tea.gguf' }, name: 'Tea 7B', from: 'llama.cpp' }, { what: { kind: 'ollama', model: 'plain' }, name: 'plain', from: 'Ollama' }], 'here-go': { key: 'k', state: 'running', step: 'start' }, 'here-state': [{ key: 'k', state: 'done', answer: { url: 'http://127.0.0.1:5', model: o.what?.model ?? 'tea' } }], 'ollama-show': { can: ['completion'] } }[o.op]; return { ok: true, output: JSON.stringify(f ?? {}) }; };
  const open = async (o) => { const a = { o, sent: [], tree: { count: async () => 1 }, async send(t) { a.sent.push(t); o.on({ turn: 'working' }); }, answer: () => true, async stop() { o.on({ turn: 'idle', stopped: true }); }, async rights() {}, async end() { a.ended = true; } }; opened.push(a); return a; };
  const coding = createCoding({ dir, act, every: 5, hubModels: async () => [{ id: 'tea/big', context: 64_000 }], links: () => ({ lend: async (_id, l) => { lent.push(l); return { models: l }; }, unlend() {} }), agents: { list: async () => [{ id: 'codex', name: 'Codex', program: 'x', running: '1.0.0' }, { id: 'opencode', name: 'OpenCode' }], need: async () => ({ program: 'x', running: '1.0.0' }), watch() {}, latest: async () => '1.0.0' }, open: { codex: open, opencode: open } });
  return { coding, opened, lent, run: async (o) => { const r = await coding.run(o); if (!r.ok) throw Object.assign(new Error(r.error), r); return JSON.parse(r.output); } };
}
test('from outside a session is started with less trust only, in a folder that was used before', async () => {
  const { coding, opened, lent, run } = setUp(), folder = room(), out = coding.outside, m = await out.models(); assert.equal(m.ok, true); assert.ok(!JSON.stringify(m).includes('secret')); assert.deepEqual((await out.tools()).tools.map((t) => t.ready), [true, false]);
  const id = m.models[0].id; assert.match((await out.start({ tool: 'codex', folder, model: id, text: 'x' })).error, /used in the app before/); await run({ op: 'code-start', tool: 'codex', folder, model: { hub: 'tea/big' }, text: 'first' });
  for (const rights of ['folder', 'yolo', 'anything']) assert.match((await out.start({ tool: 'codex', folder, model: id, text: 'x', rights })).error, /only given in the app/); assert.match((await out.start({ tool: 'codex', folder, model: 'server:x:y', text: 'x' })).error, /Choose a model/);
  const r = await out.start({ tool: 'codex', folder, model: id, text: 'second' }); assert.equal(r.ok, true); await tick(); await tick(); assert.deepEqual(opened[1].sent, ['second']); assert.deepEqual(lent[1], [{ source: 'server', model: 'tea', url: 'http://127.0.0.1:5', label: 'Tea 7B', context: 32_768 }]); await coding.close();
});
test('a session in full yolo can only be stopped from outside, unless that was allowed', async () => {
  const { coding, opened, run } = setUp(), folder = room(), out = coding.outside, { id } = await run({ op: 'code-start', tool: 'codex', folder, model: { hub: 'tea/big' }, text: 'a', rights: 'yolo', sure: true }); await tick();
  assert.match((await out.say(id, 'more')).error, /only be stopped/); assert.equal((await out.stop(id)).ok, true); assert.equal(opened[0].ended, true); await run({ op: 'code-prefs', outsideYolo: true }); assert.equal((await out.say(id, 'more')).ok, true); await tick(); await out.yoloOff(id); assert.equal((await out.read(id)).session.rights, 'ask'); assert.match((await out.takeBack(id, 0)).error, /only done in the app/); await coding.close();
});
test('yes credits from outside come in small numbers and never go beyond the rights', async () => {
  const { coding, run } = setUp(), out = coding.outside, { id } = await run({ op: 'code-start', tool: 'codex', folder: room(), model: { hub: 'tea/big' }, text: 'a' }); await tick();
  for (const n of [0, 26, 1.5]) assert.match((await out.giveYes(id, n)).error, /1 to 25/); assert.deepEqual(await out.giveYes(id, 10), { ok: true, left: 10 }); assert.deepEqual(await out.yes(id), { ok: true, left: 10, used: 0, beyond: false }); assert.equal((await out.list()).sessions[0].yes.left, 10); assert.deepEqual(await out.takeYes(id), { ok: true, left: 0 }); await coding.close();
});
test('a model that cannot use tools is named before anything runs', async () => {
  const { coding, opened, run } = setUp(), { id } = await run({ op: 'code-start', tool: 'opencode', folder: room(), model: { what: { kind: 'ollama', model: 'plain' } }, text: 'a' }); await tick(); await tick(); const r = await run({ op: 'code-read', id }); assert.equal(r.session.state, 'failed'); assert.match(r.session.error, /cannot use tools/); assert.equal(r.session.needs, 'model'); assert.equal(opened.length, 0); await assert.rejects(run({ op: 'code-nothing' }), /not allowed/); await coding.close();
});

test('sessions of a terminal of your own are only read, and only when that is on', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'follow-')), heard = [], calls = []; let turns = [{ id: 't', status: 'interrupted', startedAt: 100, completedAt: null, items: [{ type: 'userMessage', id: 'u', content: [{ type: 'text', text: 'Make tea' }] }] }]; const thread = () => ({ id: '01a2c964-b46b-7181', preview: 'Make tea\nplease', cwd: '/tea', model: 'oolong', updatedAt: 1000, turns });
  const open = { codex: async (o) => { calls.push(`open ${o.program}`); return { over: () => false, end: async () => calls.push('end'), call: async (m) => { calls.push(m); return m === 'thread/list' ? { data: [thread(), { ...thread(), id: '01a2c964-ours-7181' }] } : { thread: thread() }; } }; }, opencode: async () => { throw new Error('never'); } };
  const f = createFollow({ dir, open, every: 10, now: () => 1_010_000, ours: () => new Set(['01a2c964-ours-7181']), emit: (e) => heard.push(e), agents: { look: async (id) => (id === 'codex' ? { name: 'Codex', program: '/app/codex', own: { path: '/own/codex' } } : { name: 'OpenCode' }) } });
  assert.deepEqual(await f.list(), { on: false, list: [] }); await assert.rejects(f.read({ id: 'o-codex-01a2c964-b46b-7181' }), /Switch on/); assert.deepEqual(calls, []);
  await f.set({ on: true }); const l = await f.list(); assert.equal(calls[0], 'open /own/codex'); assert.deepEqual(l.problems, {}); assert.deepEqual(l.list.map((s) => [s.id, s.title, s.state, s.outside]), [['o-codex-01a2c964-b46b-7181', 'Make tea', 'working', true]]);
  const id = l.list[0].id, r = await f.read({ id }); assert.equal(r.items[0].kind, 'you'); assert.equal(r.session.state, 'working'); await f.watch({ id }); turns = [{ ...turns[0], status: 'completed', completedAt: 110, items: [...turns[0].items, { type: 'agentMessage', id: 'm', text: 'Tea is made.' }] }];
  for (let n = 0; n < 200 && !heard.some((e) => e.session); n++) await new Promise((ok) => setTimeout(ok, 10)); assert.deepEqual(heard.filter((e) => e.item).map((e) => e.item.text), ['Tea is made.']); assert.equal(heard.find((e) => e.session).session.state, 'idle'); assert.ok(calls.every((c) => /^(open|end|thread\/(list|read))/.test(c)), 'nothing but reading is ever asked');
  for (const bad of ['s-1', 'o-codex-../../x', 'o-cat-123456789']) await assert.rejects(f.read({ id: bad }), /not known/); await f.set({ on: false }); assert.equal(calls.at(-1), 'end');
});

test('messages of OpenCode become the same steps', () => { const l = itemsOf([{ info: { id: 'm1', role: 'user', time: { created: 1 } }, parts: [{ type: 'text', text: 'Tea' }, { type: 'text', text: 'hidden', synthetic: true }] }, { info: { id: 'm2', role: 'assistant', time: { created: 2 }, error: { name: 'APIError', data: { message: 'No water' } } }, parts: [{ id: 'p', type: 'text', text: 'Yes' }] }]); assert.deepEqual(l.map((i) => [i.kind, i.text]), [['you', 'Tea'], ['text', 'Yes'], ['error', 'No water']]); });
