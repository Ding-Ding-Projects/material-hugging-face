// The pages beside the coding sessions: each setting gets a control, risky ones ask, and saving sends only what changed.
import { render } from 'lit';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { field, nice, type Node, says } from '../src/coding/fields';
import { join as joinNote, parts } from '../src/coding/tools';
import { risk } from '../src/coding/settings';
import { flat } from '../src/coding/commands';
import { codingView } from '../src/coding/view';

const known = (id: string) => JSON.parse(readFileSync(join(__dirname, '..', '..', 'desktop', 'src', 'coding', 'known', `${id}.json`), 'utf8'));
const asked: any[] = [], tick = () => new Promise((r) => setTimeout(r, 20));
const answers: Record<string, (o: any) => any> = {
  'code-list': () => ({ list: [], prefs: { yolo: { always: false, folders: [] }, leave: [], outside: { yolo: false }, last: {} }, folders: ['/work/menu'] }),
  'code-agents': () => [{ id: 'codex', name: 'Codex', maker: 'OpenAI', licence: 'Apache-2.0', can: true, versions: ['0.180.0'], version: '0.180.0', use: 'app', program: '/p', running: '0.180.0', newest: '0.181.0' }, { id: 'opencode', name: 'OpenCode', maker: 'Anomaly', licence: 'MIT', can: true, versions: [] }],
  'code-conf': (o) => ({ path: '/home/me/.codex/config.toml', there: true, values: { model: 'tea', tea_mode: 'jasmine', mcp_servers: { docs: { url: 'https://d.test' } } }, version: '0.180.0', ...known(o.id).settings }),
  'code-conf-set': (o) => ({ ...answers['code-conf']({ id: o.id }), values: { model: 'other' } }),
  'code-notes': () => ({ kinds: { helper: [], skill: [{ name: 'tea', path: '/s/tea/SKILL.md', text: '---\nname: tea\ndescription: Pours\n---\nHot.', more: 2 }], command: [], rules: [{ name: 'AGENTS.md', path: '/a', text: 'Be brief.' }] }, new: { helper: '/h', skill: '/s', command: '/c', rules: '/a' } }),
  'code-servers': () => ({ list: [{ name: 'docs', state: 'sign-in' }] }), 'code-plugins': () => ({ markets: [], errors: [] }), 'code-hooks': () => ({ list: [] }), 'code-cmd-runs': () => ({ list: [] }),
  'code-cmds': (o) => { const k = known(o.id); return { version: k.version, commands: k.commands, slash: k.slash }; }, 'code-account': (o) => (o.id === 'codex' ? { account: null, needed: true } : { connected: [], providers: [{ id: 'x', name: 'Tea AI', models: 3, from: 'custom', ways: [{ type: 'oauth', label: 'Browser' }] }] }),
};
const show = async (page: string) => { const host = document.createElement('div'); document.body.append(host); for (let i = 0; i < 4; i++) { render(codingView([page]), host); await tick(); } render(codingView([page]), host); return host; };
beforeEach(() => { document.body.innerHTML = ''; asked.length = 0; (window as any).materialHuggingFace = { ...(window as any).materialHuggingFace, bridge: { run: async (o: any) => { asked.push(o); const f = answers[o.op]; return f ? { ok: true, output: JSON.stringify(f(o)) } : { ok: false, output: '', error: `no ${o.op}` }; } } }; });

describe('coding pages', () => {
  it('draws a control for every setting of both agents', () => {
    for (const id of ['codex', 'opencode']) { const { root, defs } = known(id).settings; for (const [k, n] of Object.entries(root.f) as [string, Node][]) { const host = document.createElement('div'); render(field(n, undefined, () => {}, { defs, label: k, key: k }), host); expect(host.querySelector('mr-select, md-switch, md-outlined-text-field, md-text-button, md-filled-button, button, input, details'), k).toBeTruthy(); } }
  });
  it('turns keys into words and leaves out what is only for those who build it', () => { expect(nice('max_width')).toBe('Max width'); expect(nice('logLevel')).toBe('Log level'); expect(says({ t: 's', d: 'A path that is guaranteed to be absolute and more.\nIMPORTANT: x' })).toBe('A full path.'); });
  it('says what a risky setting opens up, and nothing for the others', () => { expect(risk(['sandbox_mode'], 'danger-full-access')).toBeTruthy(); expect(risk(['approval_policy'], 'never')).toBeTruthy(); expect(risk(['share'], 'auto')).toBeTruthy(); expect(risk(['permission'], { bash: { '*': 'allow' } })).toBeTruthy(); expect(risk(['sandbox_mode'], 'read-only')).toBeUndefined(); expect(risk(['permission'], 'ask')).toBeUndefined(); });
  it('changes the settings of a note and keeps the rest of it', () => { const t = '---\n# mine\nname: tea # kept\nold: 1\n---\nHot.\n'; expect(parts(t)).toEqual({ front: { name: 'tea', old: 1 }, body: 'Hot.\n' }); expect(joinNote(t, { name: 'tea', description: 'Pours' }, 'Cold.\n')).toBe('---\n# mine\nname: tea # kept\ndescription: Pours\n---\nCold.\n'); expect(joinNote('Only words', {}, 'Only words')).toBe('Only words'); });
  it('shows what stands in the file but is not known, and saves only what was changed', async () => {
    const h = await show('settings'); expect(h.textContent).toContain('Models and answers'); const box = h.querySelector<HTMLInputElement>('md-outlined-text-field[aria-label="Model"]')!; expect(box).toBeTruthy(); box.value = 'other'; box.dispatchEvent(new Event('input')); await tick(); render(codingView(['settings']), h); expect(h.querySelector('.cd-save')!.textContent).toContain('1 change is not saved');
    [...h.querySelectorAll<HTMLElement>('.cd-sets nav a')].at(-1)!.click(); render(codingView(['settings']), h); expect(h.querySelector('.cd-main')!.textContent).toContain('tea_mode');
    ([...h.querySelectorAll<HTMLElement>('.cd-save > *')].at(-1)!).click(); await tick(); expect(asked.filter((o) => o.op === 'code-conf-set')).toEqual([expect.objectContaining({ id: 'codex', edits: [{ key: ['model'], value: 'other' }] })]); await tick(); render(codingView(['settings']), h); expect(h.querySelector('.cd-save')).toBeNull();
  });
  it('shows tool servers, skills and standing words, with a press to sign in where one is wanted', async () => { const h = await show('tools'); for (const t of ['docs', 'wants a sign-in', 'Sign in', 'tea', 'Pours', 'Standing words', 'Hooks']) expect(h.textContent).toContain(t); });
  it('has a form for each command, and a place here for those that need a terminal', async () => { const all = flat(known('codex').commands); expect(all.length).toBeGreaterThan(50); const h = await show('commands'); expect(h.querySelectorAll('.cd-sets nav li').length).toBe(all.length + known('codex').slash.length); expect(h.textContent).toContain('codex doctor'); [...h.querySelectorAll<HTMLElement>('.cd-sets nav a')].find((a) => a.querySelector('code')!.textContent === 'login')!.click(); render(codingView(['commands']), h); expect(h.textContent).toContain('Sign in under Accounts'); });
  it('shows accounts and versions, and never asks for a password in the page', async () => { const h = await show('accounts'); for (const t of ['ChatGPT plan', 'Tea AI', '0.181.0 is out', 'not fetched yet']) expect(h.textContent).toContain(t); expect(h.querySelector('input[type=password], [type=password]')).toBeNull(); });
});
