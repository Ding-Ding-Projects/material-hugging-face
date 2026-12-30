// What the person's own AI plan says right now, for every page: how much is used, what has to wait, and the line
// of things that start by themselves once there is room again.
import { askBridge, canAct } from '../bridge';
import { tp } from '../i18n';
import { redraw } from '../load';
import { notifications } from '../notifications';
import { formatTime } from '../ui';
import { provide } from '../workbar';

export type Part = 'cpu' | 'gpu';
export type Span = 'five' | 'week';
export type Amounts = Record<Part, number>;
export interface Held { why: 'limit' | 'credits'; span?: Span; chip?: Part; resets?: number }
export interface Spent { in: number; out: number; usd: number; bare: number; count: number }
export interface Price { model: string; provider: string; in: number; out: number; at: number; compared?: boolean }
export interface Use { at: number; ms: number; kind: 'chat' | 'app' | 'job' | 'server'; name: string; model: string; in: number; out: number; cpu: number; gpu: number; usd?: number; price?: Price }
export interface Plan {
  plan: string; plans: Record<string, Record<Span, Amounts>>; own: Record<Span, Amounts>; limits?: Record<Span, Amounts>; weekDay: 'use' | number; atLimit: 'finish' | 'cut'; free: boolean; card: boolean; pass: number; held?: Held;
  working: { kind: string; name: string; at: number }[]; five: Amounts & { ends?: number; spent: Spent }; week: Amounts & { ends?: number; spent: Spent }; all: Spent;
  credits: { on: boolean; balance: number; over: boolean; tops: { at: number; usd: number; set?: boolean }[] }; offer: 'cheapest' | 'dearest'; compare: Record<string, string>; unpriced: { family: string; name: string }[];
  prices: { at: number; source: string; count: number }; list: Use[];
}

let now: Plan | undefined, asking: Promise<void> | undefined, seen = 0;
export const aiPlan = (): Plan | undefined => now;
/** Sends one action and keeps what the plan says after it. */
export async function planDo(op: 'now' | 'set' | 'top' | 'pass' | 'clear', more: object = {}): Promise<Plan> {
  const r = await askBridge({ op: `plan-${op}`, ...more } as any); if (!r.ok) throw new Error(r.error);
  const before = now?.held, said = JSON.parse(r.output) as Plan; if (!said?.five) throw new Error('The plan could not be read.'); now = said;
  if (now.held && !before) notifications.add({ source: 'action', tone: 'info', title: tp('Your AI plan is resting', '你嘅 AI 計劃抖緊'), detail: heldWords(), href: '#/local/plan' });
  else if (before && !now.held && !now.pass) notifications.add({ source: 'action', tone: 'info', title: tp('Your AI plan has room again', '你嘅 AI 計劃又有位'), href: '#/local/plan' });
  seen = Date.now(); void go(); redraw(); return now;
}
/** Looks again, at most as often as asked for. */
export function lookAtPlan(every = 15_000): void {
  if (!canAct() || asking || Date.now() - seen < every) return; seen = Date.now();
  asking = planDo('now').then(() => {}, () => {}).finally(() => { asking = undefined; });
}

export const PARTS: [Part, () => string, string][] = [['gpu', () => tp('Graphics card', '顯示卡'), 'developer_board'], ['cpu', () => tp('Processor', '處理器'), 'memory']];
export const spanName = (s: Span) => (s === 'five' ? tp('5 hours', '5 個鐘') : tp('Week', '一個禮拜'));
export const planName = (id: string): string => (({ '': tp('No limit', '冇上限'), breeze: tp('Breeze', '微風'), steady: tp('Steady', '平穩'), marathon: tp('Marathon', '馬拉松'), own: tp('My own', '自己定') }) as Record<string, string>)[id] ?? id;
export function lasting(minutes: number): string { const m = Math.max(0, Math.round(minutes)), h = Math.floor(m / 60), r = m % 60; return h ? tp(`${h} h${r ? ` ${r} min` : ''}`, `${h} 個鐘${r ? ` ${r} 分鐘` : ''}`) : tp(`${m} min`, `${m} 分鐘`); }
export const moment = (at: number): string => { const d = new Date(at), t = formatTime(at, { date: false, zone: false }), today = new Date().toDateString() === d.toDateString(); return today ? t : `${d.toLocaleDateString(tp('en-GB', 'zh-HK'), Math.abs(at - Date.now()) < 6.5 * 86_400_000 ? { weekday: 'long' } : { day: 'numeric', month: 'short' })} ${t}`; };
/** The fullest meter, from 0 to 1, for the small places that have room for one number. */
export function fullest(p: Plan): { share: number; span: Span; part: Part } | undefined {
  if (!p.limits) return undefined; let top: { share: number; span: Span; part: Part } | undefined;
  for (const span of ['five', 'week'] as const) for (const [part] of PARTS) { if (part === 'gpu' && !p.card) continue; const share = Math.min(1, p[span][part] / (p.limits[span][part] * 60)); if (!top || share > top.share) top = { share, span, part }; }
  return top;
}
/** Why it waits, in one sentence. */
export function heldWords(h: Held | undefined = now?.held): string {
  if (!h) return tp('Your AI plan holds new work back.', '你嘅 AI 計劃擋住新嘢。');
  if (h.why === 'credits') return tp('Your play credits are used up. Topping them up costs nothing.', '你嘅玩具點數用晒。加返唔使錢。');
  const part = PARTS.find(([p]) => p === h.chip)?.[1]() ?? '', at = h.resets ? moment(h.resets) : '';
  return h.span === 'week' ? tp(`${part}: the weekly limit you set is reached. It resets ${at}.`, `${part}：到咗你自己定嘅每週上限，${at} 重新計。`) : tp(`${part}: the 5-hour limit you set is reached. It resets at ${at}.`, `${part}：到咗你自己定嘅 5 個鐘上限，${at} 重新計。`);
}

// What waits for room, in the order it came. It starts by itself, one after the other.
interface Waiting { id: string; title: string; href: string; run: () => unknown; off?: () => void }
const line = new Map<string, Waiting>(); let moving = false;
export const waitsForPlan = (id: string): boolean => line.has(id);
export function waitForPlan(w: Waiting): void { line.set(w.id, w); redraw(); }
export function leaveLine(id: string): void { const w = line.get(id); line.delete(id); w?.off?.(); redraw(); }
async function go(): Promise<void> {
  if (moving || !now || now.held || now.working.length) return; const next = line.values().next().value; if (!next) return;
  moving = true; line.delete(next.id); try { await next.run(); } catch { /* it says so where it stands */ } finally { moving = false; }
}
provide('plan', () => [...line.values()].map((w) => ({ id: `plan:${w.id}`, icon: 'hourglass_top', title: w.title, detail: heldWords(), waiting: true, href: w.href, stop: () => leaveLine(w.id) })));
setInterval(() => { if (line.size) lookAtPlan(4000); else if (now?.plan || now?.credits.on || !now) lookAtPlan(15_000); }, 4000);
