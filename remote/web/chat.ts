// Chats with the models of the computer on screen. They are the app's own chats: what is written
// here is written there, and an answer that is being written shows in both places.
import { html, nothing, TemplateResult } from 'lit';
import { tp } from '@app/i18n';
import { btn, icon, iconBtn, plain, select } from '@app/c';
import { redraw } from '@app/load';
import { md } from '@app/markdown';
import { confirm, copy, promptText, toast, formatTime, type MenuItem } from '@app/ui';
import { filterBy, newSearch, searchBox } from '@app/regex/search-box';
import { ask, hear, may, S, soon } from './net';
import { bar, empty, limits, menuOn, more, tag, waiting } from './parts';
import { told, why } from './say';

interface Row { id: string; title: string; model: string; at: number; unread?: number; live?: boolean; archived?: boolean }
interface Tool { id: string; name: string; args: string; state?: string; result?: string }
interface Msg { id: string; role: 'user' | 'assistant'; at: number; text: string; thought?: string; pictures?: { name: string; url: string }[]; files?: string[]; tools?: Tool[]; model?: string; note?: string; error?: string; stopped?: boolean; live?: boolean; step?: { text: string; share?: number } }
interface Open { id: string; title: string; model: string; waiting: number; messages: Msg[] }
interface File_ { name: string; type: string; url?: string; text?: string }
let open: Open | undefined, asking = '', bad = '', find = newSearch(), files: File_[] = [], sending = false, follow = true, models: [string, string][] | undefined; const drafts = new Map<string, string>();

async function read(id: string): Promise<void> { asking = id; bad = ''; const r = await ask('chat.read', { id }); if (asking !== id) return; asking = ''; if (r.ok) open = r.chat; else { bad = why(r); open = undefined; } follow = true; redraw(); }
hear((topic, v) => {
  if (topic === '') { open = undefined; models = undefined; bad = ''; return; }
  if (topic === 'again' && open) { void read(open.id); return; }
  if (topic !== 'chat' || !open || v?.id !== open.id) return;
  if (v.gone) { open = undefined; location.hash = '#/chat'; return; }
  if (v.title) open.title = v.title; if (v.waiting !== undefined) open.waiting = v.waiting; if (v.model) open.model = v.model;
  if (v.order) open.messages = v.order.map((id: string) => open!.messages.find((m) => m.id === id)).filter(Boolean);
  if (v.message) { const i = open.messages.findIndex((m) => m.id === v.message.id); if (i < 0) open.messages.push(v.message); else open.messages[i] = v.message; }
  if (v.more) { const m = open.messages.find((x) => x.id === v.more.m), f = v.more.field as 'text' | 'thought'; if (!m || (m[f] ?? '').length !== v.more.at) void read(open.id); else m[f] = (m[f] ?? '') + v.more.text; }
});

