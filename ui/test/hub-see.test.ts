// Values that can be changed right where they are shown, against the stand-in Hub.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render, TemplateResult } from 'lit';
import { backend, until } from './hub-backend';
import { startState, state } from '../src/hub/state';
import { whoSees } from '../src/hub/see';
import { computeView } from '../src/hub/compute';
import { setRerender } from '../src/load';
import { settings } from '../src/settings';

const host = document.createElement('div');
const button = (root: ParentNode, words: RegExp) => [...root.querySelectorAll<HTMLElement>('md-filled-button, md-text-button, md-icon-button, button')].find((b) => words.test(`${b.textContent} ${b.getAttribute('aria-label') ?? ''}`))!;
const answer = async (words: RegExp) => { await until(() => document.querySelector('dialog') && button(document.querySelector('dialog')!, words), 'the question'); button(document.querySelector('dialog')!, words).click(); await until(() => !document.querySelector('dialog'), 'the end of the question'); };

describe('controls where a value is shown', () => {
  let b: Awaited<ReturnType<typeof backend>>;
  const sent = (method: string) => b.fake.state.requests.filter((r: any) => r.method === method);
  beforeAll(async () => { document.body.append(host); settings.set({ look: 'plain' }); b = await backend(); startState(); await until(() => state.ready && state.accounts.length, 'the account'); });
  afterAll(() => { settings.set({ look: 'modern' }); b.close(); });
  it('switches who sees a repository of yours, after asking, and only names it for others', async () => {
    const show = (repo: { id: string; private?: boolean }) => { render(whoSees('model', repo, () => {}), host); return host.querySelector('button'); };
    expect(show({ id: 'someone/x', private: false })).toBeNull(); expect(host.textContent!.trim()).toBe('');
    expect(show({ id: 'someone/x', private: true })).toBeNull(); expect(host.textContent).toContain('Private');
    const own = show({ id: 'tester/mine', private: true })!; expect([own.getAttribute('role'), own.getAttribute('aria-checked')]).toEqual(['switch', 'true']);
    own.click(); await answer(/cancel/i); expect(sent('PUT')).toEqual([]);
    own.click(); await answer(/continue/i); await until(() => sent('PUT').length, 'the change');
    expect(sent('PUT')[0].path).toBe('/api/models/tester/mine/settings');
  });
  it('counts the copies of an endpoint up and down inside what makes sense, and asks since they cost money', async () => {
    const draw = () => render(computeView(['endpoints', 'my-endpoint']) as TemplateResult, host); setRerender(draw); draw();
    await until(() => host.querySelector('output'), 'the endpoint');
    const fewer = button(host, /At least: one fewer/) as HTMLButtonElement & { disabled: boolean }; expect(fewer.disabled || fewer.hasAttribute('disabled') || fewer.getAttribute('aria-disabled') === 'true').toBe(true);
    const before = sent('PUT').length; button(host, /At most: one more/).click(); await answer(/cancel/i); expect(sent('PUT').length).toBe(before);
    button(host, /At most: one more/).click(); await answer(/start it/i); await until(() => sent('PUT').length > before, 'the change');
    expect(sent('PUT').at(-1).path).toMatch(/\/endpoint\/tester\/my-endpoint$/);
  });
});
