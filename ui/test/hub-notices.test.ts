import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listed, quiet, readRules, setRules, tellOutside } from '../src/notice-rules';
import { notifications } from '../src/notifications';
import { spending } from '../src/hub/org';
import { createLine, firstCard } from '../src/hub/publish';
beforeEach(() => { localStorage.clear(); delete (globalThis as any).materialHuggingFace?.notice; });
const at = (h: number, m = 0) => new Date(2026, 11, 26, h, m);
describe('what reaches the person', () => {
  it('knows quiet hours over midnight', () => {
    const r = { ...readRules(), quiet: true };
    expect([21, 22, 3, 7, 8, 12].map((h) => quiet(r, at(h)))).toEqual([false, true, true, true, false, false]);
    expect(quiet({ ...r, from: '12:00', to: '13:30' }, at(13, 29))).toBe(true); expect(quiet({ ...r, quiet: false }, at(23))).toBe(false);
  });
  it('keeps unwanted kinds out of the list, but never failed work', () => {
    setRules({ here: { ...readRules().here, action: false, fetch: false } });
    notifications.add({ source: 'action', tone: 'info', title: 'Sent', href: '#/home' }); notifications.add({ source: 'fetch', tone: 'error', title: 'No page', href: '#/home' }); notifications.add({ source: 'action', tone: 'error', title: 'Not sent', href: '#/home' });
    expect(notifications.all().map((n) => n.title)).toEqual(['Not sent']); expect(listed({ source: 'watch', tone: 'info' })).toBe(true);
  });
  it('shows a message of the computer only while the app is not in front', () => {
    const show = vi.fn(); (globalThis as any).materialHuggingFace = { ...(globalThis as any).materialHuggingFace, notice: { show } };
    const front = vi.spyOn(document, 'hasFocus').mockReturnValue(true), n = { source: 'action' as const, title: 'Done', href: '#/home' };
    expect(tellOutside(n)).toBe(false); front.mockReturnValue(false); expect(tellOutside(n)).toBe(true); expect(tellOutside({ ...n, source: 'fetch' })).toBe(false);
    expect(show).toHaveBeenCalledOnce(); front.mockRestore();
  });
  it('survives a damaged choice', () => { localStorage.setItem('material-hugging-face.notice-rules.v1', '{"here":5,"from":"99"}'); expect(readRules().from).toBe('22:00'); expect(readRules().here.watch).toBe(true); });
});
it('adds up spending in the shapes Hugging Face may give', () => {
  const x = spending({ usage: [{ date: '2026-12-01T00:00:00Z', model: 'a/b', costUsd: 1 }, { date: '2026-12-01', provider: 'p', costNanoUsd: 5e8 }, { date: 'x' }] });
  expect(x.total).toBe(1.5); expect([...x.days]).toEqual([['2026-12-01', 1.5]]); expect(x.models.get('p')).toBe(0.5); expect(spending(null).total).toBe(0);
});
it('writes a first card and the same as a command', () => {
  expect(firstCard('model', 'x', 'About', 'mit')).toMatch(/^---\nlicense: mit\n---\n\n# x\n\nAbout\n\n## What it does/); expect(firstCard('dataset', 'x', '', '')).toMatch(/^# x\n\n## What is in it/);
  expect(createLine('o/x', { type: 'space', visibility: 'private', sdk: 'docker' } as any)).toBe('hf repos create o/x --type space --private --sdk docker');
});
