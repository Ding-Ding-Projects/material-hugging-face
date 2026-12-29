// What this computer can run: every chat model people use that is packed for it, in two groups. One runs
// well, the other can perhaps be pushed to run. Each says why, and one press fetches it.
import { nothing, TemplateResult } from 'lit';
import { type Judged, gather, type Model, sorted } from '../../../desktop/src/hf/fits.mjs';
import { canAct, WHY_NO_BRIDGE } from '../bridge';
import { variants, whole } from '../../../desktop/src/hf/variants.mjs';
import { btn, chip, icon, iconBtn, progress, select } from '../c';
import { exportData } from '../exports';
import { tp } from '../i18n';
import { errorView, redraw } from '../load';
import { filterBy, newSearch, searchBox } from '../regex/search-box';
import { card, empty } from '../views/parts';
import { html } from '../words';
import { ask, get, more } from './api';
import { machine, type Machine } from './chat/here';
import { quickButtons } from './download-sheet';
import { at, bytes, count, repoHref } from './format';

const PAGES = 6, FIELDS = ['gguf', 'downloads', 'likes', 'pipeline_tag', 'tags', 'gated', 'lastModified'];
let pc: Machine | undefined, models: Model[] = [], read = 0, busy = false, error: Error | undefined, asked = 0;
/** Reads what people download most, page after page. The list grows on screen while it does. */
async function look(): Promise<void> {
  const mine = ++asked; busy = true; error = undefined; read = 0; redraw();
  try {
    pc = await machine(); const all = new Map<string, any>(), put = (l: any[]) => { for (const m of l) all.set(m.id, m); if (mine === asked) { models = gather([...all.values()]); read = all.size; redraw(); } };
    const [first, news] = await Promise.all([ask<any[]>('models.list', { filter: ['gguf'], sort: 'downloads', limit: 100, expand: FIELDS }), get<any[]>('models.list', { filter: ['gguf'], sort: 'trendingScore', limit: 100, expand: FIELDS }).catch(() => [])]);
    put(first.data); put(news); let next = first.next;
    for (let i = 1; i < PAGES && next && mine === asked; i++) { const r = await more<any[]>(next); put(r.data); next = r.next; }
  } catch (e) { if (mine === asked) error = e as Error; }
  if (mine === asked) { busy = false; redraw(); }
}
// The real sizes of the files, asked for the lines a person sees, a few at a time, and kept until the model changes.
const KEY = 'material-hugging-face.sizes.v1', asking = new Set<string>(); type Kept = Record<string, [string | undefined, [string, number, string][]]>; let kept: Kept | undefined;
const store = (): Kept => (kept ??= ((): Kept => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } })());
const known = (m: Model): Model => { const k = store()[m.id]; return k && k[0] === m.at ? { ...m, versions: k[1].map(([quant, size, first]) => ({ id: first, kind: 'gguf', quant, size, first, files: [first], near: [] })) } : m; };
function sizes(l: Judged[]): void {
  for (const m of l) { if (asking.size >= 4) return; if (m.sure || asking.has(m.id) || store()[m.id]?.[0] === m.at) continue;
    asking.add(m.id); void get<{ type: string; path: string; size: number }[]>('repo.tree', { repo_type: 'model', repo_id: m.id, recursive: true }).then((f) => variants(f.filter((x) => x.type === 'file')).filter((v) => v.kind === 'gguf' && v.quant && whole(v)), () => []).then((v) => {
      store()[m.id] = [m.at, v.map((x) => [x.quant, x.size, x.first.replace(/-\d{5}-of-\d{5}(?=\.gguf$)/i, '')])]; const all = Object.entries(store()); if (all.length > 600) kept = Object.fromEntries(all.slice(-500)) as Kept; try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* full: they are asked again next time */ }
      asking.delete(m.id); redraw(); }); }
}
const WHERE = (m: Judged, c: Machine): string => {
  const n = bytes(m.need), big = Math.max(0, ...c.cards.filter((x) => !x.shared).map((x) => x.memory)), mem = bytes(c.memory);
  return ({ card: tp(`Needs ${n}, and the graphics card has ${bytes(big)}.`, `要 ${n}，顯示卡有 ${bytes(big)}。`), shared: tp(`Needs ${n} of the ${mem} it shares with the graphics.`, `要 ${n}，同顯示共用嘅記憶體有 ${mem}。`), small: tp(`Needs ${n} of ${mem} memory, small enough for the processor.`, `要 ${mem} 記憶體入面嘅 ${n}，處理器都夠力。`), experts: tp(`Needs ${n} of ${mem} memory. Only a part of it works at a time, so the processor keeps up.`, `要 ${mem} 記憶體入面嘅 ${n}。每次淨係用到一部分，所以處理器跟得上。`), spills: tp(`Needs ${n}, more than the ${bytes(big)} of the graphics card. The rest runs slowly from memory.`, `要 ${n}，多過顯示卡嘅 ${bytes(big)}，其餘會喺記憶體慢慢行。`), slow: tp(`Fits in memory with ${n} of ${mem}, but the processor answers slowly.`, `記憶體放得落（${mem} 入面嘅 ${n}），但處理器答得慢。`), squeezed: tp(`Only fits packed very small as ${m.quant}, ${n}. Slow, and with more mistakes.`, `要壓到好細（${m.quant}，${n}）先放得落。慢，亦錯多啲。`), disk: tp(`The disk has no room for it: ${bytes(m.size)}.`, `磁碟唔夠位放佢：${bytes(m.size)}。`), memory: tp(`Needs ${n}, more than this computer has.`, `要 ${n}，多過呢部電腦有嘅。`) } as Record<string, string>)[m.why];
};
export const pcLine = (c: Machine): string => { const g = c.cards.filter((x) => !x.shared).map((x) => `${x.name}, ${bytes(x.memory)}`).join('; '); return tp(`${bytes(c.memory)} of memory, ${c.threads} threads, ${g || (c.cards.length ? 'graphics that share the memory' : 'no graphics card with memory of its own')}${c.disk === undefined ? '' : `, ${bytes(c.disk)} free on the disk`}`, `${bytes(c.memory)} 記憶體、${c.threads} 條線程、${g || (c.cards.length ? '同記憶體共用嘅顯示' : '冇自己記憶體嘅顯示卡')}${c.disk === undefined ? '' : `、磁碟仲有 ${bytes(c.disk)}`}`); };

