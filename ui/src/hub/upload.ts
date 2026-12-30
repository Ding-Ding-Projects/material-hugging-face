// Sending files to a repository: chosen or dropped files, a message, and a pull request if wanted.
// Also the small editor for one text file, and deleting one.
import { zh } from '../cantonese';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, iconBtn, plain, progress, textField, toggle } from '../c';
import { confirm, toast, superConfirm } from '../ui';
import { offerNext } from '../momentum';
import { presetBar } from '../presets';
import { openModal } from '../modal';
import { redraw, refresh } from '../load';
import { jobs } from '../jobs';
import { moment } from '../motion/moment';
import { t, tp } from '../i18n';
import { runBridge } from '../bridge';
import { get, hub, RepoType, WHY_NO_HUB } from './api';
import { me, namespaces, onUpload } from './state';
import { bytes, repoHref } from './format';
import { fail } from './form';
import { sift } from './glob';
import { factsForm, missing, outlineButton, readCard } from './cards';
import { provide } from '../workbar';
import { workChanged } from '../work-news';
import { rendered } from '../records/rendered';
import { canFormat, richField } from '../rich/box';

interface Item { path: string; from: string; size: number }
interface Plan { files: Item[]; into: string; title: string; description: string; pr: boolean; sending?: { step: string; sent: number; total: number; file?: string }; error?: string; key: string; notes?: string[]; only: string; leave: string; there?: Map<string, number>; asked?: string }
const plans = new Map<string, Plan>();
/** Uploads that were started. One repository takes one at a time, in order; different ones run together. */
const going = new Map<string, Plan[]>(), lanes = new Map<string, Promise<unknown>>();
const inTurn = <T>(id: string, work: () => Promise<T>): Promise<T> => { const p = (lanes.get(id) ?? Promise.resolve()).then(work, work); lanes.set(id, p.catch(() => {})); return p; };
/** Uploads to a repository that is still being made wait here, in order. Answers what lets them go. */
const kept = new Set<Plan>(), news = new Set<() => void>();
export const whenUploads = (fn: () => void): void => { news.add(fn); };
const told = () => news.forEach((f) => f());
export function hold(type: RepoType, repo: string): () => void { let open!: () => void; const gate = new Promise<void>((ok) => { open = ok; }); void inTurn(`${type}/${repo}`, () => gate); return open; }
export type Waiting = Pick<Plan, 'files' | 'into' | 'title' | 'description' | 'pr'>;
export const waitingUploads = (type: RepoType, repo: string): Waiting[] => (going.get(`${type}/${repo}`) ?? []).map(({ files, into, title, description, pr }) => ({ files, into, title, description, pr }));
export function sendWaiting(type: RepoType, repo: string, w: Waiting): void { const id = `${type}/${repo}`, q = { ...planFor(id), ...w }; plans.delete(id); line(id, q); void begin(type, repo, 'main', q); }
/** Takes away what waits for a repository that will not be made. Nothing of it is ever sent. */
export function dropWaiting(type: RepoType, repo: string): void { const id = `${type}/${repo}`; for (const q of going.get(id) ?? []) kept.add(q); going.delete(id); lanes.delete(id); told(); }
const line = (id: string, q: Plan) => { going.set(id, [...(going.get(id) ?? []), q]); told(); };
async function begin(type: RepoType, repo: string, revision: string, q: Plan): Promise<void> {
  const id = `${type}/${repo}`;
  q.error = undefined; q.sending = { step: 'wait', sent: 0, total: q.files.reduce((n, f) => n + f.size, 0) };
  const ok = await send(type, repo, { key: q.key, revision, title: q.title || say`Upload ${q.files.length} files`, description: q.description, pr: q.pr, ops: q.files.map((f) => ({ add: f.path, from: f.from })) }, () => kept.has(q));
  q.sending = undefined; if (kept.delete(q)) return;
  if (ok) going.set(id, (going.get(id) ?? []).filter((x) => x !== q)); else q.error = say('This upload did not go through. Try again, or take it back to change it.');
  told(); redraw();
}
const planFor = (id: string): Plan => { if (!plans.has(id)) plans.set(id, { files: [], into: '', title: '', description: '', pr: false, only: '', leave: '', key: `up-${Date.now()}-${++count}-${id}` }); return plans.get(id)!; };
let listening = false, count = 0;
provide('uploads', () => [...going.entries()].flatMap(([id, l]) => l.filter((p) => p.sending).map((p, i) => ({ id: `u:${p.key}`, icon: 'upload', title: p.title || id, waiting: p.sending!.step === 'wait' && i > 0, detail: `${bytes(p.sending!.sent)} / ${bytes(p.sending!.total)}`, share: p.sending!.total ? p.sending!.sent / p.sending!.total : undefined, href: `${repoHref(id.split('/')[0] as RepoType, id.split('/').slice(1).join('/'))}/upload`, stop: () => { void hub()?.stopCommit(p.key); } }))));
function listen(): void {
  if (listening) return;
  listening = true;
  onUpload((e) => { for (const p of [...going.values()].flat()) if (p.key === e.key && p.sending) { p.sending = e; redraw(); } workChanged(); });
}

