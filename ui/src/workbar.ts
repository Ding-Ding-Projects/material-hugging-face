// Everything that is running or waiting, on every page: a bar at the foot that names each piece with its progress,
// and a panel with all of it. Work goes on while a person does something else, so it must be seen from anywhere.
import { nothing, TemplateResult } from 'lit';
import { html } from './words';
import { icon, iconBtn, plain } from './c';
import { tp } from './i18n';
import { redraw } from './load';
import { workChanged } from './work-news';
import { jobs } from './jobs';
import { bringing, state, me } from './hub/state';
import { hub } from './hub/api';
import { bytes } from './hub/format';
import { theBuild } from './build';
import { formatTime } from './ui';

export interface Work { id: string; icon: string; title: string; detail?: string; share?: number; waiting?: boolean; href?: string; pause?: () => void; stop?: () => void }
type Source = () => Work[];
const sources = new Map<string, Source>();
/** A part of the app says here what it has going. It is asked on every redraw. */
export const provide = (name: string, source: Source): void => { sources.set(name, source); };
export const allWork = (): Work[] => [...sources.values()].flatMap((s) => s());

const act = (p: Promise<unknown> | undefined) => void p?.then(redraw, redraw);
provide('downloads', () => state.downloads.filter((d) => d.state === 'running' || d.state === 'waiting').map((d): Work => ({
  id: `d:${d.id}`, icon: 'download', title: d.repo, waiting: d.state === 'waiting', share: d.total ? d.done / d.total : undefined, href: '#/local/downloads',
  detail: d.state === 'waiting' ? undefined : `${bytes(d.done)} / ${bytes(d.total)}${d.speed ? `, ${bytes(d.speed)}/s` : ''}`, pause: () => act(hub()?.pauseDownload(d.id)),
})));

const STEPS: Record<string, string> = { Starting: '開始緊', Downloading: '下載緊', Unpacking: '解壓緊', Installing: '安裝緊', 'Waiting for Docker. Accept its terms in its own window if it asks.': '等緊 Docker。如果佢問，喺佢個視窗接受條款。' };
provide('helpers', () => bringing().map((h): Work => ({ id: `b:${h.id}`, icon: 'download', title: h.name, share: h.total ? h.done / h.total : undefined, detail: [tp(h.step, STEPS[h.step] ?? h.step), h.total ? `${bytes(h.done)} / ${bytes(h.total)}` : ''].filter(Boolean).join(', ') })));

// Everything else that takes longer than a moment. Short ones would only flicker.
const MOMENT = 700;
provide('jobs', () => jobs.all().filter((j) => !j.more?.listed && (j.state === 'queued' || (j.state === 'running' && Date.now() - j.started >= MOMENT))).map((j): Work => ({
  id: `j:${j.id}`, icon: j.more?.icon ?? 'settings', title: j.more?.name ?? j.title, waiting: j.state === 'queued', share: j.more?.share, detail: j.more?.detail, href: j.more?.href, stop: j.more?.stop,
})));
jobs.subscribe(() => { workChanged(); if (jobs.running().some((j) => !j.more?.listed && Date.now() - j.started < MOMENT)) setTimeout(workChanged, MOMENT + 20); });

