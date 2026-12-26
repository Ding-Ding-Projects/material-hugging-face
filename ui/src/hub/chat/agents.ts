// Agents: a model with instructions, tools and a limit on how long it may go on by itself. A chat
// with an agent is an ordinary chat, so everything it does is shown there and waits where it should.
import { tracesPart } from '../traces';
import { skillsPart } from '../skills';
import { nothing, svg, TemplateResult } from 'lit';
import { html, say } from '../../words';
import { btn, icon, iconBtn, select, slider, textField, toggle } from '../../c';
import { load, redraw } from '../../load';
import { confirm, toast } from '../../ui';
import { tp } from '../../i18n';
import { card, empty, pageHeader } from '../../views/parts';
import { get, hub } from '../api';
import { at } from '../format';
import { shapeAvatar } from '../shape';
import { Chat, chats, newChat } from './store';
import { TOOLS } from './tools';
import { serversPart, toolServers } from './servers';

export interface Agent { id: string; name: string; about: string; system: string; model: string; tools: string[]; servers: string[]; rounds: number; auto: boolean; ask: string[]; helpers: string[]; tokens: number; minutes: number }
const KEY = 'material-hugging-face.agents.v1';
const text = (v: unknown, max = 20_000) => (typeof v === 'string' ? v.slice(0, max) : '');
const words = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
/** An agent from storage or a file, with anything unexpected left out. */
export function readAgent(x: any): Agent | null {
  if (!x || !text(x.name, 80).trim()) return null;
  return { id: text(x.id, 40) || Math.random().toString(36).slice(2, 10), name: text(x.name, 80).trim(), about: text(x.about, 300), system: text(x.system), model: text(x.model, 200), tools: words(x.tools), servers: words(x.servers), rounds: Math.min(50, Math.max(1, Math.round(Number(x.rounds)) || 8)), auto: x.auto !== false, ask: words(x.ask), helpers: words(x.helpers), tokens: Math.min(10_000_000, Math.max(0, Math.round(Number(x.tokens)) || 0)), minutes: Math.min(600, Math.max(0, Math.round(Number(x.minutes)) || 0)) };
}
export function agents(): Agent[] { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]').map(readAgent).filter(Boolean); } catch { return []; } }
const keep = (l: Agent[]) => { localStorage.setItem(KEY, JSON.stringify(l)); redraw(); };

/** Three to start from. They use only tools the app has itself. */
const READY = (): Agent[] => ([
  { id: 'ready-research', name: say('Researcher'), about: say('Finds papers and models, reads them and says where each fact came from.'), system: 'You research machine learning topics. Search papers and the Hub, open what looks relevant, and compare. Say for each fact which paper or repository it came from. If you could not find something, say so.', model: '', tools: ['hub_search', 'hub_card', 'paper_search', 'clock'], servers: [], rounds: 15, auto: true },
  { id: 'ready-data', name: say('Data reader'), about: say('Looks through a dataset and describes what is in it, with counts.'), system: 'You describe datasets. Read the card first, then look at rows, search them for unusual values, and work out numbers with the calculator. Say what the columns mean, what looks wrong, and how many rows you looked at.', model: '', tools: ['hub_search', 'hub_card', 'dataset_rows', 'calculate'], servers: [], rounds: 15, auto: true },
  { id: 'ready-choose', name: say('Model chooser'), about: say('Asks what you need, then compares a few models that fit.'), system: 'You help a person choose a model. First ask what it is for, which computer it must run on and which licences are fine, if they did not say. Then search the Hub, read the cards of the best few, and compare them in a short table with licence, size and limits.', model: '', tools: ['hub_search', 'hub_card', 'calculate'], servers: [], rounds: 12, auto: true },
] as unknown[]).map((x) => readAgent(x)!);

