// The next step while the one before it still runs: files go together and wait, while their repository is being made.
import { afterEach, beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import { render, TemplateResult } from 'lit';
import { backend, until } from './hub-backend';

const KEY = 'material-hugging-face.making.v1', wish = (name: string) => ({ type: 'model' as const, name, owner: 'tester', visibility: 'private', sdk: 'gradio', hardware: '', about: '', license: '', card: true });
let b: Awaited<ReturnType<typeof backend>>, hub: any, call: any, commit: any;
const host = document.createElement('div');
/** The app as it is after a start: every part of it new, only what was written down is left. */
async function open() {
  vi.resetModules();
  const making = await import('../src/hub/making'), publish = await import('../src/hub/publish'), upload = await import('../src/hub/upload'), st = await import('../src/hub/state'), load = await import('../src/load');
  const draw = () => render(publish.publishView([]) as TemplateResult, host); load.setRerender(draw); st.startState(); await until(() => st.state.ready && st.state.accounts.length, 'the account'); draw();
  return { ...making, ...upload, draw, words: () => host.textContent!.replace(/\s+/g, ' ') };
}
const press = (label: string, root: ParentNode = host) => { const x = [...root.querySelectorAll<HTMLElement & { disabled?: boolean }>('md-filled-button, md-text-button, md-filled-tonal-button, button')].find((e) => e.textContent!.trim().endsWith(label)); if (!x) throw new Error(`no button ${label}`); x.click(); };
const files = (path: string) => ({ files: [{ path, from: `/made/up/${path}`, size: 10 }], into: '', title: `Add ${path}`, description: '', pr: false });
/** Holds the making of a repository until the test lets it go, or makes it fail. */
function slow() { let end!: (x?: unknown) => void; const gate = new Promise((ok) => { end = ok; }), asked: string[] = []; hub.call = async (op: string, v: any) => { if (op !== 'repo.create') return call(op, v); asked.push(v.name); return (await gate) ?? { ok: true, status: 200, data: {}, ms: 1 }; }; return { end, asked }; }

beforeAll(async () => { b = await backend(); hub = (globalThis as any).materialHuggingFace.hub; call = hub.call; document.body.append(host); });
afterAll(() => b.close());
afterEach(() => { hub.call = call; localStorage.removeItem(KEY); });
const sent: string[] = []; const listen = () => { sent.length = 0; hub.commit = async (o: any) => { sent.push(o.title); return { ok: true }; }; };

vi.setConfig({ testTimeout: 20_000 });
describe('a repository that is being made', () => {
  it('opens the next step at once, and sends what waited once and in order when it is there', async () => {
    listen(); const s = slow(), a = await open(); expect(a.make(wish('one'))).toBe(true); a.draw();
    expect(a.words()).toContain('You can already add files'); expect(host.querySelector('.h-making .h-upload')).not.toBeNull(); expect(a.words()).not.toContain('It is on Hugging Face');
    a.sendWaiting('model', 'tester/one', files('a.txt')); a.sendWaiting('model', 'tester/one', files('b.txt')); await new Promise((r) => setTimeout(r, 30)); expect(sent).toEqual([]);
    expect(a.make(wish('one'))).toBe(false); expect(s.asked).toEqual(['one']);
    s.end(); await until(() => sent.length === 3, 'sending'); expect(sent).toEqual(['Add a card', 'Add a.txt', 'Add b.txt']); await until(() => a.makings()[0].state === 'done'); a.draw(); expect(a.words()).toContain('It is on Hugging Face'); expect(localStorage.getItem(KEY)).toBeNull();
  });
  it('lets another one be sent to a repository that is there, without waiting for this one', async () => {
    listen(); const s = slow(), a = await open(); a.make(wish('two')); a.sendWaiting('model', 'tester/two', files('later.txt')); a.sendWaiting('model', 'tester/there', files('now.txt'));
    await until(() => sent.includes('Add now.txt')); expect(sent).toEqual(['Add now.txt']); s.end(); await until(() => sent.length === 3);
  });
  it('keeps what was put together when making it fails, and sends it after a good try', async () => {
    listen(); const s = slow(), a = await open(); a.make(wish('three')); a.sendWaiting('model', 'tester/three', files('kept.txt')); s.end({ ok: false, status: 500, error: 'Hugging Face has trouble.' });
    await until(() => a.makings()[0].state === 'failed'); a.draw(); expect(a.words()).toContain('is kept'); expect(a.words()).toContain('Add kept.txt'); expect(sent).toEqual([]);
    hub.call = async (op: string, v: any) => (op === 'repo.create' ? { ok: true, status: 200, data: {}, ms: 1 } : call(op, v)); press('Try again', host.querySelector('.h-making')!); await until(() => sent.length === 2); expect(sent).toEqual(['Add a card', 'Add kept.txt']);
  });
  it('brings everything back after the app was closed, and takes one that is there already as made', async () => {
    listen(); slow(); const a = await open(); a.make(wish('four')); a.sendWaiting('model', 'tester/four', files('safe.txt')); expect(localStorage.getItem(KEY)).toContain('safe.txt');
    const c = await open(); expect(c.makings().map((m) => [m.repo, m.state])).toEqual([['tester/four', 'failed']]); expect(c.words()).toContain('The app was closed before this was finished.'); expect(c.words()).toContain('Add safe.txt'); expect(sent).toEqual([]);
    hub.call = async (op: string, v: any) => (op === 'repo.create' ? { ok: false, status: 409, error: 'You already created this repository' } : call(op, v)); press('Try again', host.querySelector('.h-making')!); await until(() => sent.length === 2); expect(sent).toEqual(['Add a card', 'Add safe.txt']);
  });
  it('sends nothing after it was given up', async () => {
    listen(); const s = slow(), a = await open(); a.make(wish('five')); a.sendWaiting('model', 'tester/five', files('never.txt')); s.end({ ok: false, status: 409, error: 'taken' }); await until(() => a.makings()[0].state === 'failed'); a.draw();
    press('Give it up', host.querySelector('.h-making')!); await until(() => document.querySelector('md-dialog'), 'the question'); { const d = document.querySelector('md-dialog') as any; expect(d.textContent).toContain('An upload waits'); d.returnValue = 'ok'; d.dispatchEvent(new Event('closed')); } await until(() => !a.makings().length); await new Promise((r) => setTimeout(r, 30)); expect(sent).toEqual([]); expect(localStorage.getItem(KEY)).toBeNull();
  });
});
