// What one computer does right now, and what waits for a yes.
import { html, nothing, TemplateResult } from 'lit';
import { tp } from '@app/i18n';
import { btn, icon, iconBtn, plain, select } from '@app/c';
import { card } from '@app/views/parts';
import { ask, here, may, S } from './net';
import { badge, bar, empty, limits, menuOn, tag, waiting } from './parts';
import { told } from './say';

export interface Work { id: string; icon: string; title: string; detail?: string; share?: number; waiting?: boolean; held?: boolean; can: ('pause' | 'resume' | 'stop')[] }
export interface Model { id: string; name: string; note: string; running: boolean; can: ('start' | 'stop')[] }
interface Now { work: Work[]; models: Model[]; machine: { name: string; share: number; text: string }[]; plan?: { on: boolean; name: string; id: string; choices: [string, string][]; meters: { name: string; share: number; text: string }[] }; notes: { icon: string; title: string; text: string }[] }

const act = (op: string, id: string) => () => void ask(op, { id }).then(told);
export const steer = (w: Work): TemplateResult | typeof nothing => (may() ? html`${w.can.includes('pause') ? iconBtn('pause', `${tp('Pause', '暫停')}: ${w.title}`, act('work.pause', w.id)) : nothing}${w.can.includes('resume') ? iconBtn('play_arrow', `${tp('Go on', '繼續')}: ${w.title}`, act('work.resume', w.id)) : nothing}${w.can.includes('stop') ? iconBtn('stop', `${tp('Stop', '停')}: ${w.title}`, act('work.stop', w.id)) : nothing}` : nothing);
const workMenu = (w: Work) => () => (may() ? [...(w.can.includes('pause') ? [{ label: tp('Pause', '暫停'), icon: 'pause', run: act('work.pause', w.id) }] : []), ...(w.can.includes('resume') ? [{ label: tp('Go on', '繼續'), icon: 'play_arrow', run: act('work.resume', w.id) }] : []), ...(w.can.includes('stop') ? [{ label: tp('Stop', '停'), icon: 'stop', run: act('work.stop', w.id) }] : [])] : []);
export const workRow = (w: Work): TemplateResult => html`<li class="w-row" data-key=${w.id} @contextmenu=${menuOn(workMenu(w))}>${badge(w.icon, 's')}<div class="f1"><div class="row sb"><b data-user-text>${w.title}</b>${w.share === undefined ? nothing : html`<span class="w-num">${Math.round(w.share * 100)}%</span>`}</div>${w.waiting ? nothing : bar(w.held ? w.share ?? 0 : w.share, w.title)}<small class="muted">${w.waiting ? tp('Waits for its turn', '等緊輪到佢') : w.held ? tp('Paused', '暫停咗') : w.detail ?? tp('Working', '做緊')}</small></div>${steer(w)}</li>`;
export const modelRow = (m: Model): TemplateResult => html`<li class="w-row" data-key=${m.id}>${badge(m.running ? 'bolt' : 'deployed_code', m.running ? 'P' : 'n')}<div class="f1"><b data-user-text>${m.name}</b><small class="muted">${m.note}</small></div>${may() ? (m.can.includes('stop') ? btn(tp('Stop', '停'), act('models.stop', m.id), { kind: 'text' }) : m.can.includes('start') ? btn(tp('Start', '開動'), act('models.start', m.id), { kind: 'tonal' }) : nothing) : m.running ? tag(tp('Running', '行緊'), 'p') : nothing}</li>`;
const ring = (share: number, i: number) => html`<svg class="w-ring m${i}" viewBox="0 0 72 72" width="72" height="72" aria-hidden="true"><circle cx="36" cy="36" r="30"></circle><circle class="on" cx="36" cy="36" r="30" pathLength="100" stroke-dasharray=${`${Math.max(0, Math.min(100, share * 100))} 100`} transform="rotate(-90 36 36)"></circle><text x="36" y="41" text-anchor="middle">${Math.round(share * 100)}%</text></svg>`;
export function nowView(): TemplateResult {
  const n = S.topics.now as Now | undefined, asking = here()?.brief?.asking ?? [];
  return html`<h1 class="sr-only">${here()?.name ?? ''}</h1>${limits()}
    ${asking.map((a) => html`<section class="w-ask row" role="status">${icon('front_hand')}<div class="f1"><h2>${tp(`${a.tool} waits for your yes`, `${a.tool} 等你批准`)}</h2><code>${a.text}</code></div>${btn(tp('See it', '睇下'), () => { location.hash = `#/agents/${encodeURIComponent(a.id)}`; })}</section>`)}
    ${n ? html`<div class="w-two"><div class="col">
      ${card(html`<header class="row sb"><h2>${tp('Running', '行緊')}</h2>${may() && n.work.some((w) => w.can.includes('pause')) ? btn(tp('Pause all', '全部暫停'), () => { for (const w of n.work) if (w.can.includes('pause')) act('work.pause', w.id)(); }, { kind: 'text', icon: 'pause' }) : nothing}</header>${n.work.length ? html`<ul class="w-rows">${n.work.map(workRow)}</ul>` : empty('done_all', tp('Nothing runs right now.', '而家冇嘢行緊。'))}`)}
      ${card(html`<header class="row sb"><h2>${tp('Models that are ready', '準備好嘅模型')}</h2>${btn(tp('All models', '所有模型'), () => { location.hash = '#/models'; }, { kind: 'text' })}</header>${n.models.length ? html`<ul class="w-rows">${n.models.slice(0, 5).map(modelRow)}</ul>` : empty('deployed_code', tp('No model is on this computer yet.', '呢部電腦仲未有模型。'), btn(tp('Find one', '搵一個'), () => { location.hash = '#/models/find'; }, { kind: 'tonal' }))}`)}
    </div><div class="col">
      ${n.plan ? card(html`<h2>${tp('AI plan', 'AI 計劃')}${n.plan.on ? html`: <span data-user-text>${n.plan.name}</span>` : nothing}</h2>${n.plan.on ? n.plan.meters.map((m, i) => (plain() ? html`<label>${m.name}<progress max="100" .value=${m.share * 100}></progress> ${m.text}</label>` : html`<div class="row g16">${ring(m.share, i)}<div class="f1"><h3>${m.name}</h3><p class="muted">${m.text}</p></div></div>`)) : html`<p class="muted">${tp('No plan is picked, so nothing is limited.', '冇揀計劃，所以冇限制。')}</p>`}${may() ? select(tp('Plan', '計劃'), n.plan.id, n.plan.choices, (v) => void ask('plan.pick', { id: v }).then(told), 'w-plan') : nothing}`) : nothing}
      ${n.machine.length ? card(html`<h2>${tp('This computer', '呢部電腦')}</h2>${n.machine.map((m) => html`<div class="w-gauge"><div class="row sb"><span>${m.name}</span><b>${m.text}</b></div>${bar(m.share, m.name)}</div>`)}`) : nothing}
      ${n.notes.map((x) => card(html`<div class="row g16">${badge(x.icon, 't')}<div class="f1"><h3>${x.title}</h3><p class="muted">${x.text}</p></div></div>`))}
    </div></div>` : waiting()}`;
}
