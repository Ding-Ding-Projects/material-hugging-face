// The chat window: conversations on the left, speech bubbles in the middle, the model's settings
// on the right.
import { zh } from '../../cantonese';
import { addAccount } from '../account';
import { nothing, TemplateResult } from 'lit';
import { live as liveValue } from 'lit/directives/live.js';
import { html, say } from '../../words';
import { btn, chip, icon, iconBtn, info, plain, progress, select, slider, textField, toggle } from '../../c';
import { load, redraw, refresh } from '../../load';
import { newSearch, searchBox, filterBy } from '../../regex/search-box';
import { confirm, contextMenu, copy, formatTime, promptText, toast } from '../../ui';
import { pageHeader, empty } from '../../views/parts';
import { openModal } from '../../modal';
import { launch } from '../../motion/drama';
import { rendered } from '../../records/rendered';
import { settings } from '../../settings';
import { t, tp } from '../../i18n';
import { get, hub, WHY_NO_HUB } from '../api';
import { at, bytes, count, duration, fromWeb, repoHref } from '../format';
import { code } from '../form';
import { me, onStream } from '../state';
import { shapeAvatar } from '../shape';
import { again, answerTool, askForName, choose, isLive, liveMessage, lookAt, requestFor, rewrite, send, stopChat } from './engine';
import { Chat, chatDefaults, chats, drop, fromFile, keepDefaults, Message, newChat, Params, Picture, siblings, thread, toMarkdown, ToolCall } from './store';
import { customTools, TOOLS } from './tools';
import { requestCode } from './request-code';
import { serverTool, toolServers } from './servers';
import { editAgent, fromChat, helperFor } from './agents';
import { choosePrompt, libraryView } from './library';
import { handy, hereOf, locals, machine, sameHere } from './here';
import { aiPlan, heldWords, leaveLine, planDo, waitForPlan, waitsForPlan } from '../plan-state';
import { canAnswer, openWho, suggested, use } from './who';

