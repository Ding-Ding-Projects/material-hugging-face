// The rows of a dataset: any split, search, a filter, sorting and the figures of each column.
import { nothing, svg, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, iconBtn, select, textField } from '../c';
import { load, redraw } from '../load';
import { openModal } from '../modal';
import { exportData } from '../exports';
import { t } from '../i18n';
import { get, WHY_NO_HUB, hub } from './api';
import { count, bytes } from './format';
import { empty } from '../views/parts';
import { chooseRows } from './rows';
import { me } from './state';

const PAGE = 50;
interface View { config?: string; split?: string; offset: number; search: string; typed: string; where: string; whereTyped: string; order: string; stats: boolean }
const views = new Map<string, View>();
const cell = (v: any): TemplateResult | string => {
  if (v === null || v === undefined) return html`<i class="muted">null</i>`;
  if (typeof v === 'object' && typeof v.src === 'string') return /\.(wav|mp3|flac|ogg)(\?|$)/i.test(v.src) || v.type?.startsWith?.('audio') ? html`<audio controls preload="none" src=${v.src}></audio>` : html`<img src=${v.src} alt="" loading="lazy" referrerpolicy="no-referrer">`;
  if (Array.isArray(v) && v[0]?.src) return html`${v.slice(0, 2).map((x) => (String(x.type).startsWith('audio') ? html`<audio controls preload="none" src=${x.src}></audio>` : html`<img src=${x.src} alt="" loading="lazy">`))}`;
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > 220 ? `${s.slice(0, 220)}…` : s;
};
function openRow(row: Record<string, unknown>, n: number): void {
  openModal((m) => html`<div class="sheet-head"><h2>${say`Row ${n}`}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => m.close()}>×</button></div><dl class="h-row-full">${Object.entries(row).map(([k, v]) => html`<dt>${k}</dt><dd>${typeof v === 'object' && v && ('src' in v || (Array.isArray(v) && v[0]?.src)) ? cell(v) : typeof v === 'string' ? v : JSON.stringify(v, null, 2)}</dd>`)}</dl>`, { label: say`Row ${n}`, className: 'sheet wide' });
}
function bars(h: { hist: number[]; bin_edges: (number | string)[] }): TemplateResult {
  const top = Math.max(...h.hist, 1);
  return html`<svg class="h-bars" viewBox="0 0 ${h.hist.length * 10} 40" preserveAspectRatio="none" role="img" aria-label=${say('How the values are spread')}>${h.hist.map((n, i) => svg`<rect x=${i * 10} y=${40 - (n / top) * 38} width="8" height=${Math.max(1, (n / top) * 38)} rx="1.5"><title>${h.bin_edges[i]} to ${h.bin_edges[i + 1]}: ${n}</title></rect>`)}</svg>`;
}
const short = (n: unknown) => (typeof n === 'number' ? (Number.isInteger(n) ? String(n) : n.toPrecision(3)) : String(n ?? ''));
function figures(s: any): TemplateResult {
  const x = s.column_statistics ?? {};
  const words = Object.entries(x.frequencies ?? {}).sort((a: any, b: any) => b[1] - a[1]).slice(0, 6) as [string, number][];
  return html`<li class="card"><div class="row sb"><strong>${s.column_name}</strong><span class="label-chip">${String(s.column_type).replace(/_/g, ' ')}</span></div>${x.histogram ? bars(x.histogram) : nothing}${words.length ? html`<ul class="h-freq">${words.map(([k, n]) => html`<li><span>${k}</span><meter min="0" max=${words[0][1]} value=${n}></meter><small>${count(n)}</small></li>`)}</ul>` : nothing}
    <p class="muted">${[x.min !== undefined && say`from ${short(x.min)} to ${short(x.max)}`, x.mean !== undefined && say`average ${short(x.mean)}`, x.nan_count ? say`${count(x.nan_count)} empty` : false].filter(Boolean).join(', ')}</p></li>`;
}

