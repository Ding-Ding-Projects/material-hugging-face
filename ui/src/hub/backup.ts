// Backups of downloaded models at Docker Hub, locked with a password on this computer, and the way
// back. The sign-in and the password are typed in a window of their own; this page never sees them.
import { nothing, TemplateResult } from 'lit';
import { btn, icon, iconBtn, select, textField } from '../c';
import { zh } from '../cantonese';
import { tp } from '../i18n';
import { load, redraw, refresh } from '../load';
import { openModal } from '../modal';
import { moment } from '../motion/moment';
import { notifications } from '../notifications';
import { filterBy, newSearch, searchBox } from '../regex/search-box';
import { confirm, toast } from '../ui';
import { card, empty, when } from '../views/parts';
import { provide, type Work } from '../workbar';
import { html, say } from '../words';
import { hub, type Result } from './api';
import { curious, type Facts } from '../curious';
import { at, bytes, duration, TYPE_ICON } from './format';

export interface Job { id: string; way: 'up' | 'down'; name: string; kind: string; repo: string; tag: string; state: 'waiting' | 'running' | 'paused' | 'failed' | 'done'; step: 'check' | 'send' | 'finish' | 'place' | 'done'; error?: string; needs?: string; size: number; done: number; total: number; speed: number; parts: number; finished: number; added: number; ended?: number; path?: string; reference?: string; open?: boolean | null }
interface Made { name: string; kind: string; type: string; commit?: string; size: number; repo: string; tag: string; digest: string; open?: boolean | null; made: number }
interface Now { jobs: Job[]; made: Made[]; account: { user: string } | null; canSave: boolean; repo: string }
interface Source { id: string; kind: 'cache' | 'folder' | 'ollama'; type: string; name: string; commit?: string; size: number; files: number; half: boolean; made?: number; used: number }
interface Found { repo: string; tag: string; digest: string; size: number; open: boolean; name?: string; kind?: string; type?: string; commit?: string; files?: { path: string; size: number }[] }
interface Words { yue: boolean; words: Record<string, string>; name?: string }
interface BackupBridge {
  now(): Promise<Now>; models(): Promise<Result<{ models: Source[] }>>; signIn(o: Words): Promise<Result>; signOut(): Promise<Result>;
  begin(r: { id: string; repo: string }, o: Words): Promise<Result<{ id: string }>>; resume(id: string, o: Words): Promise<Result>; pause(id: string): Promise<Result>; remove(id: string): Promise<Result>; forget(repo: string, tag: string): Promise<Result>;
  find(repo: string): Promise<Result<{ repo: string; found: Found[]; more: boolean; left?: number }>>; unlock(tags: string[], o: Words): Promise<Result<{ good: number; of: number; found: Found[] }>>; restore(r: { repo: string; tag: string; into: string }): Promise<Result<{ id: string }>>; open(id: string): Promise<Result>;
}
const bridge = (): BackupBridge | undefined => (globalThis as any).materialHuggingFace?.backup;
export const canBackUp = (): boolean => !!bridge();

let now: Now = { jobs: [], made: [], account: null, canSave: true, repo: '' };
/** What may go wrong while the small window is open, in the language of the person. */
const TOLD = ['Docker Hub does not accept this sign-in. Check the user name and the token.', 'Docker Hub could not be reached. Check the connection.', 'Type the user name and the token.', 'Use at least 12 characters.', 'Use more different characters.', 'That password is easy to guess. Use a longer one that only you know.', 'That password does not open this backup.', 'That password does not open any of these backups.', 'Write the repository as name/repository, in small letters.', 'That model is no longer on this computer.', 'This model is not fully downloaded. Finish its download first.', 'This model is being backed up already.', 'Docker Hub has a problem of its own right now.', 'Please wait.'];
const words = (name?: string): Words => ({ yue: tp('en', 'yue') === 'yue', words: Object.fromEntries(TOLD.map((w) => [w, zh(w)])), name });

