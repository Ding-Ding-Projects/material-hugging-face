import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backend, until } from './hub-backend';
import { startState, state } from '../src/hub/state';
import { add, chats, fromFile, newChat, siblings, thread, toMarkdown, drop } from '../src/hub/chat/store';
import { again, choose, isLive, requestFor, rewrite, send } from '../src/hub/chat/engine';
import { calculate, customTools } from '../src/hub/chat/tools';

describe('a conversation is a tree', () => {
  it('keeps every version and shows one line through it', () => {
    const c = newChat({ model: 'a/b' });
    const q = add(c, { parent: null, role: 'user', text: 'one' });
    const a = add(c, { parent: q.id, role: 'assistant', text: 'first' });
    const b = add(c, { parent: q.id, role: 'assistant', text: 'second' });
    expect(thread(c).map((m) => m.text)).toEqual(['one', 'second']);
    expect(siblings(c, a)).toHaveLength(2);
    choose(c, b, a);
    expect(thread(c).map((m) => m.text)).toEqual(['one', 'first']);
    drop(c, a.id);
    expect(thread(c).map((m) => m.text)).toEqual(['one', 'second']);
    expect(toMarkdown(c)).toContain('second');
  });
  it('reads its own export and the usual training format, and nothing else', () => {
    const c = newChat({ title: 'T' });
    add(c, { parent: null, role: 'user', text: 'hi' });
    expect(thread(fromFile(JSON.stringify([c]))[0])[0].text).toBe('hi');
    expect(thread(fromFile('{"messages":[{"role":"system","content":"s"},{"role":"user","content":"u"},{"role":"assistant","content":"a"}]}')[0]).map((m) => m.text)).toEqual(['u', 'a']);
    expect(fromFile('[{"nope":1}]')).toEqual([]);
  });
  it('calculates without running code', () => {
    expect(calculate('2 + 3 * (4 - 1)')).toBe(11);
    expect(() => calculate('process.exit()')).toThrow();
    expect(customTools('[').error).toBeTruthy();
  });
});

describe('talking to a model', () => {
  let b: Awaited<ReturnType<typeof backend>>;
  beforeAll(async () => { b = await backend(); startState(); await until(() => state.ready && state.accounts.length, 'the account'); });
  afterAll(() => b.close());
  const chat = () => { const c = newChat({ model: 'tiny/chat-7b' }); chats.put(c); return c; };

  it('streams an answer and says who gave it', async () => {
    const c = chat();
    await send(c, 'Hello');
    await until(() => !isLive(c) && thread(c).length === 2, 'the answer');
    expect(thread(c)[1].text).toContain('stand-in');
    expect(thread(c)[1].error).toBeFalsy();
  });
  it('sends what was written meanwhile, in order, once the answer is there', async () => {
    const c = chat();
    await send(c, 'first'); void send(c, 'second'); void send(c, 'third');
    await until(() => !isLive(c) && !c.waiting.length && thread(c).length === 6, 'three answers');
    expect(thread(c).filter((m) => m.role === 'user').map((m) => m.text)).toEqual(['first', 'second', 'third']);
  });
  it('lets two chats answer at the same time', async () => {
    const a = chat(), d = chat();
    await send(a, 'A'); await send(d, 'D');
    expect(isLive(a) && isLive(d)).toBe(true);
    await until(() => !isLive(a) && !isLive(d), 'both answers');
    expect(thread(d)[1].text).toContain('"D"');
  });
  it('keeps the old version when a message is changed or asked again', async () => {
    const c = chat();
    await send(c, 'old');
    await until(() => !isLive(c), 'an answer');
    rewrite(c, thread(c)[0], 'new');
    await until(() => !isLive(c) && thread(c).length === 2, 'the new answer');
    expect(thread(c)[0].text).toBe('new');
    expect(siblings(c, thread(c)[0])).toHaveLength(2);
    again(c, thread(c)[1]);
    await until(() => !isLive(c), 'another answer');
    expect(siblings(c, thread(c)[1])).toHaveLength(2);
    expect(requestFor(c).messages.map((m) => m.content)).toContain('new');
  });
});
