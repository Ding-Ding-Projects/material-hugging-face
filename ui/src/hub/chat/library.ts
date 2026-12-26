// Every conversation, prompt and agent on this computer, to sort, move, take out and clear away many at once.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../../words';
import { tp } from '../../i18n';
import { btn, icon, iconBtn, select, textField } from '../../c';
import { redraw } from '../../load';
import { openModal } from '../../modal';
import { confirm, promptText, toast } from '../../ui';
import { filterBy, newSearch, searchBox } from '../../regex/search-box';
import { empty, pageHeader } from '../../views/parts';
import { at } from '../format';
import { shapeAvatar } from '../shape';
import { Chat, chats, thread } from './store';
import { bring, clock, exportForm, exportChats, remove, rowMenu, startWith } from './view';

export interface Prompt { id: string; name: string; text: string; at: number }
const KEY = 'material-hugging-face.chat-prompts.v1';
export function prompts(): Prompt[] { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((p) => typeof p?.name === 'string' && typeof p.text === 'string') : []; } catch { return []; } }
const keep = (l: Prompt[]): void => { localStorage.setItem(KEY, JSON.stringify(l)); redraw(); };
/** The places a prompt leaves open, written as {like this}. */
export const holes = (text: string): string[] => [...new Set([...text.matchAll(/\{([\p{L}\p{N}][\p{L}\p{N} _-]{0,40})\}/gu)].map((m) => m[1]))];
export const fill = (text: string, v: Record<string, string>): string => text.replace(/\{([\p{L}\p{N}][\p{L}\p{N} _-]{0,40})\}/gu, (all, k) => v[k] ?? all);

export function editPrompt(p?: Prompt, text = ''): void {
  let name = p?.name ?? '', body = p?.text ?? text;
  openModal((m) => html`<h2>${p ? tp('Change the prompt', '改提示') : tp('New prompt', '新提示')}</h2>${textField(say('Name'), name, (v) => { name = v; m.redraw(); }, { id: 'prompt-name' })}${textField(tp('What it says', '寫咩'), body, (v) => { body = v; m.redraw(); }, { multiline: true, rows: 7, id: 'prompt-text', supporting: tp('Put {a word} in curly brackets where something changes each time.', '每次唔同嘅位用大括號寫，例如 {主題}。') })}
    <div class="row end">${btn(say('Cancel'), () => m.close(), { kind: 'text' })}${btn(say('Save'), () => { keep([{ id: p?.id ?? Math.random().toString(36).slice(2, 10), name: name.trim(), text: body, at: Date.now() }, ...prompts().filter((x) => x.id !== p?.id)]); m.close(); }, { disabled: !name.trim() || !body.trim() })}</div>`, { label: tp('Prompt', '提示'), className: 'sheet' });
}
/** Gives the finished text back, after asking for what the prompt leaves open. */
export function usePrompt(p: Prompt, done: (text: string) => void): void {
  const open = holes(p.text), v: Record<string, string> = {};
  if (!open.length) { done(p.text); return; }
  openModal((m) => html`<h2 data-user-text>${p.name}</h2>${open.map((k) => textField(k, v[k] ?? '', (x) => { v[k] = x; m.redraw(); }, { id: `hole-${k}` }))}<pre class="h-abstract" data-user-text>${fill(p.text, v)}</pre><div class="row end">${btn(say('Cancel'), () => m.close(), { kind: 'text' })}${btn(tp('Use it', '用佢'), () => { m.close(); done(fill(p.text, v)); }, { disabled: open.some((k) => !v[k]) })}</div>`, { label: p.name, className: 'sheet' });
}
/** The prompts to choose from, for the message box. */
export function choosePrompt(now: string, done: (text: string) => void): void {
  const find = newSearch();
  openModal((m) => { const l = filterBy(find, prompts(), (p) => `${p.name}\n${p.text}`, () => m.redraw()).items; return html`<h2>${tp('Your prompts', '你嘅提示')}</h2>${prompts().length > 6 ? searchBox({ label: tp('Search prompts', '搵提示'), state: find, onChange: () => m.redraw(), id: 'choose-prompt' }) : nothing}
    ${l.length ? html`<ul class="h-rows">${l.map((p) => html`<li><button class="h-link f1" @click=${() => { m.close(); usePrompt(p, done); }}><strong data-user-text>${p.name}</strong><small class="muted" data-user-text>${p.text.slice(0, 110)}</small></button></li>`)}</ul>` : html`<p class="muted">${tp('No prompts yet.', '未有提示。')}</p>`}
    <div class="row wrap">${btn(now.trim() ? tp('Keep what I wrote as a prompt', '將我寫嘅存做提示') : tp('New prompt', '新提示'), () => { m.close(); editPrompt(undefined, now); }, { kind: 'text', icon: 'add' })}</div>`; }, { label: tp('Your prompts', '你嘅提示'), className: 'sheet' });
}

