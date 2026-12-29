// Right now: everything that runs, waits, broke or ended since the app opened, on one page, with how busy this
// computer is. The bar at the foot shows the same work in short on every other page.
import { nothing, TemplateResult } from 'lit';
import { html } from '../words';
import { btn, icon, iconBtn } from '../c';
import { tp } from '../i18n';
import { redraw } from '../load';
import { liveChart } from '../live-chart';
import { scale } from '../hub/lines';
import { Job, jobs } from '../jobs';
import { allWork, meter, percent, Work } from '../workbar';
import { state } from '../hub/state';
import { Download, hub } from '../hub/api';
import { bytes } from '../hub/format';
import { formatTime, toast } from '../ui';
import { empty, pageHeader, when } from './parts';

interface Reading { at: number; cpu?: number; memory: number; total: number; net: number }
const readings: Reading[] = [];
let last: { busy: number; all: number } | undefined, going = false;
const here = () => location.hash.startsWith('#/activity') && !document.hidden;
/** One reading every two seconds, by one loop at most, and only while this page is looked at. */
async function watch(): Promise<void> {
  if (going || !here()) return;
  going = true;
  try {
    while (here()) {
      const r = await hub()?.computer?.().catch(() => undefined);
      if (!r) break;
      const all = last ? r.all - last.all : 0;
      readings.push({ at: Date.now(), cpu: last && all > 0 ? Math.max(0, Math.min(1, (r.busy - last.busy) / all)) : undefined, memory: r.memory - r.free, total: r.memory, net: state.downloads.reduce((n, d) => n + (d.state === 'running' ? d.speed : 0), 0) });
      if (readings.length > 150) readings.shift();
      last = r; redraw();
      await new Promise((ok) => setTimeout(ok, 2000));
    }
  } finally { going = false; last = undefined; }
}
if (typeof document === 'object') document.addEventListener('visibilitychange', () => void watch());

