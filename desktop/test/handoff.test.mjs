import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createHandoff, linkIn, parseLink } from '../src/handoff.mjs';
import { linkFor } from '../../browser-extension/link.js';

test('what the extension sends is what the app understands', () => {
  for (const [address, want] of [
    ['https://huggingface.co/tiny/chat-7b', { type: 'model', repo: 'tiny/chat-7b', revision: 'main' }],
    ['https://huggingface.co/gpt2/blob/main/config.json', { type: 'model', repo: 'gpt2', revision: 'main', path: 'config.json' }],
    ['https://huggingface.co/datasets/a/b/resolve/v1.0/data/t%20x.parquet?download=true', { type: 'dataset', repo: 'a/b', revision: 'v1.0', path: 'data/t x.parquet' }],
    ['https://huggingface.co/spaces/a/b/tree/main/src', { type: 'space', repo: 'a/b', revision: 'main' }],
    ['https://huggingface.co/a/b/resolve/refs%2Fpr%2F3/x.bin', { type: 'model', repo: 'a/b', revision: 'refs/pr/3', path: 'x.bin' }],
  ]) assert.deepEqual(parseLink(linkFor(address).link), want, address);
  for (const address of ['https://huggingface.co/', 'https://huggingface.co/settings/tokens', 'https://huggingface.co/datasets', 'http://huggingface.co/a/b', 'https://huggingface.co.evil.example/a/b', 'x']) assert.equal(linkFor(address), null, address);
});

test('a link can only name a repository and a file in it', () => {
  const l = 'material-hugging-face://download?';
  for (const bad of ['repo=../x', 'repo=a/b/c', 'repo=a/b&path=../../x', 'repo=a/b&path=/etc/x', 'repo=a/b&path=a%5Cb', 'repo=a/b&type=user', 'repo=a/b&revision=..%2Fx', '', `repo=a/b&path=${'x'.repeat(3000)}`]) assert.equal(parseLink(l + bad), null, bad);
  assert.equal(parseLink('https://download?repo=a/b'), null);
  assert.equal(parseLink('material-hugging-face://run?repo=a/b'), null);
  assert.equal(linkIn(['app.exe', '--x', `${l}repo=a/b`]), `${l}repo=a/b`);
});

test('nothing starts before the person says so, and the window drives the real download', async () => {
  const handlers = new Map(), sent = [], made = [], did = [];
  let next = 0;
  class Window extends EventEmitter {
    constructor(o) { super(); made.push(this); this.o = o; this.webContents = Object.assign(new EventEmitter(), { id: ++next, setWindowOpenHandler() {}, send: (_c, d) => sent.push(d) }); }
    loadURL() {} show() {} focus() { this.focused = true; } isDestroyed() { return false; } close() { this.emit('closed'); }
  }
  const row = { id: 'd1', state: 'running', path: '/there' };
  const hub = { webBase: () => 'https://huggingface.co', config: { cache: () => '/cache' }, downloads: { free: async () => 5, plan: async (r) => (did.push(['plan', r]), { ok: true, files: r.files?.[0] === 'no' ? [] : [{}], total: 3 }), add: async (r) => (did.push(['add', r]), { ok: true, id: 'd1' }), list: async () => [row], pause: async (i) => did.push(['pause', i]), resume: async () => {}, remove: async (i) => did.push(['remove', i]) } };
  const h = createHandoff({ BrowserWindow: Window, ipcMain: { handle: (n, f) => handlers.set(n, f) }, hub, reveal: async (p) => did.push(['open', p]), here: '/', words: () => 'en' });
  const from = (w) => ({ sender: w.webContents });
  assert.equal(h.open('material-hugging-face://download?repo=a/b&path=x.bin'), true);
  assert.equal(made[0].o.alwaysOnTop, true);
  assert.equal(h.open('material-hugging-face://download?repo=a/b&path=x.bin'), true);
  assert.ok(made.length === 1 && made[0].focused, 'the same link asks once');
  assert.equal((await handlers.get('handoff:start')(from(made[0]))).ok, false, 'not before it was looked up');
  assert.equal((await handlers.get('handoff:ask')(from(made[0]))).total, 3);
  assert.ok(!did.some(([x]) => x === 'add'));
  assert.equal((await handlers.get('handoff:start')(from(made[0]))).ok, true);
  assert.deepEqual(did.find(([x]) => x === 'add')[1], { type: 'model', repo: 'a/b', revision: 'main', files: ['x.bin'] });
  assert.equal((await handlers.get('handoff:start')(from(made[0]))).ok, false, 'once only');
  h.changed([{ ...row, done: 2 }, { id: 'other' }]);
  assert.equal(sent.at(-1).done, 2);
  await handlers.get('handoff:do')(from(made[0]), 'pause'); await handlers.get('handoff:do')(from(made[0]), 'open');
  assert.deepEqual(did.slice(-2), [['pause', 'd1'], ['open', '/there']]);
  assert.equal(await handlers.get('handoff:ask')({ sender: { id: 99 } }), null, 'no other page may ask');
  h.open('material-hugging-face://download?repo=a/b&path=no');
  assert.match((await handlers.get('handoff:ask')(from(made[1]))).error, /not in the repository/);
  for (let i = 0; i < 20; i++) h.open(`material-hugging-face://download?repo=a/r${i}`);
  assert.equal(made.length, 8);
});
