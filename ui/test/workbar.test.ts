import { describe, expect, it } from 'vitest';
import { render } from 'lit';
import { allWork, provide, statusLine, workBar } from '../src/workbar';
import { state } from '../src/hub/state';
import '../src/hub/arrivals';
import { fitOf } from '../src/hub/browse';
import { lastPercent } from '../src/hub/programs';
import { activityView } from '../src/views/activity';
import { railFor } from '../src/pages';

const show = (narrow = false) => { const el = document.createElement('div'); render(workBar(narrow), el); return el; };
describe('the bar of running work', () => {
  it('is not there when nothing runs', () => { state.downloads = []; expect(show().querySelector('.work')).toBeNull(); });
  it('names what runs with its progress and counts what waits', () => {
    const d = { type: 'model', revision: 'main', total: 100, speed: 5, added: 0, path: '', count: 1, finished: 0, now: [] };
    state.downloads = [{ ...d, id: '1', repo: 'a/b', state: 'running', done: 25 }, { ...d, id: '2', repo: 'c/d', state: 'waiting', done: 0 }, { ...d, id: '3', repo: 'e/f', state: 'done', done: 100 }] as never;
    let stopped = 0;
    provide('test', () => [{ id: 't', icon: 'terminal', title: 'A program', stop: () => { stopped++; } }]);
    const el = show();
    expect(allWork().length).toBe(3);
    expect(el.querySelector('.work-more')?.textContent).toContain('2 running, 1 waiting');
    const bars = [...el.querySelectorAll('[role=progressbar]')];
    expect(bars.map((b) => b.getAttribute('aria-valuenow'))).toEqual(['25', null]); // one without a known end says so
    el.querySelector<HTMLElement>('[aria-label="Stop: A program"], [label="Stop: A program"]')?.click();
    expect(stopped).toBe(1);
    provide('test', () => []); state.downloads = [];
  });
  it('keeps a download that was paused or failed, with the way to go on, also on a narrow screen', () => {
    const d = { type: 'model', revision: 'main', total: 100, speed: 0, added: 0, path: '', count: 1, finished: 0, now: [], done: 40 };
    state.downloads = [{ ...d, id: '1', repo: 'a/b', state: 'paused' }, { ...d, id: '2', repo: 'c/d', state: 'failed' }] as any;
    let gone: string[] = []; (globalThis as any).materialHuggingFace = { hub: { resumeDownload: async (id: string) => { gone.push(id); return { ok: true }; } } };
    for (const narrow of [false, true]) {
      const el = show(narrow); expect(el.querySelector('.work-more')?.textContent).toContain('2 paused'); expect(el.querySelector('.work-one')?.textContent).toContain('a/b');
      expect(el.querySelector('.work-one [role=progressbar]')?.getAttribute('aria-valuenow')).toBe('40');
      el.querySelector<HTMLElement>('[aria-label="Go on: a/b"], [label="Go on: a/b"]')!.click();
    }
    expect(gone).toEqual(['1', '1']);
    const line = document.createElement('div'); render(statusLine(), line); expect(line.textContent).toContain('2 downloads');
    state.downloads = []; delete (globalThis as any).materialHuggingFace;
  });
  it('says who is signed in', () => { const el = document.createElement('div'); state.accounts = []; render(statusLine(), el); expect(el.textContent).toContain('No account yet'); });
});
describe('small reckonings', () => {
  it('says whether a model fits this computer', () => {
    const m = (n: number, k = 'BF16') => ({ safetensors: { total: n, parameters: { [k]: n } } }), gb = 1e9;
    expect(fitOf(m(1.7e9), 16 * gb)?.tone).toBe('ok'); expect(fitOf(m(8e9), 16 * gb)?.tone).toBe('warn'); expect(fitOf(m(70e9), 16 * gb)?.tone).toBe('bad');
    expect(fitOf(m(8e9), undefined)).toBeUndefined(); expect(fitOf({}, 16 * gb)).toBeUndefined();
  });
  it('reads how far a program is from its own progress line', () => { expect(lastPercent('Loading\n 41%|████      | 410/1000')).toBe(0.41); expect(lastPercent('100% sure')).toBeUndefined(); expect(lastPercent('')).toBeUndefined(); });
  it('shows as many places in the rail as fit', () => { expect(railFor(1000)).toHaveLength(11); const low = railFor(620); expect(low.length).toBeLessThan(8); expect(low.slice(0, 3)).toEqual(['home', 'chat', 'code']); });
});
describe('the page of what goes on now', () => {
  it('reads this computer once every two seconds however often the page is drawn', async () => {
    let asked = 0;
    (globalThis as any).materialHuggingFace = { hub: { computer: async () => { asked++; return { busy: asked, all: asked * 2, memory: 8e9, free: 2e9 }; } } };
    location.hash = '#/activity';
    const el = document.createElement('div');
    for (let i = 0; i < 20; i++) { render(activityView(), el); await new Promise((r) => setTimeout(r, 5)); }
    expect(asked).toBe(1);
    expect(el.textContent).toContain('6.0 GB');
    location.hash = '#/home'; delete (globalThis as any).materialHuggingFace;
  });
});
