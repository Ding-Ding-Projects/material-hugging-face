// Agents: a model with instructions, tools and a limit on how long it may go on by itself. A chat
// with an agent is an ordinary chat, so everything it does is shown there and waits where it should.
import { tracesPart } from '../traces';
import { skillsPart } from '../skills';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../../words';
import { btn, icon, iconBtn, slider, textField, toggle } from '../../c';
import { openModal } from '../../modal';
import { redraw } from '../../load';
import { confirm, toast } from '../../ui';
import { t, tp } from '../../i18n';
import { card, empty, pageHeader } from '../../views/parts';
import { hub } from '../api';
import { at } from '../format';
import { shapeAvatar } from '../shape';
import { Chat, chats, newChat } from './store';
import { TOOLS } from './tools';
import { serversPart, toolServers } from './servers';

export interface Agent { id: string; name: string; about: string; system: string; model: string; tools: string[]; servers: string[]; rounds: number; auto: boolean }
const KEY = 'material-hugging-face.agents.v1';
const text = (v: unknown, max = 20_000) => (typeof v === 'string' ? v.slice(0, max) : '');
const words = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
/** An agent from storage or a file, with anything unexpected left out. */
export function readAgent(x: any): Agent | null {
  if (!x || !text(x.name, 80).trim()) return null;
  return { id: text(x.id, 40) || Math.random().toString(36).slice(2, 10), name: text(x.name, 80).trim(), about: text(x.about, 300), system: text(x.system), model: text(x.model, 200), tools: words(x.tools), servers: words(x.servers), rounds: Math.min(50, Math.max(1, Math.round(Number(x.rounds)) || 8)), auto: x.auto !== false };
}
export function agents(): Agent[] { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]').map(readAgent).filter(Boolean); } catch { return []; } }
const keep = (l: Agent[]) => { localStorage.setItem(KEY, JSON.stringify(l)); redraw(); };

/** Three to start from. They use only tools the app has itself. */
const READY = (): Agent[] => [
  { id: 'ready-research', name: say('Researcher'), about: say('Finds papers and models, reads them and says where each fact came from.'), system: 'You research machine learning topics. Search papers and the Hub, open what looks relevant, and compare. Say for each fact which paper or repository it came from. If you could not find something, say so.', model: '', tools: ['hub_search', 'hub_card', 'paper_search', 'clock'], servers: [], rounds: 15, auto: true },
  { id: 'ready-data', name: say('Data reader'), about: say('Looks through a dataset and describes what is in it, with counts.'), system: 'You describe datasets. Read the card first, then look at rows, search them for unusual values, and work out numbers with the calculator. Say what the columns mean, what looks wrong, and how many rows you looked at.', model: '', tools: ['hub_search', 'hub_card', 'dataset_rows', 'calculate'], servers: [], rounds: 15, auto: true },
  { id: 'ready-choose', name: say('Model chooser'), about: say('Asks what you need, then compares a few models that fit.'), system: 'You help a person choose a model. First ask what it is for, which computer it must run on and which licences are fine, if they did not say. Then search the Hub, read the cards of the best few, and compare them in a short table with licence, size and limits.', model: '', tools: ['hub_search', 'hub_card', 'calculate'], servers: [], rounds: 12, auto: true },
];

export function chatWith(a: Agent): Chat {
  const c = newChat({ system: a.system, tools: [...a.tools], servers: [...a.servers], rounds: a.rounds, auto: a.auto, agent: a.name, ...(a.model ? { model: a.model, provider: 'fastest', server: undefined } : {}) });
  chats.put(c);
  location.hash = at('chat', c.id);
  return c;
}
/** The settings of an open chat, ready to be kept as an agent. */
export const fromChat = (c: Chat): Agent => ({ id: Math.random().toString(36).slice(2, 10), name: c.agent ?? c.title.slice(0, 60), about: '', system: c.system, model: c.server ? '' : c.model, tools: [...c.tools], servers: [...(c.servers ?? [])], rounds: c.rounds ?? 8, auto: c.auto });

