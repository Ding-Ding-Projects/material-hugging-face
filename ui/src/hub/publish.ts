// A new repository, and files for one that already exists.
import { accountPicker, addAccount } from './account';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, select, textField, toggle } from '../c';
import { redraw } from '../load';
import { card, empty, pageHeader } from '../views/parts';
import { get, hub, RepoType, WHY_NO_HUB } from './api';
import { act, code } from './form';
import { LICENSES } from './licenses';
import { readText } from './files';
import { copy } from '../ui';
import { tp } from '../i18n';
import { me, namespaces } from './state';
import { repoHref, TYPE_ICON, typeName } from './format';
import { send, uploadPanel } from './upload';
import { moment } from '../motion/moment';
import { pathField } from '../pathfield';
import { runList, startProgram } from './programs';

const form = { type: 'model' as RepoType, owner: '', name: '', visibility: 'private', sdk: 'gradio', hardware: '', into: '', intoType: 'model' as RepoType, open: false, about: '', license: '', card: true };
const watch = { type: 'model' as RepoType, repo: '', folder: '', into: '', minutes: '5', skip: '', private: true };
/** The same as hf upload with a time between: it looks at the folder again and again and sends what changed. */
export const watchArgs = (w: typeof watch): string[] => ['upload', w.repo.trim(), w.folder.trim(), w.into.trim() || '.', '--type', w.type, '--every', String(Number(w.minutes)), w.private ? '--private' : '--no-private', ...w.skip.split('\n').map((x) => x.trim()).filter(Boolean).flatMap((x) => ['--exclude', x])];
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,94}[A-Za-z0-9])?$/;

/** The first card of a new repository: the facts a card can hold, and the headings people look for. */
export function firstCard(type: RepoType, name: string, about: string, license: string): string {
  const facts = [...(license ? [`license: ${license}`] : []), ...(about ? [`short_description: ${JSON.stringify(about.slice(0, 60))}`] : [])];
  const parts = type === 'dataset' ? ['What is in it', 'Where it comes from', 'How to use it', 'What to watch out for'] : ['What it does', 'How to use it', 'How it was made', 'What to watch out for'];
  return `${facts.length ? `---\n${(type === 'space' ? facts : facts.slice(0, license ? 1 : 0)).join('\n')}\n---\n\n` : ''}# ${name}\n\n${about ? `${about}\n\n` : ''}${parts.map((x) => `## ${x}\n\n`).join('')}`.replace(/^---\n\n---\n\n/, '').trimEnd() + '\n';
}
export const createLine = (id: string, f: typeof form): string => `hf repos create ${id}${f.type === 'model' ? '' : ` --type ${f.type}`}${f.visibility === 'private' ? ' --private' : ''}${f.type === 'space' ? ` --sdk ${f.sdk}` : ''}`;
// Whether a name is free, asked once the typing pauses.
let nameAt = '', nameFree: boolean | undefined, nameTimer: ReturnType<typeof setTimeout> | undefined;
function askName(type: RepoType, id: string): void {
  const key = `${type}/${id}`;
  if (key === nameAt) return;
  nameAt = key; nameFree = undefined; clearTimeout(nameTimer);
  nameTimer = setTimeout(() => void get('repo.info', { repo_type: type, repo_id: id }).then(() => false, (e) => (e.status === 404 || e.status === 401 ? true : undefined)).then((x) => { if (nameAt === key) { nameFree = x; redraw(); } }), 450);
}
const KINDS: RepoType[] = ['model', 'dataset', 'space', 'kernel'];

