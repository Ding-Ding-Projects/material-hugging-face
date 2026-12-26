// A new repository, and files for one that already exists.
import { accountPicker, addAccount } from './account';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, select, textField, toggle } from '../c';
import { redraw } from '../load';
import { card, empty, pageHeader } from '../views/parts';
import { hub, RepoType, WHY_NO_HUB } from './api';
import { act } from './form';
import { me, namespaces } from './state';
import { repoHref, TYPE_ICON, typeName } from './format';
import { uploadPanel } from './upload';
import { moment } from '../motion/moment';
import { pathField } from '../pathfield';
import { runList, startProgram } from './programs';

const form = { type: 'model' as RepoType, owner: '', name: '', visibility: 'private', sdk: 'gradio', hardware: '', into: '', intoType: 'model' as RepoType, open: false };
const watch = { type: 'model' as RepoType, repo: '', folder: '', into: '', minutes: '5', skip: '', private: true };
/** The same as hf upload with a time between: it looks at the folder again and again and sends what changed. */
export const watchArgs = (w: typeof watch): string[] => ['upload', w.repo.trim(), w.folder.trim(), w.into.trim() || '.', '--type', w.type, '--every', String(Number(w.minutes)), w.private ? '--private' : '--no-private', ...w.skip.split('\n').map((x) => x.trim()).filter(Boolean).flatMap((x) => ['--exclude', x])];
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,94}[A-Za-z0-9])?$/;

export function publishView(params: string[]): TemplateResult {
  if (['model', 'dataset', 'space', 'kernel'].includes(params[0]) && form.type !== params[0] && !form.name) form.type = params[0] as RepoType;
  if (!hub() || !me()) return html`${pageHeader(say('Publish'))}${empty(hub() ? say('Publishing works with your account.') : WHY_NO_HUB, 'upload', hub() ? btn(say('Add an account'), () => void addAccount()) : undefined)}`;
  const owner = namespaces().includes(form.owner) ? form.owner : me()!.name;
  const bad = form.name && !NAME.test(form.name) ? say('Use letters, numbers, dots, dashes and underscores, up to 96.') : '';
  const go = async () => {
    const r = await act('repo.create', { name: form.name, organization: owner === me()!.name ? undefined : owner, type: form.type, visibility: form.visibility, ...(form.type === 'space' ? { sdk: form.sdk, hardware: form.hardware || undefined } : {}) });
    if (r) { const id = `${owner}/${form.name}`; form.name = ''; moment('published', id); location.hash = repoHref(form.type, id, 'upload'); }
  };
  return html`${pageHeader(say('Publish'), say('Put a model, a dataset, a Space or a kernel on Hugging Face.'))}
    <div class="h-grid wide">${card(html`<h2>${say('New repository')}</h2>
      <div class="h-kinds" role="radiogroup" aria-label=${say('Kind')}>${(['model', 'dataset', 'space', 'kernel'] as RepoType[]).map((k) => html`<button role="radio" aria-checked=${String(form.type === k)} class=${form.type === k ? 'on' : ''} @click=${() => { form.type = k; redraw(); }}>${icon(TYPE_ICON[k])}<strong>${typeName(k)}</strong></button>`)}</div>
      ${accountPicker(redraw)}${namespaces().length > 1 ? select(say('Owner'), owner, namespaces().map((n): [string, string] => [n, n]), (v) => { form.owner = v; redraw(); }, 'publish-owner') : nothing}
      ${textField(say('Name'), form.name, (v) => { form.name = v.trim(); redraw(); }, { placeholder: 'my-first-model', supporting: bad || `${owner}/${form.name || '…'}`, id: 'publish-name' })}
      ${select(say('Who can see it'), form.visibility, [['private', say('Only you or your organization')], ['public', say('Everyone')]], (v) => { form.visibility = v; redraw(); }, 'publish-visibility')}
      ${form.type === 'space' ? select(say('Made with'), form.sdk, [['gradio', 'Gradio'], ['docker', 'Docker'], ['static', say('Plain web pages')]], (v) => { form.sdk = v; redraw(); }, 'publish-sdk') : nothing}
      ${form.type === 'kernel' ? html`<p class="muted">${say('A kernel is fast code for one graphics card that models can load.')}</p>` : nothing}
      ${btn(say('Make it'), () => void go(), { important: true, icon: 'add', disabled: !form.name || !!bad })}`)}
    ${card(html`<h2>${say('Files for one you have')}</h2><div class="row">${select(say('Kind'), form.intoType, (['model', 'dataset', 'space', 'kernel'] as RepoType[]).map((k): [string, string] => [k, typeName(k)]), (v) => { form.intoType = v as RepoType; redraw(); }, 'publish-into-kind')}${textField(say('Repository'), form.into, (v) => { form.into = v.trim(); form.open = false; redraw(); }, { placeholder: `${owner}/name`, id: 'publish-into' })}</div>${btn(say('Choose files for it'), () => { form.open = true; redraw(); }, { kind: 'tonal', icon: 'upload', disabled: !/^[\w.-]+\/[\w.-]+$/.test(form.into) })}
      ${form.open ? uploadPanel(form.intoType, form.into) : nothing}`)}
    ${card(html`<h2>${say('Keep a folder up to date')}</h2><p class="muted">${say('Sends what changed in a folder, again and again, for as long as the app is open. Files you delete here stay in the repository.')}</p>
      ${pathField({ id: 'watch-folder', label: say('Folder'), value: watch.folder, kind: 'folder', onChange: (v) => { watch.folder = v; redraw(); }, update: redraw })}
      <div class="h-two">${select(say('Kind'), watch.type, (['model', 'dataset', 'space'] as RepoType[]).map((k): [string, string] => [k, typeName(k)]), (v) => { watch.type = v as RepoType; redraw(); }, 'watch-kind')}${textField(say('Repository'), watch.repo, (v) => { watch.repo = v; redraw(); }, { placeholder: `${owner}/name`, id: 'watch-repo', supporting: say('It is made if it does not exist') })}</div>${toggle(say('Only I can see it'), watch.private, (v) => { watch.private = v; redraw(); }, say('For a repository that is made now'))}
      <div class="h-two">${textField(say('Folder in the repository'), watch.into, (v) => { watch.into = v; redraw(); }, { placeholder: say('The top'), id: 'watch-into' })}${textField(say('Minutes between'), watch.minutes, (v) => { watch.minutes = v; redraw(); }, { type: 'number', id: 'watch-minutes' })}</div>
      ${textField(say('Leave out'), watch.skip, (v) => { watch.skip = v; redraw(); }, { multiline: true, rows: 2, placeholder: '*.tmp', supporting: say('One pattern on each line'), id: 'watch-skip' })}
      ${btn(say('Start'), () => void startProgram({ kind: 'hf', args: watchArgs(watch), command: 'upload', title: say`Keep ${watch.repo} up to date`, place: 'watch' }), { icon: 'sync', important: true, disabled: !watch.folder.trim() || !/^[\w.-]+\/[\w.-]+$/.test(watch.repo.trim()) || !(Number(watch.minutes) >= 1), why: say('Choose a folder, write the repository as owner/name and at least one minute.') })}${runList('watch')}`)}</div>`;
}