export function startBackups(): void {
  const b = bridge(); if (!b) return;
  void b.now().then((n) => { now = n; redraw(); });
  hub()?.on('backup', (n: Now) => {
    const was = new Map(now.jobs.map((j) => [j.id, j.state])); now = n;
    for (const j of n.jobs) {
      if (was.get(j.id) === undefined || was.get(j.id) === j.state) continue;
      const up = j.way === 'up';
      if (j.state === 'failed') { notifications.add({ source: 'action', tone: 'error', title: up ? tp(`${j.name} could not be backed up`, `${j.name} 備份唔到`) : tp(`${j.name} could not be brought back`, `${j.name} 攞唔返`), detail: zh(j.error ?? ''), href: '#/local/backups' }); moment('failed', tp('Backup', '備份'), j.name); }
      if (j.state === 'done') { notifications.add({ source: 'action', tone: 'info', title: up ? tp(`${j.name} is backed up`, `${j.name} 備份好`) : tp(`${j.name} is back`, `${j.name} 返嚟喇`), detail: `${j.repo}:${j.tag}`, href: '#/local/backups' }); moment('finished', up ? tp('Backed up', '備份好') : tp('It is back', '返嚟喇'), j.name); refresh('backup-models', true); if (!up) refresh('cache', true); }
    }
    redraw();
  });
}
const held = (j: Job) => j.state === 'paused' || j.state === 'failed';
const act = (p?: Promise<Result>) => void p?.then((r) => { if (!r.ok && !r.cancelled) toast(zh(r.error ?? ''), { tone: 'error' }); redraw(); });
const goOn = async (j: Job) => { if (j.needs === 'signin' && !now.account && !(await signIn())) return; act(bridge()?.resume(j.id, words(j.name))); };
const step = (j: Job) => (j.state === 'waiting' ? tp('Waiting', '等緊') : j.state === 'paused' ? tp('Paused', '暫停咗') : j.state === 'failed' ? tp('Stopped by a problem', '出咗問題停咗') : j.state === 'done' ? (j.way === 'up' ? tp('Backed up', '備份好') : tp('It is back', '返嚟喇'))
  : j.step === 'check' ? tp('Checking the files', '檢查緊檔案') : j.step === 'finish' || j.step === 'place' ? tp('Finishing', '收尾緊') : j.way === 'up' ? tp('Locking and sending', '上鎖同上載緊') : tp('Fetching and unlocking', '下載同解鎖緊'));
provide('backups', () => now.jobs.filter((j) => j.state !== 'done').map((j): Work => ({
  id: `b:${j.id}`, icon: j.way === 'up' ? 'encrypted' : 'settings_backup_restore', title: j.name, waiting: j.state === 'waiting', held: held(j), share: j.total ? j.done / j.total : undefined, href: '#/local/backups',
  detail: [step(j), j.total ? `${bytes(j.done)} / ${bytes(j.total)}` : '', j.speed && !held(j) ? `${bytes(j.speed)}/s` : ''].filter(Boolean).join(', '),
  facts: () => factsOf(j.id), ...(held(j) ? { resume: () => void goOn(j) } : { pause: () => act(bridge()?.pause(j.id)) }),
})));
export const backupsRunning = (): number => now.jobs.filter((j) => j.state !== 'done').length;

/** Which model it is stays out: that is what the password hides. */
const factsOf = (id: string): Facts | undefined => { const j = now.jobs.find((x) => x.id === id); return j && { work: j.way === 'up' ? 'model backup' : 'model restore', state: j.state, stage: STAGE[j.step], image: { repository: j.repo, tag: j.tag }, reference: j.reference, counts: [{ name: 'bytes', done: j.done, total: j.total, unit: 'bytes' }, { name: 'parts', done: j.finished, total: j.parts, unit: 'parts' }] }; };
const STAGE: Record<string, string> = { check: 'checking files', send: 'moving parts', finish: 'finishing', place: 'putting files in place', done: 'done' };
async function signIn(): Promise<boolean> { const r = await bridge()?.signIn(words()); if (r && !r.ok && !r.cancelled) toast(zh(r.error ?? ''), { tone: 'error' }); return !!r?.ok; }
const PLACE: Record<string, () => string> = { cache: () => tp('Hugging Face cache', 'Hugging Face 快取'), folder: () => tp('Own folder', '自己資料夾'), ollama: () => 'Ollama' };

