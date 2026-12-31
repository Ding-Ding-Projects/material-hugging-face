import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { createSessions } from '../src/coding/sessions.mjs';
import { toItem as fromCodex } from '../src/coding/codex.mjs';
import { toItem as fromOpenCode, PERMISSIONS } from '../src/coding/opencode.mjs';

const room = () => realpathSync.native(mkdtempSync(join(tmpdir(), 'coding-'))), tick = (ms = 20) => new Promise((r) => setTimeout(r, ms)), model = { hub: 'tea/coder' };
/** An agent whose every word the test chooses. */
function setUp({ dir = room(), held, prepare = async () => [{ source: 'hub', model: 'tea/coder' }], ...more } = {}) {
  const opened = [], lent = new Set();
  const open = async (o) => { const a = { o, sent: [], answers: [], ended: 0, stops: 0, tree: { count: async () => a.others ?? 1 }, async send(text, x) { a.sent.push(text); a.o.on({ turn: 'working' }); a.x = x; }, answer(id, c, w) { a.answers.push([id, c, w]); a.o.on({ closed: id }); return true; }, async stop() { a.stops++; if (!a.deaf) a.o.on({ turn: 'idle', stopped: true }); }, async rights(r) { a.level = r; }, async end() { a.ended++; }, id: `agent-${opened.length}` }; opened.push(a); return a; };
  const api = createSessions({ dir, agents: { need: async () => ({ program: 'x', running: '1.0.0' }) }, prepare, lend: async (id) => { lent.add(id); return { address: 'http://127.0.0.1:1', key: 'k', models: [{ id: 'm' }] }; }, unlend: (id) => lent.delete(id), held, open: { codex: open, opencode: open }, ...more });
  return { api, opened, lent, dir };
}
const until = async (f) => { for (let i = 0; i < 200; i++) { const r = await f(); if (r) return r; await tick(10); } throw new Error('it never came'); };