const menu = (c: Row) => (): MenuItem[] => [
  { label: tp('Copy the text', '複製文字'), icon: 'content_copy', run: () => void ask('chat.read', { id: c.id }).then((r) => { if (told(r).ok) void copy((r.chat as Open).messages.map((m) => m.text).join('\n\n'), tp('Chat', '對話')); }) },
  ...(may() ? [{ label: tp('Give it another name', '改名'), icon: 'edit', run: () => void promptText(tp('Name', '名'), c.title).then((n) => { if (n) void ask('chat.name', { id: c.id, name: n }).then(told); }) },
    { label: c.archived ? tp('Take out of the archive', '攞返出嚟') : tp('Archive', '封存'), icon: 'inventory_2', run: () => void ask('chat.archive', { id: c.id, on: !c.archived }).then(told) },
    { label: tp('Delete', '刪除'), icon: 'delete', run: () => void confirm(tp('Delete this chat?', '刪除呢個對話？'), tp(`"${c.title}" is deleted on that computer too.`, `「${c.title}」喺嗰部電腦都會刪除。`), tp('Delete', '刪除')).then((y) => { if (y) void ask('chat.remove', { id: c.id }).then((r) => { if (told(r).ok && open?.id === c.id) location.hash = '#/chat'; }); }) }] : []),
];
const clock = (at: number) => { const d = new Date(at), today = new Date().toDateString() === d.toDateString(); return today ? formatTime(at, { date: false, zone: false, seconds: false }) : d.toLocaleDateString(document.documentElement.lang || undefined, { month: 'short', day: 'numeric' }); };
function side(list: Row[] | undefined, id: string): TemplateResult {
  const l = list && filterBy(find, list.filter((c) => !c.archived || find.text), (c) => `${c.title} ${c.model}`, redraw);
  return html`<aside class="w-side">${may() ? btn(tp('New chat', '新對話'), () => { location.hash = '#/chat/new'; }, { kind: 'tonal', icon: 'edit_square' }) : nothing}${searchBox({ label: tp('Search chats', '搵對話'), state: find, onChange: redraw, id: 'w-chat-find' })}
    ${!l ? waiting() : l.items.length ? html`<ul class="w-rows">${l.items.map((c) => html`<li data-key=${c.id} @contextmenu=${menuOn(menu(c))}><a class="w-row ${c.id === id ? 'on' : ''}" href="#/chat/${encodeURIComponent(c.id)}" aria-current=${c.id === id ? 'page' : nothing}>${plain() ? nothing : icon('chat_bubble')}<span class="f1"><b class="el" data-user-text>${c.title || tp('New chat', '新對話')}</b><small class="muted">${c.live ? tp('Answering now', '答緊') : clock(c.at)}</small></span>${c.unread ? html`<span class="w-tag p">${c.unread}</span>` : nothing}</a></li>`)}</ul>` : empty('forum', list!.length ? tp('No chat matches.', '冇對話啱。') : tp('No chats yet.', '仲未有對話。'))}</aside>`;
}
const tools = (m: Msg): TemplateResult | typeof nothing => (m.tools?.length ? html`${m.tools.map((x) => (x.state === 'asking' ? html`<div class="w-ask"><h3>${icon('front_hand')} ${tp(`The model wants to use "${x.name}"`, `個模型想用「${x.name}」`)}</h3><pre>${x.args}</pre>${may() ? html`<div class="row">${btn(tp('Yes, run it', '好，行'), () => void ask('chat.tool', { id: open!.id, m: m.id, tool: x.id, yes: true }).then(told))}${btn(tp('No', '唔好'), () => void ask('chat.tool', { id: open!.id, m: m.id, tool: x.id, yes: false }).then(told), { kind: 'text' })}</div>` : nothing}</div>` : html`<details class="w-tool"><summary>${icon(x.state === 'failed' ? 'error' : x.state === 'running' ? 'progress_activity' : 'build')} ${x.name}</summary><pre>${x.args}</pre>${x.result ? html`<pre>${x.result}</pre>` : nothing}</details>`))}` : nothing);
const bubble = (m: Msg, last: boolean): TemplateResult => html`<article class="w-bub ${m.role === 'user' ? 'me' : 'ai'}" data-key=${m.id} aria-label=${m.role === 'user' ? tp('You', '你') : m.model ?? ''} @contextmenu=${menuOn(() => [
  { label: tp('Copy', '複製'), icon: 'content_copy', run: () => void copy(m.text, tp('Text', '文字')) },
  ...(may() && m.role === 'assistant' && !m.live ? [{ label: tp('Another answer', '再答一次'), icon: 'refresh', run: () => void ask('chat.again', { id: open!.id, m: m.id }).then(told) }] : []),
  ...(may() && m.role === 'user' ? [{ label: tp('Write it anew', '改過再問'), icon: 'edit', run: () => void promptText(tp('Your message', '你嘅訊息'), m.text).then((x) => { if (x) void ask('chat.edit', { id: open!.id, m: m.id, text: x }).then(told); }) }] : []),
])}>
  ${m.pictures?.map((p) => (/^data:image\//.test(p.url) ? html`<img src=${p.url} alt=${p.name}>` : nothing))}${m.files?.map((f) => tag(f, '', 'description'))}
  ${m.thought ? html`<details class="w-tool" ?open=${m.live && !m.text}><summary>${icon('psychology')} ${m.live && !m.text ? tp('Thinking', '諗緊') : tp('What it thought', '佢點諗')}</summary><div class="w-md" data-user-text>${md(m.thought)}</div></details>` : nothing}
  ${tools(m)}${m.step ? html`<p class="muted">${m.step.text}</p>${bar(m.step.share, m.step.text)}` : nothing}
  ${m.text ? html`<div class="w-md" data-user-text>${m.role === 'user' ? html`<p class="pre">${m.text}</p>` : md(m.text)}</div>` : m.live && !m.thought && !m.step ? html`<p class="w-dots" aria-label=${tp('Writing', '寫緊')}><i></i><i></i><i></i></p>` : nothing}
  ${m.error ? html`<p class="w-bad">${icon('warning')}<span>${m.error}</span></p>${last && may() ? btn(tp('Try again', '再試'), () => void ask('chat.again', { id: open!.id, m: m.id }).then(told), { kind: 'tonal' }) : nothing}` : nothing}${m.stopped ? html`<small class="muted">${tp('Stopped', '停咗')}</small>` : nothing}
</article>${m.role === 'assistant' && !m.live && m.text ? html`<div class="w-under muted">${tag((m.model ?? '').split('/').pop() ?? '', 's')}<span>${m.note ?? ''}</span>${iconBtn('content_copy', tp('Copy', '複製'), () => void copy(m.text, tp('Text', '文字')))}</div>` : nothing}`;
/** Pictures are made smaller first, so that a photo from a phone arrives quickly. */
async function take(list: FileList | null): Promise<void> {
  for (const f of [...(list ?? [])].slice(0, 6)) {
    if (f.type.startsWith('image/')) { try { const b = await createImageBitmap(f), k = Math.min(1, 1568 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height); files.push({ name: f.name, type: 'image/jpeg', url: c.toDataURL('image/jpeg', 0.88) }); } catch { toast(tp(`${f.name} is a kind of picture this browser cannot read.`, `呢個瀏覽器讀唔到 ${f.name}。`), { tone: 'error' }); } }
    else if (f.size > 2e6) toast(tp(`${f.name} is larger than 2 MB.`, `${f.name} 大過 2 MB。`), { tone: 'error' });
    else { const text = await f.text(); if (/\u0000/.test(text)) toast(tp(`${f.name} is not a text file.`, `${f.name} 唔係文字檔。`), { tone: 'error' }); else files.push({ name: f.name, type: f.type, text }); }
  }
  redraw();
}
export const grow = (e: Event): void => { const x = e.target as HTMLTextAreaElement; x.style.height = 'auto'; x.style.height = `${Math.min(200, x.scrollHeight)}px`; };
async function send(id: string, box: HTMLTextAreaElement): Promise<void> {
  const text = box.value.trim(); if ((!text && !files.length) || sending) return; sending = true; follow = true; redraw();
  let to = id; if (id === 'new') { const r = told(await ask('chat.new', { model: picked || undefined })); if (!r.ok) { sending = false; redraw(); return; } to = r.id; }
  const r = told(await ask('chat.send', { id: to, text, pictures: files.filter((f) => f.url).map(({ name, type, url }) => ({ name, type, url })), files: files.filter((f) => f.text !== undefined).map(({ name, text: t }) => ({ name, text: t })) })); sending = false;
  if (r.ok) { box.value = ''; box.style.height = 'auto'; drafts.delete(id); files = []; if (id === 'new') location.hash = `#/chat/${encodeURIComponent(to)}`; } redraw();
}
let picked = '';
function composer(id: string, live: boolean): TemplateResult {
  return html`${files.length ? html`<ul class="w-files">${files.map((f, i) => html`<li>${f.url ? html`<img src=${f.url} alt="">` : icon('description')}<span class="el">${f.name}</span>${iconBtn('close', tp(`Take out ${f.name}`, `攞走 ${f.name}`), () => { files.splice(i, 1); redraw(); })}</li>`)}</ul>` : nothing}
    <div class="w-box"><label class="w-clip" title=${tp('Add a file or a picture', '加檔案或者相')}>${plain() ? tp('Add', '加') : icon('attach_file')}<input type="file" multiple class="sr-only" aria-label=${tp('Add a file or a picture', '加檔案或者相')} @change=${(e: Event) => { const i = e.target as HTMLInputElement; void take(i.files).then(() => { i.value = ''; }); }}></label>
      <textarea rows="1" id="w-say" data-no-draft aria-label=${tp('Your message', '你嘅訊息')} placeholder=${tp('Message', '訊息')} .value=${drafts.get(id) ?? ''} @input=${(e: Event) => { drafts.set(id, (e.target as HTMLTextAreaElement).value); grow(e); }} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); void send(id, e.target as HTMLTextAreaElement); } }} @paste=${(e: ClipboardEvent) => { if (e.clipboardData?.files.length) { e.preventDefault(); void take(e.clipboardData.files); } }}></textarea>
      ${live ? html`<button class="w-send" aria-label=${tp('Stop the answer', '停止回答')} @click=${() => void ask('chat.stop', { id }).then(told)}>${plain() ? tp('Stop', '停') : icon('stop')}</button>` : nothing}
      <button class="w-send" id="w-send" aria-label=${tp('Send', '傳送')} ?disabled=${sending} @click=${(e: Event) => void send(id, (e.currentTarget as HTMLElement).parentElement!.querySelector('textarea')!)}>${plain() ? tp('Send', '傳送') : icon('send')}</button></div>`;
}
/** Stays at the newest words while they arrive, unless the person scrolled up to read. */
export function toEnd(selector: string, on: boolean): void { if (on) requestAnimationFrame(() => { const x = document.querySelector(selector); if (x) x.scrollTop = x.scrollHeight; }); }
export function chatView(params: string[]): TemplateResult {
  const id = params[0] ?? '', list = S.topics.chats as Row[] | undefined;
  if (id && id !== 'new' && open?.id !== id && asking !== id && !bad && S.live) queueMicrotask(() => void read(id));
  if (open && open.id !== id) { open = undefined; } if (!id) bad = '';
  if (id && !models && S.live && may()) { models = []; void ask('chat.models').then((r) => { if (r.ok) { models = r.list; picked ||= r.first ?? ''; soon(); } else models = undefined; }); }
  const live = !!open?.messages.at(-1)?.live, row = list?.find((c) => c.id === id), model = id === 'new' ? picked : open?.model ?? '', options: [string, string][] = models?.length ? (models.some(([v]) => v === model) || !model ? models : [[model, model.split('/').pop()!], ...models]) : [];
  toEnd('.w-talk', follow);
  return html`${limits()}<div class="w-split ${id ? 'open' : ''}">${side(list, id)}
    <section class="w-main">${!id ? empty('forum', tp('Pick a chat, or start a new one.', '揀個對話，或者開個新嘅。')) : bad ? empty('error', bad, btn(tp('Try again', '再試'), () => { bad = ''; redraw(); }, { kind: 'tonal' })) : html`
      <header class="row"><a class="w-back" href="#/chat" aria-label=${tp('All chats', '所有對話')}>${plain() ? tp('Back', '返去') : icon('arrow_back')}</a><h1 class="f1 el" data-user-text>${id === 'new' ? tp('New chat', '新對話') : open?.title || row?.title || ''}</h1>${options.length ? select(tp('Model', '模型'), model, options, (v) => { if (id === 'new') { picked = v; redraw(); } else void ask('chat.model', { id, model: v }).then(told); }, 'w-model') : nothing}${row ? more(tp('More for this chat', '呢個對話更多'), menu(row)) : nothing}</header>
      <div class="w-talk" tabindex="0" @scroll=${(e: Event) => { const x = e.currentTarget as HTMLElement; follow = x.scrollHeight - x.scrollTop - x.clientHeight < 60; }}>${id === 'new' ? empty('waving_hand', tp('What would you like to talk about?', '想傾啲乜？')) : !open ? waiting() : open.messages.map((m, i) => bubble(m, i === open!.messages.length - 1))}${open?.waiting ? html`<p class="muted">${tp(`${open.waiting} more in line`, `仲有 ${open.waiting} 句排緊`)}</p>` : nothing}</div>
      ${may() ? composer(id, live) : nothing}`}</section></div>`;
}