export function publishView(params: string[]): TemplateResult {
  if (KINDS.includes(params[0] as RepoType) && form.type !== params[0] && !form.name) form.type = params[0] as RepoType;
  if (!hub() || !me()) return html`${pageHeader(say('Publish'))}${empty(hub() ? say('Publishing works with your account.') : WHY_NO_HUB, 'upload', hub() ? btn(say('Add an account'), () => void addAccount()) : undefined)}`;
  const owner = namespaces().includes(form.owner) ? form.owner : me()!.name, id = `${owner}/${form.name}`;
  const bad = form.name && !NAME.test(form.name) ? say('Use letters, numbers, dots, dashes and underscores, up to 96.') : '';
  if (form.name && !bad) askName(form.type, id);
  const taken = form.name && !bad && nameAt === `${form.type}/${id}` && nameFree === false, line = createLine(id, form), carded = form.card && form.type !== 'kernel';
  const go = async () => {
    const made = { ...form }, r = await act('repo.create', { name: form.name, organization: owner === me()!.name ? undefined : owner, type: form.type, visibility: form.visibility, ...(form.type === 'space' ? { sdk: form.sdk, hardware: form.hardware || undefined } : {}) });
    if (!r) return;
    form.name = ''; form.about = ''; nameAt = '';
    if (carded) {
      let text = firstCard(made.type, made.name, made.about.trim(), made.license);
      // A Space is started by what its card says, so the lines Hugging Face wrote stay in it.
      if (made.type === 'space') { const old = await readText('space', id, 'main', 'README.md').then((x) => x.text, () => ''), head = /^---\n([\s\S]*?)\n---/.exec(old)?.[1]; text = `---\n${head ?? `title: ${made.name}\nsdk: ${made.sdk}`}${made.license ? `\nlicense: ${made.license}` : ''}${made.about.trim() ? `\nshort_description: ${JSON.stringify(made.about.trim().slice(0, 60))}` : ''}\n---\n${text.replace(/^---[\s\S]*?\n---\n/, '')}`; }
      await send(made.type, id, { title: 'Add a card', ops: [{ add: 'README.md', text }] });
    }
    moment('published', id); location.hash = repoHref(made.type, id, 'upload');
  };
  const seen: [string, string, string, string][] = [['private', say('Private'), say('Only you or your organization'), 'lock'], ['public', say('Public'), say('Everyone'), 'public']];
  return html`${pageHeader(say('Publish'), say('Put a model, a dataset, a Space or a kernel on Hugging Face.'))}
    <div class="h-two-col"><div class="h-main"><div class="h-kinds four" role="radiogroup" aria-label=${say('Kind')}>${KINDS.map((k) => html`<button role="radio" aria-checked=${String(form.type === k)} class=${form.type === k ? 'on' : ''} @click=${() => { form.type = k; redraw(); }}>${icon(TYPE_ICON[k])}<strong>${typeName(k)}</strong></button>`)}</div>
      <section class="card"><h2>${icon('badge')}${tp('Name and owner', '名同擁有人')}</h2>${accountPicker(redraw)}
        <div class="h-two">${namespaces().length > 1 ? select(say('Owner'), owner, namespaces().map((n): [string, string] => [n, n]), (v) => { form.owner = v; redraw(); }, 'publish-owner') : nothing}
          ${textField(say('Name'), form.name, (v) => { form.name = v.trim(); redraw(); }, { placeholder: 'my-first-model', supporting: bad || (taken ? tp('You have one with this name', '你已經有一個叫呢個名') : nameFree && form.name ? tp('This name is free', '呢個名未有人用') : `${owner}/${form.name || '…'}`), id: 'publish-name' })}</div>
        ${form.type === 'kernel' ? html`<p class="muted">${say('A kernel is fast code for one graphics card that models can load.')}</p>` : html`${textField(tp('In a few words', '簡單講'), form.about, (v) => { form.about = v; redraw(); }, { id: 'publish-about' })}
          <div class="h-two">${select(say('License'), form.license, [['', tp('Not said yet', '仲未講')], ...LICENSES], (v) => { form.license = v; redraw(); }, 'publish-license')}${form.type === 'space' ? select(say('Made with'), form.sdk, [['gradio', 'Gradio'], ['docker', 'Docker'], ['static', say('Plain web pages')]], (v) => { form.sdk = v; redraw(); }, 'publish-sdk') : nothing}</div>`}</section>
      <section class="card"><h2>${icon('visibility')}${say('Who can see it')}</h2><div class="h-kinds two" role="radiogroup" aria-label=${say('Who can see it')}>${seen.map(([k, l, about, i]) => html`<button role="radio" aria-checked=${String(form.visibility === k)} class=${form.visibility === k ? 'on' : ''} @click=${() => { form.visibility = k; redraw(); }}>${icon(i)}<strong>${l}</strong><small>${about}</small></button>`)}</div></section></div>
    <div class="h-side"><section class="card h-warm h-new"><span class="h-shape">${icon(TYPE_ICON[form.type])}</span><small>${owner}</small><h2>${form.name || tp('Your name for it', '你改嘅名')}</h2>${form.about ? html`<p>${form.about}</p>` : nothing}<div class="labels"><span class="label-chip">${form.visibility === 'private' ? say('Private') : say('Public')}</span>${form.license && form.type !== 'kernel' ? html`<span class="label-chip">${form.license}</span>` : nothing}${form.type === 'space' ? html`<span class="label-chip">${form.sdk}</span>` : nothing}</div>
        ${btn(say('Make it'), () => void go(), { important: true, icon: 'add', disabled: !form.name || !!bad || !!taken })}</section>
      ${form.type === 'kernel' ? nothing : html`<section class="card"><h2>${icon('article')}${tp('Start with', '一開始有')}</h2>${toggle(tp('A card with the right headings', '一張有齊標題嘅卡'), form.card, (v) => { form.card = v; redraw(); }, tp('You fill it in later', '之後先慢慢填'))}</section>`}
      <section class="card"><h2>${icon('terminal')}${tp('Or as a command', '或者用指令')}</h2>${code(line, 'a.sh')}<div class="row">${btn(tp('Copy', '複製'), () => void copy(line, 'Command'), { kind: 'tonal', icon: 'content_copy', disabled: !form.name })}</div></section></div></div>
    <div class="h-half">
    ${card(html`<h2>${say('Files for one you have')}</h2><div class="row">${select(say('Kind'), form.intoType, (['model', 'dataset', 'space', 'kernel'] as RepoType[]).map((k): [string, string] => [k, typeName(k)]), (v) => { form.intoType = v as RepoType; redraw(); }, 'publish-into-kind')}${textField(say('Repository'), form.into, (v) => { form.into = v.trim(); form.open = false; redraw(); }, { placeholder: `${owner}/name`, id: 'publish-into' })}</div>${btn(say('Choose files for it'), () => { form.open = true; redraw(); }, { kind: 'tonal', icon: 'upload', disabled: !/^[\w.-]+\/[\w.-]+$/.test(form.into) })}
      ${form.open ? uploadPanel(form.intoType, form.into) : nothing}`)}
    ${card(html`<h2>${say('Keep a folder up to date')}</h2><p class="muted">${say('Sends what changed in a folder, again and again, for as long as the app is open. Files you delete here stay in the repository.')}</p>
      ${pathField({ id: 'watch-folder', label: say('Folder'), value: watch.folder, kind: 'folder', onChange: (v) => { watch.folder = v; redraw(); }, update: redraw })}
      <div class="h-two">${select(say('Kind'), watch.type, (['model', 'dataset', 'space'] as RepoType[]).map((k): [string, string] => [k, typeName(k)]), (v) => { watch.type = v as RepoType; redraw(); }, 'watch-kind')}${textField(say('Repository'), watch.repo, (v) => { watch.repo = v; redraw(); }, { placeholder: `${owner}/name`, id: 'watch-repo', supporting: say('It is made if it does not exist') })}</div>${toggle(say('Only I can see it'), watch.private, (v) => { watch.private = v; redraw(); }, say('For a repository that is made now'))}
      <div class="h-two">${textField(say('Folder in the repository'), watch.into, (v) => { watch.into = v; redraw(); }, { placeholder: say('The top'), id: 'watch-into' })}${textField(say('Minutes between'), watch.minutes, (v) => { watch.minutes = v; redraw(); }, { type: 'number', id: 'watch-minutes' })}</div>
      ${textField(say('Leave out'), watch.skip, (v) => { watch.skip = v; redraw(); }, { multiline: true, rows: 2, placeholder: '*.tmp', supporting: say('One pattern on each line'), id: 'watch-skip' })}
      ${btn(say('Start'), () => void startProgram({ kind: 'hf', args: watchArgs(watch), command: 'upload', title: say`Keep ${watch.repo} up to date`, place: 'watch' }), { icon: 'sync', important: true, disabled: !watch.folder.trim() || !/^[\w.-]+\/[\w.-]+$/.test(watch.repo.trim()) || !(Number(watch.minutes) >= 1), why: say('Choose a folder, write the repository as owner/name and at least one minute.') })}${runList('watch')}`)}</div>`;
}