test('a session asks first unless it is told otherwise, and full trust needs a yes of its own', async () => {
  const { api, opened } = setUp(), folder = room(); await assert.rejects(api.start({ tool: 'codex', folder, model, text: 'x', rights: 'yolo' }), (e) => e.needs === 'yolo');
  const { id } = await api.start({ tool: 'codex', folder, model, text: 'Brew' }); const a = await until(() => opened[0]); await until(() => a.sent.length); assert.equal(a.o.rights, 'ask'); assert.deepEqual(a.sent, ['Brew']);
  a.o.on({ ask: { id: 'q', what: 'run', line: 'rm x', choices: ['once', 'session', 'no'] } }); assert.equal((await api.read(id)).session.state, 'asking');
  await assert.rejects(api.rights(id, 'yolo'), (e) => e.needs === 'yolo'); await assert.rejects(api.answer(id, 'q', 'stop'), /not one of/); await assert.rejects(api.answer(id, 'other', 'once'), /over/);
  await api.rights(id, 'yolo', { sure: true }); assert.deepEqual(a.answers, [['q', 'once', undefined]]); assert.equal(a.level, 'yolo'); assert.equal((await api.read(id)).session.scope, 'session');
  a.o.on({ ask: { id: 'q2', what: 'run', line: 'y', choices: ['once'] } }); assert.equal(a.answers.length, 2); a.o.on({ ask: { id: 'q3', what: 'question', questions: [], choices: ['once'] } }); assert.equal(a.answers.length, 2);
  a.o.on({ turn: 'idle' }); await until(async () => (await api.read(id)).session.state === 'idle'); await api.close();
});
test('full trust for a folder holds for new sessions there, and one press ends it', async () => {
  const { api, opened, dir } = setUp(), folder = room(), other = room(); const { id } = await api.start({ tool: 'codex', folder, model, text: 'a' }); await until(() => opened[0]?.sent.length); await api.rights(id, 'yolo', { sure: true, scope: 'folder' });
  const b = await api.start({ tool: 'opencode', folder, model, text: 'b' }), c = await api.start({ tool: 'opencode', folder: other, model, text: 'c' }); assert.equal((await api.read(b.id)).session.rights, 'yolo'); assert.equal((await api.read(c.id)).session.rights, 'ask');
  await api.rights(b.id, 'ask'); assert.deepEqual(api.prefs().yolo.folders, []); const d = await api.start({ tool: 'codex', folder, model, text: 'd' }); assert.equal((await api.read(d.id)).session.rights, 'ask'); await tick(); assert.match(readFileSync(join(dir, 'full-trust.log'), 'utf8'), /\ton\tcodex\t/); await api.close();
});
test('stop falls back to ending the agent, and in full trust it always ends it', async () => {
  const { api, opened, lent } = setUp(), folder = room(), { id } = await api.start({ tool: 'codex', folder, model, text: 'a' }); const a = await until(() => opened[0]?.sent.length && opened[0]); await api.stop(id); assert.equal(a.ended, 0); assert.equal((await api.read(id)).session.state, 'idle');
  await api.say(id, 'b'); await until(() => a.sent.length === 2); await api.rights(id, 'yolo', { sure: true }); await api.stop(id); assert.equal(a.ended, 1); assert.equal((await api.read(id)).session.state, 'idle'); assert.equal(lent.size, 0);
  await api.say(id, 'c'); const n = await until(() => opened[1]?.sent.length && opened[1]); assert.equal(n.o.resume, 'agent-0'); await api.close();
});
test('an agent that dies says so, and the next message opens it again', async () => {
  const { api, opened } = setUp(), folder = room(), { id } = await api.start({ tool: 'codex', folder, model, text: 'a' }); const a = await until(() => opened[0]?.sent.length && opened[0]); a.o.on({ gone: 'Codex ended (1).' }); await until(async () => (await api.read(id)).session.state === 'failed'); assert.equal((await api.read(id)).session.error, 'Codex ended (1).'); await api.say(id, 'b'); await until(() => opened[1]?.sent.length); await api.close();
});
test('at a limit of the AI plan nothing is sent, and a model at Hugging Face goes on', async () => {
  const { api, opened } = setUp({ held: async () => ({ error: 'The plan rests.', held: {} }) }), folder = room(); const { id } = await api.start({ tool: 'codex', folder, model: { what: { kind: 'ollama', model: 'tea' } }, text: 'a' }); await until(async () => (await api.read(id)).session.state === 'failed'); assert.equal((await api.read(id)).session.needs, 'plan'); assert.equal(opened.length, 0);
  await assert.rejects(api.say(id, 'b'), (e) => e.needs === 'plan'); await api.start({ tool: 'codex', folder, model, text: 'c' }); await until(() => opened[0]?.sent.length); await api.close();
});
test('sessions are there after a restart, and what was running is said to be cut off', async () => {
  const { api, opened, dir } = setUp(), folder = room(); writeFileSync(join(folder, 'a'), '1'); const { id } = await api.start({ tool: 'codex', folder, model, text: 'a' }); const a = await until(() => opened[0]?.sent.length && opened[0]);
  a.o.on({ item: { id: 'r', kind: 'run', line: 'ls', state: 'running' } }); a.o.on({ more: { item: 'r', field: 'output', text: 'a\n' } }); await tick(900); const two = setUp({ dir }).api, r = await two.read(id); assert.equal(r.session.state, 'idle'); assert.equal(r.session.cut, true); assert.equal(r.items.find((i) => i.id === 'r').state, 'failed'); assert.deepEqual((await two.read(id, r.seq)).items, []); await api.close();
});
test('a turn that ran something and changed nothing says so, whatever the model claims', async () => {
  const { api, opened } = setUp(), folder = room(), { id } = await api.start({ tool: 'codex', folder, model, text: 'x' }), a = await until(() => opened[0]?.sent.length && opened[0]), idle = () => until(async () => (await api.read(id)).session.state === 'idle'), same = async () => (await api.read(id)).items.filter((i) => i.what === 'same').length;
  a.o.on({ item: { id: 'm', kind: 'text', text: 'Hello.' } }); a.o.on({ turn: 'idle' }); await idle(); assert.equal(await same(), 0);
  await api.say(id, 'change it'); await until(() => a.sent.length === 2); a.o.on({ item: { id: 'r', kind: 'run', line: 'cat x', state: 'done' } }); a.o.on({ item: { id: 'm2', kind: 'text', text: 'I changed it.' } }); a.o.on({ turn: 'idle' }); await idle(); assert.equal(await same(), 1);
  await api.say(id, 'really'); await until(() => a.sent.length === 3); writeFileSync(join(folder, 'x'), 'tea'); a.o.on({ item: { id: 'r2', kind: 'run', line: 'echo tea > x', state: 'done' } }); a.o.on({ turn: 'idle' }); await idle(); assert.equal(await same(), 1); await api.close();
});
test('taking a turn back leaves alone what a person changed after it', async () => {
  const { api, opened } = setUp(), folder = room(), at = (n) => join(folder, n); writeFileSync(at('a'), 'one\n'); writeFileSync(at('b'), 'one\n'); const { id } = await api.start({ tool: 'codex', folder, model, text: 'x' }); const a = await until(() => opened[0]?.sent.length && opened[0]);
  await assert.rejects(api.takeBack(id, 1), /Stop it first/); writeFileSync(at('a'), 'agent\n'); writeFileSync(at('b'), 'agent\n'); a.o.on({ turn: 'idle' }); await until(async () => (await api.read(id)).session.state === 'idle'); assert.equal((await api.changes(id)).turns[0].files.length, 2); writeFileSync(at('b'), 'mine since\n');
  const r = await api.takeBack(id, 1); assert.deepEqual(r.done, ['a']); assert.deepEqual(r.later, ['b']); assert.equal(readFileSync(at('b'), 'utf8'), 'mine since\n'); await api.takeBack(id, 0); assert.equal(readFileSync(at('b'), 'utf8'), 'one\n'); assert.match(await api.patch(id, 1), /-one\n\+agent/); await api.close();
});
test('yes credits answer the next asks, one each, and never more than were given', async () => {
  const { api, opened, dir } = setUp(), folder = room(), { id } = await api.start({ tool: 'codex', folder, model, text: 'a' }), a = await until(() => opened[0]?.sent.length && opened[0]), see = async () => (await api.read(id)).session, ask = (n, more = {}) => a.o.on({ ask: { id: n, what: 'run', line: n, choices: ['once', 'session', 'no'], ...more } });
  for (const add of [0, -1, 1.5, 1001, 'x']) await assert.rejects(api.yes(id, { add }), /number from 1/);
  ask('q0'); await api.answer(id, 'q0', 'once', undefined, 3); assert.deepEqual((await see()).yes, { left: 3, used: 0, beyond: false }); a.o.on({ item: { id: 'r1', kind: 'run', line: 'x', state: 'running' } });
  ask('q1', { item: 'r1' }); assert.equal((await see()).yes.left, 2); assert.equal((await api.read(id)).items.find((i) => i.id === 'r1').credit, 1); assert.equal((await see()).state, 'working');
  // What goes beyond the rights and what has a choice still asks, and a no costs nothing.
  ask('q2', { what: 'more', beyond: true }); ask('q3', { what: 'question', questions: [] }); assert.equal((await see()).state, 'asking'); assert.equal((await see()).yes.left, 2); await api.answer(id, 'q2', 'no'); await api.answer(id, 'q3', 'no'); assert.equal((await see()).yes.left, 2);
  // Five at the same time, from helpers at work together, with two left.
  for (const n of ['h1', 'h2', 'h3', 'h4', 'h5']) ask(n); assert.equal(a.answers.filter(([n, c]) => /^h/.test(n) && c === 'once').length, 2); assert.equal((await see()).yes.left, 0); assert.equal((await see()).state, 'asking');
  // New ones go to the asks that wait, and the rest is kept.
  await api.yes(id, { add: 5 }); assert.equal((await see()).yes.left, 2); assert.equal((await see()).state, 'working'); assert.equal((await see()).yes.used, 6);
  ask('q4', { what: 'more', beyond: true }); await api.yes(id, { beyond: true }); assert.equal((await see()).yes.left, 1); await api.yes(id, { take: true }); assert.equal((await see()).yes, undefined); ask('q5'); assert.equal((await see()).state, 'asking'); await api.answer(id, 'q5', 'once');
  // An ask that ended by itself gives its yes back.
  await api.yes(id, { add: 1 }); const was = a.answer; a.answer = () => false; ask('q6'); assert.equal((await see()).yes.left, 1); a.answer = was; await api.stop(id); assert.equal((await see()).yes, undefined);
  await api.yes(id, { add: 4 }); await tick(900); assert.equal((await setUp({ dir }).api.read(id)).session.yes, undefined); await api.rights(id, 'yolo', { sure: true }); assert.equal((await see()).yes, undefined); await assert.rejects(api.yes(id, { add: 1 }), /nothing asks/); await api.close();
});
test('a whole disk or the home folder is refused', async () => { const { api } = setUp(); for (const folder of [parse(homedir()).root, homedir(), 'relative', join(room(), 'none')]) await assert.rejects(api.start({ tool: 'codex', folder, model, text: 'x' })); });
test('what the two agents say becomes the same kinds of item', () => {
  assert.deepEqual(fromCodex({ type: 'commandExecution', id: '1', command: "/bin/bash -lc 'echo '\\''hi'\\'''", cwd: '/w', status: 'completed', exitCode: 1, aggregatedOutput: 'hi\n', commandActions: [] }, '/w'), { id: '1', at: undefined, kind: 'run', line: "echo 'hi'", folder: '', output: 'hi\n', code: 1, took: undefined, state: 'failed' });
  assert.equal(fromCodex({ type: 'commandExecution', id: '1', command: '"C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command "npm test"', cwd: 'C:\\w', status: 'inProgress' }).line, 'npm test');
  const c = fromCodex({ type: 'fileChange', id: '2', status: 'completed', changes: [{ path: '/w/a.js', kind: { type: 'update', move_path: null }, diff: '@@ -1 +1 @@\n-a\n+b\n' }, { path: '/w/n', kind: { type: 'add' }, diff: 'x\ny\n' }] }, '/w'); assert.deepEqual(c.files.map((f) => [f.path, f.how, f.add, f.del]), [['a.js', 'edit', 1, 1], ['n', 'add', 2, 0]]);
  assert.equal(fromCodex({ type: 'somethingNew', id: '3', status: 'completed' }).kind, 'use');
  assert.equal(fromOpenCode({ id: 'p', type: 'tool', tool: 'bash', callID: 'c', state: { status: 'error', error: 'The user rejected permission to use this specific tool call.', input: { command: 'ls' }, time: {} } }).state, 'refused');
  assert.equal(fromOpenCode({ id: 'p', type: 'tool', tool: 'new_tool', callID: 'c', state: { status: 'completed', input: {}, output: 'x', title: 'T', metadata: {}, time: {} } }).name, 'new_tool');
  assert.equal(PERMISSIONS.ask['*'], 'ask'); assert.ok(Object.values(PERMISSIONS.yolo).every((x) => x === 'allow'));
});
