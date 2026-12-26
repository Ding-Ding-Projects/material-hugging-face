// Real readings of this session, for the live charts: how long Hugging Face took to answer, and how
// fast files come in. Nothing is kept after the app closes, and nothing is filled in between.
import { html, say } from '../words';
import { nothing, TemplateResult } from 'lit';
import { liveChart } from '../live-chart';
import { chip } from '../c';
import { redraw } from '../load';
import { formatTime } from '../ui';
import { inWindow, Point, WINDOWS } from '../records/chart-math';
import { bytes } from './format';
import { scale } from './lines';

const answers: Point[] = [], speeds: Point[] = [];
let span = '5m';
const keep = (l: Point[], v: number) => { l.push({ at: Date.now(), v }); if (l.length > 1200) l.splice(0, l.length - 1200); };
export const answered = (ms: number | undefined): void => { if (ms !== undefined && ms > 0) keep(answers, ms); };
/** One reading each second at most, and a last one of nothing when the downloads end. */
export function came(perSecond: number, running: boolean): void { const last = speeds.at(-1); if (!running && (!last || last.v === 0)) return; if (last && Date.now() - last.at < 1000 && running) return; keep(speeds, running ? perSecond : 0); }
const clock = (m: string) => formatTime(Number(m), { date: false, seconds: true, zone: false });
function chart(all: Point[], name: string, label: string, value: (v: number) => string, oldAfter?: number): TemplateResult {
  const l = inWindow(all, WINDOWS.find(([k]) => k === span)![1], Date.now());
  return html`<div class="row wrap h-chips">${WINDOWS.map(([k]) => chip(({ '1m': say('1 minute'), '5m': say('5 minutes'), '1h': say('1 hour'), all: say('Everything') } as Record<string, string>)[k], span === k, () => { span = k; redraw(); }))}</div>
    ${l.length < 2 ? html`<p class="muted">${say('Waiting for readings of this time.')}</p>` : liveChart({ marks: l.map((p) => String(p.at)), series: [{ name, values: l.map((p) => p.v) }], label, value, scale: (v) => scale(v, true), place: clock, placeName: say('Time'), height: 130, newest: l.at(-1)!.at, oldAfter })}`;
}
export const answerChart = (): TemplateResult => chart(answers, say('Time to answer'), say('How fast Hugging Face answers'), (v) => `${Math.round(v)} ms`);
export const speedChart = (running: boolean): TemplateResult | typeof nothing => (speeds.length > 1 || running ? chart(speeds, say('Download speed'), say('How fast files come in'), (v) => `${v ? bytes(v) : '0 B'}/s`, running ? 10_000 : undefined) : nothing);
