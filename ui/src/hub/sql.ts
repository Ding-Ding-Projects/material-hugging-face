// Questions in SQL about a dataset. The Parquet copies that Hugging Face keeps of public datasets are
// read piece by piece, only the columns a question needs, and the answer is worked out on this computer.
import { zh } from '../cantonese';
import { nothing, TemplateResult } from 'lit';
import { live as liveValue } from 'lit/directives/live.js';
import type { AsyncRow, ScannableDataSource, ScanOptions } from 'squirreling';
import { html, say } from '../words';
import { btn, chip, progress, select } from '../c';
import { load, redraw } from '../load';
import { exportData } from '../exports';
import { card, empty } from '../views/parts';
import { get, hub, WHY_NO_HUB } from './api';
import { bytes } from './format';
import { jobs } from '../jobs';
import { tp } from '../i18n';

export interface Piece { config: string; split: string; url: string; size: number }
const MOST = 1000;
/** Where a Parquet copy lies in its repository, read from its address. */
export function place(url: string): { revision: string; path: string } {
  const m = /\/resolve\/([^/]+)\/(.+)$/.exec(url);
  if (!m) throw new Error(say('The address of the data is not one this app knows.'));
  return { revision: decodeURIComponent(m[1]), path: m[2].split('/').map(decodeURIComponent).join('/') };
}
const plainValue = (v: unknown): unknown => (typeof v === 'bigint' ? (v <= Number.MAX_SAFE_INTEGER && v >= Number.MIN_SAFE_INTEGER ? Number(v) : String(v)) : v instanceof Date ? v.toISOString() : v instanceof Uint8Array ? say`${v.length} bytes` : Array.isArray(v) ? v.map(plainValue) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plainValue(x)])) : v);

/** One split as a table: the names of its columns first, its rows only when they are asked for. */
export async function table(repo: string, pieces: Piece[], heard: (n: number) => void, signal: AbortSignal): Promise<ScannableDataSource> {
  const [{ parquetMetadataAsync, parquetReadObjects, parquetSchema }, unpack] = await Promise.all([import('hyparquet'), import('./unpack').then((x) => x.unpack)]);
  const files = pieces.map((p) => {
    const at = place(p.url);
    return { byteLength: p.size, slice: async (start: number, end = p.size) => {
      signal.throwIfAborted();
      const from = start < 0 ? Math.max(0, p.size + start) : start;
      const r = await hub()!.file({ type: 'dataset', repo, revision: at.revision, path: at.path, start: from, max: end - from });
      signal.throwIfAborted();
      if (!r.ok) throw new Error(r.error);
      heard(r.data.length);
      return r.data.buffer.slice(r.data.byteOffset, r.data.byteOffset + r.data.byteLength) as ArrayBuffer;
    } };
  });
  const metas = files.map((f, i) => { let m: ReturnType<typeof parquetMetadataAsync> | undefined; return () => (m ??= parquetMetadataAsync(f, { initialFetchSize: Math.min(pieces[i].size, 1 << 19) })); });
  const columns = parquetSchema(await metas[0]()).children.map((c) => c.element.name);
  return { columns, scan: (o: ScanOptions) => ({ appliedWhere: false, appliedLimitOffset: false, rows: async function* (): AsyncGenerator<AsyncRow> {
    const wanted = o.columns ?? columns;
    for (const [i, file] of files.entries()) {
      const metadata = await metas[i]();
      let from = 0;
      for (const g of metadata.row_groups) {
        const to = from + Number(g.num_rows);
        signal.throwIfAborted();
        const rows = wanted.length ? await parquetReadObjects({ file, metadata, columns: wanted, rowStart: from, rowEnd: to, compressors: unpack }) : Array.from({ length: to - from }, () => ({}));
        for (const r of rows) { const resolved = Object.fromEntries(wanted.map((c) => [c, plainValue((r as Record<string, unknown>)[c])])) as NonNullable<AsyncRow['resolved']>; yield { columns: wanted, resolved, cells: Object.fromEntries(wanted.map((c) => [c, async () => resolved[c]])) }; }
        from = to;
        await new Promise((k) => setTimeout(k)); // lets the page draw between two parts
      }
    }
  } }) };
}

