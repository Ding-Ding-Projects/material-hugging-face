// The first rows of a dataset on its card: pictures, sound or words, fetched only once the card is seen.
import { nothing, TemplateResult } from 'lit';
import { ref as on } from 'lit/directives/ref.js';
import { html } from '../words';
import { icon } from '../c';
import { tp } from '../i18n';
import { load, redraw } from '../load';
import { get } from './api';

const seen = new Set<string>();
const eye = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver((l) => {
  let any = false;
  for (const x of l) if (x.isIntersecting) { eye!.unobserve(x.target); seen.add((x.target as HTMLElement).dataset.peek!); any = true; }
  if (any) redraw();
}, { rootMargin: '120px' });
const watch = (e?: Element) => { if (e && eye) eye.observe(e); };

export type Peek = { pictures: string[]; sound: boolean; words: string[] };
/** What the first rows show best. Anything the rows do not hold stays empty. */
export function pick(rows: Record<string, unknown>[]): Peek {
  const out: Peek = { pictures: [], sound: false, words: [] };
  for (const row of rows) {
    const line: string[] = [];
    for (const [k, v] of Object.entries(row)) {
      const x: any = Array.isArray(v) ? v[0] : v;
      if (x && typeof x === 'object' && typeof x.src === 'string') { if (/audio/.test(String(x.type)) || /\.(wav|mp3|flac|ogg)(\?|$)/i.test(x.src)) out.sound = true; else out.pictures.push(x.src); continue; }
      const text = Array.isArray(v) ? v.map((m: any) => (m && typeof m === 'object' ? `${m.role ?? m.from ?? ''} ${m.content ?? m.value ?? ''}`.trim() : String(m))).join(' ') : v === null || typeof v === 'object' ? '' : String(v);
      if (text.trim() && line.length < 4) line.push(`${k}: ${text.trim().replace(/\s+/g, ' ').slice(0, 120)}`);
    }
    if (line.length) out.words.push(...line);
  }
  return { pictures: out.pictures.slice(0, 2), sound: out.sound, words: out.words.slice(0, 5) };
}
async function first(id: string): Promise<Peek> {
  const { splits } = await get<{ splits: { config: string; split: string }[] }>('viewer.splits', { dataset: id });
  if (!splits?.length) return { pictures: [], sound: false, words: [] };
  const d = await get<{ rows: { row: Record<string, unknown> }[] }>('viewer.rows', { dataset: id, config: splits[0].config, split: splits[0].split, offset: 0, length: 3 });
  return pick(d.rows.map((r) => r.row));
}
const none = (why: string): TemplateResult => html`<span class="h-peek none">${icon('table_rows')}<small>${why}</small></span>`;
export function peek(r: any): TemplateResult {
  if (r.private || r.gated) return none(r.gated ? tp('Asks first, so no rows are shown', '要先問，唔顯示內容') : tp('Private', '私人'));
  if (!eye || !seen.has(r.id)) return html`<span class="h-peek none" data-peek=${r.id} ${on(watch)}></span>`;
  return load(`peek:${r.id}`, () => first(r.id).catch((): Peek => ({ pictures: [], sound: false, words: [] })), (p) => (p.pictures.length ? html`<span class="h-peek">${p.pictures.map((src) => html`<img src=${src} alt="" loading="lazy" referrerpolicy="no-referrer">`)}</span>`
    : p.sound && !p.words.length ? none(tp('Sound', '聲音')) : p.words.length ? html`<span class="h-peek words" aria-hidden="true">${p.sound ? icon('graphic_eq') : nothing}${p.words.map((w) => html`<span>${w}</span>`)}</span>` : none(tp('No rows to show', '冇行可以顯示'))), () => html`<span class="h-peek none" aria-busy="true"></span>`);
}