const find = newSearch(), open = { well: 40, push: 40 }; let kind = '', order = 'downloads';
const KINDS: [string, () => string, (m: Judged) => boolean][] = [['sees', () => tp('Sees pictures', '睇到圖'), (m) => m.sees], ['code', () => tp('Writes code', '寫程式'), (m) => m.code], ['thinks', () => tp('Thinks first', '諗咗先答'), (m) => m.thinks]];
function row(m: Judged, c: Machine): TemplateResult {
  // What the person is shown is what the press fetches: the packing of this line.
  return html`<li class="h-repo" data-key=${m.id}><span class="h-shape type-model">${icon('deployed_code')}</span><a class="f1" href=${repoHref('model', m.id)}><strong>${m.name}</strong><span class="row h-stats"><span class="label-chip lead">${tp(`${count(m.total)} parameters`, `${count(m.total)} 參數`)}</span><small>${m.quant}, ${m.sure ? bytes(m.size) : tp(`about ${bytes(m.size)}`, `大約 ${bytes(m.size)}`)}</small>${KINDS.filter(([, , f]) => f(m)).map(([, l]) => html`<span class="label-chip">${l()}</span>`)}</span><small class="h-why">${WHERE(m, c)}</small></a>
    ${iconBtn('forum', `${tp('Get it and chat', '攞同傾偈')}: ${m.name}`, () => { location.hash = at('chat', 'new', m.id); })}${quickButtons('model', m.id, m.size * 1.12)}</li>`;
}
function group(id: 'well' | 'push', title: string, note: string, l: Judged[], c: Machine): TemplateResult {
  const total = l.length, shown = filterBy(find, l.filter((m) => !kind || KINDS.find(([k]) => k === kind)![2](m)), (m) => `${m.id} ${m.name}`, redraw).items, by = [...shown].sort((a, b) => (order === 'size' ? b.total - a.total : order === 'small' ? a.total - b.total : order === 'new' ? String(b.at ?? '').localeCompare(String(a.at ?? '')) : 0));
  return html`<section class="h-fit" data-group=${id}><div class="row sb"><h2>${icon(id === 'well' ? 'check_circle' : 'speed')}${title}</h2><span class="badge ${id === 'well' ? 'good' : ''}">${total}</span></div><p class="muted">${note}</p>
    ${by.length ? html`<ul class="h-repos">${by.slice(0, open[id]).map((m) => row(m, c))}</ul>${by.length > open[id] ? html`<div class="row center">${btn(tp(`Show the other ${by.length - open[id]}`, `睇埋其餘 ${by.length - open[id]} 個`), () => { open[id] = 9999; redraw(); }, { kind: 'tonal', icon: 'keyboard_arrow_down' })}</div>` : nothing}` : html`<p>${total ? tp('None of them matches.', '冇一個啱。') : busy ? tp('Still looking.', '仲搵緊。') : tp('None was found.', '搵唔到。')}</p>`}</section>`;
}
export function fitsView(): TemplateResult {
  if (!canAct()) return empty(WHY_NO_BRIDGE, 'desktop_windows');
  if (!asked) queueMicrotask(() => { if (!asked) void look(); });
  if (!pc) return error ? errorView(error, () => void look()) : progress();
  const c = pc, s = sorted(models.map(known), c); queueMicrotask(() => sizes([...s.well.slice(0, open.well), ...s.push.slice(0, open.push)]));
  return html`${card(html`<h2>${icon('memory')}${tp('This computer', '呢部電腦')}</h2><p id="fits-pc">${pcLine(c)}</p><p class="muted">${tp('Reckoned from what each model needs and what is here. An estimate, not a promise: other programs use memory too.', '按每個模型要幾多同呢度有幾多計出嚟。係估算，唔係保證：其他程式都要用記憶體。')}</p><div class="row wrap">${btn(tp('Look again', '再睇過'), () => void look(), { kind: 'tonal', icon: 'refresh', disabled: busy })}${btn(tp('Save the list', '儲低張清單'), () => exportData('models-for-this-computer', [...s.well, ...s.push].map((m) => ({ group: m.group === 'well' ? 'runs reliably' : 'can maybe be pushed', model: m.id, parameters: m.total, version: m.quant, size: m.size, needs: m.need, why: WHERE(m, c), downloads: m.downloads }))), { kind: 'text', icon: 'download', disabled: !models.length })}</div>`, 'h-warm')}
    ${busy ? html`<div role="status"><p class="muted">${tp(`Read ${read} of the most used ones so far`, `而家睇咗 ${read} 個最多人用嘅`)}</p>${progress()}</div>` : error ? errorView(error, () => void look()) : nothing}
    <div class="row wrap h-find">${searchBox({ label: tp('Search these models', '喺呢啲模型度搵'), state: find, onChange: redraw, id: 'fits-search' })}${select(tp('Order', '次序'), order, [['downloads', tp('Most used', '最多人用')], ['size', tp('Largest first', '大嘅先')], ['small', tp('Smallest first', '細嘅先')], ['new', tp('Newest', '最新')]], (v) => { order = v; redraw(); }, 'fits-order')}</div>
    <div class="row wrap h-chips">${KINDS.map(([k, l]) => chip(l(), kind === k, () => { kind = kind === k ? '' : k; redraw(); }))}</div>
    ${models.length || busy ? html`${group('well', tp('Run reliably', '穩陣行得到'), tp('These fit with room to spare and answer at a good speed.', '放得落有突，答得夠快。'), s.well, c)}${group('push', tp('Can maybe be pushed to run', '夾硬可能行到'), tp('These load if little else is open, and answer slowly or with more mistakes.', '冇開太多其他嘢先載入到，會答得慢，或者錯多啲。'), s.push, c)}
      <p class="muted">${tp(`${s.no.length} more that people use are too large for this computer.`, `仲有 ${s.no.length} 個多人用嘅，對呢部電腦嚟講太大。`)}</p>` : empty(tp('No model could be read.', '讀唔到任何模型。'), 'search_off')}`;
}
