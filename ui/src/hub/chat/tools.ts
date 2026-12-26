// Tools a model may call in a chat. The ones here only read public things or work something out,
// so they can run by themselves when the person allows it. Others are described by the person and
// answered by hand.
import { get } from '../api';
import { readText } from '../files';
import { serverSpecs } from './servers';
import type { RepoType } from '../api';

export interface Tool { id: string; icon: string; title: [string, string]; about: [string, string]; spec: { description: string; parameters: any }; run: (a: any) => Promise<unknown> }
const obj = (properties: any, required: string[]) => ({ type: 'object', properties, required });
const str = (description: string) => ({ type: 'string', description });
const brief = (l: any[]) => l.map((r) => ({ id: r.id, task: r.pipeline_tag, likes: r.likes, downloads: r.downloads, updated: r.lastModified, license: (r.tags ?? []).find((t: string) => t.startsWith('license:'))?.slice(8) }));

/** Works out + - * / % ^ and brackets, and a few functions. It never runs code. */
export function calculate(text: string): number {
  const tokens = text.replace(/\s+/g, '').match(/\d+(?:\.\d+)?(?:e[+-]?\d+)?|[a-z]+|[-+*/%^(),]/gi) ?? [];
  if (tokens.join('') !== text.replace(/\s+/g, '')) throw new Error('That is not a sum.');
  let i = 0;
  const FN: Record<string, (x: number) => number> = { sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, ln: Math.log, log: Math.log10, exp: Math.exp, sin: Math.sin, cos: Math.cos, tan: Math.tan };
  const atom = (): number => {
    const k = tokens[i++];
    if (k === undefined) throw new Error('The sum stops too early.');
    if (k === '(') { const v = sum(); if (tokens[i++] !== ')') throw new Error('A bracket is not closed.'); return v; }
    if (k === '-') return -power();
    if (k === '+') return power();
    if (/^\d/.test(k)) return Number(k);
    if (k.toLowerCase() === 'pi') return Math.PI;
    if (k.toLowerCase() === 'e') return Math.E;
    const f = FN[k.toLowerCase()];
    if (!f || tokens[i++] !== '(') throw new Error(`"${k}" is not known.`);
    const v = sum(); if (tokens[i++] !== ')') throw new Error('A bracket is not closed.');
    return f(v);
  };
  const power = (): number => { const a = atom(); if (tokens[i] === '^') { i++; return a ** power(); } return a; };
  const product = (): number => { let a = power(); while (['*', '/', '%'].includes(tokens[i])) { const o = tokens[i++]; const b = power(); a = o === '*' ? a * b : o === '/' ? a / b : a % b; } return a; };
  const sum = (): number => { let a = product(); while (['+', '-'].includes(tokens[i])) { const o = tokens[i++]; const b = product(); a = o === '+' ? a + b : a - b; } return a; };
  const v = sum();
  if (i !== tokens.length) throw new Error('That is not a sum.');
  return v;
}