/** The step before a backup: where it goes, what stays readable for everyone, and what a lost password means. */
export function openBackup(m: { id: string; name: string; size: number }): void {
  let repo = now.repo, busy = false;
  const go = async () => {
    if (!now.account && !(await signIn())) return;
    if (!repo.trim()) repo = now.repo;
    busy = true; sheet.redraw(); const r = await bridge()!.begin({ id: m.id, repo: repo.trim() }, words(m.name)); busy = false;
    if (r.ok) { sheet.close(); toast(tp(`Backing up ${m.name}`, `備份緊 ${m.name}`), { action: say('Show'), onAction: () => { location.hash = at('local', 'backups'); } }); } else { if (!r.cancelled) toast(zh(r.error ?? ''), { tone: 'error' }); sheet.redraw(); }
  };
  const sheet = openModal((modal) => html`<div class="sheet-head"><h2>${tp(`Back up ${m.name}`, `備份 ${m.name}`)}</h2><button class="plain-btn sheet-close" aria-label=${tp('Close', '關閉')} @click=${() => modal.close()}>×</button></div>
    <p>${tp(`${bytes(m.size)} go to a public repository at Docker Hub. All of it is locked with your password on this computer first.`, `${bytes(m.size)} 會去 Docker Hub 嘅公開儲存庫。全部都會先喺呢部電腦用你嘅密碼鎖好。`)}</p>
    ${textField(tp('Repository at Docker Hub', 'Docker Hub 儲存庫'), repo || now.repo, (v) => { repo = v; }, { id: 'backup-repo', placeholder: 'name/model-backups', supporting: tp('It is made for you when it is not there yet. A plain name gives less away.', '未有嘅話會幫你整。用普通名就冇咁易俾人估到。') })}
    <div class="h-see-all"><h3>${icon('visibility')}${tp('Everyone can see', '所有人都睇到')}</h3><p>${tp('Your Docker Hub user name, the name of the repository, when the backup was made, about how large it is and how many parts it has.', '你嘅 Docker Hub 用戶名、儲存庫名、幾時備份、大約幾大同有幾多部分。')}</p>
      <h3>${icon('visibility_off')}${tp('Nobody can see without the password', '冇密碼就冇人睇到')}</h3><p>${tp('Which model it is, its files and their names.', '係咩模型、有咩檔案同檔案名。')}</p></div>
    <p class="h-warn" role="note">${icon('key_off')}<span>${tp('Nobody can bring a forgotten password back. Without it the backup is lost.', '唔記得密碼就冇人可以搵返，個備份就冇咗。')}</span></p>
    <details><summary>${tp('Before you send a lot', '上載好多之前')}</summary><p>${tp('Docker Hub gives no fixed limit for public repositories, but it may slow down or charge accounts that use far more than others. The licence of the model still counts: some do not allow it to be passed on, not even locked.', 'Docker Hub 冇為公開儲存庫定實上限，但用得遠多過其他人嘅帳戶可能會變慢或者要收費。模型嘅授權條款一樣有效：有啲唔准轉發，鎖咗都唔得。')} <a href="https://docs.docker.com/docker-hub/usage/" target="_blank" rel="noreferrer">${tp('What Docker says', 'Docker 點講')}</a></p></details>
    ${now.account ? html`<p class="muted">${tp(`Signed in as ${now.account.user}.`, `用 ${now.account.user} 登入咗。`)}</p>` : html`<p class="muted">${tp('Next you sign in to Docker Hub. You need an account there; it is free.', '下一步要登入 Docker Hub。要有嗰度嘅帳戶，係免費嘅。')}</p>`}
    <div class="row end wrap">${btn(tp('Cancel', '取消'), () => modal.close(), { kind: 'text' })}${btn(now.account ? tp('Pick a password', '揀密碼') : tp('Sign in and pick a password', '登入同揀密碼'), () => void go(), { icon: 'encrypted', disabled: busy, important: true })}</div>`, { label: tp(`Back up ${m.name}`, `備份 ${m.name}`), className: 'sheet' });
}
/** The small button beside a model in a list, wherever one is. */
export function backupButton(match: { kind: Source['kind']; name: string; type?: string; commit?: string }): TemplateResult | typeof nothing {
  if (!canBackUp()) return nothing;
  return iconBtn('encrypted', `${tp('Back up with a password', '用密碼備份')}: ${match.name}`, () => void bridge()!.models().then((r) => {
    const m = r.ok ? r.models.find((x) => x.name === match.name && (x.kind === match.kind || match.kind !== 'ollama') && (!match.commit || x.commit === match.commit)) : undefined;
    if (!m) toast(zh(r.ok ? 'That model is no longer on this computer.' : r.error ?? ''), { tone: 'error' }); else if (m.half) toast(zh('This model is not fully downloaded. Finish its download first.'), { tone: 'error' }); else openBackup(m);
  }));
}