/** An answer that the person's own AI plan holds back: it says until when, and can go on by itself. */
const askAgain = (c: Chat, m: Message) => { if (!m.text && !m.tools?.length && !m.before?.length) drop(c, m.id); again(c, m); };
const planHeld = (c: Chat, m: Message): TemplateResult => html`<p><strong>${waitsForPlan(m.id) ? tp('This answer waits for your AI plan', '呢個答案等緊你嘅 AI 計劃') : tp('Your AI plan is resting', '你嘅 AI 計劃抖緊')}</strong></p><p>${heldWords(aiPlan()?.held ?? m.held)}</p>${waitsForPlan(m.id) ? html`<p>${tp('It asks by itself then, as long as this app is open.', '到時會自己問，只要呢個程式仲開住。')}</p>` : nothing}`;
const planButtons = (c: Chat, m: Message): TemplateResult => html`${waitsForPlan(m.id) ? btn(tp('Do not wait', '唔等喇'), () => leaveLine(m.id), { kind: 'tonal', icon: 'close' }) : btn(tp('Ask by itself then', '到時自動問'), () => waitForPlan({ id: m.id, title: c.title || tp('A question', '一條問題'), href: `#/chat/${c.id}`, run: () => askAgain(c, m) }), { kind: 'tonal', icon: 'schedule' })}
  ${(aiPlan()?.held ?? m.held)?.why === 'credits' ? nothing : btn(tp('15 minutes more', '俾多 15 分鐘'), () => { leaveLine(m.id); void planDo('pass', { minutes: 15 }).then(() => askAgain(c, m), (e: Error) => toast(e.message, { tone: 'error' })); }, { kind: 'tonal', icon: 'more_time' })}${btn(tp('Open my AI plan', '打開我嘅 AI 計劃'), () => { location.hash = at('local', 'plan'); }, { kind: 'text' })}`;
import { askBridge, canAct } from '../../bridge';

const find = newSearch();
let folder = '', filter: 'all' | 'unread' | 'archived' = 'all';
let sideOpen = localStorage.getItem('mhf.chat.side') !== 'no' && innerWidth > 1180, listOpen = false;
// Beside the chat there is room for the settings; over it they would cover what is being said.
globalThis.matchMedia?.('(max-width: 1180px)')?.addEventListener?.('change', (e) => { sideOpen = !e.matches && localStorage.getItem('mhf.chat.side') !== 'no'; redraw(); });
let ready = false;
interface Compose { text: string; pictures: Picture[]; files: { name: string; text: string }[] }
const drafts = new Map<string, Compose>();
const composing = (id: string): Compose => { if (!drafts.has(id)) drafts.set(id, { text: chats.get(id)?.draft ?? '', pictures: [], files: [] }); return drafts.get(id)!; };
/** A new chat with something already written and attached, for the person to look over and send. */
export async function startWith(text: string, files: { name: string; text: string }[], title?: string): Promise<void> {
  if (!ready) { ready = true; await chats.load(); }
  const c = newChat({ ...(title ? { title: title.slice(0, 80) } : {}), draft: text });
  chats.put(c); drafts.set(c.id, { text, pictures: [], files });
  location.hash = at('chat', c.id);
}
const selected = new Set<string>();
let editing = '', editText = '', inside = '', insideOpen = false;

interface RouterModel { id: string; providers: any[]; architecture?: { input_modalities?: string[] }; reasoning?: any }
const models = () => get<{ data: RouterModel[] }>('router.models').then((r) => r.data);
let known: RouterModel[] = [];
const modelOf = (c: Chat) => known.find((m) => m.id === c.model);
const short = (id: string) => id.split('/').pop() ?? id;
const save = (c: Chat) => { keepDefaults(c); void chats.save(c); redraw(); };

/** With an account a chat starts at Hugging Face. Without one it waits for a model of this computer to be picked. */
function start(o: Partial<Chat> = {}): Chat { const c = newChat({ ...o }); if (!c.model && known.length && me() && !c.server) c.model = known[0].id; return c; }
let wish = ''; // a model an address named, before it is known who can run it
/** A model nobody serves, or one asked for without an account, runs on this computer. */
function settle(c: Chat): void {
  if (!wish || c.model !== wish || c.here || c.server) { wish = ''; return; }
  if (me() && !known.length && !routerFailed) return;
  if (canAct() && (!me() || !known.some((m) => m.id === wish))) { use(c, { here: { kind: 'repo', repo: wish }, name: wish }); c.model = wish; }
  wish = '';
}
let routerFailed = false;
let blank: Chat | undefined;
/** The chat an address names. A new one is only kept once something is said in it. */
function current(params: string[]): Chat | undefined {
  if (params[0] === 'new' || !params[0]) {
    const model = params[1];
    if (!params[0] && !blank) { const last = chats.all().find((c) => !c.archived); if (last) return last; }
    if (!blank || (model && blank.model !== model)) { blank = start(model ? { model, server: undefined, here: undefined, provider: 'fastest' } : {}); wish = model ?? ''; }
    if (!blank.model && known.length && me() && !blank.server) blank.model = known[0].id;
    settle(blank);
    return blank;
  }
  // A file that was downloaded to be talked to: it is fetched first where it is not here yet.
  if (params[0] === 'file' && params[2]) { const w = { kind: 'repo' as const, repo: params[1], file: params[2] }; if (!blank || !sameHere(blank.here, w)) { blank = start(); use(blank, { here: w, name: params[2].split('/').pop()!.replace(/\.gguf$/i, '') }); wish = ''; } return blank; }
  if (params[0] === 'local') { if (!blank || blank.server !== params[1] || blank.model !== params[2]) blank = start({ server: params[1], here: undefined, model: params[2] ?? '' }); return blank; }
  return chats.get(params[0]) ?? (blank?.id === params[0] ? blank : undefined);
}
const openChat = (id: string) => { location.hash = at('chat', id); };
function fresh(): void { blank = start(); listOpen = false; location.hash = '#/chat/new'; redraw(); queueMicrotask(() => document.querySelector<HTMLElement>('.c-box textarea')?.focus()); }

export const clock = (ms: number) => { const d = new Date(ms); const today = new Date().toDateString() === d.toDateString(); return today ? formatTime(ms, { date: false, seconds: false, zone: false } as any).replace(/:\d\d(?= |$)/, (m, i, s) => (s.match(/:/g)!.length > 1 ? '' : m)) : d.toLocaleDateString(settings.effective().language === 'yue' ? 'zh-HK' : 'en', { month: 'short', day: 'numeric' }); };
const day = (ms: number) => { const d = new Date(ms), n = new Date(); const y = new Date(n); y.setDate(n.getDate() - 1); const text = d.toLocaleDateString(settings.effective().language === 'yue' ? 'zh-HK' : 'en', { day: 'numeric', month: 'long', ...(d.getFullYear() === n.getFullYear() ? {} : { year: 'numeric' }) }); return d.toDateString() === n.toDateString() ? say`Today, ${text}` : d.toDateString() === y.toDateString() ? say`Yesterday, ${text}` : text; };

export function rowMenu(c: Chat, x: number, y: number): void {
  const folders = [...new Set(chats.all().map((k) => k.folder).filter(Boolean))] as string[];
  contextMenu(x, y, [
    { label: c.pinned ? say('Unpin') : say('Pin'), run: () => { c.pinned = !c.pinned; void chats.save(c); redraw(); } },
    { label: say('Rename'), run: async () => { const n = await promptText(say('Name of the chat'), c.title); if (n) { c.title = n; c.named = true; void chats.save(c); redraw(); } } },
    { label: say('Let the model name it'), run: () => askForName(c), disabled: thread(c).length ? undefined : say('Say something first') },
    ...folders.filter((f) => f !== c.folder).map((f) => ({ label: say`Move to ${f}`, run: () => { c.folder = f; void chats.save(c); redraw(); } })),
    { label: say('Move to a new folder'), run: async () => { const n = await promptText(say('Name of the folder')); if (n) { c.folder = n.slice(0, 60); void chats.save(c); redraw(); } } },
    ...(c.folder ? [{ label: say('Take it out of the folder'), run: () => { c.folder = undefined; void chats.save(c); redraw(); } }] : []),
    { label: say('Make a copy'), run: () => { const k = structuredClone(c); k.id = newChat().id; k.title = say`${c.title} (copy)`; k.at = Date.now(); chats.put(k); openChat(k.id); } },
    { label: say('Export'), run: () => exportChats([c]) },
    { label: c.archived ? say('Bring it back') : say('Archive'), run: () => { c.archived = !c.archived; void chats.save(c); redraw(); } },
    { label: say('Delete'), run: () => void remove([c]) },
  ]);
}
export async function remove(list: Chat[]): Promise<void> {
  if (!(await confirm(list.length === 1 ? say`Delete "${list[0].title}"?` : say`Delete ${list.length} chats?`, say('They are only kept on this computer, so they cannot be brought back. You can take back this step for a few seconds.'), say('Delete')))) return;
  const kept = list.map((c) => structuredClone(c));
  for (const c of list) { stopChat(c); chats.remove(c.id); selected.delete(c.id); }
  if (list.some((c) => location.hash.includes(c.id))) location.hash = '#/chat/new';
  redraw();
  toast(say('Deleted'), { action: say('Undo'), onAction: () => { for (const c of kept) chats.put(c); redraw(); } });
}
export interface Out { form: string; thought: boolean; tools: boolean }
/** Which file, what goes in it, and the button that writes it. */
export function exportForm(list: Chat[], o: Out, again: () => void, done: () => void = () => {}): TemplateResult {
  const write = async () => {
    const text = o.form === 'json' ? JSON.stringify({ app: 'material-hugging-face', chats: list }, null, 2) : o.form === 'jsonl' ? list.map((c) => JSON.stringify({ messages: [...(c.system ? [{ role: 'system', content: c.system }] : []), ...thread(c).filter((x) => x.text).map((x) => ({ role: x.role, content: x.text }))] })).join('\n') + '\n' : list.map((c) => toMarkdown(c, o)).join('\n\n---\n\n');
    const name = `${list.length === 1 ? (list[0].title || 'chat').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 50) : 'chats'}.${o.form}`;
    const r = hub() ? await hub()!.save(name, text) : (await import('../../exports')).download(name, text, 'text/plain') as any;
    if (!r || r.ok) { toast(say('Saved')); done(); }
  };
  return html`${select(say('Format'), o.form, [['md', 'Markdown'], ['json', say('JSON, to bring back here')], ['jsonl', say('JSON Lines, for training')], ['txt', say('Text')]], (v) => { o.form = v; again(); }, 'chat-export-form')}
    ${o.form === 'md' || o.form === 'txt' ? html`${toggle(say('With the thinking'), o.thought, (v) => { o.thought = v; again(); })}${toggle(say('With the tool calls'), o.tools, (v) => { o.tools = v; again(); })}` : nothing}
    ${btn(list.length === 1 ? tp('Export 1 chat', '匯出 1 個對話') : tp(`Export ${list.length} chats`, `匯出 ${list.length} 個對話`), () => void write(), { icon: 'download', disabled: !list.length })}`;
}
export function exportChats(list: Chat[]): void {
  const o: Out = { form: 'md', thought: false, tools: true };
  openModal((m) => html`<h2>${say`Export ${list.length} chats`}</h2><div class="h-form">${exportForm(list, o, () => m.redraw(), () => m.close())}</div><div class="row end">${btn(t('action.cancel'), () => m.close(), { kind: 'text' })}</div>`, { label: say('Export'), className: 'sheet' });
}
export async function bring(files: FileList | File[]): Promise<void> {
  let n = 0;
  for (const f of files) { try { for (const c of fromFile(await f.text())) { chats.put(c); n++; } } catch { toast(say`${f.name} holds no chats this app can read.`, { tone: 'error' }); } }
  if (n) toast(say`${n} chats added`);
  redraw();
}

function side(open: Chat | undefined): TemplateResult {
  const all = chats.all();
  const folders = [...new Set(all.map((c) => c.folder).filter(Boolean))].sort() as string[];
  const shown = all.filter((c) => (filter === 'archived' ? c.archived : !c.archived) && (filter !== 'unread' || c.unread) && (!folder || c.folder === folder));
  const found = filterBy(find, shown, (c) => `${c.title}\n${c.model}\n${Object.values(c.messages).map((m) => m.text).join('\n')}`, redraw);
  const picks = all.filter((c) => selected.has(c.id));
  return html`<aside class="c-list ${listOpen ? 'open' : ''}" aria-label=${say('Chats')}>
    <div class="row sb"><h2>${say('Chats')}</h2><span class="row">${iconBtn('folder_open', tp('Chat library', '傾偈庫'), () => { location.hash = '#/chat/library'; })}${iconBtn('compare_arrows', say('Compare models'), () => { location.hash = '#/chat/compare'; })}<button class="h-round tone" aria-label=${say('New chat')} title=${say('New chat')} @click=${fresh}>${plain() ? say('New chat') : icon('edit_square')}</button></span></div>
    ${searchBox({ label: say('Search chats'), state: find, onChange: redraw, id: 'chat-search' })}
    <div class="c-seg" role="group" aria-label=${say('Show')}>${([['all', say('All')], ['unread', say('Unread')], ['archived', say('Archived')]] as const).map(([v, l]) => html`<button class=${filter === v ? 'on' : ''} aria-pressed=${String(filter === v)} @click=${() => { filter = v; redraw(); }}>${l}</button>`)}</div>
    ${folders.length ? html`<div class="row wrap h-chips">${folders.map((f) => chip(f, folder === f, () => { folder = folder === f ? '' : f; redraw(); }))}</div>` : nothing}
    ${picks.length ? html`<div class="c-picked"><strong>${say`${picks.length} picked`}</strong>${iconBtn('download', say('Export'), () => exportChats(picks))}${iconBtn('inventory_2', say('Archive'), () => { for (const c of picks) { c.archived = true; void chats.save(c); } selected.clear(); redraw(); })}${iconBtn('delete', say('Delete'), () => void remove(picks))}${iconBtn('close', say('Pick none'), () => { selected.clear(); redraw(); })}</div>` : nothing}
    <ul class="c-rows">${found.items.map((c) => { const last = thread(c).at(-1); return html`<li data-key=${c.id} class=${open?.id === c.id ? 'on' : ''}><a href=${at('chat', c.id)} aria-current=${open?.id === c.id ? 'page' : nothing} @click=${(e: MouseEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); if (selected.has(c.id)) selected.delete(c.id); else selected.add(c.id); redraw(); } else listOpen = false; }} @contextmenu=${(e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); rowMenu(c, e.clientX, e.clientY); }}>
        ${shapeAvatar(c.model || c.title, 42, { spin: isLive(c) })}<span class="f1"><span class="row"><strong class="f1">${c.title || say('New chat')}</strong><small>${clock(c.at)}</small></span><span class="row"><small class="f1">${isLive(c) ? say('Writing…') : last ? last.error ?? last.text.replace(/[#*`_>]/g, '').slice(0, 90) : short(c.model)}</small>${c.pinned ? icon('keep') : nothing}${selected.has(c.id) ? icon('check_circle') : nothing}${c.unread ? html`<span class="c-new" aria-label=${say`${c.unread} new`}>${c.unread}</span>` : nothing}</span></span></a>
        <button class="c-dots" aria-label=${say`More for ${c.title}`} aria-haspopup="menu" @click=${(e: Event) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); rowMenu(c, r.left, r.bottom); }}>${icon('more_vert')}</button></li>`; })}</ul>
    ${found.items.length ? nothing : html`<p class="muted c-none">${all.length ? say('No chat matches.') : say('Your chats are listed here. They stay on this computer.')}</p>`}
    ${chats.error ? html`<p class="h-error">${say`Chats could not be saved: ${chats.error}`}</p>` : nothing}
    <div class="row wrap c-foot"><label class="h-pill">${icon('upload')}${say('Bring in chats')}<input type="file" accept=".json,application/json" multiple hidden @change=${(e: Event) => { const i = e.target as HTMLInputElement; void bring([...i.files!]); i.value = ''; }}></label>${all.length ? html`<button class="h-pill" @click=${() => exportChats(all)}>${icon('download')}${say('Export all')}</button>` : nothing}</div></aside>`;
}

