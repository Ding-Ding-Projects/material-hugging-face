// Lines over days, for up to four things at once. The newest value of each stands at the end of its
// line, a pointer or the arrow keys read any day, and the same numbers are there as a table.
import { nothing, svg, TemplateResult } from 'lit';
import { html, say } from '../words';
import { redraw } from '../load';
import { count } from './format';

export interface Line { name: string; values: number[] }
const reading = new Map<string, number>();
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(document.documentElement.lang || undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** A round number at or a little above the largest value, so the marks beside the lines read easily. */
export function roundUp(n: number): number {
  if (n <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= n - 1e-9)!;
}

export function lines(id: string, label: string, days: string[], list: Line[]): TemplateResult {
  const W = 1000, H = 200, top = roundUp(Math.max(0, ...list.flatMap((l) => l.values)));
  const x = (i: number) => (days.length < 2 ? W : (i / (days.length - 1)) * W), y = (v: number) => H - (v / top) * H;
  const at = Math.min(reading.get(id) ?? -1, days.length - 1), show = at < 0 ? days.length - 1 : at;
  const move = (i: number) => { const n = Math.max(-1, Math.min(days.length - 1, i)); if (n !== at) { reading.set(id, n); redraw(); } };
  return html`<figure class="h-lines" aria-label=${label}>
    <figcaption class="row wrap">${list.map((l, i) => html`<span class="h-key"><i class="k${i + 1}"></i><span>${l.name}</span><strong>${count(l.values[show] ?? 0) || '0'}</strong></span>`)}<span class="muted" role="status">${at < 0 ? say`Newest day, ${day(days[show])}` : day(days[show])}</span></figcaption>
    <div class="h-plot" tabindex="0" role="application" aria-label=${say`${label}. The arrow keys read one day at a time.`}
      @keydown=${(e: KeyboardEvent) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); move(Math.max(0, show + (e.key === 'ArrowLeft' ? -1 : 1))); } else if (e.key === 'Escape') move(-1); }}
      @pointermove=${(e: PointerEvent) => { const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); move(Math.round(((e.clientX - b.left) / b.width) * (days.length - 1))); }} @pointerleave=${() => move(-1)}>
      ${svg`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${[0, 0.5, 1].map((g) => svg`<path class="g" d="M0 ${g * H}H${W}"></path>`)}${at >= 0 ? svg`<path class="x" d="M${x(at)} 0V${H}"></path>` : nothing}
        ${list.map((l, i) => svg`<path class="l k${i + 1}" d=${l.values.map((v, n) => `${n ? 'L' : 'M'}${x(n).toFixed(1)} ${y(v).toFixed(1)}`).join('')}></path>`)}</svg>`}
      ${list.map((l, i) => html`<span class="dot k${i + 1}" style="left:${(x(show) / W) * 100}%;top:${(y(l.values[show] ?? 0) / H) * 100}%"></span>`)}
      ${[1, 0.5].map((g) => html`<small class="h-mark" style="top:${(1 - g) * 100}%">${count(top * g)}</small>`)}</div>
    <div class="row sb muted"><small>${day(days[0])}</small><small>${day(days[days.length - 1])}</small></div>
    <details><summary>${say('The same as a table')}</summary><div class="h-table"><table><thead><tr><th scope="col">${say('Day')}</th>${list.map((l) => html`<th scope="col">${l.name}</th>`)}</tr></thead><tbody>${[...days.keys()].reverse().slice(0, 400).map((n) => html`<tr><th scope="row">${days[n]}</th>${list.map((l) => html`<td>${(l.values[n] ?? 0).toLocaleString()}</td>`)}</tr>`)}</tbody></table></div></details></figure>`;
}

/** Bars for the size of a few things, longest first, each with its number. */
export const bars = (list: { name: string; value: number; href?: string; text?: string }[]): TemplateResult => {
  const top = Math.max(1, ...list.map((l) => l.value));
  return html`<ul class="h-freq h-long">${list.map((l) => html`<li><span title=${l.name}>${l.href ? html`<a href=${l.href}>${l.name}</a>` : l.name}</span><i class="h-len" style="width:${Math.max(0.5, (l.value / top) * 100)}%"></i><strong>${l.text ?? count(l.value)}</strong></li>`)}</ul>`;
};
