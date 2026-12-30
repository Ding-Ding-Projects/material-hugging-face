// What this window knows of the hosted page: whether this computer hosts one, belongs to one, and
// how the hosting goes. The desktop side holds the truth and tells every change.
import { zh } from '../cantonese';
import { redraw } from '../load';
import { tp } from '../i18n';
import { provide } from '../workbar';
import { workChanged } from '../work-news';

export type Level = 'off' | 'look' | 'control';
export interface Step { id: string; state: 'waiting' | 'running' | 'done' | 'failed'; note: string }
export interface Seen { at: number; docker?: string; why?: string; box?: { state: string; since?: number; version: string }; here?: string; home?: string[]; page?: { owner: { name: string; made: number } | null; computers: { id: string; name: string; system: string; online: boolean; level: Level; seen: number; host: boolean; me: boolean }[]; devices: number; code: string[]; print: string; maker: string; until: number } }
export interface Remote {
  name: string; level: Level; keep: boolean; place: { where: string; here: number; far: number } | null; page: { address: string; own: boolean } | null; link: { is: string; why?: string; at?: number }; unkept: boolean;
  job?: { steps: Step[]; done: boolean; error?: string; needs?: string; kept?: string; where: string; stopped?: boolean }; seen: Seen; topics: string[];
}
interface Answer { ok: boolean; value?: any; error?: string; needs?: string; code?: string; wait?: number }
interface Bridge { run(o: object): Promise<Answer>; on(fn: (e: any) => void): () => void }
export const bridge = (): Bridge | undefined => (globalThis as any).materialHuggingFace?.remote;
export const R: { now?: Remote } = {};
export class Refused extends Error { constructor(m: string, public needs?: string, public code?: string) { super(m); } }
export async function run<T = Remote>(op: string, o: object = {}): Promise<T> {
  const b = bridge(); if (!b) throw new Refused(tp('This works in the desktop app.', '呢樣要喺桌面程式度用。')); const r = await b.run({ op, ...o }); if (!r.ok) throw new Refused(said(r.error ?? '', r.wait), r.needs, r.code);
  if (r.value?.link) { R.now = r.value; redraw(); } return r.value as T;
}
export const STEP: Record<string, () => string> = { docker: () => tp('Docker is ready', 'Docker 準備好'), files: () => tp('Take the files of the page from this app', '由呢個程式攞個版嘅檔案'), build: () => tp('Build the page', '整個版'), start: () => tp('Start it, closed to the network', '開佢，未開放畀網絡'), owner: () => tp('Hand over your account', '交你個戶口過去'), home: () => tp('Open it to the home network', '開放畀屋企網絡') };
// While it is put up the bar at the foot tells how far it is, on every page.
provide('remote', () => { const j = R.now?.job; if (!j || j.done) return []; const at = j.steps.find((s) => s.state === 'running'); return [{ id: 'remote:host', icon: 'devices', title: tp('Web control', '網頁控制'), detail: at ? [STEP[at.id]?.() ?? at.id, at.note].filter(Boolean).join(', ') : undefined, share: j.steps.length ? j.steps.filter((s) => s.state === 'done').length / j.steps.length : undefined, href: '#/local/web', stop: () => void run('host-stop').catch(() => {}) }]; });

// The desktop side writes its reasons in English.
export function said(e: string, wait?: number): string { const more = wait ? tp(` (${wait < 90 ? `${wait} s` : `${Math.ceil(wait / 60)} min`})`, `（${wait < 90 ? `${wait} 秒` : `${Math.ceil(wait / 60)} 分鐘`}）`) : ''; return zh(e) + more; }

let looking: Promise<void> | undefined, looked = 0;
/** Asks Docker and the page how things stand, at most every few seconds while somebody looks. */
export function lookAgain(every = 6000): void { if (looking || !bridge() || Date.now() - looked < every) return; looked = Date.now(); looking = run('now', { look: true }).then(() => {}, () => {}).finally(() => { looking = undefined; looked = Date.now(); }); }
export function startRemote(hear: (e: any) => void): void {
  const b = bridge(); if (!b) return; b.on((e) => { if (e.state) { const was = R.now?.job; R.now = e.state; if (was && !was.done && R.now?.job?.done) looked = 0; workChanged(); redraw(); } hear(e); }); void run('now').catch(() => {});
}
