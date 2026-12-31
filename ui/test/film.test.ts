// The film of a coding session: every scene from a real step, live close to now, and played again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cut, isPath, lasts, type MItem, type MSession, playFor, rowsOf, sumOf, testsOf, TOO_FAR } from '../src/coding/movie/scenes';
import { Reel, type Source, type Told } from '../src/coding/movie/reel';
import { bounds, build, spotsOf } from '../src/coding/movie/world';
import { type Movie, openMovie, PACE, paceOf } from '../src/coding/movie/view';
import { caption, waiting } from '../src/coding/movie/words';
import { html } from '../src/words';
import { settings } from '../src/settings';

const S = (o: Partial<MSession> = {}): MSession => ({ id: 's-1', tool: 'codex', title: 'Tea menu', folder: 'C:\\Work\\tea', state: 'idle', ...o });
const I = (o: Partial<MItem>[]): MItem[] => o.map((x, n) => ({ id: `i${n}`, at: 1000 + n * 5000, state: 'done', ...x }) as MItem);
const day = () => I([{ kind: 'you', text: 'Fix the date' }, { kind: 'use', name: 'read', about: 'src/menu.js' }, { kind: 'run', line: 'cat a', looks: ['C:\\Work\\tea\\src\\day.js'] }, { kind: 'change', files: [{ path: 'src/menu.js', how: 'edit', add: 1, del: 1, diff: '@@ -3,2 +3,2 @@\n a\n-b\n+c\n' }, { path: 'made.txt', how: 'add', add: 1, text: 'x\n' }] }, { kind: 'run', line: 'npm test', state: 'failed', code: 1, took: 900, output: '# pass 2\n# fail 1\n' }, { kind: 'ask', open: false, what: 'run' }, { kind: 'text', text: 'Done.' }]);
function fake(s: MSession, items: MItem[]) { let say: (e: Told) => void = () => {}; const source: Source = { read: async () => ({ ok: true, session: s, seq: 9, items }), on: (f) => { say = f; return () => { say = () => {}; }; } }; return { source, tell: (e: Omit<Told, 'id'>) => say({ id: s.id, ...e }) }; }
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('the scenes', () => {
  it('stand for real steps, in their order, and reading is one walk', () => {
    const l = cut(day(), S()); expect(l.map((s) => s.kind)).toEqual(['task', 'look', 'write', 'write', 'run', 'say']); expect(l[1].places).toEqual(['src/menu.js', 'src/day.js']); expect(l[1].ids).toEqual(['i1', 'i2']);
    expect(l[2].places).toEqual(['src/menu.js']); expect(l[2].rows!.map((r) => r.kind)).toEqual([' ', '-', '+']); expect(l[4].tests).toEqual({ pass: 2, fail: 1 }); expect(l[4].bad).toBe(true); expect(new Set(l.map((s) => s.key)).size).toBe(l.length);
  });
  it('shows an unknown kind of step and never throws one away in silence', () => { expect(cut(I([{ kind: 'jump', text: 'over the tea' }]), S())[0]).toMatchObject({ kind: 'note', text: 'over the tea' }); expect(cut(I([{ kind: 'use', name: 'teapot: pour', about: '{}' }]), S())[0]).toMatchObject({ kind: 'tool', name: 'teapot: pour' }); });
  it('says no number of tests that the program did not say itself', () => {
    expect(testsOf('all good')).toBeUndefined(); expect(testsOf('3 tests ran')).toBeUndefined(); expect(testsOf('ℹ pass 12\nℹ fail 0')).toEqual({ pass: 12, fail: 0 }); expect(testsOf(' Tests  2 failed | 804 passed (806)')).toEqual({ pass: 804, fail: 2 }); expect(testsOf('Tests:       1 failed, 23 passed, 24 total')).toEqual({ pass: 23, fail: 1 });
    expect(testsOf('===== 1 failed, 5 passed in 0.12s =====')).toEqual({ pass: 5, fail: 1 }); expect(testsOf('7 passed in 1.02s')).toEqual({ pass: 7, fail: 0 }); expect(testsOf('test result: ok. 3 passed; 0 failed; 0 ignored\ntest result: FAILED. 1 passed; 2 failed;')).toEqual({ pass: 4, fail: 2 }); expect(testsOf('  9 passing (20ms)\n  1 failing')).toEqual({ pass: 9, fail: 1 }); expect(testsOf('Failed!  - Failed:     1, Passed:     8, Skipped: 0')).toEqual({ pass: 8, fail: 1 });
  });
  it('knows a place from a search', () => { for (const p of ['src/a.ts', 'README.md', '.env', 'Dockerfile', 'a\\b']) expect(isPath(p), p).toBe(true); for (const p of ['date|time', 'https://tea.example/a', 'where is the date', 'foo*', '']) expect(isPath(p), p).toBe(false); expect(cut(I([{ kind: 'use', name: 'find', about: 'date.slice' }]), S())[0]).toMatchObject({ places: [], text: 'date.slice' }); });
  it('counts what stands at the end', () => { expect(sumOf(day())).toEqual({ files: 2, commands: 2, failed: 1, tests: { pass: 2, fail: 1 }, work: 30_000 }); expect(rowsOf({ path: 'a', how: 'delete', text: 'x\ny\n' }).map((r) => r.kind)).toEqual(['-', '-']); });
  it('does not tell the end of a command before it is seen', () => { const run = cut(day(), S())[4], safe = (_k: string, t = '') => t; expect(caption(run, 'Codex', safe, true)).toBe('Codex runs a command'); expect(caption(run, 'Codex', safe)).toBe('1 of 3 tests did not pass'); });
});

