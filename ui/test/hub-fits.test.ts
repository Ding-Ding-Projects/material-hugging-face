import { afterAll, beforeAll, expect, it } from 'vitest';
import { render } from 'lit';
import { backend, until } from './hub-backend';
import { fitsView } from '../src/hub/fits';
import { setRerender } from '../src/load';
import { startState, state } from '../src/hub/state';

let b: Awaited<ReturnType<typeof backend>>; const box = document.createElement('div');
beforeAll(async () => { b = await backend(false); (globalThis as any).materialHuggingFace.bridge = { run: async (o: any) => (o.op === 'here-computer' ? { ok: true, output: JSON.stringify({ memory: 17e9, free: 9e9, threads: 8, disk: 4e11, slow: true, room: 6.4e9, cards: [] }) } : { ok: true, output: '[]' }) }; setRerender(() => render(fitsView(), box)); startState(); render(fitsView(), box); });
afterAll(() => b.close());
it('puts what this computer can run in two groups, says why, and fetches with one press', async () => {
  await until(() => box.querySelectorAll('.h-fit .h-repo').length === 2 && !box.querySelector('[role=status] md-linear-progress'), 'the groups');
  const group = (g: string) => [...box.querySelectorAll(`[data-group=${g}] .h-repo`)].map((x) => x.getAttribute('data-key'));
  expect(group('well')).toEqual(['tiny/chat-1b-GGUF']); expect(group('push')).toEqual(['tiny/chat-7b-GGUF']); expect(box.textContent).toContain('1 more that people use are too large');
  expect(box.querySelector('#fits-slow')!.textContent).toContain('hard disk'); expect(box.querySelector('#fits-pc')!.textContent).toContain('17 GB of memory'); expect(box.querySelector('[data-group=push] .h-why')!.textContent).toMatch(/processor answers slowly/);
  box.querySelector<HTMLElement>('[data-group=push] [aria-label^="Quick download"], [data-group=push] [label^="Quick download"]')!.click(); await until(() => state.downloads.length === 1, 'the download');
});
