// This page as an app of its own on a phone: how to add it, and what its certificate means there.
import { html, nothing, TemplateResult } from 'lit';
import { tp } from '@app/i18n';
import { btn, icon } from '@app/c';
import { openModal } from '@app/modal';
import { card } from '@app/views/parts';
import { badge } from './parts';
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const standalone = (): boolean => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
export function homeHelp(): void {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname), li = (a: string, b: string) => html`<li><b>${a}</b><span class="muted">${b}</span></li>`;
  openModal((m) => html`<h2>${tp('On the Home Screen', '擺上主畫面')}</h2><p>${tp('It gets its own icon and the whole screen. It costs nothing and never runs out.', '有自己嘅圖示同成個畫面。唔使錢，亦都唔會過期。')}</p>
    ${local ? html`<p class="w-limit">${icon('home')}<span>${tp('Open this page on the phone first, with the home network link from the app that hosts it.', '首先喺電話打開呢版，用裝住佢嗰個程式嘅家居網絡連結。')}</span></p>` : nothing}
    <h3>iPhone, iPad</h3><ol class="w-steps">${li(tp('Open this page in Safari', '用 Safari 打開呢版'), tp('Other browsers on an iPhone have the same button in their share menu', 'iPhone 其他瀏覽器都係喺分享選單'))}${li(tp('Tap Share, then Add to Home Screen', '撳「分享」，再撳「加至主畫面」'), tp('Leave Open as Web App on', '保持「以網頁 App 開啟」開住'))}${li(tp('Open it from the Home Screen and sign in once more', '喺主畫面打開，再登入多一次'), tp('An app on the Home Screen keeps its own sign-in, apart from Safari', '主畫面嘅 App 有自己嘅登入，同 Safari 分開'))}</ol>
    <details><summary>${tp('It stays empty or says it cannot connect', '一片空白，或者話連唔到')}</summary><p>${tp('Safari lets you go past the warning about this page\'s own certificate, but an app on the Home Screen usually does not ask. The iPhone then has to be told to trust the maker of this certificate.', 'Safari 畀你越過呢版證書嘅警告，但係主畫面嘅 App 通常唔會問。咁就要話畀 iPhone 知信任整呢張證書嗰個。')}</p>
      <p class="w-limit">${icon('shield')}<span>${tp('What that means: the iPhone then accepts every certificate made by this one computer. The maker is limited to home addresses, so it cannot stand for a website such as your bank. You can take it back at any time in the same place.', '意思係：iPhone 之後會接受呢部電腦整嘅所有證書。不過規限咗淨係家居地址，所以扮唔到銀行之類嘅網站。隨時可以喺同一個地方收返。')}</span></p>
      <ol class="w-steps">${li(tp('Get the certificate with the button below, in Safari', '用 Safari 撳下面個掣攞證書'), tp('Allow the download when it asks', '問你就准許下載'))}${li(tp('Settings, Profile Downloaded, Install', '「設定」、「已下載描述檔」、「安裝」'), tp('Tap More Details first. Its SHA-256 fingerprint has to be the one the app that hosts this page shows. If it is not, stop.', '先撳「更多詳細資料」。SHA-256 指紋要同裝住呢版嗰個程式顯示嘅一樣。唔一樣就停手。'))}${li(tp('Settings, General, About, Certificate Trust Settings', '「設定」、「一般」、「關於本機」、「憑證信任設定」'), tp('Switch on Material Hugging Face at home, maker', '開啟 Material Hugging Face at home, maker'))}</ol>
      ${btn(tp('Get the certificate', '攞證書'), () => { location.href = '/home.crt'; }, { kind: 'outlined', icon: 'download' })}</details>
    <h3>Android</h3><p>${tp('Open the menu of the browser and tap Add to Home screen.', '打開瀏覽器選單，撳「加到主畫面」。')}</p>
    <div class="row end">${btn(tp('Close', '關閉'), () => m.close(), { kind: 'text' })}</div>`, { label: tp('On the Home Screen', '擺上主畫面') });
}
export const homeCard = (): TemplateResult | typeof nothing => (standalone() || (globalThis as any).hfPhone ? nothing : card(html`<div class="row g16">${badge('add_to_home_screen', 't')}<div class="f1"><h3>${tp('On the Home Screen', '擺上主畫面')}</h3><p class="muted">${tp('With its own icon and the whole screen', '有自己嘅圖示同成個畫面')}</p></div>${btn(tp('Show me how', '教我點做'), homeHelp, { kind: 'tonal' })}</div>`));
// Safari makes the page larger when a field with small letters is entered, and leaves it so. This stops that; making it larger with two fingers still works there.
if (iphone) document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover');