export const TOOLS: Tool[] = [
  { id: 'hub_search', icon: 'search', title: ['Search the Hub', '搜尋 Hub'], about: ['Finds models, datasets and Spaces', '搵模型、數據集同 Space'], spec: { description: 'Search public repositories on Hugging Face.', parameters: obj({ kind: { type: 'string', enum: ['models', 'datasets', 'spaces'] }, query: str('Words to look for'), sort: { type: 'string', enum: ['trendingScore', 'downloads', 'likes', 'lastModified'] }, limit: { type: 'integer', minimum: 1, maximum: 20 } }, ['kind', 'query']) }, run: async (a) => brief(await get(`${['models', 'datasets', 'spaces'].includes(a.kind) ? a.kind : 'models'}.list`, { search: a.query, sort: a.sort && !(a.kind === 'spaces' && a.sort === 'downloads') ? a.sort : 'likes', limit: Math.min(20, Number(a.limit) || 8), full: true })) },
  { id: 'hub_card', icon: 'article', title: ['Read a card', '睇說明卡'], about: ['Opens the description of a repository', '打開倉庫嘅說明'], spec: { description: 'Read the README card of a repository on Hugging Face.', parameters: obj({ type: { type: 'string', enum: ['model', 'dataset', 'space'] }, repo: str('owner/name') }, ['type', 'repo']) }, run: async (a) => (await readText((['model', 'dataset', 'space'].includes(a.type) ? a.type : 'model') as RepoType, String(a.repo), 'main', 'README.md', 24_000)).text },
  { id: 'dataset_rows', icon: 'table_rows', title: ['Look into a dataset', '睇數據集'], about: ['Reads rows or searches them', '讀或者搜尋數據'], spec: { description: 'Read rows of a dataset on Hugging Face, or search them.', parameters: obj({ dataset: str('owner/name'), config: str('Subset. Leave out for the first one.'), split: str('Split. Leave out for the first one.'), search: str('Words to look for in the rows'), offset: { type: 'integer', minimum: 0 }, length: { type: 'integer', minimum: 1, maximum: 20 } }, ['dataset']) }, run: async (a) => {
    const { splits } = await get('viewer.splits', { dataset: a.dataset });
    const at = splits.find((s: any) => (!a.config || s.config === a.config) && (!a.split || s.split === a.split)) ?? splits[0];
    const base = { dataset: a.dataset, config: at.config, split: at.split, offset: a.offset ?? 0, length: Math.min(20, Number(a.length) || 5) };
    const r = await get(a.search ? 'viewer.search' : 'viewer.rows', a.search ? { ...base, query: a.search } : base);
    return { config: at.config, split: at.split, total: r.num_rows_total, rows: r.rows.map((x: any) => x.row) };
  } },
  { id: 'paper_search', icon: 'menu_book', title: ['Search papers', '搵論文'], about: ['Finds papers and reads their summaries', '搵論文同睇摘要'], spec: { description: 'Search papers on Hugging Face.', parameters: obj({ query: str('Topic or title') }, ['query']) }, run: async (a) => (await get<any[]>('papers.search', { q: a.query, limit: 8 })).map((p) => ({ id: (p.paper ?? p).id, title: (p.paper ?? p).title, published: (p.paper ?? p).publishedAt, summary: String((p.paper ?? p).summary ?? '').slice(0, 600) })) },
  { id: 'calculate', icon: 'calculate', title: ['Calculator', '計數機'], about: ['Works out sums exactly', '準確咁計數'], spec: { description: 'Work out a sum. Supports + - * / % ^, brackets, sqrt, ln, log, exp, sin, cos, tan, abs, round, pi and e.', parameters: obj({ expression: str('For example (3+4)*2^5') }, ['expression']) }, run: async (a) => calculate(String(a.expression)) },
  { id: 'clock', icon: 'schedule', title: ['Date and time', '日期時間'], about: ['Tells the model what day it is', '話畀模型知今日幾號'], spec: { description: 'The current date and time on this computer.', parameters: obj({}, []) }, run: async () => ({ iso: new Date().toISOString(), local: new Date().toString(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone }) },
];

/** Tools the person describes themselves, as the JSON an OpenAI-style request takes. */
export function customTools(text = ''): { list: any[]; error: string } {
  if (!text.trim()) return { list: [], error: '' };
  try {
    const d = JSON.parse(text);
    const list = (Array.isArray(d) ? d : [d]).map((x) => (x.type === 'function' ? x : { type: 'function', function: x }));
    const bad = list.find((x) => !/^[\w-]{1,64}$/.test(x.function?.name ?? ''));
    return bad ? { list: [], error: 'Every tool needs a name of letters, numbers, - or _.' } : { list, error: '' };
  } catch (e) { return { list: [], error: `This is not valid JSON: ${(e as Error).message}` }; }
}
export const specs = (ids: string[], custom?: string, servers: string[] = [], more: any[] = []): any[] => [...serverSpecs(servers), ...more, ...TOOLS.filter((x) => ids.includes(x.id)).map((x) => ({ type: 'function', function: { name: x.id, ...x.spec } })), ...customTools(custom).list];
