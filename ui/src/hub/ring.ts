import { TemplateResult } from 'lit';
import { html } from '../words';
// The part that is done is a wavy line, so that it reads as still moving.
const WAVY = Array.from({ length: 145 }, (_, i) => { const t = (i / 144) * Math.PI * 2, r = 43 + 2.6 * Math.cos(12 * t); return `${(50 + r * Math.cos(t)).toFixed(1)} ${(50 + r * Math.sin(t)).toFixed(1)}`; }).join('L');
/** How far something is, as a ring with the number inside. */
export const ring = (share: number | undefined): TemplateResult => { const n = Math.round((share ?? 0) * 100); return html`<svg class="h-ring ${share === undefined ? 'unsure' : ''}" viewBox="0 0 100 100" width="60" height="60" aria-hidden="true"><circle cx="50" cy="50" r="43"></circle><path class="on" d=${`M${WAVY}z`} pathLength="100" stroke-dasharray=${`${share === undefined ? 25 : n} 100`} transform="rotate(-90 50 50)"></path><text x="50" y="58" text-anchor="middle">${share === undefined ? '…' : `${n}%`}</text></svg>`; };
