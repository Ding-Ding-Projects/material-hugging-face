import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'lit';
import { diffRows } from '../src/coding/parts';
import { hear, know, type Item, safe, type Session } from '../src/coding/state';
import { codingView } from '../src/coding/view';
import { form } from '../src/coding/start';
import { setRerender } from '../src/load';
import { settings } from '../src/settings';
import { allWork } from '../src/workbar';

const S = (o: Partial<Session> = {}): Session => ({ id: 's-000000000001', tool: 'codex', title: 'Fix the menu', folder: '/work/menu-site', model: { what: { kind: 'ollama', model: 'tea' }, label: 'Tea 7B' }, rights: 'ask', yolo: false, state: 'idle', at: 1, made: 1, turns: 1, ran: 2, copies: true, live: true, seq: 9, ...o });
const agents = [{ id: 'codex', name: 'Codex', maker: 'OpenAI', licence: 'Apache-2.0', site: '', docs: '', can: true, versions: ['1.0.0'], version: '1.0.0', use: 'app', program: 'x', running: '1.0.0' }, { id: 'opencode', name: 'OpenCode', maker: 'Anomaly', licence: 'MIT', site: '', docs: '', can: true, versions: [] }];
const said: any[] = []; let list: Session[] = [], items: Item[] = [], route: string[] = [], host: HTMLElement;
const answer = (o: any): unknown => ({ 'code-list': { list, prefs: { yolo: { always: false, folders: [] }, leave: ['node_modules'], outside: { yolo: false }, last: {} }, folders: list.map((s) => s.folder) }, 'code-agents': agents, 'code-read': { session: list[0], items }, 'code-start': { id: 's-000000000002' }, 'code-changes': { turns: [{ n: 1, at: 5, text: 'x', files: [{ path: 'a.js', how: 'edit', add: 1, del: 1 }], open: false }], files: [{ path: 'a.js', how: 'edit', add: 1, del: 1 }], left: ['node_modules'] }, 'code-diff': { text: '@@ -1 +1 @@\n-a\n+b\n' }, 'code-back': { done: ['a.js'], failed: [], later: [] } } as any)[o.op] ?? {};
const draw = () => render(codingView(route), host), tick = (ms = 0) => new Promise((r) => setTimeout(r, ms)), press = (t: RegExp, root: ParentNode = document) => { const b = [...root.querySelectorAll<HTMLElement>('button, md-icon-button, md-filled-button, md-filled-tonal-button, md-text-button')].find((x) => t.test((x.getAttribute('aria-label') ?? '') + x.textContent!.trim())); if (!b) throw new Error(`no ${t}`); b.click(); };
beforeEach(() => { said.length = 0; list = []; items = []; host = document.createElement('div'); document.body.append(host); (globalThis as any).materialHuggingFace = { window: {}, bridge: { run: async (o: any) => { said.push(o); return { ok: true, output: JSON.stringify(answer(o)) }; } }, hub: { on() { return () => {}; }, save: vi.fn() } }; know.ready = false; know.sessions.clear(); know.items.clear(); know.problem = ''; setRerender(draw); settings.set({ look: 'modern' }); });
afterEach(() => { document.body.replaceChildren(); settings.set({ look: 'modern' }); });
async function open(s: Session, l: Item[] = []) { list = [s]; items = l; route = [s.id]; const { readAll } = await import('../src/coding/state'); await readAll(); draw(); await tick(); await tick(); draw(); }
const it0 = (o: Partial<Item>): Item => ({ id: 'i', seq: 1, at: 1, kind: 'run', ...o });

