// Programs that run on this computer for you: hf and uv. Each keeps going while you do something
// else, and its last lines stay here until you clear them.
import { zh } from '../cantonese';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, progress, textField } from '../c';
import { redraw } from '../load';
import { copy, toast } from '../ui';
import { jobs } from '../jobs';
import { provide } from '../workbar';
import { t, tp } from '../i18n';
import { hub, WHY_NO_HUB } from './api';
import { fail } from './form';
import { bytes, duration } from './format';
import { waitForPlan } from './plan-state';

export interface Run { talk?: boolean; draft?: string; key: string; title: string; line: string; text: string; state: 'starting' | 'running' | 'done' | 'failed' | 'stopped'; code?: number | null; error?: string; got?: number; all?: number; began: number; ended?: number; job: number; place: string }
const runs: Run[] = [];
const KEEP = 400_000;
let n = 0, hearing = false;

provide('programs', () => runs.filter((r) => !r.ended).map((r) => ({ id: `r:${r.key}`, icon: 'terminal', title: r.title, detail: r.state === 'starting' && r.all ? say`Fetching the program, ${bytes(r.got ?? 0)} of ${bytes(r.all)}` : r.text.trimEnd().split('\n').at(-1)?.slice(0, 90) || undefined, share: r.state === 'starting' && r.all ? (r.got ?? 0) / r.all : lastPercent(r.text), stop: () => { void hub()?.stopProgram(r.key); } })));
/** How far a program says it is, from the last progress line it wrote. */
export const lastPercent = (text: string): number | undefined => { const m = /(\d{1,3})%\|/.exec(text.slice(-400).split('\n').at(-1) ?? ''); return m && Number(m[1]) <= 100 ? Number(m[1]) / 100 : undefined; };

/** Joins new text to old the way a terminal shows it: a lone return starts the last line again. */
export function join(before: string, text: string): string {
  let out = before;
  for (const part of text.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r\n/g, '\n').split(/(\r)/)) {
    if (part === '\r') out = `${out.slice(0, out.lastIndexOf('\n') + 1)}\u0000`;
    else if (part) out = (out.endsWith('\u0000') ? out.slice(0, -1) : out) + part;
  }
  out = out.replace(/\u0000$/, '');
  return out.length > KEEP ? out.slice(-KEEP).replace(/^[^\n]*\n/, '') : out;
}
function hear(): void {
  if (hearing || !hub()) return; hearing = true;
  hub()!.on('program', (e: any) => {
    const r = runs.find((x) => x.key === e.key); if (!r) return;
    if (e.type === 'fetch') { r.got = e.got; r.all = e.all; }
    else if (e.type === 'begin') { r.state = 'running'; r.got = undefined; jobs.step(r.job, 'The program started'); }
    else if (e.type === 'talk') r.talk = true;
    else if (e.type === 'end') {
      r.talk = false;
      r.ended = Date.now(); r.code = e.code; r.error = e.error;
      r.state = e.stopped ? 'stopped' : e.error || e.code ? 'failed' : 'done';
      if (r.state === 'failed') jobs.fail(r.job, e.error ?? say`It ended with ${e.code}`); else jobs.finish(r.job);
    } else r.text = join(r.text, e.text);
    redraw();
  });
}
/** Starts one, after the computer itself has asked when it changes something. */
export async function startProgram(o: { kind: 'hf' | 'uv'; args: string[]; command?: string; cwd?: string; title: string; place: string }): Promise<Run | undefined> {
  const h = hub(); if (!h) { fail(new Error(WHY_NO_HUB)); return undefined; }
  hear();
  const key = `p${Date.now()}-${++n}`, run: Run = { key, title: o.title, line: [o.kind, ...o.args].join(' '), text: '', state: 'starting', began: Date.now(), job: 0, place: o.place };
  runs.unshift(run); if (runs.length > 30) runs.splice(runs.findIndex((r, i) => i > 20 && !!r.ended), 1);
  const r = await h.runProgram({ key, kind: o.kind, args: o.args, command: o.command, cwd: o.cwd });
  if (!r.ok) { runs.splice(runs.indexOf(run), 1); if (r.needs === 'plan') { waitForPlan({ id: key, title: o.title, href: location.hash || '#/', run: () => startProgram(o) }); toast(tp(`${o.title} waits for your AI plan and starts by itself.`, `${o.title} 等緊你嘅 AI 計劃，到時會自己開始。`)); } else if (!r.cancelled) fail(new Error(r.error)); redraw(); return undefined; }
  run.job = jobs.start('Program', o.title, ['Asked this computer to start it'], { listed: true, icon: 'terminal', again: () => startProgram(o) }); redraw();
  return run;
}
export const runsAt = (place: string): Run[] => runs.filter((r) => r.place === place);
const STATE: Record<Run['state'], () => string> = { starting: () => say('Starting'), running: () => say('Running'), done: () => say('Finished'), failed: () => say('Failed'), stopped: () => say('Stopped') };

