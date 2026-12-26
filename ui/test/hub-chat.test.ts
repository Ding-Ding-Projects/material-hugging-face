import { render } from 'lit';
import { fill, holes, libraryView } from '../src/hub/chat/library';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backend, until } from './hub-backend';
import { startState, state } from '../src/hub/state';
import { add, chats, fromFile, newChat, siblings, thread, toMarkdown, drop } from '../src/hub/chat/store';
import { again, answerTool, choose, isLive, requestFor, rewrite, send } from '../src/hub/chat/engine';
import { calculate, customTools } from '../src/hub/chat/tools';
import { readAgent } from '../src/hub/chat/agents';
import { readServers } from '../src/hub/chat/servers';
import { resolve } from 'node:path';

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
  it('finds what a prompt leaves open and fills only that', () => {
    expect(holes('Write about {topic} for {who}, then {topic} again. {} { "a": 1 }')).toEqual(['topic', 'who']);
    expect(fill('Hi {who}, {x}', { who: 'Mei' })).toBe('Hi Mei, {x}');
  });
  it('moves, archives and counts many chats at once in the library', async () => {
    await chats.load(); const made = ['Lib one', 'Lib two'].map((title) => { const c = newChat({ title, named: true, model: 'tiny/chat-7b' }); chats.put(c); return c; });
    const box = document.createElement('div'), draw = () => render(libraryView([]), box); draw();
    for (const c of made) { box.querySelector<HTMLInputElement>(`li[data-key="${c.id}"] input`)!.dispatchEvent(new Event('change')); draw(); }
    expect(box.querySelector('.c-picked')!.textContent).toContain('2 picked'); expect(box.querySelector('.h-side')!.textContent).toContain('Export 2 chats');
    [...box.querySelectorAll<HTMLElement>('.c-picked md-text-button, .c-picked button')].find((b) => /Archive/.test(b.textContent!))!.click(); draw();
    expect(made.every((c) => c.archived)).toBe(true); expect(box.textContent).not.toContain('Lib one');
    render(libraryView(['archived']), box); expect(box.textContent).toContain('Lib one'); for (const c of made) chats.remove(c.id);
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
  it('asks before a tool of a server runs, gives the model its result, and does not ask once the server is trusted', async () => {
    const server = { name: 'demo', kind: 'program', command: process.execPath, args: [resolve(__dirname, '../../desktop/test/mcp-program.mjs')] };
    expect(await b.hub.mcp.save(server)).toEqual({ ok: true });
    await readServers();
    const c = chat(); c.servers = ['demo'];
    await send(c, 'Please add up 2 and 40');
    await until(() => thread(c)[1]?.tools?.[0]?.state === 'asking', 'the question');
    const m = thread(c)[1], call = m.tools![0];
    expect(call.name).toBe('demo__add');
    await answerTool(c, m, call, 'run');
    await until(() => !isLive(c) && m.text, 'the answer');
    expect(m.before![0].tools[0]).toMatchObject({ state: 'done', result: '42' });
    expect(await b.hub.mcp.save({ ...server, trusted: true }, 'demo')).toEqual({ ok: true });
    await readServers();
    const d = chat(); d.servers = ['demo'];
    await send(d, 'Please add up 2 and 40');
    await until(() => !isLive(d) && thread(d)[1]?.text, 'the answer without a question');
    expect(thread(d)[1].before![0].tools[0].result).toBe('42');
  });
  it('lets a helper do one part in a chat of its own, asks first where that is ticked, and stops at a limit', async () => {
    const c = chat(); c.helpers = ['ready-data'];
    await send(c, 'Please get help');
    await until(() => !isLive(c) && thread(c)[1]?.text, 'the answer');
    const step = thread(c)[1].before![0].tools[0], own = chats.all().find((x) => x.helper)!;
    expect(step.state).toBe('done'); expect(step.result).toContain('Count the dumplings');
    expect(own.archived).toBe(true); expect(thread(own)[0].text).toBe('Count the dumplings'); expect(requestFor(own).params.tools!.some((t) => t.function.name.startsWith('helper_'))).toBe(false);
    const d = chat(); d.helpers = ['ready-data']; d.ask = ['ready-data'];
    await send(d, 'Please get help'); await until(() => thread(d)[1]?.tools?.[0]?.state === 'asking', 'the question');
    await answerTool(d, thread(d)[1], thread(d)[1].tools![0], 'no'); await until(() => !isLive(d) && thread(d)[1].text, 'an answer without help');
    const e = chat(); e.helpers = ['ready-data']; e.tokens = 1;
    await send(e, 'Please get help'); await until(() => !isLive(e) && thread(e)[1]?.error, 'the limit');
    expect(thread(e)[1].error).toMatch(/tokens/); expect(thread(e)[1].before![0].tools[0].state).toBe('done');
  });
  it('reads an agent of an older version with the new settings empty', () => {
    expect(readAgent({ name: 'Old', tools: ['clock'], rounds: 99 })).toMatchObject({ rounds: 50, ask: [], helpers: [], tokens: 0, minutes: 0, auto: true });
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
