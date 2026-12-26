// The files of a repository: folders, one file at a time, history, branches and tags.
import { editRows, ROWS } from './rows';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, iconBtn, select } from '../c';
import { load, redraw, refresh } from '../load';
import { avatar, card, empty, idChip, when } from '../views/parts';
import { rendered } from '../records/rendered';
import { openModal } from '../modal';
import { toast } from '../ui';
import { t } from '../i18n';
import { get, hub, RepoType } from './api';
import { bytes, count, repoHref } from './format';
import { act, code, openAction } from './form';
import { inApp } from './paper';
import { me, webBase } from './state';
import { deleteFile, editFile } from './upload';
import { startDownload } from './local';
import { scanBadge, scanCard, unsafeFiles } from './scans';
import { readTrace, traceView } from './traces';

const TEXT = /(^|\/)(readme|license|dockerfile|makefile|requirements|\.gitattributes|\.gitignore)[^/]*$|\.(md|txt|json|jsonl|ya?ml|toml|py|ipynb|js|ts|tsx|jsx|css|html?|csv|tsv|xml|sh|cfg|ini|jinja|c|cpp|h|rs|go|java|sql|model_index|merges|vocab|svg|lock|r|tex|diff)$/i;
const PICTURE = /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i, SOUND = /\.(wav|mp3|flac|ogg|m4a)$/i, FILM = /\.(mp4|webm|mov)$/i;
export const webDir = (type: RepoType, id: string): string => `${webBase()}/${type === 'model' ? '' : `${type}s/`}${id}`;

/** Bytes of a file, kept as an address the page can show. Old ones are let go. */
const kept = new Map<string, string>();
async function objectUrl(type: RepoType, repo: string, revision: string, path: string, mime: string): Promise<string> {
  const key = [type, repo, revision, path].join('|');
  if (kept.has(key)) return kept.get(key)!;
  const r = await hub()!.file({ type, repo, revision, path, max: 100 * 1024 * 1024 });
  if (!r.ok) throw new Error(r.error);
  if (r.cut) throw new Error(say('This file is too large to show here. Download it instead.'));
  if (kept.size > 12) { const [k, u] = kept.entries().next().value!; URL.revokeObjectURL(u); kept.delete(k); }
  const url = URL.createObjectURL(new Blob([r.data as BlobPart], { type: r.type && !/octet-stream|text\/plain/.test(r.type) ? r.type : mime }));
  kept.set(key, url);
  return url;
}
export async function readText(type: RepoType, repo: string, revision: string, path: string, max = 2 * 1024 * 1024): Promise<{ text: string; cut: boolean; size: number }> {
  const r = await hub()!.file({ type, repo, revision, path, max });
  if (!r.ok) throw Object.assign(new Error(r.error), { status: r.status });
  return { text: new TextDecoder().decode(r.data), cut: r.cut, size: r.size };
}

/** The table of tensors at the start of a safetensors file: names, shapes and sizes, no weights. */
async function tensors(type: RepoType, repo: string, revision: string, path: string): Promise<{ list: { name: string; dtype: string; shape: number[] }[]; meta: Record<string, string> }> {
  const h = hub()!;
  const first = await h.file({ type, repo, revision, path, start: 0, max: 8 });
  if (!first.ok) throw new Error(first.error);
  const length = Number(new DataView(first.data.buffer, first.data.byteOffset, 8).getBigUint64(0, true));
  if (!(length > 1 && length < 60_000_000)) throw new Error(say('This does not look like a safetensors file.'));
  const head = await h.file({ type, repo, revision, path, start: 8, max: length });
  if (!head.ok) throw new Error(head.error);
  const { __metadata__: meta = {}, ...rest } = JSON.parse(new TextDecoder().decode(head.data));
  return { list: Object.entries(rest).map(([name, v]: [string, any]) => ({ name, dtype: v.dtype, shape: v.shape })), meta };
}

/** A session of an agent is shown as its steps. Other lists of JSON stay text. */
const sessions = new Map<string, boolean>();
function session(type: RepoType, id: string, rev: string, path: string, size: number): TemplateResult | typeof nothing {
  if (!/\.jsonl?$/i.test(path) || size > 100 * 1024 * 1024) return nothing;
  const key = `repo:${type}:${id}:session:${rev}:${path}`;
  if (!sessions.get(key)) return html`<div class="row">${btn(say('Read it as the session of an agent'), () => { sessions.set(key, true); redraw(); }, { icon: 'timeline', kind: 'tonal' })}</div>`;
  return load(key, async () => readTrace((await readText(type, id, rev, path, 100 * 1024 * 1024)).text) ?? null, (x) => html`<div class="row">${btn(say('Show the text'), () => { sessions.delete(key); redraw(); }, { icon: 'draft', kind: 'tonal' })}</div>${x ? traceView(x, path) : empty(say('This file is not a session of an agent.'), 'timeline')}`);
}

