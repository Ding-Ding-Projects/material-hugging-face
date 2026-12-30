import { html, TemplateResult } from 'lit';
import { tp } from '@app/i18n';
export const accountStep = (_update: () => void): TemplateResult => html`<p>${tp('You are signed in as the owner of this page. Other devices sign in with the same username and password.', '你以呢版主人身分登入咗。其他裝置用同一個用戶名同密碼。')}</p>`;
export const folderStep = (_update: () => void): TemplateResult => html`<p>${tp('Models, chats and folders stay on your computers. This page only shows them.', '模型、對話同資料夾都留喺你啲電腦。呢版淨係顯示。')}</p>`;