/** What a chat with this agent starts from. */
export const settingsOf = (a: Agent): Partial<Chat> => ({ system: a.system, tools: [...a.tools], servers: [...a.servers], rounds: a.rounds, auto: a.auto, agent: a.name, ask: [...a.ask], helpers: [...a.helpers], tokens: a.tokens || undefined, minutes: a.minutes || undefined, ...(a.model ? { model: a.model, provider: 'fastest', server: undefined } : {}) });
const everyone = (): Agent[] => [...agents(), ...READY()];
const toolFor = (a: Agent): string => `helper_${a.id}`.replace(/[^\w-]/g, '_').slice(0, 64);
/** The agent behind a tool call that asks another agent for help. */
export const helperFor = (tool: string): Agent | undefined => (tool.startsWith('helper_') ? everyone().find((a) => toolFor(a) === tool) : undefined);
export const helperSpecs = (ids: string[] = []): any[] => everyone().filter((a) => ids.includes(a.id)).map((a) => ({ type: 'function', function: { name: toolFor(a), description: `Ask the agent "${a.name}" to do one part of the work. ${a.about || a.system.slice(0, 200)} It sees only what you write here.`, parameters: { type: 'object', properties: { task: { type: 'string', description: 'What it should do, with everything it needs to know' } }, required: ['task'] } } }));
export function chatWith(a: Agent): Chat {
  const c = newChat(settingsOf(a));
  chats.put(c);
  location.hash = at('chat', c.id);
  return c;
}
/** The settings of an open chat, ready to be kept as an agent. */
export const fromChat = (c: Chat): Agent => ({ id: Math.random().toString(36).slice(2, 10), name: c.agent ?? c.title.slice(0, 60), about: '', system: c.system, model: c.server ? '' : c.model, tools: [...c.tools], servers: [...(c.servers ?? [])], rounds: c.rounds ?? 8, auto: c.auto, ask: [...(c.ask ?? [])], helpers: [...(c.helpers ?? [])], tokens: c.tokens ?? 0, minutes: c.minutes ?? 0 });

let draft: Agent | undefined, draftNew = false;
const flip = (l: string[], x: string, on: boolean) => (on ? [...new Set([...l, x])] : l.filter((k) => k !== x));
/** Opens the builder on a copy, so nothing changes until it is saved. */
export function editAgent(given?: Agent, isNew = !given): void {
  draft = given ? structuredClone(given) : { ...readAgent({ name: 'x', tools: ['hub_search', 'hub_card'], rounds: 10 })!, name: '' };
  draftNew = isNew; location.hash = at('agents', 'build', draft.id); redraw();
}
function store(a: Agent): Agent { const l = agents(), i = l.findIndex((x) => x.id === a.id), x = readAgent(a)!; if (i >= 0) l[i] = x; else l.unshift(x); keep(l); draftNew = false; return x; }