/** Markdown for a bubble. Links into Hugging Face open here, and each code block gets a copy button. */
const link = (href: string) => (/^https:\/\/(huggingface\.co|hf\.co)\//.test(href) ? fromWeb(href) : null);
function bubbleText(text: string): TemplateResult {
  const parts = text.split(/(```[^\n]*\n[\s\S]*?(?:```|$))/);
  return html`${parts.map((p) => {
    const m = /^```([^\n]*)\n([\s\S]*?)(?:```)?$/.exec(p);
    if (m) { const lang = m[1].trim().split(/\s/)[0]; return code(m[2].replace(/\n$/, ''), `a.${{ python: 'py', javascript: 'js', typescript: 'ts', shell: 'sh', bash: 'sh', markdown: 'md', rust: 'rs', console: 'sh' }[lang] ?? (lang || 'txt')}`); }
    return p.trim() ? rendered(p, { label: say('Message'), link }) : nothing;
  })}`;
}
/** Models that think inside the text itself mark it with tags. */
export function splitThought(m: Message): { thought: string; text: string } {
  const x = /^\s*<think>([\s\S]*?)(?:<\/think>|$)([\s\S]*)$/.exec(m.text);
  return x ? { thought: (m.thought ?? '') + x[1].trim(), text: x[2].trim() } : { thought: m.thought ?? '', text: m.text };
}
const shownThoughts = new Set<string>();

function toolRow(c: Chat, m: Message, x: ToolCall, waiting: boolean): TemplateResult {
  const tool = TOOLS.find((k) => k.id === x.name), far = serverTool(x.name), helper = helperFor(x.name), ours = !!tool || !!far || !!helper;
  let args = x.arguments; try { args = JSON.stringify(JSON.parse(x.arguments || '{}'), null, 2); } catch { /* shown as sent */ }
  const badge = { asking: say('Waits for you'), running: say('Working'), done: x.ms !== undefined ? say`Done, ${duration(x.ms)}` : say('Done'), failed: say('Did not work'), declined: say('Declined') }[x.state ?? 'running'];
  return html`<div class="c-tool state-${x.state ?? 'running'}"><details><summary><span class="h-shape type-dataset">${icon(tool?.icon ?? (helper ? 'smart_toy' : 'extension'))}</span><span class="f1"><strong data-user-text>${helper ? helper.name : tool ? tp(...tool.title) : far ? `${far.tool.title} · ${far.server.name}` : x.name}</strong><small>${args.replace(/\s+/g, ' ').slice(0, 90)}</small></span><span class="badge">${badge}</span></summary>${code(args)}${x.result ? code(x.result, x.result.startsWith('{') || x.result.startsWith('[') ? 'a.json' : 'a.txt') : nothing}</details>
    ${waiting && x.state === 'asking' ? html`<div class="row wrap">${ours ? btn(say('Allow'), () => void answerTool(c, m, x, 'run'), { kind: 'tonal' }) : btn(say('Give the result'), async () => { const r = await promptText(say`What does ${x.name} answer?`); if (r !== null) void answerTool(c, m, x, { result: r }); }, { kind: 'tonal' })}${tool ? btn(say('Always here'), () => { c.auto = true; c.ask = c.ask?.filter((k) => k !== x.name); save(c); void answerTool(c, m, x, 'run'); }, { kind: 'text' }) : nothing}${btn(say('Decline'), () => void answerTool(c, m, x, 'no'), { kind: 'text' })}</div>` : nothing}</div>`;
}

let speaking = '';
function read(m: Message): void {
  if (speaking === m.id) { speechSynthesis.cancel(); speaking = ''; redraw(); return; }
  speechSynthesis.cancel();
  const s = settings.effective();
  const text = splitThought(m).text.replace(/```[\s\S]*?```/g, ' ').replace(/[#*_`>|]/g, '');
  const u = new SpeechSynthesisUtterance(text);
  const lang = /[\u4e00-\u9fff]/.test(text) ? 'zh-HK' : 'en';
  u.lang = lang; u.rate = s.narrationRate ?? 1;
  const voice = speechSynthesis.getVoices().find((v) => v.voiceURI === (lang === 'en' ? s.narrationVoiceEn : s.narrationVoiceYue)) ?? speechSynthesis.getVoices().find((v) => v.lang.startsWith(lang));
  if (voice) u.voice = voice;
  u.onend = u.onerror = () => { if (speaking === m.id) { speaking = ''; redraw(); } };
  speaking = m.id; speechSynthesis.speak(u); redraw();
}

function bubble(c: Chat, m: Message, prev: Message | undefined): TemplateResult {
  const mine = m.role === 'user';
  const busy = liveMessage(m.id);
  const list = siblings(c, m);
  const n = list.findIndex((x) => x.id === m.id);
  const versions = list.length > 1 ? html`<span class="c-ver"><button aria-label=${say('Version before')} ?disabled=${n === 0} @click=${() => choose(c, m, list[n - 1])}>${icon('chevron_left')}</button><span>${say`${n + 1} of ${list.length}`}</span><button aria-label=${say('Next version')} ?disabled=${n === list.length - 1} @click=${() => choose(c, m, list[n + 1])}>${icon('chevron_right')}</button></span>` : nothing;
  const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString();
  const { thought, text } = splitThought(m);
  const thinking = busy && !text && !!thought;
  const act = (i: string, l: string, run: (e: Event) => void) => html`<button class="c-act" title=${l} aria-label=${l} @click=${run}>${plain() ? l : icon(i)}</button>`;
  if (mine) {
    return html`${newDay ? html`<li class="c-day"><span>${day(m.at)}</span></li>` : nothing}<li class="c-msg me" data-key=${m.id}>${editing === m.id ? html`<div class="c-bub c-edit"><textarea aria-label=${say('Change the message')} .value=${liveValue(editText)} @input=${(e: Event) => { editText = (e.target as HTMLTextAreaElement).value; }}></textarea><div class="row end">${btn(t('action.cancel'), () => { editing = ''; redraw(); }, { kind: 'text' })}${btn(say('Send again'), () => { editing = ''; rewrite(c, m, editText); }, { kind: 'filled' })}</div></div>`
      : html`<div class="c-bub">${m.pictures?.length ? html`<div class="c-pics">${m.pictures.map((p) => html`<img src=${p.url} alt=${p.name}>`)}</div>` : nothing}${m.files?.map((f) => html`<p class="c-file">${icon('draft')}${f.name}</p>`)}<div class="c-plain">${m.text}</div></div>`}
      <div class="c-meta">${versions}<span>${clock(m.at)}</span>${icon('check')}<span class="c-acts">${act('content_copy', say('Copy'), () => void copy(m.text, 'Message'))}${act('edit', say('Change and send again'), () => { editing = m.id; editText = m.text; redraw(); })}${act('delete', say('Delete from here'), async () => { if (await confirm(say('Delete from here?'), say('This message and everything after it in this version goes away.'), say('Delete'))) { drop(c, m.id); void chats.save(c); redraw(); } })}</span></div></li>`;
  }
  const before = (m.before ?? []).map((b) => html`${b.text.trim() ? html`<div class="c-bub">${bubbleText(b.text)}</div>` : nothing}${b.tools.map((x) => toolRow(c, m, x, false))}`);
  const speed = m.tokens?.out && m.ms ? Math.round(m.tokens.out / Math.max(0.05, (m.ms - (m.first ?? 0)) / 1000)) : 0;
  return html`${newDay ? html`<li class="c-day"><span>${day(m.at)}</span></li>` : nothing}<li class="c-msg" data-key=${m.id} aria-busy=${String(busy)}>
    ${shapeAvatar(m.model ?? c.model, 38, { spin: busy })}
    <div class="c-stack">${thought ? html`<details class="c-think" ?open=${shownThoughts.has(m.id)} @toggle=${(e: Event) => { if ((e.target as HTMLDetailsElement).open) shownThoughts.add(m.id); else shownThoughts.delete(m.id); }}><summary>${icon('psychology')}<span>${thinking ? say('Thinking…') : m.thoughtMs ? say`Thought for ${duration(m.thoughtMs)}` : say('Its thinking')}</span>${icon('keyboard_arrow_down')}</summary><div class="c-plain">${thought}</div></details>` : nothing}
      ${before}${(m.tools ?? []).map((x) => toolRow(c, m, x, true))}
      ${text ? html`<div class="c-bub tail">${bubbleText(text)}${m.finish === 'length' ? html`<p class="muted">${say('It stopped at the length limit.')} <button class="h-link" @click=${() => void send(c, say('Please go on from where you stopped.'))}>${say('Go on')}</button></p>` : nothing}</div>` : busy && m.step ? html`<div class="c-bub tail c-getting" role="status"><span>${m.step.text}</span><div class="h-bar live" role="progressbar" aria-label=${m.step.text} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${m.step.share === undefined ? nothing : Math.round(m.step.share * 100)}><i style=${`width:${Math.round((m.step.share ?? 1) * 100)}%`}></i></div><small>${tp('You can do something else meanwhile. The answer comes by itself.', '你可以做住其他嘢先，答案會自己嚟。')}</small></div>` : busy && !thinking && !m.tools ? html`<div class="c-bub tail"><span class="c-dots3" role="status" aria-label=${say`${short(m.model ?? '')} is writing`}><i></i><i></i><i></i></span></div>` : nothing}
      ${m.error ? html`<div class="c-bub tail ${m.needs === 'plan' ? "rest" : "bad"}" role="alert">${m.needs === 'plan' ? planHeld(c, m) : html`<p><strong>${say('That did not work')}</strong></p><p>${zh(m.error)}</p>`}<div class="row wrap">${m.needs === 'plan' ? planButtons(c, m) : nothing}${m.needs === 'token' ? btn(say('Add your account'), () => void addAccount(() => again(c, m)), { kind: 'tonal' }) : nothing}${canAct() ? btn(tp('Choose who answers', '揀邊個答'), () => whoFor(c, () => again(c, m)), { kind: 'tonal', icon: 'swap_horiz' }) : nothing}${m.needs === 'plan' ? nothing : btn(t('action.retry'), () => again(c, m), { kind: 'tonal', icon: 'refresh' })}</div></div>` : nothing}
      ${busy ? nothing : html`<div class="c-meta"><span>${clock(m.at)}</span>${m.stopped ? html`<span>${m.held ? tp('Stopped at the limit of your AI plan', '到咗你 AI 計劃嘅上限，停咗') : say('Stopped')}</span>` : nothing}${m.provider ? html`<span>${m.provider}</span>` : nothing}${m.tokens ? html`<span title=${say`${m.tokens.in} read, ${m.tokens.out} written`}>${say`${m.tokens.out} tokens`}${speed ? html`, ${say`${speed} a second`}` : nothing}</span>` : nothing}${m.card === undefined ? nothing : html`<span>${m.card >= .995 ? tp('graphics card', '顯示卡') : m.card <= 0 ? tp('processor', '處理器') : tp(`${Math.round(m.card * 100)}% on the graphics card`, `${Math.round(m.card * 100)}% 喺顯示卡`)}</span>`}${versions}
        <span class="c-acts">${act('content_copy', say('Copy'), () => void copy(text, 'Message'))}${act(speaking === m.id ? 'stop' : 'volume_up', speaking === m.id ? say('Stop reading') : say('Read aloud'), () => read(m))}${act('refresh', say('Another answer'), () => again(c, m))}${act('favorite', m.liked ? say('Take the heart back') : say('Heart'), () => { m.liked = !m.liked; void chats.save(c); redraw(); })}${act('delete', say('Delete this answer'), () => { const kept = structuredClone(c); drop(c, m.id); void chats.save(c); redraw(); toast(say('Deleted'), { action: say('Undo'), onAction: () => { chats.put(kept); redraw(); } }); })}</span>${m.liked ? html`<span class="c-heart">${icon('favorite')}</span>` : nothing}</div>`}</div></li>`;
}

async function attach(c: Chat, files: Iterable<File>): Promise<void> {
  const d = composing(c.id);
  for (const f of files) {
    if (f.type.startsWith('image/')) {
      if (f.size > 20_000_000) { toast(say`${f.name} is too large. Pictures may be up to 20 MB.`, { tone: 'error' }); continue; }
      d.pictures.push({ name: f.name || 'picture.png', type: f.type, url: await shrink(f) });
    } else if (f.size > 1_000_000) toast(say`${f.name} is too large. Text files may be up to 1 MB.`, { tone: 'error' });
    else { const text = await f.text(); if (/\u0000/.test(text.slice(0, 4000))) toast(say`${f.name} is not a text file or a picture.`, { tone: 'error' }); else d.files.push({ name: f.name, text }); }
  }
  redraw();
}
/** Large photos are made smaller first: models look at about this size anyway. */
async function shrink(f: File): Promise<string> {
  const raw = () => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(f); });
  try {
    const b = await createImageBitmap(f);
    const k = Math.min(1, 1568 / Math.max(b.width, b.height));
    if (k === 1 && f.size < 1_500_000) return raw();
    const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
    c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.88);
  } catch { return raw(); }
}

