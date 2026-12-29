import test from 'node:test';
import assert from 'node:assert/strict';
import { familyOf, gather, judge, sorted } from '../src/hf/fits.mjs';
const G = 1e9, laptop = { memory: 16 * G, cards: [], disk: 200 * G }, gamer = { memory: 32 * G, cards: [{ memory: 12 * G }], disk: 500 * G }, mac = { memory: 32 * G, cards: [{ memory: 21 * G, shared: true }] };
const m = (id, b) => ({ id, total: b * G });
test('a model goes where this computer can carry it, with the reason', () => {
  const g = (x, pc) => { const j = judge(x, pc); return [j.group, j.why]; };
  assert.deepEqual(g(m('a/x-4B', 4), laptop), ['well', 'small']); assert.deepEqual(g(m('a/x-8B', 8), laptop), ['push', 'slow']); assert.deepEqual(g(m('a/x-70B', 70), laptop), ['no', 'memory']);
  assert.deepEqual(g(m('a/x-8B', 8), gamer), ['well', 'card']); assert.deepEqual(g(m('a/x-32B', 32), gamer), ['push', 'spills']); assert.deepEqual(g(m('a/x-70B', 70), gamer), ['push', 'squeezed']);
  assert.deepEqual(g(m('a/x-30B-A3B', 30), { ...gamer, memory: 64 * G, cards: [] }), ['well', 'experts']); assert.deepEqual(g(m('a/x-14B', 14), mac), ['well', 'shared']);
  assert.deepEqual(g(m('a/x-8B', 8), { ...laptop, disk: 2 * G }), ['no', 'disk']); assert.equal(judge(m('a/x-1B', 1), laptop).quant, 'Q8_0');
});
test('one model packed by several people is one line, and what does not chat is left out', () => {
  for (const [a, b] of [['unsloth/Qwen3-8B-GGUF', 'bartowski/Qwen_Qwen3-8B-GGUF'], ['bartowski/Meta-Llama-3.1-8B-Instruct-GGUF', 'x/Llama-3.1-8B-Instruct-GGUF'], ['mradermacher/thing-7B-i1-GGUF', 'x/thing-7B-GGUF'], ['google/gemma-3-4b-it-qat-q4_0-gguf', 'x/gemma-3-4b-it-GGUF']]) assert.equal(familyOf(a), familyOf(b), a);
  const t = { total: 8 * G, chat_template: 'x' }, l = gather([{ id: 'a/Qwen3-8B-GGUF', downloads: 5, gguf: t }, { id: 'b/Qwen3-8B-GGUF', downloads: 9, gguf: t }, { id: 'a/bge-large-GGUF', downloads: 9, gguf: t }, { id: 'a/none', downloads: 9 }, { id: 'a/closed-GGUF', gated: 'manual', gguf: t }]);
  assert.deepEqual(l.map((x) => x.id), ['b/Qwen3-8B-GGUF']); const s = sorted(l, laptop); assert.equal(s.push.length, 1); assert.equal(s.well.length, 0);
});
