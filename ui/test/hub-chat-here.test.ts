import http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { render } from 'lit';
import { backend, until } from './hub-backend';
import { chatView } from '../src/hub/chat/view';
import { chats, thread } from '../src/hub/chat/store';
import { isLive } from '../src/hub/chat/engine';
import { setRerender } from '../src/load';
import { startState, state } from '../src/hub/state';

// A person who has just installed the app: no account, no key, no program and no model.
describe('chatting for the first time', () => {
  let b: Awaited<ReturnType<typeof backend>>, server: http.Server, url = '', went: any[] = [], here: any[] = [], fails = '', asked: any[] = [];
  const box = document.createElement('div'); document.body.append(box);
  const draw = () => render(chatView((location.hash.slice(2).split('/').slice(1)).map(decodeURIComponent)), box);
  const press = (text: RegExp, root: ParentNode = document) => { const x = [...root.querySelectorAll<HTMLElement>('button, md-filled-button, md-filled-tonal-button, md-text-button')].find((e) => text.test(e.textContent!)); if (!x) throw new Error(`no button ${text} in ${(root as HTMLElement).textContent?.slice(0, 400)}`); x.click(); };
  const say = (v: string) => { const t = box.querySelector<HTMLTextAreaElement>('#chat-message')!; t.value = v; t.dispatchEvent(new Event('input')); };
  beforeAll(async () => {
    b = await backend(false);
    server = http.createServer(async (req, res) => { let s = ''; for await (const c of req) s += c; asked.push(JSON.parse(s)); res.setHeader('content-type', 'text/event-stream'); res.end('data: {"choices":[{"delta":{"content":"Hello from here"}}]}\n\ndata: [DONE]\n\n'); });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok)); url = `http://127.0.0.1:${(server.address() as any).port}`;
    let polls = 0; const job = (what: any, more: object) => ({ key: JSON.stringify(what), what, name: 'x', state: 'running', step: 'program', done: 1, total: 4, error: '', ...more });
    (globalThis as any).materialHuggingFace.bridge = { run: async (o: any) => { const ok = (v: unknown) => ({ ok: true, output: JSON.stringify(v) });
      if (o.op === 'here-list') return ok(here); if (o.op === 'here-computer') return ok({ memory: 16e9, free: 8e9, threads: 8, disk: 2e11, room: 6.4e9, cards: [] });
      if (o.op === 'here-find') return ok({ repo: o.repo, file: 'a.gguf', quant: 'Q4_K_M', size: 2.5e9, of: 3 });
      if (o.op === 'here-go') { went.push(o.what); polls = 0; return ok(job(o.what, {})); }
      if (o.op === 'here-state') { polls++; const what = went.at(-1); return ok([polls < 2 ? job(what, { step: 'model', done: 2 }) : fails ? job(what, { state: 'failed', error: fails }) : job(what, { state: 'done', answer: { url, model: 'packed', what: { kind: 'file', path: '/m/a.gguf' } } })]); }
      return ok([]); } };
    setRerender(draw); startState(); await until(() => state.ready, 'the start');
  });
  afterAll(() => { b.close(); server.close(); box.remove(); });
  beforeEach(() => { went = []; asked = []; here = []; fails = ''; localStorage.clear(); for (const c of chats.all()) chats.remove(c.id); });

  it('writes, presses Send, picks the suggested model once, and is answered', async () => {
    location.hash = '#/chat/new'; draw(); await until(() => box.querySelector('#chat-message'), 'the page');
    await until(() => /Get Qwen3 4B and chat/.test(box.textContent!), 'the offer');
    say('What is a tram?'); press(/^\s*(send)?\s*Send\s*$/, box);
    await until(() => document.querySelector('.c-who li'), 'the choice'); const row = [...document.querySelectorAll('.c-who li')].find((l) => /Suggested/.test(l.textContent!))!; expect(row.textContent).toContain('Qwen3 4B');
    press(/Get it and chat/, row);
    await until(() => box.querySelector('.c-getting'), 'the progress in the bubble'); expect(box.querySelector('.c-getting')!.textContent).toMatch(/Fetching/);
    const c = chats.all()[0]; await until(() => !isLive(c) && thread(c)[1]?.text, 'the answer');
    expect(thread(c).map((m) => m.text)).toEqual(['What is a tram?', 'Hello from here']); expect(went[0]).toEqual({ kind: 'repo', repo: 'Qwen/Qwen3-4B-GGUF' });
    // The next message starts the same file again if it has to, and never asks who should answer.
    say('And a bus?'); press(/^\s*(send)?\s*Send\s*$/, box); await until(() => !isLive(c) && thread(c).length === 4 && thread(c)[3].text, 'the second answer'); expect(went.at(-1)).toEqual({ kind: 'file', path: '/m/a.gguf' }); expect(asked.at(-1).messages).toHaveLength(3);
  });
  it('offers a model that was downloaded before, with one press', async () => {
    here = [{ what: { kind: 'file', path: '/m/a.gguf' }, name: 'mine-Q4', size: 2e9, from: 'llama.cpp', running: false }]; const { refresh } = await import('../src/load'); refresh('here-');
    location.hash = '#/chat/new'; draw(); await until(() => /Chat with mine-Q4/.test(box.textContent!), 'the offer'); press(/Chat with mine-Q4/, box); say('Hi'); press(/^\s*(send)?\s*Send\s*$/, box);
    await until(() => chats.all()[0] && thread(chats.all()[0])[1]?.text, 'the answer'); expect(thread(chats.all()[0])[1].text).toBe('Hello from here');
  });
  it('runs a model from a listing here when there is no account', async () => {
    location.hash = '#/chat/new/some%2Fmodel-7b'; draw(); await until(() => /first message fetches it: 2.5 GB/.test(box.textContent!), 'what will come'); say('Hi'); press(/^\s*(send)?\s*Send\s*$/, box);
    await until(() => chats.all()[0] && thread(chats.all()[0])[1]?.text, 'the answer'); expect(went[0]).toEqual({ kind: 'repo', repo: 'some/model-7b' });
  });
  it('says why when it cannot, and lets another one answer the same message', async () => {
    location.hash = '#/chat/new/some%2Fmodel-7b'; draw(); fails = 'The model could not be started.'; say('Hi'); press(/^\s*(send)?\s*Send\s*$/, box);
    await until(() => chats.all()[0] && thread(chats.all()[0])[1]?.error, 'the reason'); await until(() => box.querySelector('.bad'), 'the bubble'); expect(box.querySelector('.bad')!.textContent).toContain('The model could not be started.');
    fails = ''; press(/Choose who answers/, box); await until(() => document.querySelector('.c-who li'), 'the choice'); press(/Chat|Get it and chat/, document.querySelector('.c-who')!);
    await until(() => thread(chats.all()[0])[1]?.text === 'Hello from here', 'the answer'); expect(thread(chats.all()[0])).toHaveLength(2);
  });
});