/** The parts as a picture: who decides, what it can reach, and what comes out. */
function picture(a: Agent): TemplateResult {
  const parts: { icon: string; name: string; note: string }[] = [
    ...TOOLS.filter((x) => a.tools.includes(x.id)).map((x) => ({ icon: x.icon, name: tp(...x.title), note: !a.auto || a.ask.includes(x.id) ? tp('Asks first', '會先問') : tp('This app', '呢個 app') })),
    ...toolServers().filter((x) => a.servers.includes(x.name)).map((x) => ({ icon: 'extension', name: x.name, note: !x.trusted || a.ask.includes(x.name) ? tp('Asks first', '會先問') : tp('Tool server', '工具伺服器') })),
    ...everyone().filter((x) => a.helpers.includes(x.id)).map((x) => ({ icon: 'smart_toy', name: x.name, note: tp('Helper', '幫手') })),
  ];
  const shown = parts.length > 4 ? [...parts.slice(0, 3), { icon: 'more_horiz', name: tp(`${parts.length - 3} more`, `仲有 ${parts.length - 3} 個`), note: '' }] : parts, x = (i: number) => ((i + 0.5) / Math.max(1, shown.length)) * 100;
  const lines = (up: boolean) => svg`${shown.map((_s, i) => svg`<path d=${up ? `M50 0 C50 60 ${x(i)} 40 ${x(i)} 100` : `M${x(i)} 0 C${x(i)} 60 50 40 50 100`} vector-effect="non-scaling-stroke"></path>`)}`;
  const node = (i: string, name: string, note: string, tone = '') => html`<span class="a-node ${tone}">${icon(i)}<span class="f1"><strong data-user-text>${name}</strong><small>${note}</small></span></span>`;
  return html`<div class="a-flow" role="img" aria-label=${tp(`${a.name || 'The agent'} decides each step and can use ${parts.map((k) => k.name).join(', ') || 'nothing yet'}`, `${a.name || '呢個代理'}決定每一步，用得到：${parts.map((k) => k.name).join('、') || '未有'}`)}>${node('smart_toy', a.name || say('Agent'), tp('Decides each step', '決定每一步'), 'lead')}
    ${shown.length ? html`<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines(true)}</svg><div class="a-row" style=${`grid-template-columns: repeat(${shown.length}, minmax(0, 1fr))`}>${shown.map((k) => node(k.icon, k.name, k.note))}</div><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines(false)}</svg>` : html`<p class="muted">${tp('Turn on a tool to give it something to work with.', '開個工具畀佢用啦。')}</p>`}
    ${node('forum', tp('The answer', '答案'), tp('In your chat', '喺你個對話'))}</div>`;
}
function builder(id: string): TemplateResult {
  if (draft?.id !== id) { const found = agents().find((x) => x.id === id); if (!found) return empty(tp('That agent is not on this computer.', '呢部電腦冇呢個代理。'), 'smart_toy', btn(say('New agent'), () => editAgent(), { kind: 'tonal' })); draft = structuredClone(found); draftNew = false; }
  const a = draft!, set = (x: Partial<Agent>) => { Object.assign(a, x); redraw(); }, others = everyone().filter((x) => x.id !== a.id), why = a.name.trim() ? undefined : say('Give it a name first');
  const asks = (key: string, forced = false) => html`<input type="checkbox" class="h-tick" aria-label=${tp(`Ask before ${key}`, `用 ${key} 之前先問`)} .checked=${forced || !a.auto || a.ask.includes(key)} ?disabled=${forced || !a.auto} @change=${(e: Event) => set({ ask: flip(a.ask, key, (e.target as HTMLInputElement).checked) })}>`;
  const row = (key: string, i: string, name: string, about: string, from: string, on: boolean, turn: (v: boolean) => void, forced = false) => html`<tr class=${on ? 'on' : ''}><th scope="row"><span class="row">${icon(i)}<span class="f1"><strong data-user-text>${name}</strong><small class="muted">${about}</small></span></span></th><td>${from}</td><td>${asks(key, forced)}</td><td><input type="checkbox" class="h-tick" aria-label=${tp(`Use ${name}`, `用 ${name}`)} .checked=${on} @change=${(e: Event) => turn((e.target as HTMLInputElement).checked)}></td></tr>`;
  return html`<a class="h-back" href=${at('agents')}>${icon('arrow_back')}${tp('All agents', '所有代理')}</a>
    <div class="row wrap sb"><h2 data-user-text>${a.name || say('New agent')}</h2><span class="row wrap">${btn(say('Export'), () => void hub()?.save(`${a.name.replace(/[^\w-]+/g, '-')}.agent.json`, JSON.stringify(readAgent(a), null, 2)), { kind: 'text', icon: 'download', disabled: !!why, why })}${btn(say('Save'), () => { store(a); toast(say('Saved')); }, { kind: 'tonal', icon: 'check', disabled: !!why, why })}${btn(tp('Save and run it', '儲存同開始'), () => chatWith(store(a)), { icon: 'play_arrow', disabled: !!why, why })}</span></div>
    ${draftNew ? html`<p class="muted">${tp('Not saved yet.', '未儲存。')}</p>` : nothing}
    <div class="h-panels wide">
      <section class="card h-form"><h2>${icon('smart_toy')}${tp('Brain', '個腦')}</h2>${textField(say('Name'), a.name, (v) => set({ name: v }), { id: 'agent-name' })}${textField(say('What it is for'), a.about, (v) => set({ about: v }), { id: 'agent-about' })}
        ${load('router-models-tools', async () => (await get<{ data: any[] }>('router.models')).data.filter((m) => m.providers?.some((p: any) => p.supports_tools)).map((m) => m.id as string).sort(), (l) => select(say('Model'), a.model, [['', say('The model you chat with')], ...[...new Set([...(a.model ? [a.model] : []), ...l])].map((m): [string, string] => [m, m])], (v) => set({ model: v }), 'agent-model'), () => textField(say('Model'), a.model, (v) => set({ model: v.trim() }), { id: 'agent-model', placeholder: 'owner/name' }))}
        ${textField(say('Instructions for the model'), a.system, (v) => set({ system: v }), { id: 'agent-system', multiline: true, rows: 7 })}</section>
      <section class="card h-form"><h2>${icon('account_tree')}${tp('How it fits together', '點樣夾埋')}</h2>${picture(a)}</section>
      <section class="card h-form h-cost"><h2>${icon('verified_user')}${tp('What it may do alone', '自己做得幾多')}</h2><div class="h-choice" role="radiogroup" aria-label=${tp('What it may do alone', '自己做得幾多')}>${([[false, tp('Ask before every step', '每一步都問')], [true, tp('Ask only where I tick it', '淨係我剔咗嘅先問')]] as const).map(([v, l]) => html`<button role="radio" aria-checked=${String(a.auto === v)} class=${a.auto === v ? 'on' : ''} @click=${() => set({ auto: v })}>${l}</button>`)}</div><p>${tp('Tool servers you have not trusted always ask.', '未信任嘅工具伺服器一定會問。')}</p></section>
      <section class="card h-form"><h2>${icon('extension')}${say('Tools')}</h2><div class="h-table a-tools"><table><thead><tr><th scope="col">${tp('Tool', '工具')}</th><th scope="col">${tp('From', '邊度嚟')}</th><th scope="col">${tp('Ask first', '先問')}</th><th scope="col">${tp('On', '開')}</th></tr></thead><tbody>${TOOLS.map((x) => row(x.id, x.icon, tp(...x.title), tp(...x.about), tp('This app', '呢個 app'), a.tools.includes(x.id), (v) => set({ tools: flip(a.tools, x.id, v) })))}${toolServers().map((x) => row(x.name, 'extension', x.name, '', tp('Tool server', '工具伺服器'), a.servers.includes(x.name), (v) => set({ servers: flip(a.servers, x.name, v) }), !x.trusted))}</tbody></table></div>
        <div class="row">${btn(tp('Add a tool server', '加工具伺服器'), () => { location.hash = at('agents', 'servers'); }, { kind: 'text', icon: 'add' })}</div></section>
      <section class="card h-form"><h2>${icon('speed')}${tp('Limits', '上限')}</h2>${slider(`${tp('Steps at most', '最多幾多步')}: ${a.rounds}`, a.rounds, 1, 50, 1, (v) => set({ rounds: v }), 'agent-rounds')}
        ${select(tp('Tokens at most, for one answer', '每個答案最多幾多 token'), String(a.tokens), [['0', tp('No limit', '冇上限')], ...[...new Set([10_000, 30_000, 60_000, 120_000, 300_000, 1_000_000, ...(a.tokens ? [a.tokens] : [])])].sort((x, y) => x - y).map((n): [string, string] => [String(n), n.toLocaleString('en')])], (v) => set({ tokens: Number(v) }), 'agent-tokens')}
        ${select(tp('Minutes at most, for one answer', '每個答案最多幾耐'), String(a.minutes), [['0', tp('No limit', '冇上限')], ...[...new Set([2, 5, 10, 30, 60, ...(a.minutes ? [a.minutes] : [])])].sort((x, y) => x - y).map((n): [string, string] => [String(n), tp(`${n} minutes`, `${n} 分鐘`)])], (v) => set({ minutes: Number(v) }), 'agent-minutes')}<p class="muted">${tp('It stops before the next step once a limit is reached, and says so.', '去到上限，下一步之前就會停，同埋話你知。')}</p></section>
      <section class="card h-form"><h2>${icon('groups')}${tp('Helpers it can call', '叫得邊個幫手')}</h2>${others.map((x) => toggle(x.name, a.helpers.includes(x.id), (v) => set({ helpers: flip(a.helpers, x.id, v) }), x.about || x.system.slice(0, 90)))}<p class="muted">${tp('A helper works in a chat of its own, kept under Archived. Helpers cannot call helpers.', '幫手喺自己嘅對話做嘢，放喺「封存」。幫手唔可以再叫幫手。')}</p></section></div>`;
}

