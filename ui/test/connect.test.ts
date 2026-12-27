// @vitest-environment jsdom
// The page that connects Claude and Codex: choosing models, the one press, its steps, and undoing.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'lit';

const settle = () => new Promise((r) => setTimeout(r, 30));
const app = (o: object = {}) => ({ id: 'claude', name: 'Claude', maker: 'Anthropic', page: 'https://claude.com/download', terms: 'https://www.anthropic.com/legal/consumer-terms', here: false, open: false, can: true, seen: { count: 0 }, ...o });
let asked: any[], apps: any[], body: HTMLElement, view: typeof import('../src/views/tools/connect').view;

beforeEach(async () => {
  localStorage.clear(); document.body.innerHTML = '<div id="app"></div>'; location.hash = '#/tools/connect'; asked = []; vi.resetModules();
  apps = [app(), app({ id: 'codex', name: 'Codex', maker: 'OpenAI', here: true, version: '26.1' })];
  localStorage.setItem('material-hugging-face.connect.v1', JSON.stringify({ claude: { picks: [{ source: 'ollama', model: 'qwen3:8b' }], from: 'here' } }));
  (globalThis as any).materialHuggingFace = { bridge: { run: async (o: any) => { asked.push(o); const ok = (v: unknown) => ({ ok: true, output: JSON.stringify(v) }); if (o.op === 'link-state') return ok({ trouble: '', address: '', account: false, apps }); if (o.op === 'link-look') return ok([{ path: '/a/settings.json' }]); if (o.op === 'ollama-status') return ok({ models: [{ name: 'here:1', size: 5e9 }] }); if (o.op === 'ollama-library') return ok({ list: [{ name: 'coder', sizes: ['7b'], can: ['tools'], about: '' }, { name: 'plain', sizes: ['1b'], can: [], about: '' }] }); return ok({ changed: [] }); } } };
  ({ view } = await import('../src/views/tools/connect')); const load = await import('../src/load');
  body = document.getElementById('app')!; const draw = () => render(view(), body); load.setRerender(draw); draw(); await settle();
});
const button = (words: string, n = 0) => [...body.querySelectorAll<HTMLElement>('button, md-filled-button, md-filled-tonal-button, md-text-button')].filter((b) => b.textContent!.trim().includes(words))[n];

describe('connecting another app', () => {
  it('offers models that can use tools, here and to download', () => {
    const s = body.querySelector('#connect-claude') as any, l = s.options.map((o: any) => o.label);
    expect(l).toEqual(['Choose one', 'here:1', 'coder:7b']);
    s.value = s.options[1].value; Object.defineProperty(s, 'value', { value: s.options[1].value }); s.dispatchEvent(new Event('change'));
    expect(JSON.parse(localStorage.getItem('material-hugging-face.connect.v1')!).claude.picks.map((p: any) => p.model)).toEqual(['qwen3:8b', 'here:1']);
  });
  it('says what will change before the one press does it', async () => {
    button('Run and connect').click(); await settle();
    const dialog = document.querySelector('md-dialog, dialog, [role="alertdialog"], [role="dialog"]')!; expect(dialog.textContent).toContain('/a/settings.json'); expect(dialog.textContent).toContain('Anthropic'); expect(dialog.textContent).not.toContain('credits');
    (dialog as any).returnValue = 'ok'; dialog.dispatchEvent(new Event('closed')); await settle();
    expect(asked.find((o) => o.op === 'link-go')).toMatchObject({ app: 'claude', models: [{ source: 'ollama', model: 'qwen3:8b' }], context: 65536 });
  });
  it('shows the steps, the reason of a stop, and what is connected', async () => {
    apps[0] = app({ job: { state: 'failed', error: 'qwen3:8b cannot use tools, and a coding app needs that to read and change files. Choose another model.', at: 1, said: '', steps: [{ id: 'app', state: 'done', detail: '', done: 0, total: 0 }, { id: 'model', state: 'failed', detail: '', done: 0, total: 0 }, { id: 'answer', state: 'waiting', detail: '', done: 0, total: 0 }] } });
    apps[1] = app({ id: 'codex', name: 'Codex', here: true, connected: { at: 1, models: [{ source: 'hub', model: 'a/b' }] }, seen: { count: 3, last: Date.now() } });
    await new Promise((r) => setTimeout(r, 5200));
    expect(body.querySelector('ol')!.textContent).toMatch(/Get the app[\s\S]*Done[\s\S]*Download the model[\s\S]*Failed/); expect(body.querySelector('[role="alert"]')!.textContent).toContain('cannot use tools');
    expect(body.textContent).toContain('It asked 3 times'); button('Disconnect').click(); await settle(); expect(asked.some((o) => o.op === 'link-undo' && o.app === 'codex')).toBe(true);
  }, 10_000);
});
