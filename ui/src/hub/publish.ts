// A new repository, and files for one that already exists.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, select, textField } from '../c';
import { redraw } from '../load';
import { card, empty, pageHeader } from '../views/parts';
import { hub, RepoType, WHY_NO_HUB } from './api';
import { act } from './form';
import { me, namespaces } from './state';
import { repoHref, TYPE_ICON, typeName } from './format';
import { uploadPanel } from './upload';
import { moment } from '../motion/moment';

const form = { type: 'model' as RepoType, owner: '', name: '', visibility: 'private', sdk: 'gradio', hardware: '', into: '', intoType: 'model' as RepoType, open: false };
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,94}[A-Za-z0-9])?$/;

export function publishView(params: string[]): TemplateResult {
  if (['model', 'dataset', 'space'].includes(params[0]) && form.type !== params[0] && !form.name) form.type = params[0] as RepoType;
  if (!hub() || !me()) return html`${pageHeader(say('Publish'))}${empty(hub() ? say('Publishing works with your account.') : WHY_NO_HUB, 'upload', hub() ? btn(say('Add an account'), () => { location.hash = '#/account'; }) : undefined)}`;
  const owner = namespaces().includes(form.owner) ? form.owner : me()!.name;
  const bad = form.name && !NAME.test(form.name) ? say('Use letters, numbers, dots, dashes and underscores, up to 96.') : '';
  const go = async () => {
    const r = await act('repo.create', { name: form.name, organization: owner === me()!.name ? undefined : owner, type: form.type, visibility: form.visibility, ...(form.type === 'space' ? { sdk: form.sdk, hardware: form.hardware || undefined } : {}) });
    if (r) { const id = `${owner}/${form.name}`; form.name = ''; moment('published', id); location.hash = repoHref(form.type, id, 'upload'); }
  };
  return html`${pageHeader(say('Publish'), say('Put a model, a dataset or a Space on Hugging Face.'))}
    <div class="h-grid wide">${card(html`<h2>${say('New repository')}</h2>
      <div class="h-kinds" role="radiogroup" aria-label=${say('Kind')}>${(['model', 'dataset', 'space'] as RepoType[]).map((k) => html`<button role="radio" aria-checked=${String(form.type === k)} class=${form.type === k ? 'on' : ''} @click=${() => { form.type = k; redraw(); }}>${icon(TYPE_ICON[k])}<strong>${typeName(k)}</strong></button>`)}</div>
      ${namespaces().length > 1 ? select(say('Owner'), owner, namespaces().map((n): [string, string] => [n, n]), (v) => { form.owner = v; redraw(); }, 'publish-owner') : nothing}
      ${textField(say('Name'), form.name, (v) => { form.name = v.trim(); redraw(); }, { placeholder: 'my-first-model', supporting: bad || `${owner}/${form.name || '…'}`, id: 'publish-name' })}
      ${select(say('Who can see it'), form.visibility, [['private', say('Only you or your organization')], ['public', say('Everyone')]], (v) => { form.visibility = v; redraw(); }, 'publish-visibility')}
      ${form.type === 'space' ? select(say('Made with'), form.sdk, [['gradio', 'Gradio'], ['docker', 'Docker'], ['static', say('Plain web pages')]], (v) => { form.sdk = v; redraw(); }, 'publish-sdk') : nothing}
      ${btn(say('Make it'), () => void go(), { important: true, icon: 'add', disabled: !form.name || !!bad })}`)}
    ${card(html`<h2>${say('Files for one you have')}</h2><div class="row">${select(say('Kind'), form.intoType, (['model', 'dataset', 'space'] as RepoType[]).map((k): [string, string] => [k, typeName(k)]), (v) => { form.intoType = v as RepoType; redraw(); }, 'publish-into-kind')}${textField(say('Repository'), form.into, (v) => { form.into = v.trim(); form.open = false; redraw(); }, { placeholder: `${owner}/name`, id: 'publish-into' })}</div>${btn(say('Choose files for it'), () => { form.open = true; redraw(); }, { kind: 'tonal', icon: 'upload', disabled: !/^[\w.-]+\/[\w.-]+$/.test(form.into) })}
      ${form.open ? uploadPanel(form.intoType, form.into) : nothing}`)}</div>`;
}
