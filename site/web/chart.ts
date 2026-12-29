// How long the builds and checks of the project take, drawn from what GitHub says.
import { nothing, TemplateResult } from 'lit';
import { html } from '@app/words';
import { tp } from '@app/i18n';
import { chip, icon } from '@app/c';
import { redraw } from '@app/load';
import { liveChart } from '@app/live-chart';
import { API } from '@app/records/releases';
import { formatTime } from '@app/ui';
interface Run { name: string; at: number; seconds: number }
let runs: Run[] | undefined, asked = 0, only = '';
const time = (s: number) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
export const readRuns = (list: any[]): Run[] => (list ?? []).filter((r) => r.status === 'completed' && r.conclusion === 'success' && String(r.path).startsWith('.github/workflows/')).map((r) => ({ name: r.name, at: Date.parse(r.run_started_at), seconds: (Date.parse(r.updated_at) - Date.parse(r.run_started_at)) / 1000 })).filter((r) => r.seconds > 0).reverse();
/** Asked again every five minutes while the page is open, which is well inside what GitHub allows. */
function ask(): void {
  if (Date.now() - asked < 300_000) return; asked = Date.now();
  void fetch(`${API}/actions/runs?branch=main&per_page=100&status=success`, { headers: { accept: 'application/vnd.github+json' } }).then((r) => (r.ok ? r.json() : Promise.reject())).then((x) => { runs = readRuns(x.workflow_runs); redraw(); }, () => { runs ??= []; redraw(); });
  setTimeout(() => { if (location.hash === '#/status' && !document.hidden) redraw(); }, 301_000);
}
export function checksChart(): TemplateResult | typeof nothing {
  ask(); if (!runs) return nothing;
  const names = [...new Set(runs.map((r) => r.name))].filter((n) => runs!.filter((r) => r.name === n).length > 1).sort(); if (!names.length) return nothing;
  const now = names.includes(only) ? only : names.includes('Desktop release') ? 'Desktop release' : names[0], l = runs.filter((r) => r.name === now).slice(-30);
  return html`<section class="card wd-chart"><h2>${icon('show_chart')}${tp('How long it takes', '要幾耐')}</h2><div class="chip-row" role="group" aria-label=${tp('Which check', '邊個檢查')}>${names.map((n) => chip(n, n === now, () => { only = n; redraw(); }))}</div>
    ${liveChart({ marks: l.map((r) => String(r.at)), series: [{ name: now, values: l.map((r) => r.seconds) }], label: tp('Time of each run', '每次用咗嘅時間'), value: time, scale: (v) => [0, Math.max(1, ...v) * 1.15], place: (m) => formatTime(Number(m)), placeName: tp('Started', '開始'), fill: true, newest: l.at(-1)!.at + l.at(-1)!.seconds * 1000 })}</section>`;
}