function jobRow(j: Job): TemplateResult {
  const share = j.total ? (j.done / j.total) * 100 : 0, left = j.speed > 0 ? ((j.total - j.done) / j.speed) * 1000 : 0;
  return html`<li class="card h-dl" data-key=${j.id}><div class="row"><span class="h-shape type-model">${icon(j.way === 'up' ? 'encrypted' : 'settings_backup_restore')}</span><span class="f1"><strong>${j.name}</strong><small class="muted" role="status">${step(j)}${j.state === 'done' ? html`, ${bytes(j.size)}, ${when(j.ended ?? j.added)}` : html`, ${bytes(j.done)} / ${bytes(j.total)}${j.state === 'running' && j.speed ? html`, ${bytes(j.speed)}/s` : nothing}${j.state === 'running' && left ? html`, ${say`${duration(left)} left`}` : nothing}`}</small></span>
      ${held(j) ? iconBtn('play_arrow', `${tp('Go on', '繼續')}: ${j.name}`, () => void goOn(j)) : j.state === 'done' ? nothing : iconBtn('pause', `${say('Pause')}: ${j.name}`, () => act(bridge()?.pause(j.id)))}
      ${j.state === 'done' && j.way === 'down' ? iconBtn('folder_open', say('Open the folder'), () => act(bridge()?.open(j.id))) : nothing}
      ${iconBtn('close', j.state === 'done' ? say('Take it off the list') : `${say('Cancel')}: ${j.name}`, () => void (async () => { if (j.state !== 'done' && !(await confirm(tp(`Stop with ${j.name}?`, `停止 ${j.name}？`), j.way === 'up' ? tp('What was sent so far is lost.', '已經上載咗嘅會冇晒。') : tp('What was fetched so far is removed.', '已經下載咗嘅會移除。')))) return; act(bridge()?.remove(j.id)); })())}</div>
    ${j.state === 'done' ? nothing : html`<div class="h-bar ${j.state === 'running' ? 'live' : ''}" role="progressbar" aria-label=${j.name} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(share)}><i style=${`width:${share}%`}></i></div>`}
    ${j.error ? html`<p class="h-error">${zh(j.error)}${j.needs === 'signin' ? html` ${btn(tp('Sign in', '登入'), () => void signIn().then((ok) => { if (ok) void goOn(j); }), { kind: 'text' })}` : nothing}</p>` : nothing}
    ${j.state === 'done' && j.way === 'up' && j.open === false ? html`<p class="h-warn">${icon('lock')}<span>${tp('Your Docker Hub account made this repository private. You can change that in its settings there.', '你嘅 Docker Hub 帳戶將呢個儲存庫設咗做私人。可以喺嗰邊嘅設定改。')}</span></p>` : nothing}
    ${curious(j.id, () => factsOf(j.id))}</li>`;
}

const find = newSearch(); let kind = '', order = 'used';
function modelsPart(): TemplateResult {
  return load('backup-models', () => bridge()!.models().then((r) => { if (!r.ok) throw new Error(zh(r.error ?? '')); return r.models; }), (all) => {
    const found = filterBy(find, kind ? all.filter((m) => m.kind === kind) : all, (m) => m.name, redraw), list = [...found.items].sort((a, b) => (order === 'size' ? b.size - a.size : order === 'name' ? a.name.localeCompare(b.name) : b.used - a.used));
    if (!all.length) return empty(tp('No model is on this computer yet. What you download appears here.', '呢部電腦仲未有模型。下載咗嘅會喺度出現。'));
    return html`<div class="row wrap h-find">${searchBox({ label: tp('Search your models', '喺你啲模型度搵'), state: find, onChange: redraw, id: 'backup-search' })}${select(tp('Where it is', '喺邊'), kind, [['', tp('Everywhere', '所有地方')], ...Object.entries(PLACE).map(([k, v]) => [k, v()] as [string, string])], (v) => { kind = v; redraw(); }, 'backup-kind')}${select(tp('Order', '次序'), order, [['used', tp('Last used', '最近用過')], ['size', tp('Largest', '最大')], ['name', tp('Name', '名')]], (v) => { order = v; redraw(); }, 'backup-order')}</div>
      ${list.length ? html`<ul class="h-stack">${list.map((m) => html`<li class="card" data-key=${m.id}><div class="row"><span class="h-shape type-${m.type}">${icon(TYPE_ICON[m.type as 'model'] ?? 'deployed_code')}</span><span class="f1"><strong>${m.name}</strong><small class="muted">${PLACE[m.kind]()}, ${bytes(m.size)}${m.half ? html`, ${tp('not fully downloaded', '未下載晒')}` : m.made ? html`, ${tp('backed up', '備份咗')} ${when(m.made)}` : nothing}</small></span>
        ${btn(m.made ? tp('Back up again', '再備份') : tp('Back up', '備份'), () => openBackup(m), { kind: 'tonal', icon: 'encrypted', disabled: m.half, why: m.half ? tp('This model is not fully downloaded. Finish its download first.', '呢個模型未下載晒，要下載埋先。') : undefined })}</div></li>`)}</ul>` : empty(say('Nothing matches.'))}`;
  });
}

