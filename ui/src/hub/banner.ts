// One line at the top when something about the account or the network changes how the app works.
import { nothing } from 'lit';
import { html, say } from '../words';
import { addAccount } from './account';
import { me, readConfig, state } from './state';
import { hub } from './api';
import { icon } from '../c';

export function accountBanner(draw: () => void) {
  const offline = ['1', 'true', 'yes', 'on'].includes(String(state.config?.variables.find((v) => v.name === 'HF_HUB_OFFLINE')?.used ?? '').toLowerCase());
  if (offline) return html`<div class="h-banner" role="status">${icon('cloud_off')}<span>${say('Offline mode is on. Only what is on this computer works.')}</span><button class="h-link" @click=${async () => { await hub()!.setConfig('HF_HUB_OFFLINE', '0'); await readConfig(); draw(); }}>${say('Go online')}</button></div>`;
  if (me()?.broken) return html`<div class="h-banner" role="status">${icon('key_off')}<span>${say('Your token can no longer be read. Add your account again.')}</span><button class="h-link" @click=${() => void addAccount(draw)}>${say('Add it again')}</button></div>`;
  return nothing;
}