async function take(p: Plan, r: Promise<{ ok: boolean; error?: string; cancelled?: boolean; files: Item[] }>): Promise<void> {
  const x = await r;
  if (!x.ok) { if (!x.cancelled) toast(x.error ?? '', { tone: 'error' }); return; }
  const have = new Set(x.files.map((f) => f.path));
  p.files = [...p.files.filter((f) => !have.has(f.path)), ...x.files];
  redraw();
}

/** Sends a set of changes and says how it went. */
export async function send(type: RepoType, repo: string, o: { title: string; description?: string; pr?: boolean; revision?: string; key?: string; ops: object[] }, gone: () => boolean = () => false): Promise<boolean> {
  const job = jobs.start('Action', `Upload to ${repo}`, ['Sending the files'], { listed: true });
  const { revision, ...rest } = o;
  const r = await inTurn(`${type}/${repo}`, () => (gone() ? Promise.resolve(undefined) : hub()!.commit({ type, repo, branch: revision ?? 'main', ...rest })));
  if (!r) { jobs.finish(job); return false; }
  if (!r.ok) { jobs.fail(job, r.error ?? ''); fail(new Error(r.error)); return false; }
  jobs.finish(job);
  refresh(`repo:${type}:${repo}`);
  toast(r.pr ? say('The pull request is open') : say('The files are on Hugging Face'));
  moment('published', repo);
  offerNext({ op: 'upload', type, repo });
  return true;
}