const back = { repo: '', busy: false, error: '', found: undefined as Found[] | undefined, more: false };
async function look(): Promise<void> {
  back.busy = true; back.error = ''; back.found = undefined; redraw();
  const r = await bridge()!.find(back.repo.trim() || now.repo); back.busy = false;
  if (r.ok) { back.repo = r.repo; back.found = r.found; back.more = r.more; } else back.error = zh(r.error ?? ''); redraw();
}
const unlock = async (tags: string[]) => { const r = await bridge()!.unlock(tags, words()); if (r.ok) { back.found = r.found; if (!tags.length) toast(tp(`${r.good} of ${r.of} opened`, `開到 ${r.of} 個入面嘅 ${r.good} 個`)); redraw(); } else if (!r.cancelled) toast(zh(r.error ?? ''), { tone: 'error' }); };
function backPart(): TemplateResult {
  const locked = back.found?.filter((f) => !f.open).length ?? 0;
  return html`<form class="row wrap" @submit=${(e: Event) => { e.preventDefault(); void look(); }}>${textField(tp('Repository at Docker Hub', 'Docker Hub 儲存庫'), back.repo || now.repo, (v) => { back.repo = v; }, { id: 'restore-repo', placeholder: 'name/model-backups', supporting: tp('Any public one. No sign-in is needed.', '任何公開嘅都得，唔使登入。') })}${btn(tp('Look for backups', '搵備份'), () => void look(), { icon: 'search', kind: 'tonal', disabled: back.busy })}</form>
    ${back.busy ? html`<p role="status">${tp('Looking…', '搵緊…')}</p>` : back.error ? html`<p class="h-error" role="alert">${back.error}</p>` : back.found ? (back.found.length ? html`${locked > 1 ? html`<p>${btn(tp('Open them all with one password', '用一個密碼全部打開'), () => void unlock([]), { kind: 'text', icon: 'key' })}</p>` : nothing}
      <ul class="h-stack">${back.found.map((f) => html`<li class="card" data-key=${f.tag}><div class="row wrap"><span class="h-shape">${icon(f.open ? 'lock_open' : 'lock')}</span><span class="f1"><strong>${f.name ?? tp('A locked backup', '鎖咗嘅備份')}</strong><small class="muted">${f.kind ? html`${PLACE[f.kind]?.()}, ` : nothing}${bytes(f.size)}, <code>${f.tag}</code></small></span>
        ${f.open ? html`${btn(f.kind === 'folder' ? tp('Bring it back', '攞返') : tp('Bring it back', '攞返'), () => void restore(f, f.kind === 'folder' ? 'folder' : 'same'), { icon: 'settings_backup_restore' })}${f.kind === 'folder' ? nothing : btn(tp('Into a folder', '放入資料夾'), () => void restore(f, 'folder'), { kind: 'text' })}` : btn(tp('Open with its password', '用密碼打開'), () => void unlock([f.tag]), { kind: 'tonal', icon: 'key' })}</div>
        ${f.files ? html`<details><summary>${say`${f.files.length} files`}</summary><ul class="h-rows small">${f.files.map((x) => html`<li><code class="f1">${x.path}</code>${bytes(x.size)}</li>`)}</ul></details>` : nothing}</li>`)}</ul>${back.more ? html`<p class="muted">${tp('Only the newest 100 are shown.', '淨係顯示最新 100 個。')}</p>` : nothing}` : empty(tp('No backup of this app is in that repository.', '嗰個儲存庫冇呢個應用程式嘅備份。'))) : nothing}`;
}
const restore = async (f: Found, into: string) => { const r = await bridge()!.restore({ repo: f.repo, tag: f.tag, into }); if (r.ok) toast(tp(`Bringing back ${f.name}`, `攞緊返 ${f.name}`)); else if (!r.cancelled) toast(zh(r.error ?? ''), { tone: 'error' }); };