let recorder: MediaRecorder | undefined, hearing = false;
const EAR = 'openai/whisper-large-v3-turbo';
async function dictate(c: Chat): Promise<void> {
  if (recorder) { recorder.stop(); return; }
  if (!me()) { toast(say('Turning speech into text needs an account.'), { tone: 'error' }); return; }
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    const parts: Blob[] = [];
    recorder = new MediaRecorder(mic);
    recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.onstop = async () => {
      for (const x of mic.getTracks()) x.stop();
      recorder = undefined; hearing = true; redraw();
      const data = new Uint8Array(await new Blob(parts).arrayBuffer());
      const r = await hub()!.infer({ task: 'automatic-speech-recognition', model: EAR, values: { audio: { data, type: 'audio/webm' } } });
      hearing = false;
      if (r.ok) { const d = composing(c.id); d.text = `${d.text}${d.text && !/\s$/.test(d.text) ? ' ' : ''}${String(r.value?.text ?? '').trim()}`; } else toast(r.error ?? '', { tone: 'error', timeout: 9000 });
      redraw();
    };
    recorder.start(); redraw();
  } catch { recorder = undefined; toast(say('The microphone is not available. Check its permission in the settings of this computer.'), { tone: 'error' }); redraw(); }
}

/** Lets the person pick who answers, then goes on with what they wanted. */
function whoFor(c: Chat, then: () => void = () => {}, why?: string): void { openWho(c, () => { save(c); refresh('here-list', true); then(); redraw(); }, { why }); }
function grow(el: HTMLTextAreaElement): void { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 260)}px`; }
function composer(c: Chat): TemplateResult {
  const d = composing(c.id);
  const busy = isLive(c);
  const full = !!d.text.trim() || d.pictures.length > 0 || d.files.length > 0;
  const sees = !c.server && !c.here && known.length ? (modelOf(c)?.architecture?.input_modalities ?? ['text']).includes('image') : true;
  const why = !hub() ? WHY_NO_HUB : d.pictures.length && !sees ? say('This model cannot look at pictures') : undefined;
  const go = () => {
    if (!full || why) { if (why) toast(why, { tone: 'error' }); return; }
    // Nobody to answer yet: the choice comes up, and what was written goes on its way right after it.
    if (!canAnswer(c)) { whoFor(c, go, tp('Your message goes as soon as you pick one.', '揀咗就即刻送出。')); return; }
    const { text, pictures, files } = d;
    drafts.delete(c.id); c.draft = undefined;
    put(c);
    launch(document.querySelector('.c-box textarea'), document.querySelector('.c-box md-filled-button'));
    void send(c, text.trim(), pictures, files);
    if (!location.hash.includes(c.id)) openChat(c.id);
    redraw();
    queueMicrotask(() => { const el = document.querySelector<HTMLTextAreaElement>('.c-box textarea'); if (el) { grow(el); el.focus(); } });
  };
  const toolNames = c.tools.length + customTools(c.custom).list.length + (c.servers?.length ?? 0);
  return html`${c.waiting.length ? html`<ul class="c-queue" aria-label=${say('Waiting to be sent')}>${c.waiting.map((w, i) => html`<li>${icon('schedule')}<span class="f1">${w.text || w.files?.[0]?.name || w.pictures?.[0]?.name}</span>${iconBtn('edit', say('Change'), () => { c.waiting.splice(i, 1); d.text = w.text; d.pictures = w.pictures ?? []; d.files = w.files ?? []; redraw(); })}${iconBtn('close', say('Do not send'), () => { c.waiting.splice(i, 1); void chats.save(c); redraw(); })}</li>`)}</ul>` : nothing}
    <div class="c-box" @dragover=${(e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); } }} @drop=${(e: DragEvent) => { if (e.dataTransfer?.files.length) { e.preventDefault(); e.stopPropagation(); void attach(c, [...e.dataTransfer.files]); } }}>
      ${d.pictures.length || d.files.length ? html`<div class="c-att">${d.pictures.map((p) => html`<span class="c-thumb"><img src=${p.url} alt=${p.name}><button aria-label=${say`Take out ${p.name}`} @click=${() => { d.pictures = d.pictures.filter((x) => x !== p); redraw(); }}>×</button></span>`)}${d.files.map((f) => html`<span class="h-pill">${icon('draft')}${f.name}<button aria-label=${say`Take out ${f.name}`} @click=${() => { d.files = d.files.filter((x) => x !== f); redraw(); }}>×</button></span>`)}</div>` : nothing}
      <textarea rows="1" data-no-draft id="chat-message" aria-label=${say('Message')} placeholder=${c.model ? say`Message ${short(c.model)}` : say('Choose a model, then write here')} .value=${liveValue(d.text)}
        @input=${(e: Event) => { const el = e.target as HTMLTextAreaElement; const was = full; d.text = el.value; c.draft = d.text; grow(el); if (was !== !!el.value.trim()) redraw(); }}
        @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } if (e.key === 'ArrowUp' && !d.text) { const last = thread(c).filter((m) => m.role === 'user').at(-1); if (last && !busy) { e.preventDefault(); editing = last.id; editText = last.text; redraw(); } } }}
        @paste=${(e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) { e.preventDefault(); void attach(c, f); } }}></textarea>
      <div class="row wrap c-tools"><label class="h-round" title=${say('Add pictures or text files')}>${plain() ? say('Add files') : icon('add')}<span class="sr-only">${say('Add pictures or text files')}</span><input type="file" multiple hidden @change=${(e: Event) => { const i = e.target as HTMLInputElement; void attach(c, [...i.files!]); i.value = ''; }}></label>
        <button class="h-round ${recorder ? 'live' : ''}" aria-label=${recorder ? say('Stop and write it down') : say('Speak')} title=${recorder ? say('Stop and write it down') : say('Speak')} ?disabled=${hearing} @click=${() => void dictate(c)}>${plain() ? say('Speak') : icon(recorder ? 'stop_circle' : hearing ? 'hourglass_top' : 'mic')}</button>
        <button class="h-round" aria-label=${tp('Your prompts', '你嘅提示')} title=${tp('Your prompts', '你嘅提示')} @click=${() => choosePrompt(d.text, (text) => { d.text = text; c.draft = text; redraw(); queueMicrotask(() => { const el = document.querySelector<HTMLTextAreaElement>('.c-box textarea'); if (el) { grow(el); el.focus(); } }); })}>${plain() ? tp('Prompts', '提示') : icon('edit_note')}</button>
        <button class="h-pill" @click=${() => openTools(c)}>${icon('extension')}${toolNames ? say`${toolNames} tools on` : say('Tools')}</button>
        <span class="f1"></span>${busy ? btn(say('Stop'), () => stopChat(c), { kind: 'tonal', icon: 'stop' }) : html`<span class="muted c-hint"><kbd>Enter</kbd> ${say('to send')}</span>`}
        ${btn(busy ? say('Send next') : say('Send'), go, { icon: 'send', important: !busy, disabled: !full })}</div>
      ${why && full ? html`<p class="h-error">${why}</p>` : nothing}</div>`;
}

function openTools(c: Chat): void {
  openModal((m) => { const own = customTools(c.custom); return html`<div class="sheet-head"><h2>${say('Tools')}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => m.close()}>×</button></div>
    <p>${say('A model can use these while it answers. They only read public things on Hugging Face or work something out here.')}</p>
    ${TOOLS.map((x) => toggle(tp(...x.title), c.tools.includes(x.id), (v) => { c.tools = v ? [...c.tools, x.id] : c.tools.filter((k) => k !== x.id); save(c); m.redraw(); }, tp(...x.about)))}
    ${toggle(say('Run them without asking'), c.auto, (v) => { c.auto = v; save(c); m.redraw(); }, say('When this is off, every call waits for your yes'))}
    ${toolServers().length ? html`<h3>${say('Tool servers')}</h3>${toolServers().map((s) => toggle(s.name, !!c.servers?.includes(s.name), (v) => { c.servers = v ? [...(c.servers ?? []), s.name] : (c.servers ?? []).filter((k) => k !== s.name); save(c); m.redraw(); }, s.trusted ? say('Runs without asking') : say('Asks before each call')))}` : nothing}
    <div class="row wrap">${btn(say('Manage tool servers'), () => { m.close(); location.hash = '#/agents/servers'; }, { icon: 'extension', kind: 'text' })}${btn(say('Keep this as an agent'), () => { m.close(); editAgent(fromChat(c), true); }, { icon: 'smart_toy', kind: 'text' })}</div>
    ${select(say('When a tool is used'), c.params.tool_choice ?? 'auto', [['auto', say('The model decides')], ['required', say('It must use one')], ['none', say('Never')]], (v) => { c.params.tool_choice = v; save(c); m.redraw(); })}
    ${textField(say('Your own tools'), c.custom ?? '', (v) => { c.custom = v; save(c); m.redraw(); }, { multiline: true, rows: 6, placeholder: '[{ "name": "get_weather", "description": "…", "parameters": { "type": "object", "properties": { "city": { "type": "string" } } } }]', supporting: own.error || say('Written as JSON. You answer these calls yourself.') })}`; }, { label: say('Tools'), className: 'sheet' });
}

interface Preset { name: string; params: Params; system?: string; own?: boolean }
const PRESETS = (): Preset[] => [{ name: say('Balanced'), params: { temperature: 0.7, top_p: 0.95 } }, { name: say('Exact'), params: { temperature: 0, top_p: 1 } }, { name: say('Playful'), params: { temperature: 1.2, top_p: 0.98 } }, { name: say('Long answers'), params: { temperature: 0.7, max_tokens: 8192 } }];
const PRESET_KEY = 'material-hugging-face.chat-presets.v1';
const ownPresets = (): Preset[] => { try { return JSON.parse(localStorage.getItem(PRESET_KEY) ?? '[]'); } catch { return []; } };
const number = (v: string): number | undefined => (v.trim() === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

/** The request as it goes, with pictures cut short. */
const sent = (c: Chat): any => (({ server, ...r }) => ({ ...(server ? { server } : {}), ...r, messages: r.messages.map((x: any) => (Array.isArray(x.content) ? { ...x, content: x.content.map((k: any) => (k.image_url ? { type: 'image_url', image_url: { url: '…' } } : k)) } : x)) }))(requestFor(c));
const schemas = new Map<string, { text: string; error: string }>();
let asCode: 'json' | 'python' | 'js' | 'curl' = 'json';
/** Everything about how this chat asks, on one page. */
function generation(c: Chat): TemplateResult {
    const schema = schemas.get(c.id) ?? { text: '', error: '' };
    const p = c.params;
    const set = (x: Partial<Params>) => { Object.assign(p, x); for (const k of Object.keys(p) as (keyof Params)[]) if (p[k] === undefined) delete p[k]; save(c); redraw(); };
    const kind = p.response_format?.type ?? 'text';
    const own = ownPresets();
    return html`<p>${btn(tp('Back to the chat', '返去對話'), () => { location.hash = at('chat', c.id === blank?.id ? 'new' : c.id); }, { kind: 'text', icon: 'arrow_back' })}</p>${pageHeader(tp('Generation settings', '生成設定'), c.model ? tp(`How ${short(c.model)} answers in this chat.`, `${short(c.model)} 喺呢個對話點樣答。`) : say('Choose a model'), btn(say('Usual settings'), () => { c.params = {}; schemas.delete(c.id); save(c); }, { kind: 'tonal', icon: 'restart_alt' }))}
      <div class="row wrap h-chips">${PRESETS().map((x) => chip(x.name, Object.entries(x.params).every(([k, v]) => (p as any)[k] === v) && Object.keys(x.params).length > 0, () => set({ temperature: undefined, top_p: undefined, max_tokens: undefined, ...x.params })))}${own.map((x) => html`<span class="row">${chip(x.name, false, () => { c.system = x.system ?? c.system; c.params = { ...x.params }; save(c); redraw(); })}${iconBtn('close', say`Delete ${x.name}`, () => { localStorage.setItem(PRESET_KEY, JSON.stringify(own.filter((k) => k.name !== x.name))); redraw(); })}</span>`)}
        ${btn(say('Keep this mix'), async () => { const n = await promptText(say('Name of the mix')); if (n) { localStorage.setItem(PRESET_KEY, JSON.stringify([...own.filter((k) => k.name !== n), { name: n, params: p, system: c.system }])); redraw(); } }, { kind: 'text' })}</div>
      <div class="h-panels wide"><section class="card h-form"><h3>${say('How it chooses words')}</h3>
        ${slider(`${say('Temperature')}: ${p.temperature ?? 0.7}`, p.temperature ?? 0.7, 0, 2, 0.1, (v) => set({ temperature: v }))}${slider(`Top P: ${p.top_p ?? 1}`, p.top_p ?? 1, 0.05, 1, 0.05, (v) => set({ top_p: v }))}
        ${slider(`${say('Avoid repeating words')}: ${p.frequency_penalty ?? 0}`, p.frequency_penalty ?? 0, -2, 2, 0.1, (v) => set({ frequency_penalty: v || undefined }))}${slider(`${say('Look for new subjects')}: ${p.presence_penalty ?? 0}`, p.presence_penalty ?? 0, -2, 2, 0.1, (v) => set({ presence_penalty: v || undefined }))}
        ${textField(say('Seed'), String(p.seed ?? ''), (v) => set({ seed: number(v) }), { type: 'number', supporting: say('The same number gives the same answer where the provider allows it') })}</section>
      <section class="card h-form"><h3>${say('Length')}</h3>${textField(say('Longest answer, in tokens'), String(p.max_tokens ?? ''), (v) => set({ max_tokens: number(v) }), { type: 'number', placeholder: say('The model decides') })}${textField(say('Stop at these words'), (p.stop ?? []).join('\n'), (v) => set({ stop: v.split('\n').filter(Boolean).slice(0, 4) }), { multiline: true, rows: 3, supporting: say('Up to four, one on each line') })}
        ${slider(`${say('Messages it remembers')}: ${c.keep}`, c.keep, 2, 200, 2, (v) => { c.keep = v; save(c); redraw(); })}
        <h3>${say('Thinking')}</h3>${select(say('How hard it thinks'), p.reasoning_effort ?? '', [['', say('The model decides')], ['none', say('Not at all')], ['low', say('A little')], ['medium', say('Some')], ['high', say('A lot')]], (v) => set({ reasoning_effort: v || undefined }))}</section>
      <section class="card h-form"><h3>${say('Shape of the answer')}</h3>${select(say('Shape'), kind, [['text', say('Text')], ['json_object', 'JSON'], ['json_schema', say('JSON that fits a schema')]], (v) => set({ response_format: v === 'text' ? undefined : v === 'json_object' ? { type: v } : { type: v, json_schema: { name: 'answer', strict: true, schema: { type: 'object', properties: {}, required: [] } } } }))}
        ${kind === 'json_schema' ? html`${textField(say('Schema'), schema.text || JSON.stringify(p.response_format.json_schema, null, 2), (v) => { schema.text = v; schemas.set(c.id, schema); try { const s = JSON.parse(v); schema.error = ''; set({ response_format: { type: 'json_schema', json_schema: s } }); } catch (e) { schema.error = (e as Error).message; redraw(); } }, { multiline: true, rows: 9 })}${schema.error ? html`<p class="h-error">${zh(schema.error)}</p>` : nothing}` : nothing}</section>
      <section class="card h-form"><h3>${say('What is sent')}</h3>${select(tp('As', '寫做'), asCode, [['json', 'JSON'], ['python', 'Python'], ['js', 'JavaScript'], ['curl', 'curl']], (v) => { asCode = v as typeof asCode; redraw(); }, 'chat-code')}${code(requestCode(sent(c), asCode), { json: 'request.json', python: 'request.py', js: 'request.js', curl: 'request.sh' }[asCode])}</section></div>`;
}
export const allSettings = (c: Chat): void => { if (!chats.get(c.id) && c !== blank) blank = c; location.hash = at('chat', 'settings', c.id); };

function settingsSide(c: Chat): TemplateResult {
  const m = modelOf(c);
  const p = c.params;
  const set = (x: Partial<Params>) => { Object.assign(p, x); save(c); };
  const providers = m?.providers ?? [];
  const price = (x: any) => (x.is_free ? say('Free') : x.pricing ? say`$${x.pricing.input} in, $${x.pricing.output} out per million` : '');
  return html`<aside class="c-side" aria-label=${say('Model settings')}><div class="row sb"><h2>${say('Model settings')}</h2>${iconBtn('close', say('Hide settings'), () => { sideOpen = false; localStorage.setItem('mhf.chat.side', 'no'); redraw(); })}</div>
    ${select(say('Runs at'), c.server || c.here ? 'local' : 'hub', [['hub', say('Hugging Face')], ['local', say('This computer or my own server')]], (v) => { if (v === 'hub') { c.here = undefined; c.server = undefined; c.model = known[0]?.id ?? ''; } else { c.server = 'http://127.0.0.1:11434'; c.model = ''; void locals().then((l) => { const x = handy(l); if (x && !c.model) { use(c, { here: x.what, name: x.name }); save(c); } }); } save(c); }, 'chat-where')}
    ${c.server || c.here ? html`${canAct() ? load('here-list', locals, (l) => { const now = l.findIndex((x) => sameHere(x.what, hereOf(c))); return html`${l.length ? select(say('Model'), now < 0 ? '' : String(now), [...(now < 0 ? [['', c.model || say('Choose')] as [string, string]] : []), ...l.map((x, i): [string, string] => [String(i), `${x.name} (${x.from})`])], (v) => { const x = l[Number(v)]; if (v !== '' && x) { use(c, { here: x.what, name: x.name }); save(c); } }, 'chat-here') : html`<p class="muted">${tp('No model is on this computer yet.', '呢部電腦未有模型。')}</p>`}`; }) : nothing}
        <div class="row wrap">${btn(tp('Get another model', '攞第個模型'), () => whoFor(c), { kind: 'tonal', icon: 'download' })}</div>
        <details ?open=${!c.here && !!c.server && !/:11434\/?$/.test(c.server)}><summary>${tp('A server of my own', '我自己嘅伺服器')}</summary>${load('servers', () => hub()!.servers(), (l) => (l.length ? html`<div class="row wrap h-chips">${l.map((s) => chip(s.name, c.server === s.url && !c.here, () => { c.here = undefined; c.server = s.url; c.model = s.models[0] ?? ''; save(c); }))}</div>` : html`<p class="muted">${say('No model server answers on this computer right now.')} <button class="h-link" @click=${() => refresh('servers')}>${say('Look again')}</button></p>`))}
        ${textField(say('Address of the server'), c.server ?? '', (v) => { c.here = undefined; c.server = v.trim() || 'http://127.0.0.1:11434'; save(c); }, { placeholder: 'http://127.0.0.1:8080' })}
        ${c.server && !c.here ? load(`server-models:${c.server}`, async () => { const r = await hub()!.serverModels(c.server!); if (!r.ok) throw new Error(r.error); return r.models; }, (l) => select(say('Model'), c.model, [...new Set([...l, ...(c.model ? [c.model] : [])])].map((x): [string, string] => [x, x]), (v) => { c.model = v; save(c); }, 'chat-model')) : nothing}</details>`
      : html`${hub() ? load('router-models', async () => { known = await models(); if (!c.model && known[0] && me()) c.model = known[0].id; return known; }, (l) => html`<mr-select id="chat-model" label=${say('Model')} ?plain=${plain()} .options=${[...l.map((x) => ({ value: x.id, label: x.id, hint: [say`${x.providers.length} providers`, x.architecture?.input_modalities?.includes('image') ? say('sees pictures') : '', x.providers.some((k) => k.supports_tools) ? say('uses tools') : ''].filter(Boolean).join(', ') })), ...(c.model && !l.some((x) => x.id === c.model) ? [{ value: c.model, label: c.model, hint: say('Not in the list of running models') }] : [])]} .value=${c.model} @change=${(e: Event) => { c.model = (e.target as any).value; if (!['fastest', 'cheapest', 'preferred'].includes(c.provider)) c.provider = 'fastest'; save(c); }}></mr-select>
        <mr-select id="chat-provider" label=${say('Provider')} ?plain=${plain()} .options=${[{ value: 'fastest', label: say('Fastest') }, { value: 'cheapest', label: say('Cheapest') }, { value: 'preferred', label: say('My order on the website') }, ...providers.map((x) => ({ value: x.provider, label: x.provider_name ?? x.provider, hint: [price(x), x.context_length ? say`${count(x.context_length)} context` : '', x.throughput ? say`${Math.round(x.throughput)} tokens a second` : ''].filter(Boolean).join(', ') }))]} .value=${c.provider} @change=${(e: Event) => { c.provider = (e.target as any).value; save(c); }}></mr-select>`) : html`<p class="muted">${WHY_NO_HUB}</p>`}
        ${c.model ? html`<p><a href=${repoHref('model', c.model)}>${say('About this model')}</a></p>` : nothing}`}
    ${textField(say('Instructions for the model'), c.system, (v) => { c.system = v; save(c); }, { multiline: true, rows: 4, placeholder: say('You are a helpful assistant.'), id: 'chat-system' })}
    <div class="row">${slider(say('Temperature'), p.temperature ?? 0.7, 0, 2, 0.1, (v) => set({ temperature: v }), 'chat-temperature')}<output class="c-num">${p.temperature ?? 0.7}</output>${info(say('Lower is steadier. Higher is more surprising.'))}</div>
    <div class="row">${slider(say('Longest answer'), p.max_tokens ?? 2048, 64, 16384, 64, (v) => set({ max_tokens: v }), 'chat-max')}<output class="c-num">${p.max_tokens ?? say('Model')}</output>${info(say('Counted in tokens, about three quarters of a word each.'))}</div>
    ${btn(say('All settings'), () => allSettings(c), { kind: 'tonal', icon: 'tune' })}</aside>`;
}

function headMenu(c: Chat, e: Event): void { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); rowMenu(c, r.left, r.bottom); }
const ideas = () => [[say('Explain something'), say('Explain how a language model picks its next word, in five short sentences.'), 'school'], [say('Write code'), say('Write a small Python function that finds duplicate lines in a text file.'), 'code'], [say('Translate'), say('Translate "Where is the nearest tram stop?" into Cantonese, with jyutping.'), 'translate'], [say('Find a model'), say('Find three small open models that are good at summarizing, and compare their licenses.'), 'search']] as const;

/** Nobody can answer yet: the model that suits this computer with one press, or another way in. */
function nobody(c: Chat): TemplateResult {
  if (!hub()) return html`<p>${WHY_NO_HUB}</p>`;
  const more = html`<div class="row wrap center">${btn(tp('Choose another', '揀第個'), () => whoFor(c), { kind: 'tonal', icon: 'list' })}${me() ? nothing : btn(say('Add your account'), () => void addAccount(), { kind: 'text', icon: 'person_add' })}</div>`;
  if (!canAct()) return more;
  return html`${load('here-list', locals, (l) => { const x = handy(l);
    if (x) return html`<p>${tp('This one is on this computer and needs no account.', '呢個喺呢部電腦，唔使戶口。')}</p>${btn(tp(`Chat with ${x.name}`, `同 ${x.name} 傾偈`), () => { use(c, { here: x.what, name: x.name }); save(c); }, { icon: 'forum', important: true })}`;
    return load('here-computer', machine, (pc) => { const s = suggested(pc); return html`<p>${tp('A model on this computer needs no account, and nothing you write leaves it.', '喺呢部電腦行嘅模型唔使戶口，你寫嘅嘢亦唔會離開。')}</p>${btn(tp(`Get ${s.name} and chat, ${bytes(s.size)}`, `攞 ${s.name} 傾偈，${bytes(s.size)}`), () => { use(c, { here: { kind: 'repo', repo: s.repo }, name: s.name }); save(c); void send(put(c), tp('Hello! Who are you, and what can you help me with?', '你好！你係邊個，可以幫我做啲咩？')); if (!location.hash.includes(c.id)) openChat(c.id); }, { icon: 'download', important: true })}`; }, () => progress()); }, () => progress())}${more}`;
}
/** What pressing Send will bring first, for a model that is not here yet. */
const repoNote = (repo: string, file?: string): TemplateResult => load(`here-find:${repo}:${file ?? ''}`, async () => { const r = await askBridge({ op: 'here-find', repo, file }); return r.ok ? { ...JSON.parse(r.output), error: '' } : { error: r.error ?? '' }; }, (f: any) => (f.error ? html`<p class="h-error" role="alert">${zh(f.error)}</p>` : html`<p>${f.from ? tp(`Runs here as ${f.repo}, made from it.`, `會用 ${f.repo} 喺呢度行，由佢整成。`) : ''} ${f.here ? tp(`It is on this computer already, ${bytes(f.size)}. Your first message starts it.`, `呢部電腦已經有，${bytes(f.size)}。第一個訊息就會開佢。`) : tp(`Your first message fetches it: ${bytes(f.size)}${f.quant ? `, packed as ${f.quant}` : ''}.`, `第一個訊息會先攞佢：${bytes(f.size)}${f.quant ? `，壓縮成 ${f.quant}` : ''}。`)}</p>`), () => html`<p class="muted" role="status">${tp('Looking for the version that fits this computer', '搵緊啱呢部電腦嘅版本')}</p>`);
/** Keeps a new chat once something is said in it. */
const put = (c: Chat): Chat => { if (!chats.get(c.id)) { chats.put(c); if (blank === c) blank = undefined; } return c; };

let stick = true;
function scrolled(): void { queueMicrotask(() => { const el = document.querySelector<HTMLElement>('.c-thread'); if (el && stick) el.scrollTop = el.querySelector('.c-hello') ? 0 : el.scrollHeight; }); }

export function chatView(params: string[]): TemplateResult {
  if (!ready) { ready = true; void chats.load().then(() => redraw()); }
  if (!chats.ready) return html`<div class="c-page">${progress()}</div>`;
  if (params[0] === 'compare') return compareView();
  if (params[0] === 'settings') { const c = params[1] ? current([params[1]]) : current(['new']); return c ? generation(c) : empty(say('That chat is not on this computer.'), 'forum'); }
  if (params[0] === 'library') return libraryView(params.slice(1));
  if (hub() && !known.length && !routerFailed) queueMicrotask(() => load('router-models', async () => { try { known = await models(); } catch (e) { routerFailed = true; throw e; } finally { redraw(); } return known; }, () => html``));
  const c = current(params);
  if (!c) return html`<div class="c-page">${side(undefined)}<section class="c-main">${empty(say('That chat is not on this computer.'), 'forum', btn(say('New chat'), fresh))}</section></div>`;
  lookAt(c.id);
  const list = thread(c);
  const found = insideOpen && inside.trim() ? list.filter((m) => m.text.toLowerCase().includes(inside.toLowerCase())) : [];
  scrolled();
  return html`<div class="c-page ${sideOpen ? '' : 'no-side'}">${side(c)}
    <section class="c-main" aria-label=${say('Conversation')}>
      <header class="c-head"><button class="h-round c-back" aria-label=${say('Chats')} @click=${() => { listOpen = true; redraw(); }}>${icon('arrow_back')}</button>${shapeAvatar(c.model || '?', 46)}<div class="f1"><h2><button class="c-who-btn" id="chat-who" aria-haspopup="dialog" title=${tp('Choose who answers', '揀邊個答')} @click=${() => whoFor(c)}><span>${canAnswer(c) ? short(c.model) : say('Choose a model')}</span>${icon('keyboard_arrow_down')}</button></h2><p class="muted">${isLive(c) ? html`<i class="c-on live"></i>${say('Writing…')}` : c.here || (hereOf(c) && canAct()) ? html`<i class="c-on"></i>${tp('On this computer, starts by itself', '喺呢部電腦，會自己開')}` : c.server ? html`<i class="c-on"></i>${say`On ${c.server}`}` : c.model ? html`<i class="c-on ${me() ? '' : 'off'}"></i>${me() ? c.provider === 'fastest' ? say('Sent to the fastest provider') : c.provider === 'cheapest' ? say('Sent to the cheapest provider') : say`Sent to ${c.provider}` : say('Needs an account')}` : nothing}</p></div>
        ${iconBtn('search', say('Search this chat'), () => { insideOpen = !insideOpen; inside = ''; redraw(); })}${iconBtn('more_vert', say('More'), (e) => headMenu(c, e))}${sideOpen ? nothing : iconBtn('tune', say('Model settings'), () => { sideOpen = true; localStorage.setItem('mhf.chat.side', 'yes'); redraw(); })}</header>
      ${insideOpen ? html`<div class="c-find">${textField(say('Search this chat'), inside, (v) => { inside = v; redraw(); }, { id: 'chat-inside' })}<ul class="h-rows small">${found.slice(0, 20).map((m) => html`<li><button class="h-link f1" @click=${() => { stick = false; document.querySelector(`.c-msg[data-key="${m.id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }}>${m.text.slice(Math.max(0, m.text.toLowerCase().indexOf(inside.toLowerCase()) - 30)).slice(0, 110)}</button></li>`)}</ul>${inside && !found.length ? html`<p class="muted">${say('Not in this chat.')}</p>` : nothing}</div>` : nothing}
      <ol class="c-thread" aria-live="polite" aria-relevant="additions" @scroll=${(e: Event) => { const el = e.target as HTMLElement; stick = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        ${list.length ? list.map((m, i) => bubble(c, m, list[i - 1])) : html`<li class="c-hello">${shapeAvatar(c.model || 'hello', 84)}<h2>${say('What shall we talk about?')}</h2>${canAnswer(c) ? c.here?.kind === 'repo' ? repoNote(c.here.repo, c.here.file) : nothing : nobody(c)}<div class="c-ideas">${ideas().map(([title, text, i]) => html`<button @click=${() => { composing(c.id).text = text; redraw(); document.querySelector<HTMLElement>('.c-box textarea')?.focus(); }}>${icon(i)}<strong>${title}</strong><small>${text}</small></button>`)}</div></li>`}</ol>
      ${composer(c)}</section>${sideOpen ? settingsSide(c) : nothing}</div>`;
}

// Comparing: one message, several models, side by side and all at once.
interface Lane { model: string; provider: string; text: string; thought: string; stream?: number; first?: number; ms?: number; out?: number; error?: string; busy?: boolean; mine?: boolean }
let lanes: Lane[] = [], question = '', lanesOn = false;
function ask(l: Lane): void {
  Object.assign(l, { text: '', thought: '', error: undefined, first: undefined, ms: undefined, out: undefined, busy: true });
  redraw();
  void hub()!.chat({ model: `${l.model}:${l.provider}`, messages: [...(chatDefaults().system ? [{ role: 'system', content: chatDefaults().system }] : []), { role: 'user', content: asked }], params: chatDefaults().params ?? {} }).then((r) => { if (r.ok) l.stream = r.id; else { l.error = r.error; l.busy = false; redraw(); } });
}
let asked = '';
function compareView(): TemplateResult {
  if (!lanesOn) { lanesOn = true; onStream((e) => { const l = lanes.find((x) => x.stream === e.id); if (!l) return; if (e.type === 'delta') { l.text += e.text ?? ''; l.thought += e.thought ?? ''; } else if (e.type === 'end') { l.busy = false; l.first = e.first; l.ms = e.ms; l.out = e.message?.usage?.completion_tokens; if (!e.ok && !e.stopped) l.error = e.error; } redraw(); }); }
  const pickOne = (l: Lane) => { const c = newChat({ model: l.model, provider: l.provider, server: undefined }); c.title = asked.slice(0, 60); let p: string | null = null; const u = { id: `${c.id}u`, parent: p, role: 'user' as const, at: Date.now() - 1, text: asked }; p = u.id; const a = { id: `${c.id}a`, parent: p, role: 'assistant' as const, at: Date.now(), text: l.text, thought: l.thought, model: l.model, ms: l.ms, first: l.first }; c.messages = { [u.id]: u, [a.id]: a }; c.pick = { '': u.id, [u.id]: a.id }; chats.put(c); openChat(c.id); };
  if (!hub() || !me()) return html`${pageHeader(say('Compare models'))}${empty(hub() ? say('Comparing asks several models through your account.') : WHY_NO_HUB, 'compare_arrows', hub() ? btn(say('Add your account'), () => void addAccount()) : undefined)}`;
  return html`${pageHeader(say('Compare models'), say('The same message to several models at once.'), html`<a class="h-pill" href="#/chat">${icon('forum')}${say('Back to the chats')}</a>`)}
    ${load('router-models', async () => { known = await models(); return known; }, (l) => {
      if (!lanes.length) lanes = l.slice(0, 2).map((m) => ({ model: m.id, provider: 'fastest', text: '', thought: '' }));
      const quickest = Math.min(...lanes.filter((x) => x.ms).map((x) => x.ms!));
      const speed = (x: Lane) => (x.out && x.ms ? x.out / Math.max(0.05, (x.ms - (x.first ?? 0)) / 1000) : undefined), best = Math.max(...lanes.map((x) => speed(x) ?? 0)), fact = (l: string, v: unknown) => html`<div><dt>${l}</dt><dd>${v}</dd></div>`;
      const go = () => { asked = question; for (const x of lanes) { x.mine = false; ask(x); } };
      return html`${asked ? html`<div class="c-asked"><p>${asked}</p></div>` : nothing}
        <div class="c-lanes">${lanes.map((x, i) => html`<section class="card ${x.mine ? 'mine' : ''}" aria-busy=${String(!!x.busy)}><div class="row">${shapeAvatar(x.model, 40, { spin: x.busy })}<div class="f1">${select(say`Model ${i + 1}`, x.model, l.map((m): [string, string] => [m.id, m.id]), (v) => { lanes[i] = { model: v, provider: 'fastest', text: '', thought: '' }; redraw(); }, `lane-${i}`)}</div>${iconBtn('close', say('Take it out'), () => { lanes.splice(i, 1); redraw(); }, lanes.length < 2)}</div>
          ${x.mine ? html`<span class="badge good">${icon('trophy')}${tp('Your pick', '你揀嘅')}</span>` : nothing}${x.thought && !x.text ? html`<p class="muted">${say('Thinking…')}</p>` : nothing}${x.text ? html`<div class="c-bub">${bubbleText(splitThought({ text: x.text } as Message).text)}</div>` : x.busy ? progress() : x.error ? nothing : html`<p class="muted c-idle">${tp('Its answer comes here.', '答案會喺度出現。')}</p>`}${x.error ? html`<p class="h-error" role="alert">${zh(x.error)}</p>` : nothing}
          ${x.ms ? html`<dl class="h-facts">${fact(say('First word'), x.first ? duration(x.first) : '')}${fact(say('All of it'), html`${duration(x.ms)}${x.ms === quickest && lanes.length > 1 ? html` <span class="badge">${say('Quickest')}</span>` : nothing}`)}${speed(x) ? fact(tp('Speed', '速度'), html`<meter min="0" max=${best} value=${speed(x)!} aria-hidden="true"></meter> ${tp(`${Math.round(speed(x)!)} tokens/s`, `每秒 ${Math.round(speed(x)!)} 個 token`)}`) : nothing}${x.out ? fact(say('Tokens'), x.out) : nothing}</dl>` : nothing}
          <div class="row wrap">${x.busy ? btn(say('Stop'), () => { if (x.stream) void hub()!.stopStream(x.stream); }, { kind: 'text' }) : nothing}${x.text && !x.busy ? html`${x.mine ? btn(say('Continue with this'), () => pickOne(x), { important: true }) : btn(tp('Pick this', '揀呢個'), () => { for (const y of lanes) y.mine = y === x; redraw(); }, { kind: 'tonal', icon: 'check' })}${x.mine ? nothing : btn(say('Continue with this'), () => pickOne(x), { kind: 'text' })}${btn(t('action.retry'), () => ask(x), { kind: 'text', icon: 'refresh' })}` : nothing}</div></section>`)}</div>
        <div class="card c-all"><textarea class="h-editor small" aria-label=${say('Message for all of them')} placeholder=${say('Message for all of them')} .value=${liveValue(question)} @input=${(e: Event) => { question = (e.target as HTMLTextAreaElement).value; redraw(); }} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && question.trim() && !lanes.some((x) => x.busy)) { e.preventDefault(); go(); } }}></textarea><div class="row wrap">${btn(say('Ask all'), go, { icon: 'send', important: true, disabled: !question.trim() || lanes.some((x) => x.busy) })}${btn(say('Add a model'), () => { const n = l.find((m) => !lanes.some((x) => x.model === m.id)); if (n) lanes.push({ model: n.id, provider: 'fastest', text: '', thought: '' }); redraw(); }, { kind: 'tonal', icon: 'add', disabled: lanes.length >= 6 || lanes.length >= l.length })}</div></div>`;
    })}`;
}
