// The app has its Hugging Face account and folders here. A web page has the way back to the start page.
import type { SettingItem } from '@app/views/settings-items';
import { btn, plain } from '@app/c';
import { t, tp } from '@app/i18n';
import { html } from '@app/words';
import { redraw } from '@app/load';
import { live } from 'lit/directives/live.js';
import { record, sound } from '@app/ui';
import * as R from '../src/reset.js';
/** The reset meter keeps its own switches here, away from the app's settings, so these two change those. */
const meter = (name: 'read' | 'notify', label: string, help: string): SettingItem => ({
  id: `meter-${name}`, section: 'connection', label, help, from: () => tp('Kept by the reset meter in this browser', '由重置計存喺呢個瀏覽器'),
  control: () => {
    const on = R.own()[name], change = (e: Event) => { const v = Boolean((e.target as any).selected ?? (e.target as HTMLInputElement).checked); R.setOwn({ [name]: v }); record('reset meter', `${name}: ${v ? 'on' : 'off'}`); sound('toggle'); redraw(); };
    return plain() ? html`<input type="checkbox" aria-label=${t(label)} .checked=${live(on)} @change=${change}>` : html`<md-switch aria-label=${t(label)} .selected=${live(on)} @change=${change}></md-switch>`;
  },
});
export const HUB_ITEMS: SettingItem[] = [
  { id: 'start', section: 'connection', label: 'web.set.start', help: 'web.set.start.help', from: () => tp('Nothing is stored for this', '呢樣冇嘢儲存'), control: () => btn(tp('Open the start page', '打開首頁'), () => { location.href = '../'; }, { kind: 'text' }) },
  meter('read', 'web.set.read', 'web.set.read.help'), meter('notify', 'web.set.news', 'web.set.news.help'),
];