describe('the world', () => {
  it('gives a place its spot for good', () => {
    const items = day(), all = build(cut(items, S())), some = build(cut(items.slice(0, 3), S())); for (const p of ['src/menu.js', 'src/day.js']) expect(all.tiles.get(p)!.island).toBe(some.tiles.get(p)!.island); expect(all.islands.map((i) => i.kind)).toEqual(['folder', 'folder', 'commands']);
    for (const a of all.islands) for (const b of all.islands) if (a !== b) expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2).toBe(true); expect(bounds(all, 1).w).toBeLessThan(bounds(all, 5).w); expect(spotsOf(all, cut(items, S())[1])).toHaveLength(2);
  });
  it('keeps islands apart, and names what no longer fits', () => { const w = build(cut(I([...Array(20)].map((_, n) => ({ kind: 'use', name: 'read', about: `src/f${n}.ts` }))), S())); expect(w.islands).toHaveLength(1); expect(w.islands[0].tiles.length + w.islands[0].more).toBe(20); expect(w.islands[0].w).toBeLessThan(880); expect(w.islands[0].h).toBeLessThan(540); });
});

describe('the reel', () => {
  it('plays a session that is over from its start to its end, and stops there', async () => {
    const f = fake(S(), day()), r = new Reel(f.source, 's-1'); await r.open(); expect(r.live).toBe(false); expect(r.at).toBe(0); let n = 0; while (r.playing && n++ < 5000) r.tick(33); expect(r.now()!.kind).toBe('end'); expect(r.at).toBe(6);
    r.speed = 16; r.go(0); let quick = 0; while (r.playing && quick++ < 5000) r.tick(33); expect(quick).toBeLessThan(n / 8); r.seek(0.5); expect(r.at).toBeGreaterThan(0); expect(r.strip().at).toBeCloseTo(0.5, 1); r.close();
  });
  it('keeps the real waits when that is wanted', async () => { const s = cut(day(), S())[0]; expect(lasts(s, true)).toBe(5000); expect(lasts(s, false)).toBe(playFor(s)); });
  it('starts live at the newest step, waits there, and goes on with the next one', async () => {
    const f = fake(S({ state: 'working' }), day().slice(0, 3)), r = new Reel(f.source, 's-1'); await r.open(); expect(r.live).toBe(true); expect(r.now()!.kind).toBe('look'); for (let i = 0; i < 300; i++) r.tick(33); expect(r.now()!.kind).toBe('look'); expect(r.waiting()).toBe(true);
    f.tell({ seq: 10, item: { ...day()[4], state: 'running', output: '' } }); expect(r.waiting()).toBe(false); r.tick(33); expect(r.now()!.kind).toBe('run'); for (let i = 0; i < 400; i++) r.tick(33); expect(r.now()!.running).toBe(true); f.tell({ seq: 11, more: { item: 'i4', field: 'output', text: 'tea' } }); expect(r.now()!.output).toBe('tea');
  });
  it('catches up when much came at once, and says how much it left out', async () => {
    const f = fake(S({ state: 'working' }), day().slice(0, 1)), r = new Reel(f.source, 's-1'); await r.open(); for (let n = 0; n < 30; n++) f.tell({ item: { id: `b${n}`, at: 90_000 + n, kind: 'run', line: 'x', state: 'done', output: 'a\nb' } }); expect(r.pace()).toBe(1); r.cut(); expect(r.behind()).toBeGreaterThan(TOO_FAR); r.tick(33); expect(r.skipped).toBeGreaterThan(20); expect(r.behind()).toBeLessThan(7000);
  });
  it('says when the session is gone or cannot be read', async () => { const f = fake(S(), []), r = new Reel(f.source, 's-1'); await r.open(); f.tell({ gone: true }); expect(r.gone).toBe(true); const bad = new Reel({ read: async () => ({ ok: false, error: 'No tea.' }), on: () => () => {} }, 's-1'); await bad.open(); expect(bad.error).toBe('No tea.'); });
});