export function viewerView(id: string): TemplateResult {
  if (!hub()) return empty(WHY_NO_HUB);
  let v = views.get(id);
  if (!v) views.set(id, (v = { offset: 0, search: '', typed: '', where: '', whereTyped: '', order: '', stats: false }));
  const view = v;
  const set = (c: Partial<View>) => { Object.assign(view, { offset: 0 }, c); redraw(); };
  return load(`viewer:${id}:splits`, () => get('viewer.splits', { dataset: id }), ({ splits }: { splits: { config: string; split: string }[] }) => {
    if (!splits?.length) return empty(say('This dataset has no rows that can be shown.'), 'table_rows');
    const configs = [...new Set(splits.map((s) => s.config))];
    const config = view.config ?? configs[0];
    const mine = splits.filter((s) => s.config === config).map((s) => s.split);
    const split = view.split && mine.includes(view.split) ? view.split : mine[0];
    const base = { dataset: id, config, split };
    const key = `viewer:${id}:${config}:${split}:${view.offset}:${view.search}:${view.where}:${view.order}`;
    const rows = () => (view.search ? get('viewer.search', { ...base, query: view.search, offset: view.offset, length: PAGE }) : view.where || view.order ? get('viewer.filter', { ...base, where: view.where, orderby: view.order, offset: view.offset, length: PAGE }) : get('viewer.rows', { ...base, offset: view.offset, length: PAGE }));
    return html`<div class="row wrap h-find">${configs.length > 1 ? select(say('Subset'), config, configs.map((c): [string, string] => [c, c]), (c) => set({ config: c, split: undefined }), 'viewer-config') : nothing}${select(say('Split'), split, mine.map((s): [string, string] => [s, s]), (s) => set({ split: s }), 'viewer-split')}
      <form class="row f1" @submit=${(e: Event) => { e.preventDefault(); set({ search: view.typed, where: '', whereTyped: '' }); }}>${textField(say('Search the rows'), view.typed, (x) => { view.typed = x; if (!x && view.search) set({ search: '' }); }, { id: 'viewer-search' })}${iconBtn('search', say('Search the rows'), () => set({ search: view.typed, where: '', whereTyped: '' }))}</form>
      <form class="row f1" @submit=${(e: Event) => { e.preventDefault(); set({ where: view.whereTyped, search: '', typed: '' }); }}>${textField(say('Only rows where'), view.whereTyped, (x) => { view.whereTyped = x; if (!x && view.where) set({ where: '' }); }, { placeholder: '"score">0.5', id: 'viewer-where' })}${iconBtn('filter_alt', say('Filter the rows'), () => set({ where: view.whereTyped, search: '', typed: '' }))}</form>
      ${btn(view.stats ? say('Hide the figures') : say('Figures of each column'), () => { view.stats = !view.stats; redraw(); }, { kind: 'tonal', icon: 'bar_chart' })}${me() ? btn(say('Change rows'), () => void chooseRows(id, async () => ((await get('repo.info', { repo_type: 'dataset', repo_id: id })).siblings ?? []).map((f: any) => f.rfilename)), { kind: 'text', icon: 'table_edit' }) : nothing}</div>
    ${view.stats ? load(`viewer:${id}:${config}:${split}:stats`, () => get('viewer.statistics', base), (s: any) => html`<ul class="h-grid small">${s.statistics.map(figures)}</ul>`) : nothing}
    ${load(key, rows, (d: any) => {
      const cols: { name: string; type: any }[] = d.features ?? [];
      const last = Math.min(view.offset + PAGE, d.num_rows_total);
      const sorted = (name: string) => (view.order === `"${name}"` ? 'ascending' : view.order === `"${name}" DESC` ? 'descending' : 'none');
      return html`<div class="h-table rows"><table><thead><tr><th scope="col">#</th>${cols.map((c) => html`<th scope="col" aria-sort=${sorted(c.name)}><button @click=${() => set({ order: sorted(c.name) === 'none' ? `"${c.name}"` : sorted(c.name) === 'ascending' ? `"${c.name}" DESC` : '', search: '', typed: '' })} title=${say('Sort by this column')}>${c.name}<small>${c.type?.dtype ?? c.type?._type ?? 'list'}</small></button></th>`)}</tr></thead>
        <tbody>${d.rows.map((r: any) => html`<tr><th scope="row"><button @click=${() => openRow(r.row, r.row_idx + 1)} title=${say('Open the whole row')}>${r.row_idx + 1}</button></th>${cols.map((c) => html`<td>${cell(r.row[c.name])}</td>`)}</tr>`)}</tbody></table></div>
        <div class="row wrap sb"><span class="muted" role="status">${d.num_rows_total ? say`Rows ${view.offset + 1} to ${last} of ${d.num_rows_total.toLocaleString('en')}` : say('No row matches.')}${d.partial ? html` ${say('Only the first part of this dataset is ready to browse.')}` : nothing}</span>
        <span class="row">${iconBtn('first_page', say('First page'), () => { view.offset = 0; redraw(); }, view.offset === 0)}${iconBtn('chevron_left', say('Page before'), () => { view.offset = Math.max(0, view.offset - PAGE); redraw(); }, view.offset === 0)}${iconBtn('chevron_right', say('Next page'), () => { view.offset += PAGE; redraw(); }, last >= d.num_rows_total)}${iconBtn('last_page', say('Last page'), () => { view.offset = Math.floor((d.num_rows_total - 1) / PAGE) * PAGE; redraw(); }, last >= d.num_rows_total)}${btn(say('Export these rows'), () => exportData(`${id.split('/').pop()}-${split}`, d.rows.map((r: any) => r.row)), { kind: 'text', icon: 'download' })}</span></div>`;
    })}
    ${load(`viewer:${id}:size`, () => get('viewer.size', { dataset: id }), (s: any) => html`<p class="muted">${say`${count(s.size?.dataset?.num_rows)} rows, ${bytes(s.size?.dataset?.num_bytes_original_files)} of files`}</p>`)}`;
  });
}