type Tab = 'chats' | 'prompts' | 'archived';
const picked = new Set<string>(), find = newSearch(), findPrompt = newSearch(), out = { form: 'md', thought: false, tools: true };
let sort: 'new' | 'old' | 'name' | 'long' = 'new', folder = '';
const put = (c: Chat, x: Partial<Chat>) => { Object.assign(c, x); void chats.save(c); };
async function moveTo(l: Chat[], to?: string): Promise<void> {
  const n = to ?? await promptText(say('Name of the folder')); if (n === null || n === undefined || (to === undefined && !n.trim())) return;
  for (const c of l) put(c, { folder: n.trim().slice(0, 60) || undefined });
  toast(n ? tp(`Moved to ${n}`, `搬咗去「${n}」`) : tp('Taken out of the folder', '攞咗出資料夾')); redraw();
}
export function libraryView(params: string[]): TemplateResult {
  const tab = (['prompts', 'archived'].includes(params[0]) ? params[0] : 'chats') as Tab, every = chats.all();
  const tabs: [string, string, string][] = [['library', say('Chats'), 'forum'], ['library/prompts', tp('Prompts', '提示'), 'edit_note'], ['library/archived', say('Archived'), 'inventory_2']];
  const here = tab === 'chats' ? 'library' : `library/${tab}`;
  return html`${pageHeader(tp('Chat library', '傾偈庫'), tp('Every conversation and prompt you keep, on this computer only.', '你留低嘅所有對話同提示，淨係喺呢部電腦。'), tab === 'prompts' ? btn(tp('New prompt', '新提示'), () => editPrompt(), { icon: 'add' }) : html`<label class="h-pill">${icon('upload')}${say('Bring in chats')}<input type="file" accept=".json,application/json" multiple hidden @change=${(e: Event) => { const i = e.target as HTMLInputElement; void bring([...i.files!]); i.value = ''; }}></label>${every.length ? btn(say('Export all'), () => exportChats(every), { icon: 'download' }) : nothing}`)}
    <nav class="h-tabs" aria-label=${tp('Chat library', '傾偈庫')}><a href="#/chat">${icon('arrow_back')}<span>${tp('Conversation', '對話')}</span></a>${tabs.map(([k, l, i]) => html`<a href=${`#/chat/${k}`} class=${k === here ? 'on' : ''} aria-current=${k === here ? 'page' : nothing}>${icon(i)}<span>${l}</span></a>`)}<a href="#/agents">${icon('smart_toy')}<span>${tp('Agents', '代理')}</span></a></nav>
    ${tab === 'prompts' ? promptList() : chatList(every.filter((c) => !!c.archived === (tab === 'archived')), every, tab === 'archived')}`;
}
function promptList(): TemplateResult {
  const all = prompts(), l = filterBy(findPrompt, all, (p) => `${p.name}\n${p.text}`, redraw).items;
  if (!all.length) return empty(tp('Keep a prompt you write often, and use it in any chat.', '將成日寫嘅提示存低，邊個對話都用得。'), 'edit_note', btn(tp('New prompt', '新提示'), () => editPrompt(), { kind: 'tonal', icon: 'add' }));
  return html`${all.length > 6 ? searchBox({ label: tp('Search prompts', '搵提示'), state: findPrompt, onChange: redraw, id: 'library-prompts' }) : nothing}<ul class="h-grid">${l.map((p) => html`<li class="card h-form" data-key=${p.id}><strong data-user-text>${p.name}</strong><p class="muted h-clip" data-user-text>${p.text}</p>${holes(p.text).length ? html`<p class="labels">${holes(p.text).map((h) => html`<span class="label-chip" data-user-text>${h}</span>`)}</p>` : nothing}
    <div class="row">${btn(tp('Use it', '用佢'), () => usePrompt(p, (text) => void startWith(text, [])), { kind: 'tonal', icon: 'play_arrow' })}<span class="f1"></span>${iconBtn('edit', `${say('Change')}: ${p.name}`, () => editPrompt(p))}${iconBtn('delete', `${say('Delete')}: ${p.name}`, async () => { if (!(await confirm(tp(`Delete ${p.name}?`, `刪除「${p.name}」？`), tp('You can take it back for a few seconds.', '幾秒內可以攞返。'), say('Delete')))) return; keep(prompts().filter((x) => x.id !== p.id)); toast(say('Deleted'), { action: say('Undo'), onAction: () => keep([p, ...prompts()]) }); })}</div></li>`)}</ul>`;
}
function chatList(mine: Chat[], every: Chat[], archived: boolean): TemplateResult {
  const folders = new Map<string, number>(); for (const c of mine) if (c.folder) folders.set(c.folder, (folders.get(c.folder) ?? 0) + 1);
  if (folder && !folders.has(folder)) folder = '';
  const order: Record<typeof sort, (a: Chat, b: Chat) => number> = { new: (a, b) => b.at - a.at, old: (a, b) => a.at - b.at, name: (a, b) => a.title.localeCompare(b.title), long: (a, b) => thread(b).length - thread(a).length };
  const shown = filterBy(find, mine.filter((c) => !folder || c.folder === folder), (c) => `${c.title}\n${c.model}\n${Object.values(c.messages).map((m) => m.text).join('\n')}`, redraw).items.sort(order[sort]);
  const picks = every.filter((c) => picked.has(c.id)), all = shown.length > 0 && shown.every((c) => picked.has(c.id));
  const flip = (c: Chat) => { if (picked.has(c.id)) picked.delete(c.id); else picked.add(c.id); redraw(); };
  if (!mine.length) return empty(archived ? tp('Nothing is archived.', '冇封存嘅嘢。') : say('Your chats are listed here. They stay on this computer.'), 'forum');
  return html`<div class="row wrap h-find">${searchBox({ label: tp('Search titles and messages', '搵標題同訊息'), state: find, onChange: redraw, id: 'library-search' })}${select(say('Sort by'), sort, [['new', tp('Newest first', '最新行先')], ['old', tp('Oldest first', '最舊行先')], ['name', tp('By name', '跟名')], ['long', tp('Longest first', '最長行先')]], (v) => { sort = v as typeof sort; redraw(); }, 'library-sort')}</div>
    ${picks.length ? html`<div class="c-picked wide" role="status"><strong>${say`${picks.length} picked`}</strong>${btn(tp('Move to a folder', '搬去資料夾'), () => void moveTo(picks), { kind: 'text', icon: 'drive_file_move' })}${btn(archived ? say('Bring it back') : say('Archive'), () => { for (const c of picks) put(c, { archived: !archived }); picked.clear(); redraw(); }, { kind: 'text', icon: 'inventory_2' })}${btn(say('Delete'), () => void remove(picks).then(() => { for (const c of picks) if (!chats.get(c.id)) picked.delete(c.id); redraw(); }), { kind: 'text', icon: 'delete' })}${btn(say('Pick none'), () => { picked.clear(); redraw(); }, { kind: 'text' })}</div>` : nothing}
    <div class="h-two-col"><section class="card c-lib"><label class="c-all"><input type="checkbox" .checked=${all} .indeterminate=${!all && picks.length > 0} @change=${() => { for (const c of shown) if (all) picked.delete(c.id); else picked.add(c.id); redraw(); }}>${tp(`Pick all ${shown.length}`, `全部揀晒 ${shown.length} 個`)}</label>
        <ul>${shown.map((c) => { const n = thread(c).length; return html`<li data-key=${c.id} class=${picked.has(c.id) ? 'on' : ''}><input type="checkbox" aria-label=${tp(`Pick ${c.title}`, `揀 ${c.title}`)} .checked=${picked.has(c.id)} @change=${() => flip(c)}><a href=${at('chat', c.id)}>${shapeAvatar(c.model || c.title, 38)}<span class="f1"><strong data-user-text>${c.title || say('New chat')}</strong><small>${[c.model.split('/').pop(), n === 1 ? tp('1 message', '1 個訊息') : tp(`${n} messages`, `${n} 個訊息`), c.folder].filter(Boolean).join(', ')}</small></span>${c.pinned ? icon('keep') : nothing}<small>${clock(c.at)}</small></a><button class="c-dots" aria-label=${say`More for ${c.title}`} aria-haspopup="menu" @click=${(e: Event) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); rowMenu(c, r.left, r.bottom); }}>${icon('more_vert')}</button></li>`; })}</ul>${shown.length ? nothing : html`<p class="muted">${say('No chat matches.')}</p>`}</section>
      <aside class="h-side"><section class="card h-form"><h2>${icon('folder')}${tp('Folders', '資料夾')}</h2>${folders.size ? html`<ul class="h-pick"><li><button class=${folder ? '' : 'on'} aria-pressed=${String(!folder)} @click=${() => { folder = ''; redraw(); }}><span class="f1"><strong>${say('All')}</strong></span><small>${mine.length}</small></button></li>${[...folders].sort((a, b) => a[0].localeCompare(b[0])).map(([f, n]) => html`<li class="row"><button class=${folder === f ? 'on' : ''} aria-pressed=${String(folder === f)} @click=${() => { folder = folder === f ? '' : f; redraw(); }}><span class="f1"><strong data-user-text>${f}</strong></span><small>${n}</small></button>${iconBtn('edit', tp(`Rename ${f}`, `改「${f}」個名`), async () => { const to = await promptText(say('Name of the folder'), f); if (to?.trim()) { for (const c of every) if (c.folder === f) put(c, { folder: to.trim().slice(0, 60) }); folder = ''; redraw(); } })}${iconBtn('folder_off', tp(`Empty ${f}, keep its chats`, `拆咗「${f}」，對話照留`), () => { for (const c of every) if (c.folder === f) put(c, { folder: undefined }); folder = ''; redraw(); })}</li>`)}</ul>` : html`<p class="muted">${tp('Pick some chats, then move them to a folder.', '揀啲對話，再搬去資料夾。')}</p>`}${picks.length ? btn(tp('New folder for the picked ones', '開新資料夾放揀咗嘅'), () => void moveTo(picks), { kind: 'text', icon: 'add' }) : nothing}</section>
        <section class="card h-form"><h2>${icon('download')}${say('Export')}</h2>${exportForm(picks.length ? picks : shown, out, redraw)}</section></aside></div>`;
}
