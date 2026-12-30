// Numbers, sizes, links and the small pieces repeated on many Hugging Face pages.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { icon } from '../c';
import { tp } from '../i18n';
import type { RepoType } from './api';

export function count(n: number | undefined | null): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '';
  for (const [size, unit] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'k']] as const) if (Math.abs(n) >= size) return `${(n / size).toFixed(n / size < 10 ? 1 : 0).replace(/\.0$/, '')}${unit}`;
  return String(Math.round(n));
}
export function bytes(n: number | undefined | null): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let i = 0;
  while (n >= 1000 && i < units.length - 1) { n /= 1000; i++; }
  return `${i && n < 10 ? n.toFixed(1) : Math.round(n)} ${units[i]}`;
}
export function duration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(s < 10 ? 1 : 0)} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
  return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
}
export const money = (n: number): string => (n === 0 ? say('Free') : `$${n < 0.01 ? n.toPrecision(2) : n.toFixed(2)}`);

export const TYPE_ICON: Record<string, string> = { model: 'deployed_code', dataset: 'database', space: 'widgets', kernel: 'memory', paper: 'article', collection: 'collections_bookmark', user: 'person' };
export const TYPE_NAME: Record<RepoType, [string, string]> = { model: ['Model', '模型'], dataset: ['Dataset', '數據集'], space: ['Space', 'Space'], kernel: ['Kernel', '核心程式'] };
export const typeName = (t: string): string => (TYPE_NAME[t as RepoType] ? tp(...TYPE_NAME[t as RepoType]) : t);

/** An address in the app. Ids hold a slash, so they are kept as one part. */
export const at = (...parts: (string | number)[]): string => `#/${parts.map((p) => encodeURIComponent(String(p))).join('/')}`;
export const repoHref = (type: string, id: string, ...rest: (string | number)[]): string => at('repo', type, id, ...rest);

/** The page of the app for an address on huggingface.co, or null when the app has none. */
/** Whether something typed or pasted is an address at Hugging Face, also without the https:// in front. */
export const isWeb = (s: string): boolean => /^\s*(https?:\/\/|(www\.)?(huggingface\.co|hf\.co)(\/|$))/i.test(s);
export function fromWeb(url: string): string | null {
  let u: URL; url = url.trim(); if (isWeb(url) && !/^https?:/i.test(url)) url = `https://${url}`;
  try { u = new URL(url, 'https://huggingface.co'); } catch { return null; }
  if (!/^(www\.)?(huggingface\.co|hf\.co)$/.test(u.hostname)) return null;
  const p = u.pathname.split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  if (!p.length) return '#/home';
  if (p[0] === 'papers') return p[1] ? at('paper', p[1]) : at('hub', 'papers');
  if (p[0] === 'collections') return p[2] ? at('collection', `${p[1]}/${p[2]}`) : at('hub', 'collections');
  if (['models', 'datasets', 'spaces'].includes(p[0]) && !p[1]) return at('hub', p[0]);
  if (p[0] === 'kernels' && !p[2]) return null;
  if (p[0] === 'containers') return at('compute', 'containers');
  if (p[0] === 'chat') return '#/chat';
  if (['docs', 'blog', 'settings', 'join', 'login', 'pricing', 'learn', 'tasks', 'posts', 'enterprise', 'organizations', 'new', 'new-dataset', 'new-space', 'support', 'privacy', 'terms-of-service', 'api', 'support', 'inference', 'storage', 'jobs'].includes(p[0])) return null;
  const type: RepoType = p[0] === 'datasets' ? 'dataset' : p[0] === 'spaces' ? 'space' : p[0] === 'kernels' ? 'kernel' : 'model';
  const rest = type === 'model' ? p : p.slice(1);
  if (rest.length === 1) return type === 'model' ? at('user', rest[0]) : repoHref(type, rest[0]);
  const id = `${rest[0]}/${rest[1]}`;
  const [section, a, ...b] = rest.slice(2);
  if (section === 'blob' || section === 'resolve' || section === 'raw') return repoHref(type, id, 'files', a, b.join('/'));
  if (section === 'tree') return repoHref(type, id, 'files', a ?? 'main', b.join('/'));
  if (section === 'discussions') return a ? repoHref(type, id, 'community', a) : repoHref(type, id, 'community');
  if (section === 'commits') return repoHref(type, id, 'commits', a ?? 'main');
  if (section === 'viewer') return repoHref(type, id, 'viewer');
  return repoHref(type, id);
}

export const stat = (iconName: string, value: string, label: string): TemplateResult | typeof nothing => (value ? html`<span class="h-stat" title=${label}>${icon(iconName)}<span>${value}</span><span class="sr-only">${label}</span></span>` : nothing);

/** What the hidden name of a tag means, in words a person can read. */
export function tagText(tag: string): string {
  const m = /^(license|dataset|base_model|arxiv|region|size_categories|task_categories|modality|format|language|library|task_ids|doi):(.+)$/.exec(tag);
  if (!m) return tag;
  const v = m[2].replace(/^(quantized|finetune|adapter|merge):/, '');
  return m[1] === 'license' ? say`License: ${v}` : m[1] === 'dataset' ? say`Trained on ${v}` : m[1] === 'arxiv' ? `arXiv ${v}` : m[1] === 'size_categories' ? say`${v} rows` : v;
}
