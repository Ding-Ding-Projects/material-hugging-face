import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render, TemplateResult } from 'lit';
import { backend, until } from './hub-backend';
import { startState, state } from '../src/hub/state';
import { everyDay, groupsOf, limitsToSend, logLine, orgView, readNumbers, whoIs } from '../src/hub/org';
import { roundUp } from '../src/hub/lines';
import { setRerender } from '../src/load';

describe('an organization', () => {
  it('keeps the groups a person is in when the role changes', () => {
    const groups = [{ id: 'a', users: [{ user: 'ana', role: 'write' }, { user: 'bo', role: 'read' }] }, { _id: 'b', users: [{ user: { user: 'ana' }, role: 'admin' }] }, { id: 'c' }];
    expect(groupsOf(groups, 'ana')).toEqual([{ id: 'a', role: 'write' }, { id: 'b', role: 'admin' }]);
    expect(groupsOf(groups, 'zed')).toEqual([]);
    expect(whoIs({ username: 'x' })).toBe('x');
  });
  it('sends only the limits that changed, in cents', () => {
    expect(limitsToSend({ total: 50000, jobs: 10000 }, { total: '500', jobs: '', spaces: '12.34', endpoints: '' })).toEqual({ jobs: null, spaces: 1234 });
    expect(() => limitsToSend({}, { total: '-1' })).toThrow();
  });
  it('reads downloads by day and fills the days without any', () => {
    const n = readNumbers('repoType,repoName,total,timestamp,downloads\nmodel,a/b,9,2026-12-01T00:00:00.000Z,4\nmodel,a/b,9,2026-12-04T00:00:00.000Z,5\n');
    expect(n.list[0]).toMatchObject({ type: 'model', name: 'a/b', total: 9 });
    expect(everyDay(n.days, 0)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    expect(everyDay(n.days, 2)).toEqual(['2026-12-03', '2026-12-04']);
    expect(everyDay([], 30)).toEqual([]);
    expect([0, 7, 10, 101, 3240].map(roundUp)).toEqual([1, 10, 10, 200, 5000]);
  });
  it('shows a log line whatever its parts are called', () => { expect(logLine({ type: 'repo.create', actor: { name: 'ana' }, location: { country: 'CA' } })).toMatchObject({ who: 'ana', where: 'CA', text: '' }); });
});

describe('with an account', () => {
  let b: Awaited<ReturnType<typeof backend>>;
  const host = document.createElement('div');
  let where: string[] = [];
  const draw = () => render(orgView(where) as TemplateResult, host);
  const press = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLElement>('md-filled-button, md-text-button, md-filled-tonal-button, button')].find((x) => x.textContent!.trim().endsWith(label))!.click();
  beforeAll(async () => { document.body.append(host); b = await backend(); setRerender(draw); startState(); await until(() => state.ready && state.accounts.length, 'the account'); });
  afterAll(() => b.close());
  it('changes a role without losing the groups', async () => {
    where = ['tiny', 'people']; draw();
    await until(() => host.textContent!.includes('Ana'), 'the people');
    press(host.querySelector('[data-key="ana"]')!, 'Change role');
    const box = () => document.querySelector('.sheet.h-action')!;
    await until(() => box()?.textContent!.includes('In resource groups'), 'the groups');
    press(box(), 'Save');
    await until(() => b.fake.state.roles.length, 'the change');
    expect(b.fake.state.roles[0]).toEqual({ user: 'ana', role: 'read', resourceGroups: [{ id: 'g1', role: 'write' }] });
  });
  it('asks before it reads what is written down in the log', async () => {
    where = ['tiny', 'log']; draw();
    expect(b.fake.state.requests.some((r: any) => r.path.endsWith('/audit-log/export'))).toBe(false);
    press(host, 'Read the log');
    await until(() => host.textContent!.includes('Made bo a writer'), 'the log');
  });
  it('takes a thing out of its group with an empty place', async () => {
    await (globalThis as any).materialHuggingFace.hub.call('group.take', { item_type: 'models', item_id: 'tiny/chat-7b' });
    expect(b.fake.state.moves[0]).toEqual({ path: '/api/models/tiny/chat-7b/resource-group', resourceGroupId: null });
  });
  it('sends network rules as they are, and refuses a list', async () => {
    const call = (globalThis as any).materialHuggingFace.hub.call;
    expect((await call('org.network.set', { organization: 'tiny', settings: '{"restrictToIpRanges":true}' })).data.restrictToIpRanges).toBe(true);
    expect((await call('org.network.set', { organization: 'tiny', settings: '[1]' })).ok).toBe(false);
  });
});
