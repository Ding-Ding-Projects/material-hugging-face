// Every design of the app and of this site: look, filter, choose several and take them along.
import { nothing, TemplateResult } from 'lit';
import { html } from '@app/words';
import { tp } from '@app/i18n';
import { btn, iconBtn, select } from '@app/c';
import { redraw } from '@app/load';
import { newSearch, searchBox, filterBy } from '@app/regex/search-box';
import { Selection, bulkBar, rowCheck } from '@app/records/selection';
import { exportData, download } from '@app/exports';
import { zip } from '@app/records/zip';
import { jobs } from '@app/jobs';
import { toast } from '@app/ui';
import { cantonese } from '@app/cantonese';
import { openModal } from '@app/modal';
import { pageHeader, empty } from '@app/views/parts';
import { withSite, Design, mb } from './site';
// @ts-ignore: a plain script shared with the start page
import { parts, html as alone, svg } from '../src/export.js';

const search = newSearch(), chosen = new Selection();
let group = '', many = 12;
const name = (d: Design) => (cantonese() ? d.tYue : d.t), part = (d: Design) => (cantonese() ? d.gYue : d.g);
const kept = new Map<string, Promise<string>>();
const b64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(b); });
const grab = (p: string): Promise<string> => { let x = kept.get(p); if (!x) { x = fetch(`../${p}`).then((r) => { if (!r.ok) throw new Error(p); return /woff2$/.test(p) ? r.blob().then(b64) : r.text(); }); x.catch(() => kept.delete(p)); kept.set(p, x); } return x; };
export async function fileOf(d: Design, kind: 'html' | 'svg'): Promise<string> { const p = await parts(await grab(`designs/${d.id}.html`), grab); return kind === 'svg' ? svg(p, true) : alone(p); }

export async function take(list: Design[], kind: 'html' | 'svg'): Promise<void> {
  const title = list.length === 1 ? name(list[0]) : tp(`${list.length} designs`, `${list.length} 個設計`), job = jobs.start('Export', title, [], { name: title, icon: 'download', href: '#/designs' });
  try {
    const files: { name: string; text: string }[] = [];
    for (const d of list) { files.push({ name: `${d.file}.${kind}`, text: await fileOf(d, kind) }); await new Promise((r) => setTimeout(r)); }
    if (files.length === 1) download(files[0].name, files[0].text, kind === 'svg' ? 'image/svg+xml' : 'text/html');
    else { const z = zip(files); download('designs.zip', z, 'application/zip'); }
    jobs.finish(job); toast(tp(`Saved ${title}`, `存咗 ${title}`));
  } catch { jobs.fail(job, 'A file of the design could not be read'); toast(tp('A file could not be read. Check the connection and try again.', '有個檔讀唔到，睇下網絡再試。'), { tone: 'error', action: tp('Try again', '再試'), onAction: () => void take(list, kind) }); }
}
const frame = (d: Design, wide: number, tall: number): TemplateResult => { const s = wide / d.w; return html`<span class="wd-pic" style="width:${wide}px;height:${tall}px"><iframe src="../designs/${d.id}.html" title=${name(d)} loading="lazy" tabindex="-1" scrolling="no" style="width:${d.w}px;height:${Math.min(d.h, Math.ceil(tall / s))}px;transform:scale(${s})"></iframe></span>`; };
/** One to a row on a phone, 272 pixels elsewhere. */
const across = () => (innerWidth <= 700 ? Math.min(420, innerWidth - 56) : 272);
export const card = (d: Design): TemplateResult => html`<button class="wd-open" @click=${() => look(d)}>${frame(d, across(), Math.round(across() * .655))}<strong>${name(d)}</strong><small class="muted">${part(d)}</small></button>`;
function look(d: Design): void {
  const w = Math.min(d.w, Math.max(280, Math.min(1100, innerWidth - 64)));
  openModal((m) => html`<div class="sheet-head"><h2>${name(d)}</h2>${iconBtn('close', tp('Close', '關閉'), () => m.close())}</div><div class="wd-big">${frame(d, w, Math.round(d.h * w / d.w))}</div>
    <div class="row wrap">${btn(tp('Save as a page', '存做網頁'), () => void take([d], 'html'), { icon: 'download' })}${btn(tp('Save as a picture', '存做圖'), () => void take([d], 'svg'), { kind: 'tonal', icon: 'image' })}<a href="../designs/${d.id}.html" target="_blank" rel="noopener">${tp('Open alone', '單獨打開')}</a></div>`, { label: name(d), className: 'sheet wd-sheet' });
}
export const designsView = (): TemplateResult => withSite((s) => {
  const groups = [...new Map(s.designs.map((d) => [d.g, part(d)]))], base = s.designs.filter((d) => !group || d.g === group);
  const { items, error } = filterBy(search, base, (d) => `${d.t} ${d.tYue} ${d.g} ${d.gYue}`, redraw), shown = items.slice(0, many), ids = shown.map((d) => d.id);
  return html`${pageHeader(tp('Designs', '設計'), tp(`${s.designs.length} designs of the app and of this site. Take any of them with you.`, `個程式同呢個網站嘅 ${s.designs.length} 個設計，任你攞走。`), html`<a class="wd-link" href="../designs/all-designs.zip" download>${tp(`Everything in one zip, ${mb(s.zip)}`, `全部一個 zip，${mb(s.zip)}`)}</a>`)}
    <div class="wd-filter">${searchBox({ label: tp('Find a design', '搵設計'), state: search, onChange: () => { many = 12; redraw(); }, id: 'designs-search' })}${select(tp('Part of the app', '程式邊部分'), group, [['', tp('Every part', '所有部分')], ...groups], (v) => { group = v; many = 12; redraw(); }, 'designs-group')}</div>
    ${bulkBar({ sel: chosen, page: shown, matches: items, idOf: (d) => d.id, title: name, update: redraw, actions: [
      { id: 'pages', label: tp('Save as pages', '存做網頁'), icon: 'download', run: (l) => take(l, 'html') }, { id: 'pictures', label: tp('Save as pictures', '存做圖'), icon: 'image', run: (l) => take(l, 'svg') },
      { id: 'list', label: tp('Export the list', '匯出清單'), icon: 'table', run: (l) => exportData('designs', l.map((d) => ({ name: d.t, part: d.g, width: d.w, height: d.h, file: d.file }))) } ] })}
    ${!items.length && !error ? empty(tp('No design matches that.', '冇設計啱呢個字。'), 'dashboard_customize', btn(tp('Clear the search', '清除搜尋'), () => { search.text = ''; group = ''; redraw(); }, { kind: 'text' })) : nothing}
    <ul class="wd-grid">${shown.map((d) => html`<li data-m="design:${d.id}">${rowCheck(chosen, d.id, ids, name(d), redraw)}${card(d)}</li>`)}</ul>
    ${items.length > many ? html`<div class="row wrap wd-more">${btn(tp(`Show 12 more of ${items.length - many}`, `再睇 12 個，仲有 ${items.length - many} 個`), () => { many += 12; redraw(); }, { kind: 'tonal', icon: 'expand_more' })}</div>` : nothing}`;
});