interface State { config?: string; split?: string; text: string; busy?: AbortController; read: number; columns: string[]; rows: Record<string, unknown>[]; more: boolean; error: string; ms: number; ran: boolean }
const states = new Map<string, State>();
const HISTORY = 'material-hugging-face.sql.v1';
const past = (): string[] => { try { const l = JSON.parse(localStorage.getItem(HISTORY) ?? '[]'); return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : []; } catch { return []; } };

/** Runs one question and keeps the first thousand rows of the answer. */
export async function ask(repo: string, all: Piece[], s: Pick<State, 'config' | 'split' | 'text'>, heard: (n: number) => void, signal: AbortSignal): Promise<{ columns: string[]; rows: Record<string, unknown>[]; more: boolean }> {
  const { executeSql, streamRowBatches } = await import('squirreling');
  const mine = all.filter((p) => p.config === s.config), names = [...new Set(mine.map((p) => p.split))];
  // Only the splits a question names are opened. "data" is the split chosen above.
  const used = names.filter((n) => n === s.split || new RegExp(`\\b${n.replace(/\W/g, '\\$&')}\\b`, 'i').test(s.text));
  const tables = Object.fromEntries(await Promise.all(used.map(async (n) => [n, await table(repo, mine.filter((p) => p.split === n), heard, signal)] as const)));
  const result = executeSql({ tables: { ...tables, data: tables[s.split!] }, query: s.text.replace(/;\s*$/, ''), signal });
  const rows: Record<string, unknown>[] = [];
  let more = false;
  for await (const batch of streamRowBatches(result, { batchRows: 256 })) { rows.push(...batch); if (rows.length > MOST) { more = true; rows.length = MOST; break; } }
  return { columns: result.columns, rows, more };
}

const cell = (v: unknown): string => { const s = v === null || v === undefined ? '' : typeof v === 'string' ? v : typeof v === 'number' && !Number.isInteger(v) ? String(Number(v.toPrecision(8))) : JSON.stringify(v); return s.length > 300 ? `${s.slice(0, 300)}…` : s; };
const name = (c: string) => (/^[a-z_]\w*$/i.test(c) ? c : `"${c.replace(/"/g, '""')}"`);