async function bringIn(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement, f = input.files?.[0];
  input.value = '';
  if (!f) return;
  try { const d = JSON.parse(await f.text()), l = (Array.isArray(d) ? d : [d]).map(readAgent).filter((x): x is Agent => !!x); if (!l.length) throw new Error(); const have = new Set(agents().map((x) => x.id)); keep([...l.map((x) => (have.has(x.id) ? { ...x, id: Math.random().toString(36).slice(2, 10) } : x)), ...agents()]); toast(say`${l.length} agents added`); }
  catch { toast(say('That file holds no agents.'), { tone: 'error' }); }
}

const one = (a: Agent, own: boolean): TemplateResult => html`<li class="card" data-key=${a.id}><div class="row">${shapeAvatar(a.name, 46)}<span class="f1 h-name"><strong>${a.name}</strong><small class="muted">${a.model || say('The model you chat with')}</small></span></div>
  <p>${a.about || a.system.slice(0, 160)}</p>
  <p class="row wrap labels">${a.tools.map((x) => { const k = TOOLS.find((y) => y.id === x); return k ? html`<span class="label-chip">${tp(...k.title)}</span>` : nothing; })}${a.servers.map((x) => html`<span class="label-chip lead">${x}</span>`)}</p>
  <div class="row">${btn(say('Start'), () => chatWith(a), { icon: 'play_arrow', kind: 'tonal' })}<span class="f1"></span>${own ? html`${iconBtn('download', say`Export ${a.name}`, () => void hub()?.save(`${a.name.replace(/[^\w-]+/g, '-')}.agent.json`, JSON.stringify(a, null, 2)))}${iconBtn('edit', say`Change ${a.name}`, () => editAgent(a, false))}${iconBtn('delete', say`Delete ${a.name}`, async () => { if (await confirm(say`Delete ${a.name}?`, say('Chats you had with it stay.'), say('Delete'))) keep(agents().filter((x) => x.id !== a.id)); })}` : btn(say('Copy and change'), () => editAgent({ ...a, id: Math.random().toString(36).slice(2, 10) }, true), { kind: 'text' })}</div></li>`;

