// Everything that comes to this computer: files from Hugging Face and models of Ollama, in one list.
// A download stays in it until a person takes it off, so pausing, hiding or closing never loses one.
import { askBridge, canAct } from '../bridge';
import { tp } from '../i18n';
import { redraw } from '../load';
import { toast } from '../ui';
import type { Facts } from '../curious';
import { provide, type Work } from '../workbar';
import { hub } from './api';
import { bytes } from './format';
import { state } from './state';

export interface Pull { name: string; state: 'running' | 'waiting' | 'done' | 'failed' | 'stopped'; step: string; done: number; total: number; error: string }
let list: Pull[] = [], timer: ReturnType<typeof setTimeout> | undefined;
export const pulls = (): Pull[] => list;
const watchers = new Set<(finished: boolean) => void>();
export const onPulls = (f: (finished: boolean) => void): void => { watchers.add(f); };
const active = (p: Pull) => p.state === 'running' || p.state === 'waiting';

/** Asks how far the models of Ollama are, again and again while one is on its way. */
export async function watchPulls(): Promise<void> {
  clearTimeout(timer);
  if (!canAct()) return;
  const r = await askBridge({ op: 'ollama-downloads' }).catch(() => undefined);
  if (!r?.ok) return;
  const next = JSON.parse(r.output) as Pull[], finished = list.some((d) => active(d) && next.find((n) => n.name === d.name)?.state === 'done');
  const changed = JSON.stringify(next) !== JSON.stringify(list); list = next;
  if (changed) { for (const f of watchers) f(finished); redraw(); }
  if (next.some(active)) timer = setTimeout(() => void watchPulls(), /^#\/(tools\/models|local|chat)/.test(location.hash) ? 1000 : 2500);
}
export async function pull(name: string): Promise<boolean> { return tell('ollama-pull', name); }
export const pausePull = (name: string) => tell('ollama-cancel', name);
export const clearPull = (name: string) => tell('ollama-clear', name);
async function tell(op: 'ollama-pull' | 'ollama-cancel' | 'ollama-clear', name: string): Promise<boolean> {
  const r = await askBridge({ op, name }).catch((e) => ({ ok: false, output: '', error: String(e) }));
  if (!r.ok) toast(r.error ?? '', { tone: 'error' });
  await watchPulls(); setTimeout(() => void watchPulls(), 300); // a stop takes a moment to get through
  return r.ok;
}

const act = (p: Promise<{ ok: boolean; error?: string }> | undefined) => void p?.then((r) => { if (!r.ok) toast(r.error ?? '', { tone: 'error' }); redraw(); }, redraw);
const far = (d: { done: number; total: number }) => (d.total ? `${bytes(d.done)} / ${bytes(d.total)}` : '');
const word = (s: string) => (s === 'failed' ? tp('Stopped by a problem', '出咗問題停咗') : tp('Paused', '暫停咗'));
export const downloadFacts = (id: string): Facts | undefined => { const d = state.downloads.find((x) => x.id === id); return d && { work: 'download', state: d.state, stage: d.state === 'running' ? 'fetching files' : d.state, reference: d.commit, counts: [{ name: 'bytes', done: d.done, total: d.total, unit: 'bytes' }, { name: 'files', done: d.finished, total: d.count, unit: 'files' }] } as Facts; };
export const pullFacts = (name: string): Facts | undefined => { const d = list.find((x) => x.name === name); return d && { work: 'Ollama model', state: d.state === 'stopped' ? 'paused' : d.state, stage: d.state === 'running' ? 'fetching files' : d.state, counts: [{ name: 'bytes', done: d.done, total: d.total, unit: 'bytes' }] }; };
provide('downloads', () => [
  ...state.downloads.filter((d) => d.state !== 'done').map((d): Work => {
    const held = d.state === 'paused' || d.state === 'failed';
    return { id: `d:${d.id}`, icon: 'download', title: d.repo, waiting: d.state === 'waiting', held, share: d.total ? d.done / d.total : undefined, href: '#/local/downloads',
      detail: d.state === 'waiting' ? undefined : [held ? word(d.state) : '', far(d), d.speed && !held ? `${bytes(d.speed)}/s` : ''].filter(Boolean).join(', '),
      facts: () => downloadFacts(d.id), ...(held ? { resume: () => act(hub()?.resumeDownload(d.id)) } : { pause: () => act(hub()?.pauseDownload(d.id)) }) };
  }),
  ...list.filter((d) => d.state !== 'done').map((d): Work => {
    const held = d.state === 'stopped' || d.state === 'failed';
    return { id: `o:${d.name}`, icon: 'download', title: d.name, waiting: d.state === 'waiting', held, share: d.total ? d.done / d.total : undefined, href: '#/local/downloads',
      detail: [held ? word(d.state) : '', far(d)].filter(Boolean).join(', ') || undefined,
      facts: () => pullFacts(d.name), ...(held ? { resume: () => void pull(d.name) } : { pause: () => void pausePull(d.name) }) };
  }),
]);