const clock = (m: string) => formatTime(Number(m), { date: false, seconds: true, zone: false });
function computer(): TemplateResult {
  const r = readings.at(-1), seen = readings.filter((x) => x.cpu !== undefined), whole = (v: number) => `${Math.round(v * 100)}%`;
  const facts: [string, string][] = r ? [[tp('Processor', '處理器'), r.cpu === undefined ? '…' : whole(r.cpu)], [tp('Memory', '記憶體'), tp(`${bytes(r.memory)} of ${bytes(r.total)}`, `${bytes(r.total)} 入面用咗 ${bytes(r.memory)}`)], [tp('Coming in', '下載緊'), `${r.net ? bytes(r.net) : '0 B'}/s`], [tp('Free on the drive', '磁碟仲有'), bytes(state.free)]] : [];
  return html`<section class="card"><h2>${icon('memory')}${tp('How this computer is doing', '呢部電腦點呀')}</h2>
    ${r ? html`<dl class="h-facts">${facts.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>` : html`<p class="muted">${hub() ? tp('Taking the first reading.', '讀緊第一次。') : tp('The desktop app can read this.', '桌面版先讀到。')}</p>`}
    ${seen.length > 2 ? liveChart({ marks: seen.map((x) => String(x.at)), series: [{ name: tp('Processor', '處理器'), values: seen.map((x) => x.cpu) }], label: tp('How busy the processor is', '處理器有幾忙'), value: whole, scale: (v) => scale(v, true), place: clock, placeName: tp('Time', '時間'), height: 110, newest: seen.at(-1)!.at, oldAfter: 10_000 }) : nothing}</section>`;
}

const act = (p: Promise<{ ok: boolean; error?: string }> | undefined) => void p?.then((r) => { if (!r.ok) toast(r.error ?? '', { tone: 'error' }); redraw(); });
const goTo = (href?: string) => (href ? html`<a class="h-go" href=${href}>${tp('Show', '睇')}</a>` : nothing);

const STEP: Record<string, string> = { 'Asked Hugging Face': '問咗 Hugging Face', 'Asked the app': '問咗程式', 'Asked this computer': '叫咗呢部電腦做', 'Asked this computer to start it': '叫咗呢部電腦開', 'The program started': '程式開咗', 'Sending the files': '送緊檔案', 'Fetching the files': '攞緊檔案', 'Asked the first questions': '問咗頭幾條', 'Reading the data': '讀緊數據', 'Started with the first file': '由第一個檔開始', Finished: '做好', Failed: '失敗' };
const stepWords = (s: string) => (s.startsWith('Asked ') && !STEP[s] ? tp(s, `問咗 ${s.slice(6)}`) : tp(s, STEP[s] ?? s));
/** What a job has done and is doing, from its own steps. */
const steps = (w: Work): TemplateResult | typeof nothing => {
  const j = w.id.startsWith('j:') ? jobs.all().find((x) => `j:${x.id}` === w.id) : undefined;
  return j && j.steps.length > 1 ? html`<ol class="h-did">${j.steps.map((s, i) => html`<li>${icon(i < j.steps.length - 1 ? 'check' : 'schedule')}${stepWords(s.label)}</li>`)}</ol>` : nothing;
};
const runningRow = (w: Work): TemplateResult => html`<li class="h-going" data-key=${w.id}><div class="row"><span class="h-shape tone">${icon(w.icon)}</span><span class="f1"><strong data-user-text>${w.title}</strong><small class="muted" data-user-text>${w.detail ?? tp('Working', '做緊')}</small></span><b>${percent(w)}</b>${goTo(w.href)}
  ${w.pause ? iconBtn('pause', `${tp('Pause', '暫停')}: ${w.title}`, w.pause) : nothing}${w.stop ? iconBtn('stop', `${tp('Stop', '停')}: ${w.title}`, w.stop) : nothing}</div>${meter(w)}${steps(w)}</li>`;

interface Broken { key: string; title: string; why: string; href?: string; again?: () => void; forget: () => void }
function broken(): Broken[] {
  const files = state.downloads.filter((d) => d.state === 'failed').map((d): Broken => ({ key: `d:${d.id}`, title: d.repo, why: d.error ?? '', href: '#/local/downloads', again: () => act(hub()?.resumeDownload(d.id)), forget: () => act(hub()?.removeDownload(d.id)) }));
  return [...files, ...jobs.failed().map((j): Broken => ({ key: `j:${j.id}`, title: j.more?.name ?? j.title, why: j.error ?? '', href: j.more?.href, again: j.more?.again ? () => { jobs.forget(j.id); void j.more!.again!(); redraw(); } : undefined, forget: () => { jobs.forget(j.id); redraw(); } }))];
}
const paused = (d: Download) => html`<li data-key=${`p:${d.id}`}><span class="h-shape">${icon('pause')}</span><span class="f1"><strong data-user-text>${d.repo}</strong><small class="muted">${bytes(d.done)} / ${bytes(d.total)}</small></span>${btn(tp('Go on', '繼續'), () => act(hub()?.resumeDownload(d.id)), { kind: 'tonal', icon: 'play_arrow' })}</li>`;
const ended = (j: Job) => html`<li data-key=${`e:${j.id}`}><span class="h-shape tone">${icon('check')}</span><span class="f1"><strong data-user-text>${j.more?.name ?? j.title}</strong><small class="muted">${when(j.ended!)}</small></span>${goTo(j.more?.href)}</li>`;

const STARTS: [string, string, [string, string]][] = [['#/local/downloads', 'download', ['Download something', '下載嘢']], ['#/chat/new', 'forum', ['Ask a model', '問模型']], ['#/train/guide', 'school', ['Teach a model', '教模型']], ['#/tools/converter', 'sync_alt', ['Convert files', '轉檔案']], ['#/publish', 'upload', ['Publish something', '發佈嘢']]];

export function activityView(): TemplateResult {
  setTimeout(() => void watch(), 0);
  const all = allWork(), on = all.filter((w) => !w.waiting && !w.held), next = all.filter((w) => w.waiting), bad = broken(), held = state.downloads.filter((d) => d.state === 'paused'), done = jobs.done(), files = state.downloads.filter((d) => d.state === 'done'), can = on.filter((w) => w.pause);
  const said = on.length ? tp(on.length === 1 ? '1 thing is running. You can keep working.' : `${on.length} things are running. You can keep working.`, `${on.length} 樣嘢做緊，你可以繼續做其他嘢。`) : tp('Nothing is running.', '而家冇嘢做緊。');
  return html`${pageHeader(tp('Right now', '而家'), `${said}${bad.length ? ` ${tp(bad.length === 1 ? '1 needs a look.' : `${bad.length} need a look.`, `${bad.length} 樣要你睇吓。`)}` : ''}`, can.length ? btn(tp('Pause all downloads', '暫停晒啲下載'), () => { for (const w of can) w.pause!(); }, { kind: 'tonal', icon: 'pause' }) : undefined)}
    <div class="h-two-col"><div class="h-main">
      <section class="card"><h2>${icon('swap_horiz')}${tp('Running', '做緊')}</h2>${on.length ? html`<ul class="h-runs">${on.map(runningRow)}</ul>` : empty(tp('Whatever you start shows here with its progress, and goes on while you do something else.', '你開始嘅嘢會喺度見到進度，你可以同時做其他嘢。'), 'swap_horiz')}</section>
      <section class="card"><div class="row sb"><h2>${icon('check')}${tp('Finished since the app opened', '開咗程式之後做好嘅')}</h2>${done.length ? btn(tp('Clear', '清走'), () => { jobs.forget('done'); redraw(); }, { kind: 'text' }) : nothing}</div>
        ${done.length || files.length ? html`<ul class="h-plain-list">${done.map(ended)}${files.map((d) => html`<li data-key=${`f:${d.id}`}><span class="h-shape tone">${icon('download')}</span><span class="f1"><strong data-user-text>${d.repo}</strong><small class="muted">${tp('Downloaded', '下載咗')}, ${bytes(d.total)}</small></span>${btn(tp('Open the folder', '打開資料夾'), () => act(hub()?.openDownload(d.id)), { kind: 'text' })}</li>`)}</ul>` : html`<p class="muted">${tp('Nothing yet.', '暫時未有。')}</p>`}</section>
    </div><aside class="h-side">
      ${bad.length ? html`<section class="card h-broke"><div class="row sb"><h2>${icon('warning')}${tp('Something broke', '有嘢壞咗')}</h2>${jobs.failed().length > 1 ? btn(tp('Clear', '清走'), () => { jobs.forget('failed'); redraw(); }, { kind: 'text' }) : nothing}</div><ul class="h-plain-list">${bad.map((b) => html`<li data-key=${b.key}><span class="f1"><strong data-user-text>${b.title}</strong><small data-user-text>${b.why}</small><span class="row wrap">${b.again ? btn(tp('Try again', '再試'), b.again, { kind: 'tonal', icon: 'refresh' }) : nothing}${b.href ? html`<a class="h-go" href=${b.href}>${tp('Go there', '去嗰度')}</a>` : nothing}</span></span>${iconBtn('close', `${tp('Take it off the list', '由清單拎走')}: ${b.title}`, b.forget)}</li>`)}</ul></section>` : nothing}
      <section class="card"><h2>${icon('playlist_add')}${tp('Next in line', '排緊隊')}</h2>${next.length || held.length ? html`<ol class="h-plain-list">${next.map((w, i) => html`<li data-key=${w.id}><b>${i + 1}</b><span class="f1"><strong data-user-text>${w.title}</strong><small class="muted">${tp('Waits for its turn', '等緊輪到佢')}</small></span>${w.stop ? iconBtn('close', `${tp('Take it off the list', '由清單拎走')}: ${w.title}`, w.stop) : nothing}</li>`)}${held.map(paused)}</ol>` : html`<p class="muted">${tp('Nothing waits. Start the next thing whenever you like.', '冇嘢等緊，隨時可以開始下一樣。')}</p>`}
        <div class="h-links">${STARTS.map(([href, i, words]) => html`<a href=${href}>${icon(i)}${tp(...words)}</a>`)}</div></section>
      ${computer()}</aside></div>`;
}
