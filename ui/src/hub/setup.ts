// The Hugging Face steps of the first-run guide.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon } from '../c';
import { bytes } from './format';
import { pathApi } from '../local';
import { hub, WHY_NO_HUB } from './api';
import { me, readConfig, state } from './state';
import { addAccount } from './account';

export function accountStep(update: () => void): TemplateResult {
  const a = me();
  return a ? html`<p class="row">${icon('check_circle')}<span>${say`You are ${a.name}. This step is done.`}</span></p>`
    : html`<p>${say('With your account you can chat, upload and open private repositories. You can also do this later.')}</p>${btn(say('Add your account'), () => void addAccount(update), { kind: 'tonal', icon: 'person_add', disabled: !hub(), why: hub() ? undefined : WHY_NO_HUB })}`;
}
export function folderStep(update: () => void): TemplateResult {
  const c = state.config;
  const choose = async () => { const p = await pathApi()?.browse('folder'); if (p?.exists && p.path) { await hub()!.setConfig('HF_HUB_CACHE', p.path); await readConfig(); update(); } };
  return html`<p>${say('Models can be large. This is where they go, shared with other Hugging Face programs.')}</p>${c ? html`<p><code>${c.paths.cache}</code>${state.free !== undefined ? html`<br><small>${say`${bytes(state.free)} free`}</small>` : nothing}</p>${btn(say('Choose another folder'), () => void choose(), { kind: 'tonal', icon: 'folder_open' })}` : html`<p class="muted">${WHY_NO_HUB}</p>`}`;
}