/** A line for a shell that is open: Enter sends it. */
function tellBox(r: Run): TemplateResult {
  const send = () => { const text = r.draft ?? ''; r.draft = ''; redraw(); void hub()!.tellProgram({ key: r.key, text }).then((x) => { if (!x.ok) fail(new Error(x.error)); }); };
  return html`<form class="row wrap h-tell" @submit=${(e: Event) => { e.preventDefault(); send(); }}><div class="f1" @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); } }}>${textField(tp('A line for the shell', '俾 shell 嘅一行'), r.draft ?? '', (x) => { r.draft = x; }, { id: `tell-${r.key}` })}</div>${btn(tp('Send', '送出'), send, { icon: 'send' })}${btn(tp('Leave the shell', '離開 shell'), () => void hub()!.tellProgram({ key: r.key, end: true }), { kind: 'text' })}</form>`;
}
/** What ran from one page, newest first. */
export function runList(place: string): TemplateResult {
  const l = runsAt(place);
  return l.length ? html`<ul class="h-stack">${l.map((r) => html`<li class="card" data-key=${r.key}><div class="row sb wrap"><strong class="f1">${r.title}</strong><span class="badge state-${r.state}">${STATE[r.state]()}</span>${r.ended ? html`<small class="muted">${duration(r.ended - r.began)}</small>` : nothing}</div>
    ${r.got !== undefined ? html`<p class="muted" role="status">${say`Fetching uv first: ${bytes(r.got)} of ${bytes(r.all || undefined) || '…'}`}</p>` : nothing}${r.state === 'starting' ? progress() : nothing}
    ${r.text ? html`<pre class="h-log short" tabindex="0" role="log" aria-label=${say('What the program says')}>${r.text}</pre>` : nothing}${r.error ? html`<p class="h-error" role="alert">${zh(r.error)}</p>` : nothing}
    ${r.talk ? tellBox(r) : nothing}
    <div class="row wrap">${r.ended ? btn(say('Clear'), () => { runs.splice(runs.indexOf(r), 1); redraw(); }, { kind: 'text' }) : btn(say('Stop'), () => void hub()!.stopProgram(r.key), { kind: 'tonal', icon: 'stop' })}${r.text ? btn(t('action.copy'), () => void copy(r.text, 'Text'), { kind: 'text', icon: 'content_copy' }) : nothing}</div></li>`)}</ul>` : html``;
}
/** A button beside a command: runs it on this computer and says what that needs. */
export function runHere(args: string[], title: string, place: string, off?: string): TemplateResult {
  return html`<div class="row wrap">${btn(say('Run it here'), () => void startProgram({ kind: 'uv', args, title, place }), { icon: 'computer', disabled: !hub() || !!off, why: hub() ? off : WHY_NO_HUB })}</div>${runList(place)}`;
}
