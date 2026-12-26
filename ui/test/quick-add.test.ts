import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from 'lit';
import { ApiError } from '../src/api';
import { errorView } from '../src/load';
import { mender } from '../src/mend';
import { backend, until } from './hub-backend';
import { readConfig, startState, state } from '../src/hub/state';
import '../src/hub/config';
import '../src/hub/account';
import '../src/editor';

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? (n === 'vendor' ? [] : files(p)) : /\.(ts|mjs)$/.test(n) ? [p] : []; });
const root = join(__dirname, '../..');

describe('whatever says a setting is missing lets you set it there', () => {
  it('has a way to mend each kind of need', () => { for (const n of ['token', 'offline', 'editor']) expect(mender(n)?.label()).toBeTruthy(); });
  it('names the need wherever a message sends people to Settings or Configuration', () => {
    const lines = [...files(join(root, 'desktop/src')), ...files(join(root, 'ui/src'))].flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => [`${f.slice(root.length)}:${i + 1}`, l] as const))
      .filter(([, l]) => /['`][^'`]*(?:(?:in|to|open) (?:your )?(?:Settings|Configuration)\b)[^'`]*['`]/i.test(l) && !/^\s*(\/\/|\*)/.test(l));
    const without = lines.filter(([at, l]) => !/needs: '|, 'offline'\)/.test(l) && !/i18n/.test(at) && !/on the website/.test(l));
    expect(without.map(([at]) => at)).toEqual([]);
    expect(lines.length).toBeGreaterThan(2);
  });
  it('has no button that only leads to the account page to add one', () => { expect([...files(join(root, 'ui/src'))].filter((f) => /location\.hash = '#\/account'/.test(readFileSync(f, 'utf8')))).toEqual([]); });
});

describe('offline mode', () => {
  let b: Awaited<ReturnType<typeof backend>>;
  beforeAll(async () => { b = await backend(); startState(); await until(() => state.config, 'the settings'); });
  afterAll(() => b.close());
  it('is switched off from the error itself, in the same stored value', async () => {
    await b.hub.config.set('HF_HUB_OFFLINE', '1'); await readConfig();
    const r = await b.hub.call('models.list', {}); expect(r).toMatchObject({ ok: false, needs: 'offline' });
    const again = vi.fn(), host = document.createElement('div'); render(errorView(new ApiError(r.error, 0, { needs: r.needs }), again), host);
    [...host.querySelectorAll<HTMLElement>('md-filled-tonal-button')].find((x) => /offline mode off/.test(x.textContent!))!.click();
    await until(() => again.mock.calls.length, 'the second try'); expect(b.hub.config.offline()).toBe(false); expect((await b.hub.call('models.list', {})).ok).toBe(true);
  });
});
