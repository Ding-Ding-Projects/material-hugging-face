// Sending files to a repository: chosen or dropped files, a message, and a pull request if wanted.
// Also the small editor for one text file, and deleting one.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, iconBtn, plain, progress, textField, toggle } from '../c';
import { toast, superConfirm } from '../ui';
import { offerNext } from '../momentum';
import { presetBar } from '../presets';
import { openModal } from '../modal';
import { redraw, refresh } from '../load';
import { jobs } from '../jobs';
import { moment } from '../motion/moment';
import { t } from '../i18n';
import { runBridge } from '../bridge';
import { hub, RepoType, WHY_NO_HUB } from './api';
import { me, onUpload } from './state';
import { bytes } from './format';
import { fail } from './form';

interface Item { path: string; from: string; size: number }
interface Plan { files: Item[]; into: string; title: string; description: string; pr: boolean; sending?: { step: string; sent: number; total: number; path?: string }; key: string; notes?: string[] }
const plans = new Map<string, Plan>();
const planFor = (id: string): Plan => { if (!plans.has(id)) plans.set(id, { files: [], into: '', title: '', description: '', pr: false, key: `up-${Date.now()}-${id}` }); return plans.get(id)!; };
let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  onUpload((e) => { for (const p of plans.values()) if (p.key === e.key && p.sending) { p.sending = e; redraw(); } });
}

async function take(p: Plan, r: Promise<{ ok: boolean; error?: string; cancelled?: boolean; files: Item[] }>): Promise<void> {
  const x = await r;
  if (!x.ok) { if (!x.cancelled) toast(x.error ?? '', { tone: 'error' }); return; }
  const have = new Set(x.files.map((f) => f.path));
  p.files = [...p.files.filter((f) => !have.has(f.path)), ...x.files];
  redraw();
}

/** Sends a set of changes and says how it went. */
export async function send(type: RepoType, repo: string, o: { title: string; description?: string; pr?: boolean; revision?: string; key?: string; ops: object[] }): Promise<boolean> {
  const job = jobs.start('Action', `Upload to ${repo}`, ['Sending the files']);
  const { revision, ...rest } = o;
  const r = await hub()!.commit({ type, repo, branch: revision ?? 'main', ...rest });
  if (!r.ok) { jobs.fail(job, r.error ?? ''); fail(new Error(r.error)); return false; }
  jobs.finish(job);
  refresh(`repo:${type}:${repo}`);
  toast(r.pr ? say('The pull request is open') : say('The files are on Hugging Face'));
  moment('published', repo);
  offerNext({ op: 'upload', type, repo });
  return true;
}

export function uploadPanel(type: RepoType, repo: string, revision = 'main'): TemplateResult {
  listen();
  if (!hub()) return html`<p class="muted">${WHY_NO_HUB}</p>`;
  const p = planFor(`${type}/${repo}`);
  const total = p.files.reduce((n, f) => n + f.size, 0);
  const s = p.sending;
  const go = async () => {
    p.sending = { step: 'hash', sent: 0, total }; redraw();
    const ok = await send(type, repo, { key: p.key, revision, title: p.title || say`Upload ${p.files.length} files`, description: p.description, pr: p.pr, ops: p.files.map((f) => ({ add: f.path, from: f.from })) });
    p.sending = undefined;
    if (ok) plans.delete(`${type}/${repo}`);
    redraw();
  };
  const check = async () => { const r = await runBridge({ op: 'ext-run', hook: 'commit.message', input: { message: `${p.title}${p.description ? `\n\n${p.description}` : ''}` } }); if (r.ok) p.notes = JSON.parse(r.output).results.flatMap((x: any) => x.answer?.notes ?? [x.error].filter(Boolean)); redraw(); };
  return html`<section class="card h-upload" @dragover=${(e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); (e.currentTarget as HTMLElement).classList.add('over'); } }} @dragleave=${(e: DragEvent) => (e.currentTarget as HTMLElement).classList.remove('over')}
      @drop=${(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLElement).classList.remove('over'); void take(p, hub()!.dropped([...(e.dataTransfer?.files ?? [])], p.into)); }}>
    <h2>${say('Upload files')}</h2>
    <div class="h-drop">${icon('upload_file')}<p>${say('Drop files or folders here, or choose them.')}</p><div class="row wrap center">${btn(say('Choose files'), () => void take(p, hub()!.pick('file', p.into)), { kind: 'tonal', icon: 'draft' })}${btn(say('Choose a folder'), () => void take(p, hub()!.pick('folder', p.into)), { kind: 'tonal', icon: 'folder_open' })}</div></div>
    ${textField(say('Folder in the repository'), p.into, (v) => { p.into = v; redraw(); }, { placeholder: 'data/', supporting: say('Used for the next files you add') })}
    ${p.files.length ? html`<p class="muted">${say`${p.files.length} files, ${bytes(total)}`}</p><ul class="h-rows small">${p.files.slice(0, 200).map((f) => html`<li data-key=${f.path}>${icon('draft')}<span class="f1"><code>${f.path}</code></span><small>${bytes(f.size)}</small>${iconBtn('close', say('Leave this one out'), () => { p.files = p.files.filter((x) => x !== f); redraw(); }, !!s)}</li>`)}</ul>${p.files.length > 200 ? html`<p class="muted">${say`and ${p.files.length - 200} more`}</p>` : nothing}` : nothing}
    ${presetBar('commit', () => ({ summary: p.title, description: p.description }), (v) => { p.title = v.summary ?? p.title; p.description = v.description ?? p.description; redraw(); })}
    ${textField(say('What changed'), p.title, (v) => { p.title = v; redraw(); }, { id: 'upload-title' })}
    ${textField(say('More about it'), p.description, (v) => { p.description = v; redraw(); }, { multiline: true, rows: 3 })}
    ${toggle(say('Open a pull request instead'), p.pr, (v) => { p.pr = v; redraw(); }, say('The owner decides whether it goes in'))}
    ${p.notes?.length ? html`<ul class="h-notes">${p.notes.map((n) => html`<li>${n}</li>`)}</ul>` : nothing}
    ${s ? html`${s.total ? html`<div class="h-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round((s.sent / s.total) * 100)}><i style=${`width:${Math.min(100, (s.sent / s.total) * 100)}%`}></i></div>` : progress()}<p class="muted" role="status">${s.step === 'hash' ? say('Reading the files') : s.step === 'commit' ? say('Finishing') : say`${bytes(s.sent)} of ${bytes(s.total)} sent`}${s.path ? html` <code>${s.path}</code>` : nothing}</p>` : nothing}
    <div class="row wrap">${s ? btn(say('Stop'), () => void hub()!.stopCommit(p.key), { kind: 'tonal', icon: 'stop' }) : btn(p.pr ? say('Open the pull request') : say('Upload'), () => void go(), { important: true, icon: 'upload', disabled: !p.files.length || !me(), why: !me() ? say('Add an account first') : !p.files.length ? say('Choose at least one file') : undefined })}${btn(say('Check the message'), () => void check(), { kind: 'text', disabled: !p.title })}</div>
  </section>`;
}

