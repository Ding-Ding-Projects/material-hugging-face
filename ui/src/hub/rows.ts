// Changing the rows of a data file (CSV, TSV or JSON Lines) as a table. Rows that were not touched are
// written back exactly as they were, so a change shows as a small one in the history.
import { nothing, TemplateResult } from 'lit';
import { live as liveValue } from 'lit/directives/live.js';
import { html, say } from '../words';
import { btn, iconBtn, progress, textField, toggle } from '../c';
import { openModal } from '../modal';
import { confirm, toast } from '../ui';
import { t } from '../i18n';
import { newSearch, searchBox, filterBy } from '../regex/search-box';
import { RepoType } from './api';
import { me, namespaces } from './state';
import { readText } from './files';
import { send } from './upload';

export const ROWS = /\.(csv|tsv|jsonl|ndjson)$/i;
const MOST = 8 * 1024 * 1024;
export interface Row { cells: unknown[]; raw?: string; changed?: boolean; gone?: boolean; fresh?: boolean }
export interface Table { kind: 'csv' | 'jsonl'; sep: string; head: string; columns: string[]; rows: Row[]; eol: string; last: boolean }

/** Splits a CSV text into records, each with the text it was made from. */
export function records(text: string, sep: string): { cells: string[]; raw: string }[] {
  const out: { cells: string[]; raw: string }[] = [];
  let i = 0;
  while (i < text.length) {
    const from = i, cells: string[] = [];
    for (;;) {
      let v = '';
      if (text[i] === '"') {
        i++;
        while (i < text.length) { if (text[i] === '"') { if (text[i + 1] === '"') { v += '"'; i += 2; continue; } i++; break; } v += text[i++]; }
      }
      while (i < text.length && text[i] !== sep && text[i] !== '\n' && text[i] !== '\r') v += text[i++];
      cells.push(v);
      if (text[i] === sep) { i++; continue; }
      break;
    }
    out.push({ cells, raw: text.slice(from, i) });
    if (text[i] === '\r') i++;
    if (text[i] === '\n') i++;
  }
  return out;
}
export function readTable(path: string, text: string): Table {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n', last = /\n$/.test(text), body = text.replace(/^\uFEFF/, ''), bom = body === text ? '' : '\uFEFF';
  if (/\.(csv|tsv)$/i.test(path)) {
    const sep = /\.tsv$/i.test(path) ? '\t' : [',', ';', '\t'].map((s) => [s, records(body.slice(0, 5000), s)[0]?.cells.length ?? 0] as const).sort((a, b) => b[1] - a[1])[0][0];
    const [first, ...rest] = records(body, sep);
    if (!first) throw new Error(say('This file is empty.'));
    return { kind: 'csv', sep, head: bom + first.raw, columns: first.cells, rows: rest.filter((r) => r.raw).map((r) => ({ cells: r.cells, raw: r.raw })), eol, last };
  }
  const columns: string[] = [], at = new Map<string, number>(), rows: Row[] = [];
  body.split(/\r?\n/).forEach((raw, n) => {
    if (!raw.trim()) return;
    let v: any; try { v = JSON.parse(raw); } catch { throw new Error(say`Line ${n + 1} is not right, so the rows cannot be shown as a table.`); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(say`Line ${n + 1} is not right, so the rows cannot be shown as a table.`);
    const cells: unknown[] = [];
    for (const [k, x] of Object.entries(v)) { if (!at.has(k)) { at.set(k, columns.length); columns.push(k); } cells[at.get(k)!] = x; }
    rows.push({ cells, raw });
  });
  return { kind: 'jsonl', sep: '', head: bom, columns, rows, eol, last };
}
const quoted = (v: unknown, sep: string) => { const s = String(v ?? ''); return s.includes(sep) || /["\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function writeTable(x: Table): string {
  const line = (r: Row) => (r.raw !== undefined && !r.changed ? r.raw : x.kind === 'csv' ? x.columns.map((_c, i) => quoted(r.cells[i], x.sep)).join(x.sep) : JSON.stringify(Object.fromEntries(x.columns.map((c, i) => [c, r.cells[i]]).filter(([, v]) => v !== undefined))));
  const lines = x.rows.filter((r) => !r.gone).map(line);
  return (x.kind === 'csv' ? [x.head, ...lines] : lines).join(x.eol).replace(/^/, x.kind === 'csv' ? '' : x.head) + (x.last || !x.rows.length ? x.eol : '');
}
/** What a cell shows, and what typed text means for it: text stays text, everything else is read as JSON. */
export const shown = (v: unknown): string => (v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v));
export function meant(x: Table, before: unknown, typed: string): unknown {
  if (x.kind === 'csv' || typeof before === 'string') return typed;
  if (typed === '') return before === undefined ? undefined : null;
  try { return JSON.parse(typed); } catch { if (before === undefined || before === null) return typed; throw new Error(say('This has to stay a number, a list or another value of its kind.')); }
}
export const changes = (x: Table) => ({ changed: x.rows.filter((r) => r.changed && !r.fresh && !r.gone).length, added: x.rows.filter((r) => r.fresh && !r.gone).length, gone: x.rows.filter((r) => r.gone && !r.fresh).length });

const PAGE = 50;
export function editRows(type: RepoType, repo: string, path: string, revision = 'main'): void {
  let x: Table | undefined, error = '', page = 0, title = '', busy = false, pr = !namespaces().includes(repo.split('/')[0]);
  const find = newSearch(), wrong = new Map<string, { why: string; typed: string }>();
  const leave = async () => { const c = x && changes(x); return busy || !c || !(c.changed + c.added + c.gone) || confirm(say('Close without saving?'), say('What you changed here is lost.'), say('Close')); };
  openModal((m) => {
    if (!x && !error && !busy) {
      busy = true;
      void readText(type, repo, revision, path, MOST).then((f) => { if (f.cut) throw new Error(say('This file is larger than 8 MB. Download it to change it.')); x = readTable(path, f.text); }).catch((e) => { error = (e as Error).message; }).finally(() => { busy = false; m.redraw(); });
    }
    const head = html`<div class="sheet-head"><h2>${say`Rows of ${path.split('/').pop()!}`}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${async () => { if (await leave()) m.close(); }}>×</button></div>`;
    if (error) return html`${head}<p class="h-error" role="alert">${error}</p>`;
    if (!x) return html`${head}${progress()}`;
    const table = x, c = changes(table), n = c.changed + c.added + c.gone;
    const found = filterBy(find, table.rows.map((r, i) => ({ r, i })), ({ r }) => r.cells.map(shown).join(' '), () => m.redraw()).items;
    page = Math.min(page, Math.max(0, Math.ceil(found.length / PAGE) - 1));
    const set = (r: Row, i: number, k: number, typed: string) => {
      const id = `${i}:${k}`;
      try { r.cells[k] = meant(table, r.cells[k], typed); r.changed = true; wrong.delete(id); } catch (e) { wrong.set(id, { why: (e as Error).message, typed }); }
      m.redraw();
    };
    const save = async () => {
      busy = true; m.redraw();
      const ok = await send(type, repo, { revision, pr, title: title || say`Change ${n} rows of ${path.split('/').pop()!}`, ops: [{ add: path, text: writeTable(table) }] });
      if (ok) m.close(); else { busy = false; m.redraw(); }
    };
    return html`${head}
      <div class="row wrap">${searchBox({ label: say('Find a row'), state: find, onChange: () => { page = 0; m.redraw(); }, id: 'rows-search' })}${btn(say('Add a row'), () => { table.rows.unshift({ cells: table.columns.map(() => (table.kind === 'csv' ? '' : undefined)), fresh: true, changed: true }); page = 0; find.text = ''; m.redraw(); }, { kind: 'tonal', icon: 'add' })}</div>
      <div class="h-table rows h-edit"><table><thead><tr><th scope="col">#</th>${table.columns.map((k) => html`<th scope="col">${k}</th>`)}<th></th></tr></thead><tbody>${found.slice(page * PAGE, (page + 1) * PAGE).map(({ r, i }) => html`<tr class=${r.gone ? 'gone' : r.fresh ? 'fresh' : r.changed ? 'changed' : ''}><th scope="row">${i + 1}</th>${table.columns.map((k, j) => { const bad = wrong.get(`${i}:${j}`); return html`<td><textarea rows="1" aria-label=${say`${k}, row ${i + 1}`} aria-invalid=${String(!!bad)} title=${bad?.why ?? nothing} ?disabled=${!!r.gone} .value=${liveValue(bad ? bad.typed : shown(r.cells[j]))} @change=${(e: Event) => set(r, i, j, (e.target as HTMLTextAreaElement).value)}></textarea></td>`; })}<td>${iconBtn(r.gone ? 'undo' : 'delete', r.gone ? say('Keep this row') : say('Remove this row'), () => { if (r.fresh) table.rows.splice(table.rows.indexOf(r), 1); else r.gone = !r.gone; m.redraw(); })}</td></tr>`)}</tbody></table></div>
      <div class="row wrap sb"><span class="muted" role="status">${n ? say`${c.changed} changed, ${c.added} added, ${c.gone} removed` : say`${table.rows.length} rows, nothing changed yet`}</span><span class="row">${iconBtn('chevron_left', say('Page before'), () => { page--; m.redraw(); }, !page)}<span>${page + 1} / ${Math.max(1, Math.ceil(found.length / PAGE))}</span>${iconBtn('chevron_right', say('Next page'), () => { page++; m.redraw(); }, (page + 1) * PAGE >= found.length)}</span></div>
      ${wrong.size ? html`<p class="h-error" role="alert">${[...wrong.values()][0].why}</p>` : nothing}
      ${textField(say('What changed'), title, (v) => { title = v; }, { id: 'rows-title' })}${toggle(say('Open a pull request instead'), pr, (v) => { pr = v; m.redraw(); })}
      <div class="row end">${btn(say('Save to Hugging Face'), () => void save(), { important: true, disabled: busy || !n || !!wrong.size || !me(), why: !me() ? say('Add an account first') : wrong.size ? say('Mend the marked cell first') : say('Nothing changed yet') })}</div>`;
  }, { label: say('Change rows'), className: 'sheet wide', leave });
}
/** Lets a person pick which data file of a dataset to change. */
export async function chooseRows(repo: string, files: () => Promise<string[]>): Promise<void> {
  let list: string[];
  try { list = (await files()).filter((f) => ROWS.test(f)); } catch (e) { toast((e as Error).message, { tone: 'error' }); return; }
  if (!list.length) { toast(say('Only CSV, TSV and JSON Lines files can be changed here. This dataset has none.')); return; }
  if (list.length === 1) { editRows('dataset', repo, list[0]); return; }
  openModal((m) => html`<div class="sheet-head"><h2>${say('Which file?')}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => m.close()}>×</button></div><ul class="h-rows">${list.slice(0, 300).map((f) => html`<li><button class="plain-btn f1" @click=${() => { m.close(); editRows('dataset', repo, f); }}>${f}</button></li>`)}</ul>`, { label: say('Which file?'), className: 'sheet' });
}
