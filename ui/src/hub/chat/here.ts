// Models that answer on this computer: which there are, and getting one ready, whatever is missing.
import { askBridge, canAct } from '../../bridge';
import { tp } from '../../i18n';
import { redraw, refresh } from '../../load';
import { provide } from '../../workbar';
import { bytes } from '../format';
import type { Chat } from './store';

export type Here = { kind: 'ollama'; model: string } | { kind: 'file'; path: string; near?: string; repo?: string } | { kind: 'repo'; repo: string; file?: string } | { kind: 'server'; url: string; model: string };
export interface Local { what: Here; name: string; size?: number; from: string; repo?: string; running: boolean; group?: 'well' | 'push' | 'no'; original?: boolean; half?: boolean }
export interface Job { key: string; what: Here; name: string; state: 'running' | 'done' | 'failed' | 'stopped'; step: string; done: number; total: number; held?: boolean; error: string; needs?: string; repo?: string; file?: string; size?: number; from?: string; answer?: { url: string; model: string; name?: string; what?: Here } }
const OLLAMA = /^http:\/\/(127\.0\.0\.1|localhost):11434\/?(v1\/?)?$/;

export async function here<T>(op: `here-${string}`, more: object = {}): Promise<T> {
  const r = await askBridge({ op, ...more });
  if (!r.ok) throw Object.assign(new Error(r.error), { needs: (r as any).needs });
  return JSON.parse(r.output) as T;
}
export const locals = (): Promise<Local[]> => (canAct() ? here<Local[]>('here-list') : Promise.resolve([]));
export interface Machine { memory: number; free: number; threads: number; disk?: number; slow?: boolean; room: number; cards: { name: string; memory: number; free?: number; shared?: boolean }[] }
export const machine = (): Promise<Machine> => here<Machine>('here-computer');
/** The one here to talk to when nobody chose: one that runs, or the largest that runs well. Not one that would fetch something first. */
export const handy = (l: Local[]): Local | undefined => { const can = l.filter((x) => !x.original && x.group !== 'no'), size = (x: Local) => x.size ?? 0; return can.find((x) => x.running) ?? can.filter((x) => x.group !== 'push').sort((a, b) => size(b) - size(a))[0] ?? can.sort((a, b) => size(a) - size(b))[0]; };
/** What a chat needs on this computer before it can be asked anything. Nothing for one at Hugging Face. */
export const hereOf = (c: Chat): Here | undefined => c.here ?? (c.server && c.model && OLLAMA.test(c.server) ? { kind: 'ollama', model: c.model } : undefined);
export const sameHere = (a?: Here, b?: Here): boolean => !!a && !!b && a.kind === b.kind && (a.kind === 'ollama' ? a.model === (b as any).model : a.kind === 'file' ? a.path === (b as any).path : a.kind === 'repo' ? a.repo === (b as any).repo && a.file === (b as any).file : a.url === (b as any).url && a.model === (b as any).model);

const going = new Map<string, Job>();
/** The step a job is at, for the bubble and the bar. */
export const stepText = (j: Job): string => {
  const far = j.total ? `, ${bytes(j.done)} / ${bytes(j.total)}` : '';
  if (j.held) return `${tp('The download is paused', '下載暫停咗')}${far}`;
  return ({ look: tp('Looking for the version that fits this computer', '搵緊啱呢部電腦嘅版本'), program: `${tp('Fetching the program that runs it', '攞緊行佢嘅程式')}${far}`, model: `${tp('Fetching the model', '攞緊個模型')}${far}`, start: tp('Starting the model', '開緊個模型') } as Record<string, string>)[j.step] ?? j.step;
};
// The files themselves are in the list of downloads already, so only the other steps are named here.
provide('here', () => [...going.values()].filter((j) => j.step !== 'model').map((j) => ({ id: `h:${j.key}`, icon: 'memory', title: j.repo?.split('/').pop() ?? j.name, detail: stepText(j), share: j.total ? j.done / j.total : undefined, href: '#/chat', stop: () => { void here('here-stop', { key: j.key }).catch(() => {}); } })));

/** Gets it ready and answers with where to ask. Told of every step on the way. */
export async function prepare(what: Here, tell: (j: Job) => void = () => {}, stopped: () => boolean = () => false): Promise<Job> {
  let j = await here<Job>('here-go', { what });
  while (j.state === 'running') {
    if (stopped()) await here('here-stop', { key: j.key });
    going.set(j.key, j); tell(j);
    await new Promise((r) => setTimeout(r, j.step === 'look' || j.step === 'start' ? 250 : 500));
    const next = (await here<Job[]>('here-state')).find((x) => x.key === j.key);
    if (!next) break; j = next;
  }
  going.delete(j.key); redraw();
  if (j.state === 'done') refresh('here-list', true);
  return j;
}
