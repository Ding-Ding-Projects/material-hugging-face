// Coding agents without a terminal: what they read, run and change, and the questions they wait on.
// This page can answer, stop and start jobs. It cannot switch asking off: that is done in the app.
import { html, nothing, TemplateResult } from 'lit';
import { tp } from '@app/i18n';
import { btn, icon, info, plain, select, textField } from '@app/c';
import { redraw } from '@app/load';
import { clean } from '@app/hub/clean-trace';
import { md } from '@app/markdown';
import { confirm, type MenuItem } from '@app/ui';
import { openModal } from '@app/modal';
import { filterBy, newSearch, searchBox } from '@app/regex/search-box';
import { ask, hear, may, S, type Answer } from './net';
import { badge, empty, limits, menuOn, more, tag, waiting } from './parts';
import { grow, toEnd } from './chat';
import { told, why } from './say';
import { filmOf } from './watch';

interface Job { id: string; tool: string; title: string; folder: string; model: string; state: 'starting' | 'working' | 'asking' | 'idle' | 'failed'; error?: string; rights: string; yolo?: boolean; at: number; tokens?: { in: number; out: number; window?: number }; yes?: { left: number; used: number; beyond?: boolean } }
interface FileChange { path: string; how?: string; add?: number; del?: number; diff?: string }
interface Item { id: string; kind: string; text?: string; line?: string; folder?: string; output?: string; code?: number; state?: string; files?: FileChange[]; name?: string; about?: string; steps?: { text: string; state?: string }[]; what?: string; choices?: string[]; open?: boolean; beyond?: boolean; credit?: number; questions?: { id: string; text: string; options?: { label: string; about?: string }[]; many?: boolean; free?: boolean }[] }
let shown: { id: string; seq: number; items: Item[] } | undefined, asking = '', bad = '', follow = true, choices: { tools: any[]; models: any[]; folders: string[] } | undefined, sending = false; const find = newSearch(), drafts = new Map<string, string>(), said = new Map<string, Record<string, string[]>>();
const nameOf = (t: string) => (t === 'codex' ? 'Codex' : t === 'opencode' ? 'OpenCode' : t);