/** Edits one text file, or starts a new one. */
export function editFile(type: RepoType, repo: string, path: string, text: string, revision = 'main', fresh = false): void {
  let now = text, name = path, title = '', pr = false, busy = false;
  let notes: string[] = [];
  const card = /^README\.md$/i.test(path);
  openModal((m) => {
    const go = async () => { busy = true; m.redraw(); const ok = await send(type, repo, { revision, pr, title: title || (fresh ? `Add ${name}` : `Update ${name}`), ops: [{ add: name, text: now }] }); if (ok) m.close(); else { busy = false; m.redraw(); } };
    const check = async () => { const r = await runBridge({ op: 'ext-run', hook: 'card.edit', input: { card: now } }); if (r.ok) notes = JSON.parse(r.output).results.flatMap((x: any) => x.answer?.notes ?? [x.error].filter(Boolean)); if (!notes.length) notes = [say('No extension had anything to say. Card check is on the Extensions page.')]; m.redraw(); };
    return html`<div class="sheet-head"><h2>${fresh ? say('New file') : say`Edit ${path}`}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => m.close()}>×</button></div>
      ${fresh ? textField(say('File name'), name, (v) => { name = v; m.redraw(); }, { placeholder: 'notes.md' }) : nothing}
      <textarea class="h-editor" spellcheck=${card ? 'true' : 'false'} aria-label=${say('Text of the file')} .value=${now} @input=${(e: Event) => { now = (e.target as HTMLTextAreaElement).value; }} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey) { e.preventDefault(); (e.target as HTMLTextAreaElement).setRangeText('  ', (e.target as HTMLTextAreaElement).selectionStart, (e.target as HTMLTextAreaElement).selectionEnd, 'end'); now = (e.target as HTMLTextAreaElement).value; } }}></textarea>
      ${notes.length ? html`<ul class="h-notes">${notes.map((n) => html`<li>${n}</li>`)}</ul>` : nothing}
      ${textField(say('What changed'), title, (v) => { title = v; }, { placeholder: fresh ? `Add ${name}` : `Update ${name}` })}
      ${toggle(say('Open a pull request instead'), pr, (v) => { pr = v; m.redraw(); })}${busy ? progress() : nothing}
      <div class="row end wrap">${card ? btn(say('Check the card'), () => void check(), { kind: 'text' }) : nothing}${btn(t('action.cancel'), () => m.close(), { kind: 'text' })}${btn(say('Save to Hugging Face'), () => void go(), { important: true, disabled: busy || !me() || !name.trim(), why: me() ? undefined : say('Add an account first') })}</div>`;
  }, { label: say('Edit a file'), className: 'sheet wide' });
}
export async function deleteFile(type: RepoType, repo: string, path: string, revision = 'main'): Promise<boolean> {
  if (!(await superConfirm(path, path.split('/').pop()!, say('Delete')))) return false;
  return send(type, repo, { revision, title: `Delete ${path}`, ops: [path.endsWith('/') ? { deleteFolder: path.slice(0, -1) } : { delete: path }] });
}
export { plain };
