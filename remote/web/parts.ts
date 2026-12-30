// Small pieces that several of these pages draw.
import { html, nothing, TemplateResult } from 'lit';
import { tp } from '@app/i18n';
import { icon, iconBtn, plain } from '@app/c';
import { contextMenu, type MenuItem } from '@app/ui';
import { shapePath, type Shape } from '@app/shapes';
import { S, here, type Computer } from './net';

export const blob = (): TemplateResult => html`<svg class="w-blob a" viewBox="0 0 100 100" aria-hidden="true"><path d=${shapePath('cookie' as Shape)}></path></svg><svg class="w-blob b" viewBox="0 0 100 100" aria-hidden="true"><path d=${shapePath('flower' as Shape)}></path></svg>`;
export const mark = (): TemplateResult => html`<img src="/icon.svg" alt="" width="32" height="32">`;
export const badge = (name: string, tone = 'n'): TemplateResult | typeof nothing => (plain() ? nothing : html`<span class="w-badge ${tone}">${icon(name)}</span>`);
export const tag = (text: string, tone = '', ic = ''): TemplateResult => html`<span class="w-tag ${tone}">${ic && !plain() ? icon(ic) : nothing}<span>${text}</span></span>`;
export const bar = (share: number | undefined, label: string): TemplateResult => (plain() ? html`<progress aria-label=${label} max="100" .value=${share === undefined ? 0 : share * 100}></progress>` : html`<span class="w-bar ${share === undefined ? 'unsure' : ''}" role="progressbar" aria-label=${label} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${share === undefined ? nothing : Math.round(share * 100)}><i style=${share === undefined ? '' : `width:${Math.max(2, Math.min(100, share * 100))}%`}></i></span>`);
export const empty = (ic: string, text: string, more: TemplateResult | typeof nothing = nothing): TemplateResult => html`<div class="w-empty">${badge(ic, 's')}<p>${text}</p>${more}</div>`;
/** The "more" button: a menu with the search and regex bar every menu has. */
export const more = (label: string, items: () => MenuItem[]): TemplateResult => iconBtn('more_vert', label, (e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); contextMenu(r.right - 240, r.bottom + 4, items()); });
/** The same menu for a right click and for a long press on a phone, which browsers report as one. */
export const menuOn = (items: () => MenuItem[]) => (e: MouseEvent): void => { if ((e.target as HTMLElement).closest('input, textarea, md-outlined-text-field')) return; const list = items(); if (!list.length) return; e.preventDefault(); e.stopPropagation(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); contextMenu(e.clientX || r.left, e.clientY || r.bottom, list); };
export const level = (c: Computer): string => (!c.online ? tp('Away', '唔喺度') : c.level === 'control' ? tp('Online, may be controlled', '喺線，可以控制') : c.level === 'look' ? tp('Online, look only', '喺線，淨係睇得') : tp('Online, control is off', '喺線，控制閂咗'));
/** Said while the page looks for the server that it lost. */
export const lost = (): TemplateResult | typeof nothing => (S.live ? nothing : html`<p class="w-limit" role="status">${icon('cloud_off')}<span>${tp('Looking for the connection. What you see may be a little old.', '搵緊連線。你見到嘅可能舊少少。')}</span></p>`);
/** Said once at the top of a page when the computer on screen cannot be used fully. */
export function limits(): TemplateResult | typeof nothing {
  const c = here(); if (!c || !S.live) return lost();
  const text = !c.online ? tp(`${c.name} is away: its app is closed, or it sleeps.`, `${c.name} 唔喺度：程式閂咗，或者佢瞓咗。`) : c.level === 'off' ? tp(`Control is switched off in the app on ${c.name}.`, `${c.name} 上面嘅程式閂咗控制。`) : c.level === 'look' ? tp(`${c.name} allows looking only.`, `${c.name} 淨係畀人睇。`) : '';
  return text ? html`<p class="w-limit" role="status">${icon(c.online ? 'lock' : 'cloud_off')}<span>${text}</span></p>` : nothing;
}
/** Waits for something that comes by itself. */
export const waiting = (): TemplateResult => (here()?.online && here()?.level !== 'off' ? html`<div class="w-empty" aria-busy="true">${plain() ? html`<progress></progress>` : html`<md-circular-progress indeterminate aria-label=${tp('Loading', '載入中')}></md-circular-progress>`}<p>${tp('One moment…', '等等…')}</p></div>` : empty('cloud_off', tp('Nothing to see until this computer is back.', '等呢部電腦返嚟先有嘢睇。')));