describe('the film on screen', () => {
  let film: Movie | undefined; beforeEach(() => settings.set({ look: 'modern', language: 'en' })); afterEach(() => { film?.close(); film = undefined; settings.set({ look: 'modern' }); });
  const open = async (s: MSession, items: MItem[], o: object = {}) => { const f = fake(s, items), back = vi.fn(); film = openMovie({ source: f.source, id: 's-1', name: () => 'Codex', safe: (_k, t = '') => t.replaceAll('hf_tea', '[secret]'), back, ...o }); await tick(); await tick(); film.redraw(); return { ...f, back, el: document.querySelector<HTMLElement>('.film')! }; };
  const key = (el: HTMLElement, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  it('has a caption, a strip of scenes and a way back, and leaves nothing behind', async () => {
    const { el, back } = await open(S(), day()); expect(el.getAttribute('role')).toBe('dialog'); expect(el.querySelectorAll('.film-line i')).toHaveLength(7); expect(el.querySelector('.film-cap')!.textContent).toContain('You ask Codex'); key(el, 'ArrowRight'); film!.redraw(); expect(el.querySelector('.film-cap')!.textContent).toContain('looks at menu.js and day.js');
    for (let i = 0; i < 9; i++) key(el, 'ArrowRight'); film!.redraw(); expect(el.querySelector('.film-end')!.textContent).toContain('2 of 3'); key(el, 'Escape'); expect(back).toHaveBeenCalled(); film!.close(); expect(document.querySelector('.film')).toBeNull();
  });
  it('stops at a question and shows it', async () => { const ask = vi.fn((i: MItem) => html`<b class="q">${i.line}</b>`), { el } = await open(S({ state: 'asking' }), [...day(), { id: 'q', kind: 'ask', open: true, what: 'run', line: 'npm publish' }], { ask, stop: vi.fn() }); expect(el.querySelector('.film-ask .q')!.textContent).toBe('npm publish'); expect(el.querySelector('.film-cap')!.textContent).toContain('waits for your answer'); expect(el.textContent).toContain('Live'); });
  it('keeps the sign of full yolo and its stop in sight', async () => { const stop = vi.fn(), { el } = await open(S({ state: 'working', yolo: true }), day(), { stop, sign: () => html`<i class="sign"></i>` }); expect(el.querySelector('.film-sign .sign')).toBeTruthy(); expect(el.textContent).toContain('Full yolo'); ([...el.querySelectorAll<HTMLElement>('.film-do > *')].find((b) => /Stop everything/.test(b.textContent!))!).click(); expect(stop).toHaveBeenCalled(); });
  it('is still pictures with words in plain mode, with keys hidden', async () => { settings.set({ look: 'plain' }); const { el } = await open(S(), I([{ kind: 'run', line: 'echo hf_tea', output: 'hf_tea' }])); expect(el.querySelector('canvas')).toBeNull(); expect(el.querySelector('.film-words pre')!.textContent).toBe('> echo [secret]\n[secret]'); });
  it('draws fewer pictures where drawing is slow', () => { expect(paceOf(true, 0.5)).toBe(PACE.moving); expect(paceOf(false, 0.5)).toBe(PACE.calm); expect(paceOf(true, 12)).toBe(120); expect(paceOf(true, 90)).toBe(250); });
});

it('does not say that the agent thinks when that is not known, as for a session of your own terminal', () => {
  expect(waiting(S({ state: 'working' }), 'Codex', 5)).toBe('Codex thinks, 5 s'); expect(waiting(S({ state: 'working', outside: true }), 'Codex', 5)).toBe('Codex is at work, 5 s. A step shows once it is over');
});
