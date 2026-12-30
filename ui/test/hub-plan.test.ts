import { afterAll, beforeAll, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { render } from 'lit';
// @ts-expect-error the desktop side is plain JavaScript
import { createPlan } from '../../desktop/src/local/plan.mjs';
import { backend, until } from './hub-backend';
import { aiPlanView, money, planLine } from '../src/hub/ai-plan';
import { aiPlan, lasting, leaveLine, planDo, waitForPlan, waitsForPlan } from '../src/hub/plan-state';
import { startState } from '../src/hub/state';
import { setRerender } from '../src/load';
import { chats, newChat, thread } from '../src/hub/chat/store';
import { isLive, send } from '../src/hub/chat/engine';
import { chatView } from '../src/hub/chat/view';
import { allWork } from '../src/workbar';
import { settings } from '../src/settings';

// The page with the real plan behind it, on a clock and a computer that the test drives.
let time = new Date(2026, 5, 3, 9, 0).getTime(), busy = { cpu: 1, card: 0.5 }; const MIN = 60_000, box = document.createElement('div'), foot = document.createElement('div');
const file = join(mkdtempSync(join(tmpdir(), 'mhf-plan-')), 'ai-plan.json');
const plan = createPlan({ file, now: () => time, load: { begin() {}, end() {}, stop() {}, read: () => busy } as any, card: async () => true, tick: 1e9, slow: 0, prices: async () => ({ source: 'https://r.example/v1/models', list: [{ id: 'tiny/chat-7b', providers: [{ provider: 'together', pricing: { input: 1, output: 3 } }, { provider: 'groq', pricing: { input: 5, output: 5 } }] }] }) } as any);
let b: Awaited<ReturnType<typeof backend>>; const draw = () => { render(aiPlanView(), box); render(planLine(), foot); }, text = () => box.textContent!.replace(/\s+/g, ' ');
const press = (t: string, at: ParentNode = box) => { const e = [...at.querySelectorAll<HTMLElement>('button, md-filled-button, md-filled-tonal-button, md-text-button, md-outlined-button')].find((x) => x.textContent!.includes(t)); if (!e) throw new Error(`no button ${t}`); e.click(); };
/** Work of so many minutes, as the meters see it: the clock goes in steps the counter accepts. */
async function work(minutes: number, name: string, n = { in: 0, out: 0 }) { const t: any = await plan.enter({ kind: 'chat', name }); expect(t.ok).toBe(true); time += minutes * MIN; await t.done(n); await planDo('now'); draw(); }
beforeAll(async () => {
  b = await backend(false, { plan });
  (globalThis as any).materialHuggingFace.bridge = { run: async (o: any) => { if (!o.op.startsWith('plan-')) return { ok: true, output: '[]' }; try { const p: any = plan, k = o.op.slice(5); return { ok: true, output: JSON.stringify(await (k === 'set' ? p.set(o.set) : k === 'top' ? p.top(o) : k === 'pass' ? p.pass(o.minutes) : k === 'prices' ? p.priceList() : p[k]())) }; } catch (e) { return { ok: false, output: '', error: (e as Error).message }; } } };
  setRerender(draw); startState(); draw(); await until(() => aiPlan(), 'the plan');
});
afterAll(async () => { settings.set({ language: 'en', look: 'modern' } as any); await plan.stop(); b.close(); });

it('says short how long and how much', () => { expect([lasting(0), lasting(59.6), lasting(90), lasting(600)]).toEqual(['0 min', '1 h', '1 h 30 min', '10 h']); expect([money(0), money(0.0000312), money(0.5), money(18.4621)]).toEqual(['$0', '$0.00003', '$0.50', '$18.46']); });
it('starts with no limit, says that it is no real plan, and shows both meters once a plan is chosen', async () => {
  draw(); expect(text()).toContain('It is not a real plan: nothing is sold'); expect(text()).toContain('No limit is set'); expect(foot.textContent!.trim()).toBe('');
  box.querySelector<HTMLElement>('[data-plan=steady]')!.click(); await until(() => aiPlan()!.plan === 'steady'); draw();
  expect(box.querySelectorAll('[role=meter]')).toHaveLength(4); expect(box.querySelector('[data-plan=steady]')!.getAttribute('aria-checked')).toBe('true'); expect(foot.textContent).toContain('AI plan: 100% left'); expect(text()).toContain('Starts with the next work');
});
it('counts the work, and reckons it at published prices with their source', async () => {
  await plan.priceList(); await work(30, 'tiny/chat-7b', { in: 1_000_000, out: 100_000 });
  expect(aiPlan()!.list[0]).toMatchObject({ in: 1_000_000, out: 100_000, price: { model: 'tiny/chat-7b', provider: 'together' } });
  expect(box.querySelector('#plan-usd-five')!.textContent).toBe('$1.30'); expect(box.querySelector('#plan-source')!.textContent).toContain('published list, 1 model, read on 3 June 2026'); expect(text()).toContain('Nobody is charged');
  await work(1, 'acme/leaf-3b', { in: 500, out: 500 }); expect(text()).toContain('leaf-3b is not sold there'); expect(text()).toContain('No price');
});
const c = newChat({ server: 'http://127.0.0.1:1', model: 'leaf' }), chat = document.createElement('div');
it('holds a chat back at the limit, says until when, and asks by itself once there is room', async () => {
  await planDo('set', { set: { plan: 'own', own: { five: { cpu: 5, gpu: 5 } } } }); draw(); expect(box.querySelector('#plan-held')!.textContent).toMatch(/the 5-hour limit you set is reached/); expect(foot.textContent).toContain('resting');
  c.server = b.fake.address?.() ?? (b.hub.config.hosts().hub as string); chats.put(c); await send(c, 'hello'); await until(() => !isLive(c), 'the refusal');
  const m = thread(c).at(-1)!; expect(m.needs).toBe('plan'); expect(m.error).toMatch(/5-hour limit you set/); render(chatView([c.id]), chat); expect(chat.textContent).toContain('Your AI plan is resting'); expect(chat.textContent).not.toContain('That did not work');
  press('Ask by itself then', chat); expect(waitsForPlan(m.id)).toBe(true); expect(allWork().find((w) => w.id === `plan:${m.id}`)?.waiting).toBe(true);
  time += 5 * 60 * MIN; await planDo('now'); await until(() => !waitsForPlan(m.id) && !isLive(c) && thread(c).at(-1)!.text, 'the answer'); expect(thread(c).filter((x) => x.role === 'assistant')).toHaveLength(1); expect(thread(c).at(-1)!.error).toBeUndefined();
});
it('gives a few minutes more, and lets something leave the line', async () => {
  await work(20, 'leaf'); expect(aiPlan()!.held?.why).toBe('limit'); let off = 0; waitForPlan({ id: 'x', title: 'X', href: '#/', run: () => {}, off: () => { off++; } }); leaveLine('x'); expect(off).toBe(1);
  press('15 minutes more'); await until(() => aiPlan()!.pass); draw(); expect(aiPlan()!.held).toBeUndefined(); expect(box.querySelector('#plan-pass')!.textContent).toContain('You gave it more time');
});
it('tops up play credits for nothing, and stops at zero with words of its own', async () => {
  await planDo('set', { set: { plan: '', credits: { on: true } } }); draw(); press('+ $5'); await until(() => aiPlan()!.credits.balance === 5); draw(); expect(box.querySelector('#plan-balance')!.textContent).toContain('$5.00'); expect(text()).toContain('There is nothing to buy');
  time += 20 * MIN; await work(1, 'tiny/chat-7b', { in: 6_000_000, out: 0 }); expect(aiPlan()!.credits.balance).toBe(0); expect(box.querySelector('#plan-held')!.textContent).toContain('Your play credits are used up'); expect(box.querySelector('#plan-held')!.textContent).not.toContain('waits until then');
});
it('stands in Cantonese and in the plain look too', () => { settings.set({ language: 'yue', look: 'plain' } as any); draw(); expect(text()).toContain('玩具點數'); expect(text()).not.toMatch(/Weekly|Choose a plan|Overall/); });