export function sqlView(id: string): TemplateResult {
  if (!hub()) return empty(WHY_NO_HUB, 'desktop_windows');
  return load(`sql:${id}`, async () => {
    const r: any = await get('viewer.parquet', { dataset: id });
    return (r.parquet_files ?? []) as Piece[];
  }, (all: Piece[]) => {
    if (!all.length) return empty(say('Hugging Face keeps no Parquet copy of this dataset, so it cannot be asked in SQL.'), 'database_off');
    const configs = [...new Set(all.map((p) => p.config))];
    let s = states.get(id);
    if (!s) states.set(id, (s = { text: 'SELECT * FROM data LIMIT 20', read: 0, columns: [], rows: [], more: false, error: '', ms: 0, ran: false }));
    const st = s;
    if (!st.config || !configs.includes(st.config)) st.config = configs[0];
    const splits = [...new Set(all.filter((p) => p.config === st.config).map((p) => p.split))];
    if (!st.split || !splits.includes(st.split)) st.split = splits[0];
    const size = all.filter((p) => p.config === st.config && p.split === st.split).reduce((n, p) => n + p.size, 0);
    const run = async () => {
      const stop = new AbortController(), from = performance.now();
      Object.assign(st, { busy: stop, read: 0, error: '', ran: true }); redraw();
      const job = jobs.start('Query', tp(`A question about ${id}`, `問 ${id} 嘅嘢`), ['Reading the data'], { icon: 'database', stop: () => stop.abort(), again: run });
      try {
        const r = await ask(id, all, st, (n) => { st.read += n; jobs.tell(job, { detail: bytes(st.read) }); redraw(); }, stop.signal);
        Object.assign(st, r); jobs.finish(job);
        localStorage.setItem(HISTORY, JSON.stringify([st.text, ...past().filter((x) => x !== st.text)].slice(0, 20)));
      } catch (e) { Object.assign(st, { rows: [], columns: [], more: false, error: stop.signal.aborted ? say('It was stopped.') : (e as Error).message }); if (stop.signal.aborted) jobs.forget((jobs.finish(job), job)); else jobs.fail(job, st.error); }
      st.busy = undefined; st.ms = performance.now() - from; redraw();
    };
    const first = load(`sql:${id}:${st.config}:${st.split}:columns`, () => get('viewer.first', { dataset: id, config: st.config, split: st.split }).then((r: any) => (r.features ?? []).map((f: any) => f.name as string)).catch(() => [] as string[]), (cols: string[]) => {
      const c = cols[0] ? name(cols[0]) : '';
      return html`${cols.length ? html`<p class="muted">${say('Columns')}</p><div class="row wrap h-chips">${cols.slice(0, 40).map((x) => chip(x, false, () => { st.text = `${st.text.trimEnd()} ${name(x)}`; redraw(); }))}</div>` : nothing}
        <p class="muted">${say('Start from')}</p><div class="row wrap h-chips">${([[say('Some rows'), 'SELECT * FROM data LIMIT 20'], [say('How many'), 'SELECT count(*) AS rows FROM data'], ...(c ? [[say('Most common values'), `SELECT ${c}, count(*) AS times\nFROM data\nGROUP BY ${c}\nORDER BY times DESC\nLIMIT 20`], [say('Longest'), `SELECT ${c}, length(CAST(${c} AS VARCHAR)) AS size\nFROM data\nORDER BY size DESC\nLIMIT 10`]] : [])] as [string, string][]).map(([l, q]) => chip(l, st.text === q, () => { st.text = q; redraw(); }))}</div>`;
    });
    return html`${card(html`<div class="row wrap">${configs.length > 1 ? select(say('Subset'), st.config, configs.map((c): [string, string] => [c, c]), (v) => { st.config = v; st.split = undefined; redraw(); }, 'sql-config') : nothing}${select(say('Split'), st.split, splits.map((x): [string, string] => [x, x]), (v) => { st.split = v; redraw(); }, 'sql-split')}<span class="muted">${say`${bytes(size)} at most, only the columns you use are read`}</span></div>
        <textarea class="h-editor small h-sql" spellcheck="false" aria-label=${say('Question in SQL')} .value=${liveValue(st.text)} @input=${(e: Event) => { st.text = (e.target as HTMLTextAreaElement).value; }} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!st.busy) void run(); } }}></textarea>
        <p class="help">${say('The table is called data. Other splits go by their own name. You can only read.')}</p>
        <div class="row wrap">${st.busy ? btn(say('Stop'), () => st.busy?.abort(new Error('stopped')), { kind: 'tonal', icon: 'stop' }) : btn(say('Run'), () => void run(), { icon: 'play_arrow', important: true, disabled: !st.text.trim() })}${past().length ? select(say('Asked before'), '', [['', say('Choose')], ...past().map((x): [string, string] => [x, x.replace(/\s+/g, ' ').slice(0, 90)])], (v) => { if (v) { st.text = v; redraw(); } }, 'sql-past') : nothing}</div>${first}`)}
      ${st.busy ? html`${progress()}<p class="muted" role="status">${say`${bytes(st.read)} read so far. You can go on elsewhere, it keeps running.`}</p>` : st.error ? html`<p class="h-error" role="alert">${zh(st.error)}</p>` : st.ran ? html`<div class="row wrap sb"><p class="muted" role="status">${say`${st.rows.length} rows in ${(st.ms / 1000).toFixed(1)} s, ${bytes(st.read)} read`}${st.more ? html` ${say('Only the first 1000 are kept.')}` : nothing}</p>${st.rows.length ? btn(say('Export these rows'), () => exportData(`${id.split('/').pop()}-sql`, st.rows), { kind: 'text', icon: 'download' }) : nothing}</div>
        ${st.rows.length ? html`<div class="h-table rows"><table><thead><tr>${st.columns.map((c) => html`<th scope="col">${c}</th>`)}</tr></thead><tbody>${st.rows.slice(0, 300).map((r) => html`<tr>${st.columns.map((c) => html`<td>${cell(r[c])}</td>`)}</tr>`)}</tbody></table></div>${st.rows.length > 300 ? html`<p class="muted">${say('The first 300 are shown. Export them to see the rest.')}</p>` : nothing}` : empty(say('No row matches.'), 'table_rows')}` : nothing}`;
  });
}
