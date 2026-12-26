// Measuring models: leaderboards, a blind comparison judged by you, and benchmarks run as a job.
import { addAccount } from './account';
import { nothing, TemplateResult } from 'lit';
import { live as liveValue } from 'lit/directives/live.js';
import { html, say } from '../words';
import { btn, chip, icon, select, textField } from '../c';
import { load, redraw } from '../load';
import { copy } from '../ui';
import { t , tp } from '../i18n';
import { card, empty, pageHeader } from '../views/parts';
import { get, hub, WHY_NO_HUB } from './api';
import { at, repoHref } from './format';
import { act, code } from './form';
import { me, onStream } from './state';
import { runHere } from './programs';
import { ownTestsPart } from './own-tests';
import { scoreTextPart } from './score-text';
import { rendered } from '../records/rendered';
import { newSearch, searchBox, filterBy } from '../regex/search-box';

// Benchmarks as a job. This version of lighteval does not start with huggingface_hub 2 or later.
export const TASKS: [string, string, string][] = [
  ['gsm8k|0', 'Word problems with numbers', 'gsm8k'], ['truthfulqa:mc|0', 'Common false beliefs', 'truthfulqa'], ['arc:challenge|0', 'School science', 'arc'], ['hellaswag|0', 'What happens next', 'hellaswag'], ['winogrande|0', 'Who a word points at', 'winogrande'], ['math_500|0', 'Harder mathematics', 'math_500'], ['gpqa:diamond|0', 'Science at expert level', 'gpqa'], ['ifeval|0', 'Following instructions', 'ifeval'],
];
const KEY = 'material-hugging-face.evaluate.v1';
interface Setup { model: string; tasks: string[]; more: string; samples: string; dtype: string; flavor: string; hours: string; share: boolean }
const usual: Setup = { model: '', tasks: ['gsm8k|0'], more: '', samples: '', dtype: 'bfloat16', flavor: 'a10g-small', hours: '2', share: false };
let setup: Setup = (() => { try { return { ...usual, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return usual; } })();
const set = (x: Partial<Setup>) => { setup = { ...setup, ...x }; localStorage.setItem(KEY, JSON.stringify(setup)); redraw(); };
export const allTasks = (s: Setup): string[] => [...s.tasks, ...s.more.split('\n').map((x) => x.trim()).filter(Boolean)];
export const evalArgs = (s: Setup): string[] => ['uvx', '--from', 'lighteval[extended_tasks]==0.13.0', '--with', 'huggingface_hub<2', 'lighteval', 'accelerate', `model_name=${s.model.trim()}${s.dtype ? `,dtype=${s.dtype}` : ''}`, allTasks(s).join(','), '--output-dir', 'results', ...(s.samples ? ['--max-samples', s.samples] : []), ...(s.share ? ['--push-to-hub', '--results-org', me()?.name ?? ''] : [])];

function runPart(): TemplateResult {
  const wrong = [!/^[\w.-]+\/[\w.-]+$/.test(setup.model.trim()) && say('Write the model as owner/name.'), !allTasks(setup).length && say('Choose at least one test.'), !(Number(setup.hours) > 0) && say('Say when it has to stop at the latest.')].filter((x): x is string => !!x);
  const text = (k: keyof Setup, label: string, o: object = {}) => textField(label, String(setup[k] ?? ''), (v) => set({ [k]: v } as Partial<Setup>), { id: `eval-${k}`, ...o });
  const line = evalArgs(setup).map((x) => (/^[\w./:=@,-]+$/.test(x) ? x : `'${x}'`)).join(' ');
  const go = async () => {
    const r = await act('job.run', { namespace: me()?.name, dockerImage: 'ghcr.io/astral-sh/uv:python3.12-bookworm', command: evalArgs(setup).join('\n'), flavor: setup.flavor, timeoutSeconds: String(Math.round(Number(setup.hours) * 3600)), secrets: 'HF_TOKEN=', labels: 'made-with=material-hugging-face\nkind=evaluation' }, say`Measure ${setup.model}`);
    if (r?.data?.id) location.hash = at('compute', 'jobs', me()!.name, r.data.id);
  };
  return html`<div class="h-two-col"><div class="h-main">${card(html`<h2>${icon('deployed_code')}${say('Model')}</h2>${text('model', say('Model to measure'), { placeholder: 'owner/name' })}${select(say('Number format'), setup.dtype, [['bfloat16', 'bfloat16'], ['float16', 'float16'], ['float32', 'float32'], ['', say('Usual one')]], (v) => set({ dtype: v }), 'eval-dtype')}`)}
    ${card(html`<div class="row sb"><h2>${icon('checklist')}${say('Tests')}</h2><small class="muted">${tp(`${allTasks(setup).length} picked`, `揀咗 ${allTasks(setup).length} 個`)}</small></div><ul class="h-picks">${TASKS.map(([id, about, short]) => { const on = setup.tasks.includes(id); return html`<li><button role="checkbox" aria-checked=${String(on)} class=${on ? 'on' : ''} @click=${() => set({ tasks: on ? setup.tasks.filter((x) => x !== id) : [...setup.tasks, id] })}><i>${on ? icon('check') : nothing}</i><span><strong>${short}</strong><small>${say(about)}</small></span></button></li>`; })}</ul>
      ${text('more', say('Other tests of lighteval'), { multiline: true, rows: 3, supporting: say('One on each line, written as test|examples shown first') })}
      ${text('samples', say('Only this many questions of each'), { type: 'number', supporting: say('Leave empty for all of them. A small number is quick but tells you little.') })}`)}</div>
    <div class="h-side">${card(html`<h2>${icon('memory')}${say('Run it at Hugging Face')}</h2>${load('jobs-hardware', () => get<any[]>('jobs.hardware'), (l) => html`${select(say('Hardware'), setup.flavor, [...(l.some((h) => h.name === setup.flavor) ? [] : [[setup.flavor, setup.flavor] as [string, string]]), ...l.map((h): [string, string] => [h.name, h.prettyName ?? h.name])], (v) => set({ flavor: v }), 'eval-flavor')}`)}
      ${text('hours', say('Stop after this many hours at the latest'), { type: 'number' })}<p class="muted">${say('You pay for each minute it runs. It stops by itself when it is done.')}</p>
      ${chip(say('Keep the results in a dataset of mine'), setup.share, () => set({ share: !setup.share }))}
      ${wrong.length > 1 ? html`<ul class="h-notes">${wrong.map((x) => html`<li>${x}</li>`)}</ul>` : nothing}
      ${btn(say('Start measuring'), () => void go(), { icon: 'play_arrow', important: true, disabled: !me() || !!wrong.length, why: !me() ? say('Add an account first') : wrong[0] })}`)}
      ${card(html`<h2>${icon('computer')}${say('Or on your own computer')}</h2>${code(line, 'a.sh')}${btn(t('action.copy'), () => copy(line, 'Command'), { icon: 'content_copy', kind: 'tonal' })}${runHere(['tool', 'run', ...evalArgs(setup).slice(1)], say`Measure ${setup.model}`, 'evaluate', wrong[0])}`)}</div></div>`;
}

// Leaderboards
const find = newSearch();
function boardsPart(params: string[]): TemplateResult {
  const id = params[0];
  if (!id) return html`<p class="muted">${say('Benchmarks whose results are gathered from the model pages.')}</p>${load('benchmarks', () => get<any[]>('datasets.list', { filter: 'benchmark:official', limit: 100 }), (l) => (l.length ? html`<ul class="h-grid small">${l.map((d) => html`<li class="h-card" data-key=${d.id}><a href=${at('evaluate', 'leaderboards', d.id)}><span class="row"><span class="h-shape type-dataset">${icon('leaderboard')}</span><span class="f1"><strong>${d.id.split('/').pop()}</strong><small class="muted">${d.id.split('/')[0]}</small></span></span></a></li>`)}</ul>` : empty(say('No benchmark was found.'), 'leaderboard')))}`;
  return html`<a class="h-back" href=${at('evaluate', 'leaderboards')}>${icon('arrow_back')}${say('All benchmarks')}</a><div class="row wrap sb"><h2>${id}</h2><a class="h-out" href=${repoHref('dataset', id)}>${say('About this benchmark')}</a></div>
    ${load(`board:${id}`, () => get<any[]>('dataset.leaderboard', { repo_id: id }), (l) => {
      const found = filterBy(find, l, (r) => `${r.modelId} ${r.author?.name ?? ''}`, redraw);
      const most = Math.max(...l.map((r) => Number(r.value) || 0));
      const top = l[0], mine = me() ? l.filter((r) => [me()!.name, ...me()!.orgs.map((o) => o.name)].includes(String(r.modelId).split('/')[0])) : [];
      return l.length ? html`<div class="h-numbers"><div class="card h-live"><small>${tp('Best score', '最高分')}</small><strong>${top.value}</strong><small>${top.modelId}</small></div><div class="card"><small>${say('Models')}</small><strong>${l.length}</strong></div><div class="card"><small>${say('Checked')}</small><strong>${l.filter((r) => r.verified).length}</strong></div>${mine.length ? html`<div class="card h-warm"><small>${tp('Your best place', '你最高排第')}</small><strong>${mine[0].rank}</strong><small>${mine[0].modelId}</small></div>` : nothing}</div>${searchBox({ label: say('Find a model'), state: find, onChange: redraw, id: 'board-search' })}<div class="h-table"><table><thead><tr><th>#</th><th>${say('Model')}</th><th>${say('Score')}</th><th>${say('Checked')}</th></tr></thead><tbody>${found.items.map((r) => html`<tr data-key=${r.modelId}><th scope="row">${r.rank}</th><td><a href=${repoHref('model', r.modelId)}>${r.modelId}</a>${r.notes ? html`<small class="muted"> ${r.notes}</small>` : nothing}</td><td><span class="row"><strong>${r.value}</strong><meter class="f1" min="0" max=${most || 1} value=${Number(r.value) || 0}></meter></span></td><td>${r.verified ? html`<span class="badge state-done">${say('Yes')}</span>` : html`<small class="muted">${say('As reported')}</small>`}</td></tr>`)}</tbody></table></div>` : empty(say('No results yet.'), 'leaderboard');
    })}`;
}

// Blind comparison: two models answer, the names stay hidden until you have chosen
interface Side { model: string; text: string; stream?: number; busy: boolean; error?: string }
interface Vote { a: string; b: string; won: 'a' | 'b' | 'tie' | 'none'; at: number }
const VOTES = 'material-hugging-face.votes.v1';
export const votes = (): Vote[] => { try { const l = JSON.parse(localStorage.getItem(VOTES) ?? '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
/** Ratings in the way chess players are ranked, worked out again from every vote. */
export function ratings(l: Vote[]): { model: string; score: number; games: number; wins: number }[] {
  const r = new Map<string, { score: number; games: number; wins: number }>();
  const of = (m: string) => { if (!r.has(m)) r.set(m, { score: 1000, games: 0, wins: 0 }); return r.get(m)!; };
  for (const v of l) {
    if (v.won === 'none') continue;
    const a = of(v.a), b = of(v.b), hope = 1 / (1 + 10 ** ((b.score - a.score) / 400)), got = v.won === 'a' ? 1 : v.won === 'b' ? 0 : 0.5;
    a.score += 32 * (got - hope); b.score -= 32 * (got - hope); a.games++; b.games++; if (got === 1) a.wins++; if (got === 0) b.wins++;
  }
  return [...r].map(([model, x]) => ({ model, ...x, score: Math.round(x.score) })).sort((a, b) => b.score - a.score);
}
let sides: [Side, Side] | undefined, question = '', open = true, pool: string[] = [], hearing = false;
function hear(): void {
  if (hearing) return; hearing = true;
  onStream((e) => { const s = sides?.find((x) => x.stream === e.id); if (!s) return; if (e.type === 'delta') s.text += e.text ?? ''; else if (e.type === 'end') { s.busy = false; if (!e.ok) s.error = e.error; if (!s.text && e.message?.content) s.text = e.message.content; } redraw(); });
}
function begin(models: string[]): void {
  hear();
  const from = [...(pool.length > 1 ? pool : models)].sort(() => Math.random() - 0.5).slice(0, 2);
  sides = from.map((model) => ({ model, text: '', busy: true })) as [Side, Side]; open = false; redraw();
  for (const s of sides) void hub()!.chat({ model: `${s.model}:fastest`, messages: [{ role: 'user', content: question }], params: {} }).then((r) => { if (r.ok) s.stream = r.id; else { s.busy = false; s.error = r.error; } redraw(); });
}
function vote(won: Vote['won']): void { localStorage.setItem(VOTES, JSON.stringify([...votes(), { a: sides![0].model, b: sides![1].model, won, at: Date.now() }].slice(-5000))); open = true; redraw(); }
function arenaPart(): TemplateResult {
  if (!me()) return empty(say('This asks two models through your account.'), 'balance', btn(say('Add your account'), () => void addAccount()));
  return html`<p class="muted">${say('Two models answer without their names. Choose the better answer, then see who it was. Your votes stay on this computer.')}</p>${load('arena-models', async () => ((await get('router.models')) as any).data.map((m: any) => m.id) as string[], (l) => {
    const busy = !!sides?.some((s) => s.busy), table = ratings(votes());
    return html`${card(html`<textarea class="h-editor small" aria-label=${say('Question for both')} placeholder=${say('Question for both')} .value=${liveValue(question)} @input=${(e: Event) => { question = (e.target as HTMLTextAreaElement).value; redraw(); }}></textarea>
      <div class="row wrap">${btn(say('Ask both'), () => begin(l), { icon: 'send', important: true, disabled: !question.trim() || busy || !open || l.length < 2, why: !open ? say('Choose the better answer first') : l.length < 2 ? say('Two models are needed') : say('Write a question first') })}<details class="f1"><summary>${pool.length > 1 ? say`Between ${pool.length} models` : say('Between all models')}</summary><div class="row wrap h-chips">${l.slice(0, 80).map((m) => chip(m, pool.includes(m), () => { pool = pool.includes(m) ? pool.filter((x) => x !== m) : [...pool, m]; redraw(); }))}</div></details></div>`)}
      ${sides ? html`<div class="c-lanes">${sides.map((s, i) => html`<section class="card" aria-busy=${String(s.busy)}><h2>${open ? s.model : i ? say('Second') : say('First')}</h2>${s.text ? html`<div class="c-bub">${rendered(s.text, { label: say('Answer') })}</div>` : s.error ? html`<p class="h-error" role="alert">${open ? s.error : say('This one could not answer.')}</p>` : html`<div class="c-dots3"><i></i><i></i><i></i></div>`}</section>`)}</div>
        ${!open && !busy ? html`<div class="row wrap center">${sides.some((s) => s.error) ? btn(say('Show who it was'), () => vote('none'), { kind: 'tonal' }) : html`${btn(say('The first is better'), () => vote('a'), { kind: 'tonal' })}${btn(say('Equally good'), () => vote('tie'), { kind: 'text' })}${btn(say('Equally bad'), () => vote('none'), { kind: 'text' })}${btn(say('The second is better'), () => vote('b'), { kind: 'tonal' })}`}</div>` : nothing}` : nothing}
      ${table.length ? card(html`<h2>${say('Your ranking')}</h2><div class="h-table"><table><thead><tr><th>#</th><th>${say('Model')}</th><th>${say('Rating')}</th><th>${say('Won')}</th></tr></thead><tbody>${table.map((r, i) => html`<tr><th scope="row">${i + 1}</th><td><a href=${repoHref('model', r.model)}>${r.model}</a></td><td>${r.score}</td><td>${r.wins} / ${r.games}</td></tr>`)}</tbody></table></div>`) : nothing}`;
  })}`;
}

export function evaluateView(params: string[]): TemplateResult {
  const parts = [['leaderboards', say('Leaderboards'), 'leaderboard'], ['arena', say('Blind comparison'), 'balance'], ['own', say('Your questions'), 'quiz'], ['run', say('Run tests'), 'speed'], ['score', say('Score texts'), 'calculate']] as const;
  const part = parts.some(([k]) => k === params[0]) ? params[0] : 'leaderboards';
  return html`${pageHeader(say('Evaluate'), say('Find out how good a model is'))}${hub() ? html`<nav class="h-tabs">${parts.map(([k, l, i]) => html`<a href=${at('evaluate', k)} class=${k === part ? 'on' : ''} aria-current=${k === part ? 'page' : nothing}>${icon(i)}<span>${l}</span></a>`)}</nav>
    ${part === 'own' ? ownTestsPart() : part === 'score' ? scoreTextPart() : part === 'run' ? runPart() : part === 'arena' ? arenaPart() : boardsPart(params[0] === 'leaderboards' ? params.slice(1) : [])}` : empty(WHY_NO_HUB, 'desktop_windows')}`;
}