describe('a coding session on screen', () => {
  it('shows every kind of step, and no key that a command printed', async () => {
    await open(S(), [it0({ id: '1', kind: 'you', text: 'Do it' }), it0({ id: '2', line: 'cat .env', output: 'TOKEN=hf_abcdefghijklmnopqrstuvwxyz12\n', state: 'done', code: 0 }), it0({ id: '3', kind: 'change', state: 'done', files: [{ path: 'src/a.js', how: 'edit', add: 1, del: 1, diff: '@@ -4 +4 @@\n-old\n+new\n' }] }), it0({ id: '4', state: 'refused', line: 'rm -rf x' }), it0({ id: '5', kind: 'text', text: 'All **done**.' }), it0({ id: '6', kind: 'something-new', text: 'kept in sight' }), it0({ id: '7', kind: 'use', name: 'web', about: 'https://a.b', state: 'done' })]);
    const t = host.textContent!; expect(t).toContain('cat .env'); expect(t).toContain('[secret]'); expect(t).not.toContain('hf_abc'); expect(t).toContain('You said no'); expect(t).toContain('kept in sight'); expect(host.querySelector('.cd-text strong')!.textContent).toBe('done'); expect(host.querySelector('.cd-diff .add')!.textContent).toMatch(/4\s*\+\s*new/);
  });
  it('asks with only the answers there are, and gives yes credits with the yes', async () => {
    await open(S({ state: 'asking' }), [it0({ id: 'q', kind: 'ask', what: 'run', line: 'npm test', folder: '/work', open: true, choices: ['once', 'no'] })]);
    const ask = host.querySelector('.cd-ask')!; expect(ask.textContent).toContain('npm test'); expect(ask.textContent).not.toContain('for this session'); press(/^10$/, ask); await tick(); expect(said.at(-1)).toMatchObject({ op: 'code-answer', item: 'q', choice: 'once', next: 10 });
    press(/^No$|closeNo$/, ask); await tick(); expect(said.at(-1)).toMatchObject({ choice: 'no' });
  });
  it('answers a question with a choice, and says nothing until one is made', async () => {
    await open(S({ state: 'asking' }), [it0({ id: 'q', kind: 'ask', what: 'question', open: true, choices: ['once', 'no'], questions: [{ id: '0', text: 'Which tea?', options: [{ label: 'Jasmine', about: '' }, { label: 'Pu-erh', about: '' }], many: false, free: false }] })]);
    const send = () => [...host.querySelectorAll<HTMLElement>('.cd-ask md-filled-button')][0]; expect(send().hasAttribute('disabled')).toBe(true); host.querySelectorAll<HTMLInputElement>('.cd-ask input')[1].click(); draw(); send().click(); await tick(); expect(said.at(-1)).toMatchObject({ op: 'code-answer', answers: { 0: ['Pu-erh'] } });
  });
  it('keeps the credits in view and takes them back with one press', async () => { await open(S({ state: 'working', yes: { left: 7, used: 3, beyond: false } })); expect(host.querySelector('.cd-yes')!.textContent).toContain('7 yes credits left'); press(/Take the yes credits back/); await tick(); expect(said.at(-1)).toMatchObject({ op: 'code-yes', take: true }); });
  it('turns full yolo on only after its own screen, and then shows the sign with a stop', async () => {
    await open(S()); press(/Asks first/); [...document.querySelectorAll<HTMLElement>('.context-menu [role=menuitem]')].at(-1)!.click(); await tick(); const box = document.querySelector('.cd-yolo')!; expect(box.textContent).toMatch(/whole computer/); press(/Keep asking me/, box); await tick(); expect(said.some((o) => o.op === 'code-rights')).toBe(false);
    press(/Asks first/); [...document.querySelectorAll<HTMLElement>('.context-menu [role=menuitem]')].at(-1)!.click(); await tick(); press(/Yes, turn on full yolo/); await tick(); expect(said.at(-1)).toMatchObject({ op: 'code-rights', rights: 'yolo', sure: true, scope: 'session' });
    hear({ id: S().id, session: S({ rights: 'yolo', yolo: true, yoloSince: Date.now(), state: 'working' }) }); draw(); expect(host.querySelector('.cd-sign')!.textContent).toMatch(/Full yolo is on/); expect(host.querySelector('.cd-yes')).toBeNull(); press(/Stop everything/); await tick(); expect(said.at(-1)).toMatchObject({ op: 'code-stop', all: true });
    route = ['new']; draw(); expect(host.querySelector('.cd-sign')).toBeTruthy();
  });
  it('says what is missing and offers the one step that mends it', async () => { await open(S({ state: 'failed', error: 'The plan rests.', needs: 'plan' })); expect(host.querySelector('.cd-trouble')!.textContent).toMatch(/The plan rests.*Open your AI plan/s); });
  it('starts only with a folder, a model and words', async () => {
    route = ['new']; const { readAll } = await import('../src/coding/state'); await readAll(); draw(); const go = () => [...host.querySelectorAll<HTMLElement>('md-filled-button')].at(-1)!; expect(go().hasAttribute('disabled')).toBe(true); Object.assign(form, { folder: '/work', model: { hub: 'tea/big', label: 'big' }, text: 'Go' }); draw(); expect(go().hasAttribute('disabled')).toBe(false); go().click(); await tick(); expect(said.find((o) => o.op === 'code-start')).toMatchObject({ tool: 'codex', folder: '/work', rights: 'ask', copies: true, sure: false });
  });
  it('lists the changes of a turn and takes one file back', async () => { await open(S()); route = [S().id, 'changes']; draw(); await tick(); draw(); await tick(); draw(); expect(host.querySelector('.cd-files')!.textContent).toMatch(/a\.js/); expect(host.querySelector('.cd-diff .add')!.textContent).toContain('b'); press(/Take back a\.js/); await tick(); expect(said.at(-1)).toMatchObject({ op: 'code-back', turn: 0, path: 'a.js' }); });
  it('stands in the bar of running work, and a finished one leaves it', () => { hear({ id: 'x', session: S({ id: 'x', state: 'working' }) }); const w = allWork().find((x) => x.id === 'code:x'); expect(w?.href).toBe('#/code/x'); hear({ id: 'x', session: S({ id: 'x', state: 'idle' }) }); expect(allWork().some((x) => x.id === 'code:x')).toBe(false); });
  it('works in the plain look', async () => { settings.set({ look: 'plain' }); await open(S({ state: 'asking', rights: 'yolo', yolo: true }), [it0({ id: 'q', kind: 'ask', what: 'run', line: 'ls', open: true, choices: ['once', 'no'] })]); expect(host.querySelector('md-icon')).toBeNull(); expect(host.querySelector('.cd-sign')).toBeTruthy(); expect(host.querySelector('.cd-ask')).toBeTruthy(); });
});
it('reads a unified diff with its line numbers', () => { expect(diffRows('--- a\n+++ b\n@@ -3,2 +3,3 @@\n x\n-y\n+z\n+w\n@@ -20 +21 @@\n-q\n')).toEqual([{ kind: ' ', n: 3, text: 'x' }, { kind: '-', n: 4, text: 'y' }, { kind: '+', n: 4, text: 'z' }, { kind: '+', n: 5, text: 'w' }, { kind: '@', n: '', text: '' }, { kind: '-', n: 20, text: 'q' }]); expect(safe('k', 'a')).toBe('a'); });