export function backupsView(): TemplateResult {
  if (!canBackUp()) return empty(tp('This works in the desktop app.', '呢個要用桌面應用程式。'), 'desktop_windows');
  const live = now.jobs.filter((j) => j.state !== 'done'), done = now.jobs.filter((j) => j.state === 'done'), web = (m: { repo: string }) => `https://hub.docker.com/r/${m.repo}/tags`;
  return html`<div class="h-two-col"><div class="h-main">
      ${now.jobs.length ? html`<div class="row sb"><h2>${tp('Under way', '進行緊')}</h2>${done.length ? btn(tp('Clear the finished ones', '清走完成咗嘅'), () => { for (const j of done) act(bridge()?.remove(j.id)); }, { kind: 'text' }) : nothing}</div><ul class="h-stack">${[...live, ...done].map(jobRow)}</ul>` : nothing}
      <h2>${tp('Your models', '你嘅模型')}</h2>${modelsPart()}
      <h2 id="bring-back">${tp('Bring a backup back', '攞返備份')}</h2>${backPart()}</div>
    <aside class="h-side">${card(html`<h2>${icon('account_circle')}Docker Hub</h2>${now.account ? html`<p>${tp(`Signed in as ${now.account.user}.`, `用 ${now.account.user} 登入咗。`)}</p><div class="row wrap">${btn(tp('Sign out', '登出'), () => act(bridge()?.signOut()), { kind: 'text' })}<a href=${`https://hub.docker.com/repositories/${now.account.user.toLowerCase()}`} target="_blank" rel="noreferrer">${tp('My repositories', '我嘅儲存庫')}</a></div>` : html`<p>${tp('Backups go to your own account. Bringing one back needs none.', '備份會去你自己嘅帳戶。攞返就唔使帳戶。')}</p>${btn(tp('Sign in', '登入'), () => void signIn(), { icon: 'login', kind: 'tonal' })}`}${now.canSave ? nothing : html`<p class="muted">${tp('This computer has no safe place for secrets, so the sign-in ends with the app.', '呢部電腦冇安全地方放秘密，所以關咗應用程式就要再登入。')}</p>`}`)}
      ${now.made.length ? card(html`<h2>${icon('inventory')}${tp('Backups made here', '喺度整嘅備份')}</h2><ul class="h-rows small">${now.made.map((m) => html`<li><span class="f1"><a href=${web(m)} target="_blank" rel="noreferrer"><strong>${m.name}</strong></a> <small class="muted">${bytes(m.size)}, ${when(m.made)}</small></span>${iconBtn('settings_backup_restore', `${tp('Bring it back', '攞返')}: ${m.name}`, () => { back.repo = m.repo; void look().then(() => document.getElementById('bring-back')?.scrollIntoView({ behavior: 'smooth' })); })}${iconBtn('close', `${tp('Take it off this list. Docker Hub keeps it.', '喺呢個清單拎走，Docker Hub 仲會有。')} ${m.name}`, () => act(bridge()?.forget(m.repo, m.tag)))}</li>`)}</ul>`) : nothing}
      ${card(html`<h2>${icon('encrypted')}${tp('How it is kept', '點樣保管')}</h2><p>${tp('Every backup is locked on this computer before it is sent. The repository is public, so its size and date can be seen by anyone, but not which model it is.', '每個備份都係喺呢部電腦鎖好先上載。儲存庫係公開嘅，所以人哋睇到幾大同幾時，但唔知係咩模型。')}</p><p>${tp('To fetch parts, Docker Hub allows about 100 requests in 6 hours without an account and 200 with a free one. A backup uses one or two.', '下載嗰陣，Docker Hub 冇帳戶每 6 個鐘大約俾 100 次，免費帳戶 200 次。一個備份用一兩次。')}</p>`)}</aside></div>`;
}
