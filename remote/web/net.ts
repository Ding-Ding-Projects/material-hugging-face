// The page's side of the connection: who is signed in, which computers there are, and what comes
// from the one on screen. News arrives in one long answer that is opened again when it breaks.
import { redraw } from '@app/load';

export interface Computer { id: string; name: string; system: string; host: boolean; joined: number; seen: number; online: boolean; level: 'off' | 'look' | 'control'; version?: string; brief?: Brief }
export interface Brief { running: number; asking: { id: string; tool: string; text: string }[]; notes: { icon: string; text: string }[]; card?: string }
export interface Answer { ok: boolean; code?: string; error?: string; wait?: number; left?: number; [k: string]: any }

const KEY = 'mhf-web-token', PC = 'mhf-web-computer';
const kept = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } }, keep = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* this window only */ } };
export const S = { phase: 'loading' as 'loading' | 'register' | 'out' | 'in', live: false, me: { name: '', device: '' }, version: '', computers: [] as Computer[], at: kept(PC), topics: {} as Record<string, any> };
let token = kept(KEY), stream = '', stop: AbortController | undefined, tries = 0, wanted: string[] = [];
type Heard = (topic: string, value: any) => void;
const ears = new Set<Heard>();
/** For topics that arrive in pieces, like an answer being written. */
export const hear = (f: Heard): (() => void) => { ears.add(f); return () => ears.delete(f); };

export async function api(name: string, value: object = {}): Promise<Answer> {
  let r: Response;
  try { r = await fetch(`/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mhf': '1', ...(token ? { 'x-mhf-token': token } : {}) }, body: JSON.stringify(value) }); } catch { return { ok: false, code: 'gone-away' }; }
  let v: Answer; try { v = await r.json(); } catch { v = { ok: false, code: 'odd' }; }
  if (v.token) { token = v.token; keep(KEY, token); }
  if (v.code === 'out' && S.phase === 'in') leave();
  return v;
}
function leave(): void { token = ''; keep(KEY, ''); S.phase = 'out'; S.topics = {}; S.computers = []; stop?.abort(); for (const f of ears) f('', undefined); redraw(); }

/** Asks the computer on screen to do something. */
export const ask = (op: string, args: object = {}, computer = S.at): Promise<Answer> => api('ask', { computer, op, args });
export const here = (): Computer | undefined => S.computers.find((c) => c.id === S.at);
export const may = (): boolean => here()?.level === 'control' && !!here()?.online;

function settle(list: Computer[]): void {
  const was = here()?.online; S.computers = list;
  if (!here()) S.at = (list.find((c) => c.online && c.host) ?? list.find((c) => c.online) ?? list[0])?.id ?? '';
  if (was === false && here()?.online) void watchNow();
}
export function choose(id: string): void { if (S.at === id) return; S.at = id; keep(PC, id); S.topics = {}; for (const f of ears) f('', undefined); void watchNow(); redraw(); }
/** What the page on screen wants to hear about. */
export function watch(topics: string[]): void { const n = [...new Set(topics)].sort(); if (n.join() === wanted.join()) return; wanted = n; void watchNow(); }
async function watchNow(): Promise<void> { if (stream && S.at) await api('watch', { stream, computer: S.at, topics: wanted }); }

export async function begin(): Promise<void> {
  const r = await api('state');
  if (!r.ok) { setTimeout(begin, 2000); return; }
  if (!r.me) { S.phase = r.registered ? 'out' : 'register'; redraw(); return; }
  S.phase = 'in'; S.me = r.me; S.version = r.version ?? ''; settle(r.computers); redraw(); void listen();
}
async function listen(): Promise<void> {
  stop?.abort(); const mine = (stop = new AbortController());
  try {
    const r = await fetch('/api/stream', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mhf': '1', 'x-mhf-token': token }, body: '{}', signal: mine.signal });
    if (r.status === 401) { leave(); return; }
    if (!r.ok || !r.body) throw new Error();
    tries = 0; const read = r.body.pipeThrough(new TextDecoderStream()).getReader(); let text = '', heard = Date.now();
    const look = setInterval(() => { if (Date.now() - heard > 45_000) mine.abort(); }, 5000);
    try { for (;;) { const { done, value } = await read.read(); if (done) break; heard = Date.now(); text += value; let i; while ((i = text.indexOf('\n')) >= 0) { const l = text.slice(0, i); text = text.slice(i + 1); if (l) take(JSON.parse(l)); } } } finally { clearInterval(look); }
  } catch { /* opened again below */ }
  if (stop !== mine || S.phase !== 'in') return;
  stream = ''; if (S.live) { S.live = false; redraw(); }
  setTimeout(() => { if (stop === mine && S.phase === 'in') void listen(); }, Math.min(15_000, 500 * 2 ** tries++));
}
function take(m: any): void {
  if (m.t === 'hello') { stream = m.stream; S.live = true; S.me = m.me; settle(m.computers); void watchNow(); for (const f of ears) f('again', undefined); }
  else if (m.t === 'computers') settle(m.list);
  else if (m.t === 'out') { leave(); return; }
  else if (m.t === 'news' && m.computer === S.at) { S.topics[m.topic] = m.value; for (const f of ears) f(m.topic, m.value); }
  else if (m.t === 'ping') return;
  else for (const f of ears) f(m.t, undefined);
  soon();
}
let timer: ReturnType<typeof setTimeout> | undefined;
/** Many small pieces, one drawing. */
export const soon = (): void => { timer ??= setTimeout(() => { timer = undefined; redraw(); }, 50); };
export async function enter(how: 'register' | 'sign-in', value: object): Promise<Answer> { const r = await api(how, value); if (r.ok) await begin(); return r; }
export async function signOut(): Promise<void> { await api('sign-out'); leave(); }