/** What the repository already has of these files, so the list can say what is new. Asked again when the list changes. */
function askThere(p: Plan, type: RepoType, repo: string, revision: string): void {
  const paths = p.files.slice(0, 500).map((f) => f.path), key = `${revision} ${paths.join('\n')}`;
  if (!paths.length || p.asked === key) return;
  p.asked = key; p.there = undefined;
  void get<any[]>('repo.paths', { repo_type: type, repo_id: repo, revision, paths }).then((l) => { if (p.asked === key) { p.there = new Map(l.map((x) => [x.path, Number(x.size) || 0])); redraw(); } }, () => { /* a new branch or an empty repository: nothing is said about the files */ });
}
export function uploadPanel(type: RepoType, repo: string, revision = 'main'): TemplateResult {
  listen();
  if (!hub()) return html`<p class="muted">${WHY_NO_HUB}</p>`;
  const p = planFor(`${type}/${repo}`);
  askThere(p, type, repo, revision);
  const chosen = sift(p.files, p.only, p.leave), total = chosen.reduce((n, f) => n + f.size, 0), kept = new Set(chosen), sent = p.there;
  const id = `${type}/${repo}`, busy = going.get(id) ?? [];
  // The next upload can be put together at once, while this one is on its way.
  const go = () => { if (going.get(id)?.includes(p)) return; p.files = chosen; plans.delete(id); line(id, p); void begin(type, repo, revision, p); redraw(); };
  const drop = (q: Plan) => { going.set(id, (going.get(id) ?? []).filter((x) => x !== q)); told(); };
  const check = async () => { const r = await runBridge({ op: 'ext-run', hook: 'commit.message', input: { message: `${p.title}${p.description ? `\n\n${p.description}` : ''}` } }); if (r.ok) p.notes = JSON.parse(r.output).results.flatMap((x: any) => x.answer?.notes ?? [x.error].filter(Boolean)); redraw(); };
  return html`<section class="card h-upload" @dragover=${(e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); (e.currentTarget as HTMLElement).classList.add('over'); } }} @dragleave=${(e: DragEvent) => (e.currentTarget as HTMLElement).classList.remove('over')}
      @drop=${(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLElement).classList.remove('over'); void take(p, hub()!.dropped([...(e.dataTransfer?.files ?? [])], p.into)); }}>
    <div class="h-two-col"><div class="h-main"><h2>${say('Upload files')}</h2>
      <div class="h-drop">${icon('upload_file')}<p>${say('Drop files or folders here, or choose them.')}</p><div class="row wrap center">${btn(say('Choose files'), () => void take(p, hub()!.pick('file', p.into)), { kind: 'tonal', icon: 'draft' })}${btn(say('Choose a folder'), () => void take(p, hub()!.pick('folder', p.into)), { kind: 'tonal', icon: 'folder_open' })}</div></div>
      ${p.files.length ? html`<div class="row sb"><h3>${tp(`${chosen.length} files ready`, `${chosen.length} 個檔案準備好`)}, ${bytes(total)}</h3>${btn(say('Clear'), () => { p.files = []; redraw(); }, { kind: 'text' })}</div>
        <div class="h-table h-ready"><table><thead><tr>${[tp('File', '檔案'), tp('Size', '大細'), tp('State', '狀態')].map((x) => html`<th scope="col">${x}</th>`)}<th></th></tr></thead><tbody>${p.files.slice(0, 200).map((f) => { const old = sent?.get(f.path), skip = !kept.has(f); return html`<tr data-key=${f.path} class=${skip ? 'skip' : ''}><td><code>${f.path}</code></td><td>${bytes(f.size)}</td><td>${skip ? html`<span class="badge">${tp('Left out', '唔要')}</span>` : !sent ? nothing : old === undefined ? html`<span class="badge state-done">${tp('New', '新')}</span>` : old === f.size ? html`<span class="badge">${tp('Same size', '一樣大')}</span>` : html`<span class="badge good">${tp('Changed', '改咗')}</span>`}</td><td>${iconBtn('close', say('Leave this one out'), () => { p.files = p.files.filter((x) => x !== f); redraw(); })}</td></tr>`; })}</tbody></table></div>${p.files.length > 200 ? html`<p class="muted">${say`and ${p.files.length - 200} more`}</p>` : nothing}` : nothing}
      ${presetBar('commit', () => ({ summary: p.title, description: p.description }), (v) => { p.title = v.summary ?? p.title; p.description = v.description ?? p.description; redraw(); })}
      ${textField(say('What changed'), p.title, (v) => { p.title = v; redraw(); }, { id: 'upload-title' })}
      ${richField(say('More about it'), p.description, (v) => { p.description = v; redraw(); }, { rows: 3 })}
      ${p.notes?.length ? html`<ul class="h-notes">${p.notes.map((n) => html`<li>${n}</li>`)}</ul>` : nothing}</div>
    <div class="h-side"><div class="h-box"><h3>${icon('folder')}${tp('Where and how', '去邊同點樣')}</h3>${textField(say('Folder in the repository'), p.into, (v) => { p.into = v; redraw(); }, { placeholder: 'data/', supporting: say('Used for the next files you add') })}${toggle(say('Open a pull request instead'), p.pr, (v) => { p.pr = v; redraw(); }, say('The owner decides whether it goes in'))}</div>
      <div class="h-box"><h3>${icon('filter_alt')}${tp('Rules', '規則')}</h3>${textField(tp('Only these', '淨係要'), p.only, (v) => { p.only = v; redraw(); }, { id: 'upload-only', placeholder: '*.parquet, *.jsonl' })}${textField(say('Leave out'), p.leave, (v) => { p.leave = v; redraw(); }, { id: 'upload-leave', placeholder: '*.tmp, .DS_Store' })}<p class="muted">${tp('A pattern can use * for anything. Write a comma between two.', '用 * 代表任何嘢，兩個之間用逗號。')}</p></div>
      ${btn(p.pr ? say('Open the pull request') : total ? tp(`Upload ${bytes(total)}`, `上載 ${bytes(total)}`) : say('Upload'), go, { important: true, icon: 'upload', disabled: !chosen.length || !me(), why: !me() ? say('Add an account first') : !chosen.length ? say('Choose at least one file') : undefined })}${btn(say('Check the message'), () => void check(), { kind: 'text', disabled: !p.title })}</div></div>
    ${busy.length ? html`<h3>${say('On the way')}</h3><ul class="h-stack">${busy.map((q) => { const s = q.sending; return html`<li class="h-sending" data-key=${q.key}><div class="row"><span class="f1"><strong>${q.title || say`Upload ${q.files.length} files`}</strong></span>${s ? btn(say('Stop'), () => { void hub()!.stopCommit(q.key); }, { kind: 'text', icon: 'stop', disabled: s.step === 'wait' && busy[0] !== q, why: say('It waits for the one before it') }) : html`${btn(t('action.retry'), () => { void begin(type, repo, revision, q); redraw(); }, { kind: 'tonal' })}${btn(say('Take it back'), () => { drop(q); plans.set(id, q); redraw(); }, { kind: 'text', disabled: !!p.files.length, why: say('Send or empty the list above first') })}${iconBtn('close', say('Leave it out'), () => { drop(q); redraw(); })}`}</div>
      ${s ? html`${s.total && s.step !== 'wait' ? html`<div class="h-bar" role="progressbar" aria-label=${say('Sent')} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round((s.sent / s.total) * 100)}><i style=${`width:${Math.min(100, (s.sent / s.total) * 100)}%`}></i></div>` : progress()}<p class="muted" role="status">${s.step === 'wait' && busy[0] !== q ? say('Waits for the one before it') : ['wait', 'asking', 'reading'].includes(s.step) ? say('Reading the files') : s.step === 'saving' ? say('Finishing') : say`${bytes(s.sent)} of ${bytes(s.total)} sent`}${s.file ? html` <code>${s.file}</code>` : nothing}</p>` : html`<p class="h-error" role="alert">${zh(q.error)}</p>`}</li>`; })}</ul>` : nothing}
  </section>`;
}