function preview(type: RepoType, id: string, rev: string, path: string, size: number): TemplateResult {
  const key = `repo:${type}:${id}:file:${rev}:${path}`;
  if (PICTURE.test(path)) return load(key, () => objectUrl(type, id, rev, path, 'image/png'), (u) => html`<img class="h-picture" src=${u} alt=${path}>`);
  if (SOUND.test(path)) return load(key, () => objectUrl(type, id, rev, path, 'audio/wav'), (u) => html`<audio controls src=${u}></audio>`);
  if (FILM.test(path)) return load(key, () => objectUrl(type, id, rev, path, 'video/mp4'), (u) => html`<video controls src=${u}></video>`);
  if (/\.safetensors$/i.test(path)) return load(key, () => tensors(type, id, rev, path), ({ list, meta }) => html`<p>${say`${list.length} tensors, ${count(list.reduce((n, x) => n + x.shape.reduce((a, b) => a * b, 1), 0))} parameters`}${Object.keys(meta).length ? html` <code>${JSON.stringify(meta).slice(0, 200)}</code>` : nothing}</p><div class="h-table"><table><thead><tr><th>${say('Name')}</th><th>${say('Shape')}</th><th>${say('Kind')}</th></tr></thead><tbody>${list.slice(0, 1000).map((x) => html`<tr><td><code>${x.name}</code></td><td>${x.shape.join(' × ')}</td><td>${x.dtype}</td></tr>`)}</tbody></table></div>`);
  if (!TEXT.test(path) && size > 200_000) return empty(say('This file holds data, not text. Download it to use it.'), 'draft', btn(say('Download this file'), () => startDownload(type, id, { files: [path], revision: rev }), { icon: 'download' }));
  const as = session(type, id, rev, path, size);
  if (as !== nothing && sessions.get(`repo:${type}:${id}:session:${rev}:${path}`)) return as as TemplateResult;
  return load(key, () => readText(type, id, rev, path), (f) => {
    if (/\u0000/.test(f.text.slice(0, 2000))) return empty(say('This file holds data, not text. Download it to use it.'), 'draft');
    const base = `${webDir(type, id)}/blob/${rev}/${path}`;
    return html`${as}${f.cut ? html`<p class="muted">${say`Only the first 2 MB of ${bytes(f.size)} are shown.`}</p>` : nothing}${/\.md$/i.test(path) ? html`<details><summary>${say('Show it as a page')}</summary>${rendered(f.text.replace(/^---\n[\s\S]*?\n---\n/, ''), { label: path, base, pictures: base.replace('/blob/', '/resolve/'), link: inApp(base) })}</details>` : nothing}${code(f.text, path, { numbers: true })}`;
  });
}

function history(type: RepoType, id: string, rev: string): TemplateResult {
  return load(`repo:${type}:${id}:commits:${rev}`, () => get<any[]>('repo.commits', { repo_type: type, repo_id: id, revision: rev, limit: 100 }), (l) => html`<ul class="h-rows">${l.map((c) => html`<li data-key=${c.id}>${avatar(c.authors?.[0]?.user ?? '?', c.authors?.[0]?.avatar, 32)}<span class="f1"><a href=${repoHref(type, id, 'files', c.id)}><strong>${c.title}</strong></a>${c.message ? html`<small>${c.message.slice(0, 300)}</small>` : nothing}<small class="muted">${(c.authors ?? []).map((a: any) => a.user).join(', ')} ${when(c.date)}</small></span>${idChip(c.id, 'Commit')}</li>`)}</ul>`);
}
export const commitsView = history;