let open = false;
export const meter = (w: Work): TemplateResult => html`<span class="work-meter ${w.share === undefined ? 'unsure' : ''}" role="progressbar" aria-label=${w.title} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${w.share === undefined ? nothing : Math.round(w.share * 100)} style=${w.share === undefined ? nothing : `--share:${Math.round(Math.min(1, w.share) * 100)}%`}><i style=${w.share === undefined ? '' : `width:${Math.max(2, Math.min(100, w.share * 100))}%`}></i></span>`;
export const percent = (w: Work) => (w.share === undefined ? '' : `${Math.round(w.share * 100)}%`);
const buttons = (w: Work): TemplateResult => html`${w.pause ? iconBtn('pause', `${tp('Pause', '暫停')}: ${w.title}`, w.pause) : nothing}${w.stop ? iconBtn('stop', `${tp('Stop', '停')}: ${w.title}`, w.stop) : nothing}`;
const name = (w: Work): TemplateResult => (w.href ? html`<a href=${w.href} data-user-text>${w.title}</a>` : html`<span data-user-text>${w.title}</span>`);
const row = (w: Work): TemplateResult => html`<li data-key=${w.id}>${plain() ? nothing : icon(w.icon)}<div class="work-text">${name(w)}<small>${w.waiting ? tp('Waits for its turn', '等緊輪到佢') : w.detail ?? tp('Working', '做緊')}</small>${w.waiting ? nothing : meter(w)}</div><b>${percent(w)}</b>${buttons(w)}</li>`;

export function workBar(narrow: boolean): TemplateResult | typeof nothing {
  const all = allWork(), on = all.filter((w) => !w.waiting), next = all.filter((w) => w.waiting);
  if (!all.length) { open = false; return nothing; }
  const words = [on.length ? tp(`${on.length} running`, `${on.length} 個做緊`) : '', next.length ? tp(`${next.length} waiting`, `${next.length} 個等緊`) : ''].filter(Boolean).join(tp(', ', '，'));
  const few = narrow ? [] : on.slice(0, 4);
  return html`<section class="work" aria-label=${tp('Work going on', '做緊嘅嘢')}>
    ${open ? html`<div class="work-panel"><div><h2>${tp('Running now, you can keep working', '做緊，你可以繼續做其他嘢')}</h2>${on.length ? html`<ul>${on.map(row)}</ul>` : html`<p class="muted">${tp('Nothing runs right now.', '而家冇嘢行緊。')}</p>`}</div>
      <div><h2>${tp('Next in line', '排緊隊')}</h2>${next.length ? html`<ul>${next.map(row)}</ul>` : html`<p class="muted">${tp('Nothing waits. Start the next thing whenever you like.', '冇嘢等緊，隨時可以開始下一樣。')}</p>`}<p><a href="#/activity">${tp('Open the whole page', '打開成頁')}</a></p></div></div>` : nothing}
    <div class="work-row"><button class="work-more" aria-expanded=${String(open)} @click=${() => { open = !open; workChanged(); }}>${plain() ? nothing : icon('swap_horiz')}<span>${words}</span>${plain() ? nothing : icon(open ? 'keyboard_arrow_down' : 'keyboard_arrow_up')}</button>
      ${few.map((w) => html`<div class="work-one" data-key=${w.id}>${plain() ? nothing : icon(w.icon)}<div class="work-text"><span class="work-name">${name(w)}<b>${percent(w)}</b></span>${meter(w)}</div>${buttons(w)}</div>`)}</div></section>`;
}

const build = () => { const b = theBuild(); return b ? tp(`Version ${b.version}${b.changed ? `, updated ${formatTime(Date.parse(b.changed), { seconds: true })}` : ''}`, `版本 ${b.version}${b.changed ? `，${formatTime(Date.parse(b.changed), { seconds: true })} 更新` : ''}`) : tp('Version', '版本'); };
/** The thin line under everything: who is signed in, what goes on, and which version this is. */
export function statusLine(): TemplateResult {
  const who = me(), downs = allWork().filter((w) => w.icon === 'download' && !w.waiting).length;
  return html`<footer class="status-line"><span class=${who ? 'on' : ''}>${who ? tp(`Connected as ${who.name}`, `用緊 ${who.name}`) : tp('No account yet', '未有戶口')}</span>
    ${downs ? html`<a href="#/local/downloads">${tp(downs === 1 ? '1 download' : `${downs} downloads`, `${downs} 個下載`)}</a>` : nothing}
    <i></i>${state.free === undefined ? nothing : html`<span>${tp(`${bytes(state.free)} free`, `仲有 ${bytes(state.free)}`)}</span>`}<a href="#/updates">${build()}</a></footer>`;
}