/** Edits one text file, or starts a new one. */
export function editFile(type: RepoType, repo: string, path: string, text: string, revision = 'main', fresh = false): void {
  let now = text, name = path, title = '', pr = !namespaces().includes(repo.split('/')[0]), busy = false;
  let notes: string[] = [];
  const card = /^README\.md$/i.test(path);
  const kind = type as 'model' | 'dataset' | 'space';
  let view: 'facts' | 'formatted' | 'text' | 'look' = card ? 'facts' : 'text';
  let front = ''; // the header and the empty lines before the card's words, which the formatted box never sees
  const turn = (v: typeof view) => { view = v; const body = readCard(now).body; if (v === 'formatted') front = now.slice(0, now.length - body.length) + body.match(/^\s*/)![0]; };
  const leave = async () => busy || now === text || confirm(say('Close without saving?'), say('What you changed here is lost.'), say('Close'));
  openModal((m) => {
    const go = async () => { busy = true; m.redraw(); const ok = await send(type, repo, { revision, pr, title: title || (fresh ? `Add ${name}` : `Update ${name}`), ops: [{ add: name, text: card && now && !now.endsWith('\n') ? `${now}\n` : now }] }); if (ok) m.close(); else { busy = false; m.redraw(); } };
    const check = async () => { const r = await runBridge({ op: 'ext-run', hook: 'card.edit', input: { card: now } }); if (r.ok) notes = JSON.parse(r.output).results.flatMap((x: any) => x.answer?.notes ?? [x.error].filter(Boolean)); 
      notes = [...missing(kind, now), ...notes];
      try { const a = await get('card.check', { repoType: kind, content: now }) as any; notes = [...(a.errors ?? []), ...(a.warnings ?? [])].map((x: any) => x.message ?? String(x)).concat(notes); } catch (e) { notes = [(e as { status?: number }).status === 400 ? say`The header has a mistake: ${(e as Error).message}` : say`Hugging Face could not check it: ${(e as Error).message}`, ...notes]; }
      if (!notes.length) notes = [say('Nothing to mend was found.')]; m.redraw(); };
    const put = (x: string) => { now = x; m.redraw(); };
    return html`<div class="sheet-head"><h2>${fresh ? say('New file') : say`Edit ${path}`}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${async () => { if (await leave()) m.close(); }}>×</button></div>
      ${fresh ? textField(say('File name'), name, (v) => { name = v; m.redraw(); }, { placeholder: 'notes.md' }) : nothing}
      ${card ? html`<div class="h-tabs" role="tablist">${([['facts', say('Facts')], ...(canFormat() ? [['formatted', tp('Formatted', '有格式')] as const] : []), ['text', say('Text')], ['look', say('Preview')]] as const).map(([k, l]) => html`<button role="tab" class=${k === view ? 'on' : ''} aria-selected=${String(k === view)} @click=${() => { turn(k); m.redraw(); }}>${l}</button>`)}</div>` : nothing}
      ${view === 'facts' ? factsForm(kind, now, put, () => m.redraw()) : view === 'formatted' ? richField(say('Card'), now.slice(front.length), (v) => { now = front + v; }, { rows: 14, id: 'card-words' }) : view === 'look' ? html`<div class="h-card-text">${rendered(readCard(now).body, { label: say('Card') })}</div>` : html`${card ? outlineButton(kind, repo, now, put) : nothing}<textarea class="h-editor" spellcheck=${card ? 'true' : 'false'} aria-label=${say('Text of the file')} .value=${now} @input=${(e: Event) => { now = (e.target as HTMLTextAreaElement).value; }} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey) { e.preventDefault(); (e.target as HTMLTextAreaElement).setRangeText('  ', (e.target as HTMLTextAreaElement).selectionStart, (e.target as HTMLTextAreaElement).selectionEnd, 'end'); now = (e.target as HTMLTextAreaElement).value; } }}></textarea>`}
      ${notes.length ? html`<ul class="h-notes">${notes.map((n) => html`<li>${n}</li>`)}</ul>` : nothing}
      ${textField(say('What changed'), title, (v) => { title = v; }, { placeholder: fresh ? `Add ${name}` : `Update ${name}` })}
      ${toggle(say('Open a pull request instead'), pr, (v) => { pr = v; m.redraw(); })}${busy ? progress() : nothing}
      <div class="row end wrap">${card ? btn(say('Check the card'), () => void check(), { kind: 'text' }) : nothing}${btn(t('action.cancel'), async () => { if (await leave()) m.close(); }, { kind: 'text' })}${btn(say('Save to Hugging Face'), () => void go(), { important: true, disabled: busy || !me() || !name.trim(), why: me() ? undefined : say('Add an account first') })}</div>`;
  }, { label: say('Edit a file'), className: 'sheet wide', leave });
}
export async function deleteFile(type: RepoType, repo: string, path: string, revision = 'main'): Promise<boolean> {
  if (!(await superConfirm(path, path.split('/').pop()!, say('Delete')))) return false;
  return send(type, repo, { revision, title: `Delete ${path}`, ops: [path.endsWith('/') ? { deleteFolder: path.slice(0, -1) } : { delete: path }] });
}
export { plain };