export function filesView(type: RepoType, id: string, params: string[]): TemplateResult {
  const rev = params[0] || 'main', path = params[1] ?? '';
  const parts = path.split('/').filter(Boolean);
  const own = `repo:${type}:${id}`;
  const base = { repo_type: type, repo_id: id };
  const refs = load(`${own}:refs`, () => get('repo.refs', base), (r: any) => {
    const list: [string, string][] = [...(r.branches ?? []).map((b: any): [string, string] => [b.name, b.name]), ...(r.tags ?? []).map((b: any): [string, string] => [b.name, say`Tag ${b.name}`])];
    if (!list.some(([v]) => v === rev)) list.unshift([rev, rev.slice(0, 12)]);
    return html`<div class="row wrap">${select(say('Version'), rev, list, (v) => { location.hash = repoHref(type, id, 'files', v, path); }, 'files-revision')}
      ${me() ? html`${iconBtn('alt_route', say('New branch'), () => openAction('branch.create', { ...base, startingPoint: rev }, { hidden: ['repo_type', 'repo_id'], done: () => refresh(`${own}:refs`) }))}${iconBtn('sell', say('New tag'), () => openAction('tag.create', { ...base, revision: rev }, { hidden: ['repo_type', 'repo_id'], done: () => refresh(`${own}:refs`) }))}
        ${rev !== 'main' && list.length ? iconBtn('delete', say('Delete this branch or tag'), async () => { const tag = (r.tags ?? []).some((x: any) => x.name === rev); if (await act(tag ? 'tag.delete' : 'branch.delete', { ...base, [tag ? 'tag' : 'branch']: rev })) { refresh(`${own}:refs`); location.hash = repoHref(type, id, 'files'); } }) : nothing}` : nothing}
      <a class="h-pill" href=${repoHref(type, id, 'commits', rev)}>${icon('history')}${say('History')}</a></div>`;
  });
  const crumbs = html`<nav class="h-crumbs" aria-label=${say('Folder')}><a href=${repoHref(type, id, 'files', rev)}>${id.split('/').pop()}</a>${parts.map((p, i) => html`<span>/</span><a href=${repoHref(type, id, 'files', rev, parts.slice(0, i + 1).join('/'))}>${p}</a>`)}</nav>`;
  // A path is a file when its own folder lists it as one.
  const folder = parts.slice(0, -1).join('/');
  const list = (dir: string) => get<any[]>('repo.tree', { ...base, revision: rev, path: dir, expand: true });
  const actions = me() ? html`${btn(say('Add files'), () => { location.hash = repoHref(type, id, 'upload'); }, { icon: 'upload', kind: 'tonal' })}${btn(say('New file'), () => editFile(type, id, path ? `${path}/` : '', '', rev, true), { kind: 'text', icon: 'note_add' })}` : nothing;
  const table = (l: any[]) => (l.length ? html`${unsafeFiles(l) ? html`<p class="h-warn" role="note">${icon('gpp_bad')}${say`Hugging Face warns about ${unsafeFiles(l)} files here. Open one to read why.`}</p>` : nothing}<ul class="h-rows files">${[...l].sort((a, b) => (a.type === b.type ? a.path.localeCompare(b.path) : a.type === 'directory' ? -1 : 1)).map((f) => html`<li data-key=${f.path}>${icon(f.type === 'directory' ? 'folder' : PICTURE.test(f.path) ? 'image' : /\.(safetensors|gguf|bin|pt|onnx)$/.test(f.path) ? 'deployed_code' : 'draft')}<a class="f1" href=${repoHref(type, id, 'files', rev, f.path)}><strong>${f.path.split('/').pop()}</strong>${f.lastCommit ? html`<small class="muted">${f.lastCommit.title}</small>` : nothing}</a>
      ${scanBadge(f.securityFileStatus)}
      ${f.lfs ? html`<span class="label-chip">LFS</span>` : nothing}<small>${f.type === 'directory' ? '' : bytes(f.size)}</small><small class="muted h-when">${f.lastCommit ? when(f.lastCommit.date) : nothing}</small>
      ${f.type === 'directory' ? nothing : iconBtn('download', say`Download ${f.path.split('/').pop()!}`, () => startDownload(type, id, { files: [f.path], revision: rev }))}</li>`)}</ul>` : empty(say('This folder is empty.'), 'folder_open'));
  return html`${refs}<div class="row wrap sb">${crumbs}<span class="row wrap">${actions}</span></div>
    ${load(`${own}:tree:${rev}:${folder}:${path}`, async () => { const up = path ? await list(folder) : []; const me1 = up.find((f) => f.path === path); return me1?.type === 'file' ? { file: me1 } : { list: await list(path) }; }, (r: { file?: any; list?: any[] }) => (r.file
      ? html`${card(html`<div class="row wrap sb"><span class="row wrap"><strong>${bytes(r.file.size)}</strong>${idChip(r.file.lfs?.oid ?? r.file.oid, r.file.lfs ? 'SHA-256' : 'Id')}</span><span class="row wrap">${btn(say('Download'), () => startDownload(type, id, { files: [path], revision: rev }), { icon: 'download', kind: 'tonal' })}
        ${me() && ROWS.test(path) && r.file.size < 8 * 1024 * 1024 ? btn(say('Change rows'), () => editRows(type, id, path, rev), { icon: 'table_edit', kind: 'text' }) : nothing}
        ${me() && TEXT.test(path) && r.file.size < 1_000_000 ? btn(say('Edit'), async () => { try { editFile(type, id, path, (await readText(type, id, rev, path)).text, rev); } catch (e) { toast((e as Error).message, { tone: 'error' }); } }, { icon: 'edit', kind: 'text' }) : nothing}
        ${me() ? btn(say('Delete'), async () => { if (await deleteFile(type, id, path, rev)) location.hash = repoHref(type, id, 'files', rev, folder); }, { kind: 'text', icon: 'delete' }) : nothing}</span></div>${preview(type, id, rev, path, r.file.size)}`)}${scanCard(r.file.securityFileStatus)}`
      : table(r.list ?? [])))}`;
}
export { openModal, redraw, t };
