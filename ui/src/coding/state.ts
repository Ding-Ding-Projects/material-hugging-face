// What this window knows of the coding sessions. The desktop side holds the truth and tells every change.
import { askBridge, canAct } from '../bridge';
import { clean } from '../hub/clean-trace';
import type { Here } from '../hub/chat/here';
import { hub } from '../hub/api';
import { tp } from '../i18n';
import { redraw } from '../load';
import { notifications } from '../notifications';
import { workChanged } from '../work-news';
import { provide } from '../workbar';

export type Tool = 'codex' | 'opencode';
export type Rights = 'read' | 'ask' | 'edit' | 'folder' | 'yolo';
export interface Model { own?: true; hub?: string; what?: Here; name?: string; label: string; context?: number }
export interface FileChange { path: string; to?: string; how: 'add' | 'edit' | 'delete'; add?: number; del?: number; diff?: string; text?: string; big?: boolean }
export interface Question { id: string; text: string; options: { label: string; about: string }[]; many: boolean; free: boolean; secret?: boolean }
export interface Item { id: string; seq: number; at: number; kind: string; text?: string; state?: 'running' | 'done' | 'failed' | 'refused'; line?: string; folder?: string; output?: string; code?: number; took?: number; files?: any[]; name?: string; about?: string; what?: string; choices?: string[]; open?: boolean; answer?: string; questions?: Question[]; net?: string; url?: string; beyond?: boolean; credit?: number; mine?: boolean }
export interface Session { outside?: boolean; id: string; tool: Tool; title: string; folder: string; model: Model; rights: Rights; yolo: boolean; yoloSince?: number; scope?: 'session' | 'folder' | 'always'; helper?: string; effort?: string; state: 'starting' | 'working' | 'asking' | 'idle' | 'failed'; step?: { what: string; detail: string; done: number; total: number }; error?: string; needs?: string; note?: string; at: number; made: number; tokens?: { in: number; out: number; now?: number; window?: number }; yes?: { left: number; used: number; beyond: boolean }; plan?: { text: string; state: string }[]; turns: number; ran: number; cut?: boolean; copies: boolean; left?: string[]; share?: string; live: boolean; files?: FileChange[]; archived?: boolean; seq: number }
export interface Agent { id: Tool; name: string; maker: string; licence: string; site: string; docs: string; terms?: string; can: boolean; versions: string[]; version?: string; own?: { path: string; version: string }; use?: 'own' | 'app'; program?: string; running?: string; newest?: string; job?: { step: string; done: number; total: number } }
export interface Prefs { yolo: { always: boolean; folders: string[] }; leave: string[]; outside: { yolo: boolean }; last: { tool?: Tool; model?: Model; rights?: Rights; folder?: string } }
export interface Turn { n: number; at: number; text: string; count?: number; size?: number; files: FileChange[]; git?: boolean; back?: number | 'start'; error?: string; open: boolean }

export const know = { ready: false, sessions: new Map<string, Session>(), items: new Map<string, Map<string, Item>>(), agents: [] as Agent[], prefs: undefined as Prefs | undefined, folders: [] as string[], problem: '', follow: { on: false, list: [] as Session[], problems: {} as Record<string, string>, at: 0, reading: false } };
export const NAMES: Record<Tool, string> = { codex: 'Codex', opencode: 'OpenCode' };
export class Refused extends Error { constructor(m: string, public needs?: string) { super(m); } }
export async function run<T = any>(op: string, o: object = {}): Promise<T> { const r = await askBridge({ op: `code-${op}`, ...o } as any) as any; if (!r.ok) throw new Refused(r.error, r.needs); return JSON.parse(r.output) as T; }

let drawing = 0; const soon = () => { drawing ||= window.setTimeout(() => { drawing = 0; redraw(); }, 80); };
export const live = (s: Session): boolean => ['starting', 'working', 'asking'].includes(s.state);
export const inOrder = (): Session[] => [...know.sessions.values()].sort((a, b) => b.at - a.at);
export const href = (s: Session | string, more = ''): string => `#/code/${typeof s === 'string' ? s : s.id}${more ? `/${more}` : ''}`;
/** Whether a person looks at this session right now. */
const seen = (id: string) => location.hash.includes(id) && !document.hidden;

/** Text that came out of a program is shown without the keys in it. */
const hidden = new Map<string, [string, string]>();
export function safe(key: string, text = ''): string { const was = hidden.get(key); if (was?.[0] === text) return was[1]; const t = clean(text, { secrets: true, names: false }).text; if (hidden.size > 3000) hidden.clear(); hidden.set(key, [text, t]); return t; }

