// Putting a Space on another web page: its own address, a frame, or the Gradio element.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, slider, toggle } from '../c';
import { openModal } from '../modal';
import { copy } from '../ui';
import { t } from '../i18n';
import { code } from './form';

export function spaceCode(host: string, o: { width: number; height: number; theme: string; bare: boolean }): string {
  const q = [o.theme && `__theme=${o.theme}`, o.bare && 'embed=true'].filter(Boolean).join('&');
  return `<iframe\n  src="${host}${q ? `/?${q}` : ''}"\n  title="${new URL(host).hostname.split('.')[0]}"\n  width="${o.width}"\n  height="${o.height}"\n  frameborder="0"\n></iframe>`;
}
export function shareSpace(host: string, sdk: string | undefined, version: string | undefined): void {
  let width = 850, height = 450, bare = true, dark = false;
  const gradio = sdk === 'gradio' && /^\d+\.\d+\.\d+$/.test(version ?? '');
  const block = (title: string, text: string, name: string, about?: string): TemplateResult => html`<h3>${title}</h3>${about ? html`<p class="muted">${about}</p>` : nothing}${code(text, name)}<div class="row">${btn(t('action.copy'), () => void copy(text, title), { kind: 'tonal', icon: 'content_copy' })}</div>`;
  openModal((m) => html`<div class="sheet-head"><h2>${say('Put it on another page')}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => m.close()}>×</button></div>
    ${block(say('Its own address'), host, 'a.txt')}
    <h3>${say('In a frame')}</h3><div class="h-two">${slider(say`Width, ${width}`, width, 300, 1600, 10, (v) => { width = v; m.redraw(); }, 'share-width')}${slider(say`Height, ${height}`, height, 200, 1400, 10, (v) => { height = v; m.redraw(); }, 'share-height')}
      ${toggle(say('Dark'), dark, (v) => { dark = v; m.redraw(); })}${sdk === 'gradio' ? toggle(say('Without the edges of Gradio'), bare, (v) => { bare = v; m.redraw(); }) : nothing}</div>
    ${(() => { const x = spaceCode(host, { width, height, theme: dark ? 'dark' : 'light', bare: bare && sdk === 'gradio' }); return html`${code(x, 'a.html')}<div class="row">${btn(t('action.copy'), () => void copy(x, 'HTML'), { kind: 'tonal', icon: 'content_copy' })}</div>`; })()}
    ${gradio ? block(say('As a part of the page'), `<script type="module" src="https://gradio.s3-us-west-2.amazonaws.com/${version}/gradio.js"></script>\n<gradio-app src="${host}"></gradio-app>`, 'b.html', say('Loads faster and grows with what is in it.')) : nothing}`, { label: say('Put it on another page'), className: 'sheet wide' });
}