async function read(id: string, after = 0): Promise<void> {
  asking = id; const r = await ask('agents.read', { id, after }); if (asking !== id) return; asking = '';
  if (!r.ok) { bad = why(r); redraw(); return; }
  if (!after || shown?.id !== id) shown = { id, seq: r.seq, items: r.items }; else { for (const i of r.items) put(i); shown.seq = r.seq; }
  bad = ''; redraw();
}
const put = (i: Item) => { const n = shown!.items.findIndex((x) => x.id === i.id); if (n < 0) shown!.items.push(i); else shown!.items[n] = i; };
hear((topic, v) => {
  if (topic === '') { shown = undefined; choices = undefined; bad = ''; return; }
  if (topic === 'again' && shown) { void read(shown.id, shown.seq); return; }
  if (topic !== 'agent' || !shown || v?.id !== shown.id) return;
  if (v.gone) { shown = undefined; location.hash = '#/agents'; return; }
  if (v.item) put(v.item);
  if (v.more) { const i = shown.items.find((x) => x.id === v.more.item), f = v.more.field as 'text' | 'output'; if (i) i[f] = ((i[f] ?? '') + v.more.text).slice(-65_536); else void read(shown.id, shown.seq); }
  if (v.seq) shown.seq = v.seq;
});
const STATE = (j: Job): TemplateResult => (j.state === 'asking' ? tag(tp('Asks', '問緊'), 't', 'front_hand') : j.state === 'failed' ? tag(tp('Failed', '失敗'), 'e', 'error') : j.state === 'idle' ? tag(tp('Done', '做完'), 's', 'check') : tag(tp('Works', '做緊'), 'p', 'smart_toy'));
const stopIt = (j: Job) => void ask('agents.stop', { id: j.id }).then(told);
const jobMenu = (j: Job) => (): MenuItem[] => [
  { label: tp('Open', '打開'), icon: 'open_in_new', run: () => { location.hash = `#/agents/${encodeURIComponent(j.id)}`; } },
  { label: tp('Watch it as a film', '當電影咁睇'), icon: 'movie', run: () => { location.hash = `#/agents/${encodeURIComponent(j.id)}/watch`; } },
  ...(may() ? [{ label: tp('Stop', '停'), icon: 'stop', run: () => stopIt(j) }, ...(j.yolo ? [{ label: tp('Ask again from now on', '由而家開始再問'), icon: 'front_hand', run: () => void ask('agents.ask-again', { id: j.id }).then(told) }] : [])] : []),
];
const tail = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
function side(list: Job[] | undefined, id: string): TemplateResult {
  const l = list && filterBy(find, list, (j) => `${j.title} ${nameOf(j.tool)} ${j.folder} ${j.model}`, redraw);
  return html`<aside class="w-side">${may() ? btn(tp('New job', '新工作'), () => void newJob(), { kind: 'tonal', icon: 'add' }) : nothing}${searchBox({ label: tp('Search jobs', '搵工作'), state: find, onChange: redraw, id: 'w-job-find' })}
    ${!l ? waiting() : l.items.length ? html`<ul class="w-rows">${l.items.map((j) => html`<li data-key=${j.id} @contextmenu=${menuOn(jobMenu(j))}><a class="w-row ${j.id === id ? 'on' : ''}" href="#/agents/${encodeURIComponent(j.id)}" aria-current=${j.id === id ? 'page' : nothing}>${badge(j.yolo ? 'local_fire_department' : 'smart_toy', j.yolo ? 'e' : 'n')}<span class="f1"><b class="el" data-user-text>${j.title || tp('A job', '一份工')}</b><small class="muted el">${nameOf(j.tool)}, ${tail(j.folder)}</small></span>${STATE(j)}</a></li>`)}</ul>` : empty('smart_toy', list!.length ? tp('No job matches.', '冇工作啱。') : tp('No jobs yet.', '仲未有工作。'))}
    <p class="muted w-hint">${tp('A job works in a folder that was opened in the desktop app before. A new folder is chosen there.', '工作只會喺桌面程式開過嘅資料夾度做。新資料夾要喺嗰度揀。')}</p></aside>`;
}
async function newJob(): Promise<void> {
  const r = told(await ask('agents.choices')); if (!r.ok) return; choices = r as any;
  const c = choices!, f = { tool: c.tools[0]?.id ?? '', folder: c.folders[0] ?? '', model: '0', rights: 'ask', text: '' }; let busy = false, err: Answer | undefined;
  openModal((m) => html`<h2>${tp('New job', '新工作')}</h2>${!c.folders.length ? empty('folder_off', tp('Open a folder with an agent in the desktop app first. It then shows here.', '首先喺桌面程式用個幫手打開一個資料夾，之後就會喺呢度見到。')) : html`
    ${select(tp('Agent', '幫手'), f.tool, c.tools.map((x) => [x.id, `${x.name}${x.ready ? '' : tp(', comes by itself first', '，會自己裝先')}`]), (v) => { f.tool = v; m.redraw(); }, 'w-tool')}
    ${select(tp('Folder', '資料夾'), f.folder, c.folders.map((x) => [x, x]), (v) => { f.folder = v; m.redraw(); }, 'w-folder')}
    ${select(tp('Model', '模型'), f.model, c.models.map((x, i) => [String(i), `${x.label}${x.hint ? `, ${x.hint}` : ''}`]), (v) => { f.model = v; m.redraw(); }, 'w-agent-model')}
    ${select(tp('What it may do', '佢做得乜'), f.rights, [['read', tp('Only read', '淨係讀')], ['ask', tp('Ask before every change and command', '每次改嘢同行指令都問先')], ['edit', tp('Change files in this folder, ask before commands', '可以改呢個資料夾嘅檔案，行指令要問先')]], (v) => { f.rights = v; m.redraw(); }, 'w-rights')}
    ${textField(tp('What should it do?', '要佢做乜？'), f.text, (v) => { f.text = v; }, { multiline: true, rows: 5, id: 'w-task' })}
    ${err ? html`<p class="w-bad" role="alert">${why(err)}</p>` : nothing}`}
    <div class="row end">${btn(tp('Cancel', '取消'), () => m.close(), { kind: 'text' })}${c.folders.length ? btn(tp('Start', '開始'), async () => { if (busy || !f.text.trim()) return; busy = true; m.redraw(); const a = await ask('agents.start', { tool: f.tool, folder: f.folder, model: c.models[Number(f.model)], text: f.text, rights: f.rights }); busy = false; if (a.ok) { m.close(); location.hash = `#/agents/${encodeURIComponent(a.id)}`; } else { err = a; m.redraw(); } }, { disabled: busy, id: 'w-job-go' }) : nothing}</div>`, { label: tp('New job', '新工作') });
}
/** What a program or an agent wrote is shown without the keys in it, as the app does. */
const covered = new Map<string, string>();
const safe = (text = ''): string => { const was = covered.get(text); if (was !== undefined) return was; const t = clean(text, { secrets: true, names: false }).text; if (covered.size > 400) covered.clear(); covered.set(text, t); return t; };
export const diffView = (text: string): TemplateResult => html`<div class="w-diff" data-user-text>${safe(text).split('\n').filter((l) => !/^(diff |index |--- |\+\+\+ |new file|deleted file|\\ No)/.test(l)).slice(0, 800).map((l) => html`<div class=${l[0] === '+' ? 'a' : l[0] === '-' ? 'd' : l.startsWith('@@') ? 'h' : ''}>${l || ' '}</div>`)}</div>`;
const step = (ic: string, body: unknown, tone = '', key = ''): TemplateResult => html`<div class="w-step ${tone}" data-key=${key}><span class="w-dot">${plain() ? nothing : icon(ic)}</span><div class="w-body">${body}</div></div>`;
const CHOICE: Record<string, () => string> = { once: () => tp('Yes, once', '好，今次'), session: () => tp('Yes, for this session', '好，成個工作階段'), no: () => tp('No', '唔好'), stop: () => tp('Stop the job', '停咗份工') };
const answer = (i: Item, choice: string, answers?: object) => void ask('agents.answer', { id: shown!.id, item: i.id, choice, answers }).then(told);
function question(i: Item, j: Job): TemplateResult {
  const heads: Record<string, string> = { run: tp(`May ${nameOf(j.tool)} run this?`, `畀唔畀 ${nameOf(j.tool)} 行呢個？`), change: tp(`May ${nameOf(j.tool)} change this?`, `畀唔畀 ${nameOf(j.tool)} 改呢啲？`), more: tp(`${nameOf(j.tool)} asks for more room`, `${nameOf(j.tool)} 想要多啲權限`), question: tp(`${nameOf(j.tool)} has a question`, `${nameOf(j.tool)} 有嘢想問`) };
  const mine = said.get(i.id) ?? {}, pick = (q: string, v: string, many?: boolean) => { const l = mine[q] ?? []; mine[q] = many ? (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]) : [v]; said.set(i.id, mine); redraw(); };
  return html`<section class="w-ask" role="group" aria-label=${heads[i.what ?? ''] ?? ''}><h2>${icon('front_hand')}<span>${heads[i.what ?? ''] ?? i.text}</span></h2>
    ${i.line ? html`<pre class="w-line">${safe(i.line)}</pre>` : nothing}${i.text ? html`<p data-user-text>${safe(i.text)}</p>` : nothing}${i.folder ? html`<p>${tp('In', '喺')} <code>${i.folder}</code></p>` : nothing}${i.files?.map((f) => html`<div class="w-file"><b>${f.path}</b>${f.diff ? diffView(f.diff) : nothing}</div>`)}
    ${i.questions?.map((q) => html`<fieldset><legend>${q.text}</legend>${q.options?.map((o) => html`<label class="w-pick"><input type=${q.many ? 'checkbox' : 'radio'} name=${`${i.id}-${q.id}`} .checked=${(mine[q.id] ?? []).includes(o.label)} ?disabled=${!may()} @change=${() => pick(q.id, o.label, q.many)}><span><b>${o.label}</b>${o.about ? html`<small>${o.about}</small>` : nothing}</span></label>`)}${q.free ? textField(tp('Your own words', '你自己嘅字'), q.options?.some((o) => (mine[q.id] ?? []).includes(o.label)) ? '' : mine[q.id]?.[0] ?? '', (v) => { mine[q.id] = v ? [v] : []; said.set(i.id, mine); }) : nothing}</fieldset>`)}
    ${may() ? html`<div class="w-acts">${(i.choices ?? []).map((c) => html`<button class="w-act ${c === 'once' ? 'first' : ''}" @click=${() => answer(i, c, i.what === 'question' ? mine : undefined)}>${i.what === 'question' && c === 'once' ? tp('Answer', '答') : CHOICE[c]?.() ?? c}</button>`)}</div>${i.beyond ? html`<p>${tp('This goes beyond what the job may do, so yes credits do not answer it.', '呢樣超出份工嘅權限，所以 yes credits 唔會答。')}</p>` : i.what === 'question' ? nothing : yesCredits(j)}` : html`<p>${tp('This computer allows looking only, so the answer is given there.', '呢部電腦淨係畀人睇，要喺嗰邊答。')}</p>`}</section>`;
}
/** Yeses given ahead: that many questions are then approved by themselves. The app counts them. */
function yesCredits(j: Job): TemplateResult | typeof nothing {
  if (!may() || j.yolo) return nothing;
  const left = j.yes?.left ?? 0, add = (n: number) => () => void ask('agents.yes', { id: j.id, n }).then(told);
  return html`<div class="w-credits"><span>${icon('confirmation_number')}<b>${tp(`${left} yes credits left`, `仲有 ${left} 個 yes credits`)}</b>${info(tp('Each one answers one of the next questions with yes, so the job goes on without you. They do not cover questions that go beyond what this job may do.', '每個代你答一條之後嘅問題做「好」，份工就唔使等你。超出呢份工權限嘅問題唔包。'))}</span><span class="w-few">${[5, 10, 25].map((n) => html`<button class="w-act small" @click=${add(n)} title=${tp(`The next ${n} questions are approved by themselves`, `之後 ${n} 條問題會自己批准`)}>+${n}</button>`)}${left ? html`<button class="w-act small" @click=${() => void ask('agents.yes-back', { id: j.id }).then(told)}>${tp('Take back', '收返')}</button>` : nothing}</span></div>`;
}
function item(i: Item, j: Job): TemplateResult {
  const wait = i.state === 'running', tone = i.state === 'failed' || i.state === 'refused' ? 'bad' : i.state === 'done' ? 'ok' : '';
  switch (i.kind) {
    case 'you': return step('person', html`<p class="pre w-you" data-user-text>${safe(i.text)}</p>`, '', i.id);
    case 'text': return step('smart_toy', html`<div class="w-md" data-user-text>${md(safe(i.text))}</div>`, '', i.id);
    case 'thought': return step('psychology', html`<details><summary>${tp('What it thought', '佢點諗')}</summary><div class="w-md" data-user-text>${md(safe(i.text))}</div></details>`, '', i.id);
    case 'run': return step('terminal', html`<h3>${i.credit ? html`${tag(tp('Yes credit', 'Yes credit'), 't', 'confirmation_number')} ` : nothing}${wait ? tp('Runs a command', '行緊指令') : i.state === 'refused' ? tp('Was not allowed to run this', '冇畀佢行呢個') : i.state === 'failed' ? tp('A command failed', '有個指令失敗') : tp('Ran a command', '行咗指令')}</h3><pre class="w-line">${safe(i.line)}</pre>${i.output ? html`<details ?open=${wait}><summary>${tp('What it said', '佢講咗乜')}${i.code !== undefined && i.code !== null ? `, ${tp('ended with', '結束碼')} ${i.code}` : ''}</summary><pre class="w-out">${safe(i.output)}</pre></details>` : nothing}`, tone, i.id);
    case 'change': return step('edit', html`<h3>${i.state === 'refused' ? tp('Was not allowed to change this', '冇畀佢改呢啲') : tp(`Changed ${i.files?.length ?? 0} ${i.files?.length === 1 ? 'file' : 'files'}`, `改咗 ${i.files?.length ?? 0} 個檔案`)}</h3>${i.files?.map((f, n) => html`<details class="w-file" ?open=${n < 2 && !!f.diff && f.diff.length < 4000}><summary><b>${f.path}</b><span class="g">+${f.add ?? 0}</span> <span class="r">-${f.del ?? 0}</span></summary>${f.diff ? diffView(f.diff) : nothing}</details>`)}`, tone, i.id);
    case 'use': return step('search', html`<h3>${i.name}</h3>${i.about ? html`<p class="muted" data-user-text>${i.about}</p>` : nothing}`, tone, i.id);
    case 'plan': return step('checklist', html`<h3>${tp('The plan', '計劃')}</h3><ul class="w-plan">${i.steps?.map((s) => html`<li class=${s.state ?? ''}>${icon(s.state === 'done' ? 'check_circle' : s.state === 'running' ? 'progress_activity' : 'radio_button_unchecked')}<span>${s.text}</span></li>`)}</ul>`, '', i.id);
    case 'ask': return i.open ? step('front_hand', question(i, j), 'q', i.id) : step('done', html`<p class="muted">${i.line ? html`${tp('Asked about', '問過')} <code>${safe(i.line)}</code>` : i.text ?? tp('A question was answered', '問題答咗')}</p>`, 'ok', i.id);
    case 'error': return step('error', html`<p class="w-bad" data-user-text>${safe(i.text)}</p>`, 'bad', i.id);
    default: return step('info', html`<p class="muted" data-user-text>${i.text ?? i.name ?? i.kind}</p>`, '', i.id);
  }
}
function giveYes(j: Job): void { openModal((m) => html`<h2>${tp('Yes credits', 'Yes credits')}</h2><p>${tp('Each one answers one of the next questions with yes, so the job goes on without you. Questions that go beyond what this job may do still wait for you.', '每個代你答一條之後嘅問題做「好」，份工就唔使等你。超出權限嘅問題仍然會等你。')}</p>${yesCredits((S.topics.agents as Job[] | undefined)?.find((x) => x.id === j.id) ?? j)}<div class="row end">${btn(tp('Close', '關閉'), () => m.close(), { kind: 'text' })}</div>`, { label: tp('Yes credits', 'Yes credits') }); }
async function changes(j: Job): Promise<void> {
  const r = told(await ask('agents.changes', { id: j.id })); if (!r.ok) return; const texts: Record<string, string> = {};
  openModal((m) => html`<h2>${tp('What was changed', '改咗乜')}</h2>${(r.turns as any[]).length ? (r.turns as any[]).slice().reverse().map((t) => html`<section class="w-turn"><header class="row sb"><h3>${tp(`Round ${t.n}`, `第 ${t.n} 輪`)}</h3>${t.back ? tag(tp('Taken back', '收返咗')) : may() ? btn(tp('Take back', '收返'), () => void confirm(tp('Take these changes back?', '收返呢啲改動？'), tp('The files go back to how they were before this round. A copy is made first, so the app can undo this.', '檔案會變返呢輪之前咁。會留個副本先，喺程式度可以還原。'), tp('Take back', '收返')).then(async (y) => { if (y && told(await ask('agents.back', { id: j.id, turn: t.n })).ok) { t.back = true; m.redraw(); } }), { kind: 'text', icon: 'undo' }) : nothing}</header>
    ${t.files.map((f: FileChange) => html`<details class="w-file" @toggle=${async (e: Event) => { const k = `${t.n}:${f.path}`; if ((e.target as HTMLDetailsElement).open && !(k in texts)) { texts[k] = ''; const d = await ask('agents.diff', { id: j.id, turn: t.n, path: f.path }); texts[k] = d.ok ? d.text : why(d); m.redraw(); } }}><summary><b>${f.path}</b><span class="g">+${f.add ?? 0}</span> <span class="r">-${f.del ?? 0}</span></summary>${texts[`${t.n}:${f.path}`] ? diffView(texts[`${t.n}:${f.path}`]) : nothing}</details>`)}</section>`) : empty('edit_off', tp('Nothing was changed.', '冇改過嘢。'))}<div class="row end">${btn(tp('Close', '關閉'), () => m.close(), { kind: 'text' })}</div>`, { label: tp('What was changed', '改咗乜') });
}
async function send(id: string, box: HTMLTextAreaElement): Promise<void> { const text = box.value.trim(); if (!text || sending) return; sending = true; redraw(); const r = told(await ask('agents.say', { id, text })); sending = false; if (r.ok) { box.value = ''; box.style.height = 'auto'; drafts.delete(id); follow = true; } redraw(); }
/** Shows the real step that a scene of the film stands for. */
function showStep(ids: string[]): void { follow = false; setTimeout(() => { const el = [...document.querySelectorAll<HTMLElement>('.w-steps-now .w-step')].find((x) => ids.includes(x.dataset.key ?? '')); if (!el) return; el.scrollIntoView({ block: 'center' }); el.classList.add('here'); setTimeout(() => el.classList.remove('here'), 2400); }, 120); }
const yolo = (j: Job): TemplateResult => html`<section class="w-yolo" role="alert">${icon('local_fire_department')}<div class="f1"><h2>${tp('YOLO mode is on for this job', '呢份工開咗 YOLO 模式')}</h2><p>${tp('It asks nothing and works outside its safe area. It was switched on in the app on that computer, and only there it can be.', '佢乜都唔問，仲會喺安全範圍以外做嘢。係喺嗰部電腦個程式度開嘅，亦都淨係嗰度開到。')}</p></div>${may() ? btn(tp('Ask again from now on', '由而家開始再問'), () => void ask('agents.ask-again', { id: j.id }).then(told), { kind: 'tonal' }) : nothing}</section>`;
export function agentsView(params: string[]): TemplateResult {
  const id = params[0] ?? '', list = S.topics.agents as Job[] | undefined, j = list?.find((x) => x.id === id);
  if (!id) { bad = ''; shown = undefined; } else if (shown?.id !== id && asking !== id && !bad && S.live) { shown = undefined; queueMicrotask(() => void read(id)); }
  if (list) filmOf(id, j && { name: nameOf, safe, ask: (i) => question(i as Item, j), credits: () => (j.state === 'asking' ? nothing : yesCredits(j)), sign: () => yolo(j), ...(may() ? { stop: () => stopIt(j) } : {}), open: showStep, changes: () => void changes(j) });
  const works = j && ['starting', 'working', 'asking'].includes(j.state), q = j && shown?.items.some((i) => i.kind === 'ask' && i.open); toEnd('.w-steps-now', follow);
  return html`${limits()}<div class="w-split ${id ? 'open' : ''}">${side(list, id)}<section class="w-main">${!id ? empty('smart_toy', tp('Pick a job to see its steps, or start a new one.', '揀份工睇佢每一步，或者開份新嘅。')) : bad ? empty('error', bad, btn(tp('Try again', '再試'), () => { bad = ''; redraw(); }, { kind: 'tonal' })) : !j ? (list ? empty('smart_toy', tp('That job is not there any more.', '嗰份工冇咗喇。')) : waiting()) : html`
    ${j.yolo ? yolo(j) : nothing}
    <header class="row"><a class="w-back" href="#/agents" aria-label=${tp('All jobs', '所有工作')}>${plain() ? tp('Back', '返去') : icon('arrow_back')}</a><div class="f1"><h1 class="el" data-user-text>${j.title}</h1><div class="row wrap w-tags">${tag(nameOf(j.tool), 's', 'smart_toy')}${tag(j.model.split('/').pop() ?? j.model, '', 'bolt')}${tag(tail(j.folder), '', 'folder')}${j.yes?.left ? tag(tp(`${j.yes.left} yes credits`, `${j.yes.left} 個 yes credits`), 't', 'confirmation_number') : nothing}</div></div><a class="w-watch" id="w-watch" href="#/agents/${encodeURIComponent(j.id)}/watch" aria-label=${tp('Watch it as a film', '當電影咁睇')}>${plain() ? nothing : icon('movie')}<span>${tp('Watch', '睇電影')}</span></a>${works && may() ? html`<button class="w-stop" id="w-stop" @click=${() => stopIt(j)}>${plain() ? nothing : icon('stop')}<span>${tp('Stop', '停')}</span></button>` : nothing}${more(tp('More for this job', '呢份工更多'), () => [{ label: tp('What was changed', '改咗乜'), icon: 'difference', run: () => void changes(j) }, ...(may() && !j.yolo ? [{ label: tp('Yes credits', 'Yes credits'), icon: 'confirmation_number', run: () => giveYes(j) }] : []), ...jobMenu(j)().slice(1)])}</header>
    <div class="w-talk w-steps-now" tabindex="0" @scroll=${(e: Event) => { const x = e.currentTarget as HTMLElement; follow = x.scrollHeight - x.scrollTop - x.clientHeight < 60; }}>${!shown ? waiting() : shown.items.map((i) => item(i, j))}${works && !q ? step('progress_activity', html`<p class="muted">${j.state === 'starting' ? tp('Starting', '開始緊') : tp('Working', '做緊')}</p>`, 'busy', 'busy') : nothing}${j.error ? step('error', html`<p class="w-bad">${j.error}</p>`, 'bad', 'err') : nothing}</div>
    ${may() && !j.yolo ? html`<div class="w-box"><textarea rows="1" id="w-tell" data-no-draft aria-label=${tp(`Tell ${nameOf(j.tool)} something`, `同 ${nameOf(j.tool)} 講嘢`)} placeholder=${works ? tp('Tell it something, also while it works', '做緊嘢都可以同佢講') : tp('What next?', '跟住做乜？')} .value=${drafts.get(id) ?? ''} @input=${(e: Event) => { drafts.set(id, (e.target as HTMLTextAreaElement).value); grow(e); }} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); void send(id, e.target as HTMLTextAreaElement); } }}></textarea><button class="w-send" aria-label=${tp('Send', '傳送')} ?disabled=${sending} @click=${(e: Event) => void send(id, (e.currentTarget as HTMLElement).parentElement!.querySelector('textarea')!)}>${plain() ? tp('Send', '傳送') : icon('send')}</button></div>` : nothing}`}</section></div>`;
}