export function editAgent(given?: Agent, isNew = !given): void {
  const a: Agent = given ? { ...given, tools: [...given.tools], servers: [...given.servers] } : { id: Math.random().toString(36).slice(2, 10), name: '', about: '', system: '', model: '', tools: ['hub_search', 'hub_card'], servers: [], rounds: 10, auto: true };
  const flip = (l: string[], x: string, on: boolean) => (on ? [...new Set([...l, x])] : l.filter((k) => k !== x));
  openModal((m) => {
    const set = (f: () => void) => { f(); m.redraw(); };
    return html`<div class="sheet-head"><h2>${isNew ? say('New agent') : say`Change ${a.name}`}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => m.close()}>×</button></div>
      ${textField(say('Name'), a.name, (v) => set(() => { a.name = v; }), { id: 'agent-name' })}
      ${textField(say('What it is for'), a.about, (v) => set(() => { a.about = v; }), { id: 'agent-about' })}
      ${textField(say('Instructions for the model'), a.system, (v) => set(() => { a.system = v; }), { id: 'agent-system', multiline: true, rows: 6 })}
      ${textField(say('Model'), a.model, (v) => set(() => { a.model = v.trim(); }), { id: 'agent-model', placeholder: 'owner/name', supporting: say('Leave empty to use the one you chat with. It has to be able to use tools.') })}
      <h3>${say('Tools')}</h3>${TOOLS.map((x) => toggle(tp(...x.title), a.tools.includes(x.id), (v) => set(() => { a.tools = flip(a.tools, x.id, v); }), tp(...x.about)))}
      ${toolServers().length ? html`<h3>${say('Tool servers')}</h3>${toolServers().map((s) => toggle(s.name, a.servers.includes(s.name), (v) => set(() => { a.servers = flip(a.servers, s.name, v); }), s.trusted ? say('Runs without asking') : say('Asks before each call')))}` : nothing}
      ${slider(say('How many rounds of tools it may use'), a.rounds, 1, 50, 1, (v) => set(() => { a.rounds = v; }), 'agent-rounds')}
      ${toggle(say('Run the tools of this app without asking'), a.auto, (v) => set(() => { a.auto = v; }), say('They only read public things or work something out here.'))}
      <div class="row end">${btn(t('action.cancel'), () => m.close(), { kind: 'text' })}${btn(say('Save'), () => { const l = agents(), i = l.findIndex((x) => x.id === a.id), x = readAgent(a)!; if (i >= 0) l[i] = x; else l.unshift(x); keep(l); m.close(); toast(say('Saved')); }, { kind: 'filled', disabled: !a.name.trim(), why: say('Give it a name first') })}</div>`;
  }, { label: say('Agent'), className: 'sheet' });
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
  const part = ['servers', 'sessions', 'skills'].includes(params[0]) ? params[0] : 'agents';
  const own = agents();
  return html`${pageHeader(say('Agents'), say('A model that uses tools step by step. You see every step in the chat.'), part === 'agents' ? btn(say('New agent'), () => editAgent(), { icon: 'add', important: true }) : undefined)}
    <nav class="h-tabs">${([['agents', say('Agents'), 'smart_toy'], ['servers', say('Tool servers'), 'extension'], ['sessions', say('Sessions'), 'timeline'], ['skills', say('Skills'), 'school']] as const).map(([k, l, i]) => html`<a href=${k === 'agents' ? at('agents') : at('agents', k)} class=${k === part ? 'on' : ''} aria-current=${k === part ? 'page' : nothing}>${icon(i)}<span>${l}</span></a>`)}</nav>
    ${part === 'servers' ? serversPart() : part === 'sessions' ? tracesPart() : part === 'skills' ? skillsPart() : html`${own.length ? html`<h2>${say('Yours')}</h2><ul class="h-grid">${own.map((a) => one(a, true))}</ul>` : nothing}
      <h2>${say('To start from')}</h2><ul class="h-grid">${READY().map((a) => one(a, false))}</ul>
      ${card(html`<h2>${say('Agents from a file')}</h2><p class="muted">${say('A file made with the download button of an agent. It holds the instructions and the names of the tools, never a password.')}</p><label class="h-pill">${icon('upload')}${say('Choose a file')}<input type="file" accept=".json,application/json" hidden @change=${bringIn}></label>`)}`}`;
}
