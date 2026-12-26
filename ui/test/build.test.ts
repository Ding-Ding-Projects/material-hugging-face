import { expect, it, vi } from 'vitest';
import { render } from 'lit';
import { buildLine, readBuild } from '../src/build';

const facts = { version: '0.1.9', commit: 'a'.repeat(40), changed: '2026-12-26T04:05:06+00:00', name: { en: 'Classic Har Gow', zh: '蝦餃', photo: 'https://github.com/Ding-Ding-Projects/dim-sum-photos/releases/download/catalog-v1/x.png' } };
it('reads only facts that are right', () => {
  expect(readBuild(facts)).toEqual(facts);
  expect(readBuild({ ...facts, changed: 'soon', name: { ...facts.name, photo: 'javascript:1' } })).toEqual({ version: '0.1.9', commit: facts.commit, changed: undefined, name: undefined });
  expect(readBuild('<html>')).toBeNull();
});
it('says that it does not know, then shows the version, the time with seconds and its zone, and the dish', async () => {
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => facts }));
  const box = document.createElement('div'), draw = () => { render(buildLine(), box); return box.textContent!.replace(/\s+/g, ' ').trim(); };
  expect(draw()).toBe('Which build this is, is not known.');
  await new Promise((r) => setTimeout(r, 10));
  expect(draw()).toMatch(/^Version 0\.1\.9 updated 2026-12-2\d \d\d:\d\d:06 \S+ Classic Har Gow · 蝦餃$/);
  vi.unstubAllGlobals();
});
