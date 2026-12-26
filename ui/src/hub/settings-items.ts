import type { SettingItem } from '../views/settings-items';
import { t } from '../i18n';
import { btn, toggle } from '../c';
import { refresh } from '../load';
import { html, say } from '../words';
import { hub, WHY_NO_HUB } from './api';
import { me, readConfig, state } from './state';

const go = (hash: string) => () => { location.hash = hash; };
/** The Hugging Face part of the Settings page. The full list is on the Configuration page. */
export const HUB_ITEMS: SettingItem[] = [
  { id: 'hub-account', section: 'connection', label: 'hub.set.account', help: 'hub.set.account.help', from: () => me()?.name ?? say('Nobody is signed in'), control: () => btn(me() ? say('Manage') : say('Add your account'), go('#/account'), { kind: 'tonal' }) },
  { id: 'hub-config', section: 'connection', label: 'hub.set.config', help: 'hub.set.config.help', from: () => state.config?.paths.home ?? say('Read from this computer when the app opens'), control: () => btn(say('Open'), go('#/config'), { kind: 'tonal' }) },
  { id: 'hub-offline', section: 'connection', label: 'hub.set.offline', help: 'hub.set.offline.help', from: () => say('The setting HF_HUB_OFFLINE'), control: (_s, update) => {
    const on = ['1', 'true', 'yes', 'on'].includes(String(state.config?.variables.find((v) => v.name === 'HF_HUB_OFFLINE')?.used ?? '').toLowerCase());
    return hub() ? toggle(t('hub.set.offline'), on, async (v) => { await hub()!.setConfig('HF_HUB_OFFLINE', v ? '1' : ''); await readConfig(); update(); }) : html`<span class="why">${WHY_NO_HUB}</span>`;
  } },
  { id: 'hub-reload', section: 'connection', label: 'hub.set.reload', help: 'hub.set.reload.help', from: () => say('Nothing is stored for this'), control: () => btn(t('set.api.reload'), () => refresh(), { kind: 'text' }) },
];