export async function readAll(): Promise<void> {
  if (!canAct()) return;
  try { const [l, a] = await Promise.all([run<{ list: Session[]; prefs: Prefs; folders: string[] }>('list'), run<Agent[]>('agents')]); know.sessions = new Map(l.list.map((s) => [s.id, s])); know.prefs = l.prefs; know.folders = l.folders; know.agents = a; know.problem = ''; } catch (e) { know.problem = (e as Error).message; }
  know.ready = true; redraw();
}
/** The sessions of a terminal of the person's own. Asked again at most every ten seconds, and only once that is switched on. */
export function readOutside(now = false): void {
  const f = know.follow; if (f.reading || (!now && Date.now() - f.at < 10_000)) return; f.reading = true;
  void run<{ on: boolean; list: Session[]; problems?: Record<string, string> }>('follow').then((r) => { f.on = r.on; f.list = r.list; f.problems = r.problems ?? {}; }, (e) => { f.problems = { all: (e as Error).message }; }).finally(() => { f.reading = false; f.at = Date.now(); redraw(); });
}
export async function setOutside(on: boolean): Promise<void> { know.follow.on = on; if (!on) know.follow.list = []; redraw(); await run('follow-set', { on }); readOutside(true); }
const reading = new Set<string>();
/** The steps of one session, read once and then kept up to date by what is told. */
export function itemsOf(id: string): Item[] | undefined {
  const m = know.items.get(id); if (m) return [...m.values()];
  if (!reading.has(id)) { reading.add(id); void run<{ session: Session; items: Item[] }>('read', { id }).then((r) => { know.items.set(id, new Map(r.items.map((i) => [i.id, i]))); know.sessions.set(id, r.session); }, (e) => { know.problem = e.message; }).finally(() => { reading.delete(id); redraw(); }); }
  return undefined;
}
const told = new Map<string, string>();
function tell(was: Session | undefined, s: Session): void {
  if (!was || was.state === s.state || seen(s.id)) return; const key = `${s.id} ${s.state} ${s.seq}`; if (told.get(s.id) === key) return; told.set(s.id, key);
  const say = (tone: 'info' | 'error', title: string, detail?: string) => notifications.add({ source: 'action', tone, title, detail, href: href(s) });
  if (s.state === 'asking') say('info', tp(`${NAMES[s.tool]} asks: ${s.title}`, `${NAMES[s.tool]} 問你：${s.title}`), tp('It waits for your answer.', '等緊你答。'));
  if (s.state === 'idle' && ['working', 'asking'].includes(was.state)) say('info', tp(`${NAMES[s.tool]} is done: ${s.title}`, `${NAMES[s.tool]} 做完：${s.title}`));
  if (s.state === 'failed') say('error', tp(`${NAMES[s.tool]} stopped: ${s.title}`, `${NAMES[s.tool]} 停咗：${s.title}`), s.error);
}
/** The pages beside the sessions hear of their commands and sign-ins here. */
export const also: { command?: (id: string) => void; account?: (id: Tool) => void } = {};
/** Others in this window that follow a session step by step, such as its film. */
export const followers = new Set<(e: any) => void>();
export function hear(e: any): void {
  for (const f of followers) f(e);
  if (e.command) { also.command?.(e.command); return; } if (e.account) { also.account?.(e.account); return; }
  if (e.agent) { const a = know.agents.find((x) => x.id === e.agent); if (a) { a.job = e.job; if (!e.job) void run<Agent[]>('agents').then((l) => { know.agents = l; redraw(); }, () => {}); } soon(); return; }
  if (String(e.id).startsWith('o-')) { if (e.session) { const l = know.follow.list, n = l.findIndex((x) => x.id === e.id); if (n >= 0) l[n] = e.session; soon(); } return; }
  if (e.gone) { know.sessions.delete(e.id); know.items.delete(e.id); workChanged(); redraw(); return; }
  if (e.session) { const was = know.sessions.get(e.id); know.sessions.set(e.id, e.session); tell(was, e.session); if (!know.folders.includes(e.session.folder)) know.folders.unshift(e.session.folder); if (was?.state !== e.session.state) workChanged(); }
  const l = know.items.get(e.id);
  if (e.item && l) { l.set(e.item.id, e.item); }
  if (e.more && l) { const i = l.get(e.more.item) as any; if (i) i[e.more.field] = ((i[e.more.field] ?? '') + e.more.text).slice(-262_144); }
  soon();
}
let begun = false;
export function startCoding(): void {
  if (begun || !canAct()) return; begun = true; hub()?.on('coding', hear); void readAll();
  provide('coding', () => inOrder().filter(live).map((s) => ({ id: `code:${s.id}`, icon: 'code_blocks', title: s.title, detail: stateWords(s), href: href(s), share: s.step?.total ? s.step.done / s.step.total : undefined, stop: () => void run('stop', { id: s.id, all: s.yolo }).catch(() => {}) })));
}
export const stateWords = (s: Session): string => {
  if (s.state === 'starting' && s.step) return { agent: tp(`Getting ${NAMES[s.tool]}`, `攞緊 ${NAMES[s.tool]}`), model: tp('Making the model ready', '準備緊個模型'), open: tp(`Starting ${NAMES[s.tool]}`, `開緊 ${NAMES[s.tool]}`), copy: tp('Keeping a copy of the folder', '留緊資料夾備份') }[s.step.what] ?? tp('Starting', '開始緊');
  return { starting: tp('Starting', '開始緊'), working: tp('Working', '做緊'), asking: tp('Asks you something', '有嘢問你'), idle: s.cut ? tp('Cut off when the app closed', '程式關咗就斷咗') : tp('Done', '做完'), failed: tp('Stopped by a problem', '出咗問題停咗') }[s.state];
};
