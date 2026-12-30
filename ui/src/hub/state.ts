// What every page may want to know at any time: who is signed in, the configuration of this
// computer and the downloads. The main process tells us when something changes.
import { workChanged } from '../work-news';
import { came } from './speed';
import { hub, Account, Config, Download } from './api';
import { redraw, refresh } from '../load';
import { notifications } from '../notifications';
import { moment } from '../motion/moment';
import { burst, pressed } from '../motion/drama';
import { offerNext } from '../momentum';
import { tp } from '../i18n';

export const state = {
  ready: false,
  canSave: true,
  accounts: [] as Account[],
  config: undefined as Config | undefined,
  downloads: [] as Download[],
  free: undefined as number | undefined,
  memory: undefined as number | undefined,
};
export const me = (): Account | undefined => state.accounts.find((a) => a.active);
/** The names repositories, jobs and collections can be made under. */
export const namespaces = (): string[] => { const a = me(); return a ? [a.name, ...a.orgs.map((o) => o.name)] : []; };
export const running = (): Download[] => state.downloads.filter((d) => d.state === 'running' || d.state === 'waiting');
export const webBase = (): string => (state.config?.hosts.hub ?? 'https://huggingface.co').replace(/\/+$/, '');

export async function readAccounts(): Promise<void> {
  const h = hub();
  if (h) { const r = await h.accounts(); state.accounts = r.accounts; state.canSave = r.canSave; }
  state.ready = true;
  redraw();
}
export async function readConfig(): Promise<void> { state.config = await hub()?.config(); redraw(); }

/** Programs this app is fetching for itself right now. */
export interface Helper { id: string; name: string; step: string; done: number; total: number }
let helpers: Helper[] = [];
export const bringing = (): Helper[] => helpers;

const listeners = new Set<(e: any) => void>();
export const onStream = (fn: (e: any) => void): (() => void) => { listeners.add(fn); return () => listeners.delete(fn); };
const uploadListeners = new Set<(e: any) => void>();
export const onUpload = (fn: (e: any) => void): (() => void) => { uploadListeners.add(fn); return () => uploadListeners.delete(fn); };

export function startState(): void {
  hub()?.on?.('go', (href: unknown) => { if (typeof href === 'string' && href.startsWith('#/')) location.hash = href; });
  const h = hub();
  if (!h) { state.ready = true; return; }
  void readAccounts();
  void readConfig();
  void h.downloads().then((d) => { state.downloads = d.list; state.free = d.free; state.memory = d.memory; redraw(); });
  // The room on the drive changes while something comes in, and by what other programs do.
  const room = () => { if (!document.hidden) void h.downloads().then((d) => { if (d.free !== state.free) { state.free = d.free; redraw(); } }, () => {}); };
  setInterval(room, 60_000); let looked = 0; h.on('downloads', () => { if (Date.now() - looked > 5000) { looked = Date.now(); room(); } });
  h.on('downloads', (e: { list: Download[] }) => {
    const before = new Map(state.downloads.map((d) => [d.id, d.state]));
    if (state.ready && e.list.some((d) => !before.has(d.id) && !d.ended)) { const at = pressed(); burst(at.x, at.y, 8, 0.5); }
    state.downloads = e.list;
    came(e.list.reduce((n, d) => n + (d.state === 'running' ? d.speed : 0), 0), e.list.some((d) => d.state === 'running'));
    for (const d of e.list) {
      if (d.state === 'failed' && before.get(d.id) !== 'failed') { notifications.add({ source: 'action', tone: 'error', title: `${d.repo} could not be downloaded`, detail: d.error, href: '#/local/downloads' }); moment('failed', d.repo, tp('Could not be downloaded', '下載唔到')); }
    }
    workChanged();
    const l = location.hash;
    if (/^#\/(local|home|hub|confusion|activity)/.test(l) || !l || [...before.values()].join() !== e.list.map((d) => d.state).join()) redraw();
  });
  h.on('helper', (l: Helper[]) => { helpers = l; workChanged(); redraw(); });
  h.on('downloaded', (d: Download) => { notifications.add({ source: 'action', tone: 'info', title: `${d.repo} is downloaded`, href: '#/local/downloads' }); refresh('cache', true); moment('downloaded', d.repo, tp('On this computer now', '喺呢部電腦喇')); offerNext({ op: 'download', type: d.type, repo: d.repo }); });
  h.on('account', () => { void readAccounts().then(() => refresh()); });
  h.on('stream', (e) => { for (const l of listeners) l(e); });
  h.on('upload', (e) => { for (const l of uploadListeners) l(e); });
}