export function agentsView(params: string[]): TemplateResult {
  if (params[0] === 'build') return html`${pageHeader(say('Agents'), say('A model that uses tools step by step. You see every step in the chat.'))}${builder(params[1] ?? '')}`;
  const part = ['servers', 'sessions', 'skills'].includes(params[0]) ? params[0] : 'agents';
  const own = agents();
  return html`${pageHeader(say('Agents'), say('A model that uses tools step by step. You see every step in the chat.'), part === 'agents' ? btn(say('New agent'), () => editAgent(), { icon: 'add', important: true }) : undefined)}
    <nav class="h-tabs">${([['agents', say('Agents'), 'smart_toy'], ['servers', say('Tool servers'), 'extension'], ['sessions', say('Sessions'), 'timeline'], ['skills', say('Skills'), 'school']] as const).map(([k, l, i]) => html`<a href=${k === 'agents' ? at('agents') : at('agents', k)} class=${k === part ? 'on' : ''} aria-current=${k === part ? 'page' : nothing}>${icon(i)}<span>${l}</span></a>`)}</nav>
    ${part === 'servers' ? serversPart() : part === 'sessions' ? tracesPart() : part === 'skills' ? skillsPart() : html`${own.length ? html`<h2>${say('Yours')}</h2><ul class="h-grid">${own.map((a) => one(a, true))}</ul>` : nothing}
      <h2>${say('To start from')}</h2><ul class="h-grid">${READY().map((a) => one(a, false))}</ul>
      ${card(html`<h2>${say('Agents from a file')}</h2><p class="muted">${say('A file made with the download button of an agent. It holds the instructions and the names of the tools, never a password.')}</p><label class="h-pill">${icon('upload')}${say('Choose a file')}<input type="file" accept=".json,application/json" hidden @change=${bringIn}></label>`)}`}`;
}
