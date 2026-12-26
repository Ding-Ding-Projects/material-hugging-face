import { TemplateResult } from 'lit';
import { html } from '../words';
/** How far something is, as a ring with the number inside. */
export const ring = (share: number | undefined): TemplateResult => { const n = Math.round((share ?? 0) * 100); return html`<svg class="h-ring" viewBox="0 0 44 44" width="52" height="52" aria-hidden="true"><circle cx="22" cy="22" r="18"></circle><circle class="on" cx="22" cy="22" r="18" pathLength="100" stroke-dasharray=${`${share === undefined ? 25 : n} 100`} transform="rotate(-90 22 22)"></circle><text x="22" y="26" text-anchor="middle">${share === undefined ? '…' : `${n}%`}</text></svg>`; };
