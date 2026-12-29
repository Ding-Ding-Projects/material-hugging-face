// Two steps of the first-run guide. The app asks for an account and a folder; a visitor needs neither.
import { TemplateResult } from 'lit';
import { html } from '@app/words';
import { tp } from '@app/i18n';
import { icon } from '@app/c';
export const accountStep = (_update: () => void): TemplateResult => html`<p>${tp('You need no account. Your settings and work stay in this browser and are sent nowhere.', '唔使開戶口。你嘅設定同嘢淨係留喺呢個瀏覽器，唔會送去任何地方。')}</p>`;
export const folderStep = (_update: () => void): TemplateResult => html`<p class="row">${icon('install_desktop')}<span>${tp('The app is a separate download for Windows and Linux. The Downloads page has the setup and the portable version.', '程式要另外下載，有 Windows 同 Linux 版。「下載」嗰頁有安裝版同便攜版。')}</span></p>`;
