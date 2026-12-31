// The Coding page: Codex and OpenCode at work in a folder, as a chat.
import { nothing, TemplateResult } from 'lit';
import { canAct, WHY_NO_BRIDGE } from '../bridge';
import { btn, icon, iconBtn, plain, progress, select, toggle } from '../c';
import { addAccount } from '../hub/account';
import { hub } from '../hub/api';
import { count } from '../hub/format';
import { tp } from '../i18n';
import { redraw } from '../load';
import { openModal } from '../modal';
import { filterBy, newSearch, searchBox } from '../regex/search-box';
import { confirm, contextMenu, formatTime, type MenuItem, promptText, toast } from '../ui';
import { html } from '../words';
import { changesView, openLeftOut, takeBack } from './changes';
import { EFFORTS, level, LEVELS } from './names';
import { askView, counts, itemView, PICKS } from './parts';
import { CONTEXTS, form, modelWhere, pickModel, startView } from './start';
import { also, href, inOrder, type Item, itemsOf, know, live, type Model, NAMES, readOutside, Refused, run, type Session, setOutside, startCoding, stateWords } from './state';
import { filmOf, filmOutside } from './watch';
import { setRights, yoloSign } from './yolo';
import { accountsView, heardAccount } from './accounts';
import { commandsView, heardRun } from './commands';
import { settingsView } from './settings';
import { toolsView } from './tools';

const find = newSearch(), drafts = new Map<string, { text: string; files: string[] }>(), shown = new Map<string, number>(); let old = false, narrowList = false;
const bad = (e: unknown) => toast((e as Error).message, { tone: 'error' });
const act = (op: string, o: object) => void run(op, o).catch(bad);
const below = (e: Event): [number, number] => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return [r.left, r.bottom + 4]; };
const saveText = async (s: Session, as: 'md' | 'json' | 'runs') => { try { const { text } = await run<{ text: string }>('export', { id: s.id, as }); await hub()!.save(`${s.title.slice(0, 40).replace(/[^\p{L}\p{N} _-]/gu, '')}.${as === 'runs' ? 'txt' : as}`, text); } catch (e) { bad(e); } };
const mark = (s: Session) => (plain() ? nothing : s.state === 'asking' ? icon('notifications_active') : live(s) ? html`<span class="cd-spin">${icon('progress_activity')}</span>` : icon(s.state === 'failed' ? 'error' : 'check_circle'));

async function removeOne(s: Session): Promise<void> { if (await confirm(tp('Delete this session?', '刪除呢個工作階段？'), tp('Its steps and the copies of the folder go. The files in the folder stay as they are.', '步驟同資料夾備份會冇咗。資料夾入面嘅檔案唔會郁。'), tp('Delete', '刪除'))) { try { await run('remove', { id: s.id }); if (location.hash.includes(s.id)) location.hash = '#/code'; } catch (e) { bad(e); } } }
async function goOnInCopy(s: Session): Promise<void> { try { const { id } = await run<{ id: string }>('copy', { id: s.id }); location.hash = href(id); } catch (e) { bad(e); } }
function sessionMenu(s: Session, x: number, y: number): void {
  const busy = live(s), later = busy ? tp('Stop it first, or wait until it is done.', '停咗佢先，或者等佢做完。') : undefined, items: MenuItem[] = [
    { label: tp('Change the name', '改名'), icon: 'edit', run: () => void promptText(tp('Name of the session', '工作階段嘅名'), s.title).then((t) => { if (t?.trim()) act('rename', { id: s.id, title: t }); }) },
    { label: tp('Watch it as a film', '當電影咁睇'), icon: 'movie', run: () => { location.hash = href(s, 'watch'); } },
    { label: tp('Changes, and taking them back', '改動同還原'), icon: 'difference', run: () => { location.hash = href(s, 'changes'); } },
    { label: tp('Go on in a copy of this session', '喺副本繼續'), icon: 'call_split', run: () => void goOnInCopy(s) },
    { label: tp('Make the history shorter', '縮短紀錄'), icon: 'compress', disabled: later, run: () => act('act', { id: s.id, what: 'shorten' }) },
    { label: tp('Review what changed', '檢查改動'), icon: 'rate_review', disabled: later, run: () => act('act', { id: s.id, what: 'review' }) },
    { label: tp('Run a command yourself', '自己行句指令'), icon: 'terminal', disabled: later, run: () => void promptText(tp('Command, run in the folder', '喺資料夾行嘅指令')).then((t) => { if (t?.trim()) act('act', { id: s.id, what: 'shell', value: t }); }) },
    { label: tp('Another model or way of thinking', '轉模型或者諗法'), icon: 'tune', disabled: later, run: () => openSetup(s) },
    { label: tp('Save as text', '存做文字'), icon: 'download', run: () => void saveText(s, 'md') }, { label: tp('Save with every detail (JSON)', '連所有細節一齊存 (JSON)'), icon: 'data_object', run: () => void saveText(s, 'json') }, { label: tp('Save the list of all commands', '存低行過嘅所有指令'), icon: 'format_list_numbered', run: () => void saveText(s, 'runs') },
    ...(s.tool === 'opencode' ? [s.share ? { label: tp('Stop sharing it', '停止分享'), icon: 'link_off', run: () => act('act', { id: s.id, what: 'unshare' }) } : { label: tp('Share it by a public link', '用公開連結分享'), icon: 'share', disabled: later, run: () => void share(s) }] : []),
    { label: s.archived ? tp('Bring back to the list', '放返入清單') : tp('Put away', '收埋'), icon: 'inventory_2', run: () => act('archive', { id: s.id, on: !s.archived }) }, { label: tp('Delete', '刪除'), icon: 'delete', run: () => void removeOne(s) },
  ]; contextMenu(x, y, items);
}
/** OpenCode puts a shared session on its maker's website. That is never done without this question. */
async function share(s: Session): Promise<void> {
  if (!(await confirm(tp('Share this session with anyone who has the link?', '同任何有連結嘅人分享呢個工作階段？'), tp('OpenCode uploads the whole session, with your words, commands, their output and code, to the website of its maker. Anyone with the link can read it.', 'OpenCode 會將成個工作階段，連你講嘅嘢、指令、輸出同程式碼，上載去佢公司個網站。有條連結就睇到。'), tp('Yes, share it', '好，分享')))) return;
  try { const r = await run<{ url: string }>('act', { id: s.id, what: 'share' }); toast(r.url ?? ''); } catch (e) { bad(e); }
}
function openSetup(s: Session): void {
  let model: Model = s.model, effort = s.effort ?? '';
  openModal((m) => html`<div class="sheet-head"><h2>${tp('Another model or way of thinking', '轉模型或者諗法')}</h2></div><div class="cd-model"><div>${plain() ? nothing : icon(model.hub ? 'cloud' : 'computer')}<span><strong>${model.own ? tp(`${NAMES[s.tool]}'s own`, `${NAMES[s.tool]} 自己嗰個`) : model.label}</strong><small>${modelWhere(model)}</small></span></div>${btn(tp('Another', '第二個'), () => pickModel(model, (x) => { model = x; m.redraw(); }), { kind: 'tonal' })}</div>
    <div class="h-form">${model.what ? select(tp('Room for text', '放字嘅空間'), String(model.context ?? 32768), CONTEXTS, (v) => { model = { ...model, context: Number(v) }; m.redraw(); }) : nothing}${select(tp('How long it thinks', '諗幾耐'), effort, EFFORTS.map(([v, l]) => [v, l()]), (v) => { effort = v; m.redraw(); })}</div>
    <div class="row wrap end">${btn(tp('Cancel', '取消'), () => m.close(), { kind: 'text' })}${btn(tp('Use it', '用呢個'), () => void run('set', { id: s.id, model, effort }).then(() => m.close(), bad), { important: true })}</div>`, { label: tp('Another model or way of thinking', '轉模型或者諗法'), className: 'sheet' });
}
const rightsMenu = (s: Session, e: Event) => { const [x, y] = below(e); contextMenu(x, y, LEVELS.map((l) => ({ label: l.name(), icon: l.icon, disabled: l.id === s.rights ? tp('This is how it is now.', '而家就係咁。') : undefined, run: () => void setRights(s, l.id) }))); };

let outsideOpen = false;
/** Codex and OpenCode that run in a terminal of the person's own. Off at first; then only to look at, as a film. */
function outsideList(): TemplateResult {
  const f = know.follow; if (outsideOpen) readOutside();
  return html`<details class="cd-own-term" ?open=${outsideOpen} @toggle=${(e: Event) => { const o = (e.target as HTMLDetailsElement).open; if (o !== outsideOpen) { outsideOpen = o; redraw(); } }}><summary>${plain() ? nothing : icon('terminal')}<span>${tp('From your own terminal', '你自己個終端機')}</span></summary>
    ${toggle(tp('Follow them', '跟住睇'), f.on, (on) => void setOutside(on).catch(bad))}
    <p class="muted">${tp('Sessions of Codex and OpenCode that you start outside of this app show up here, to watch as a film. The program of each reads its own sessions; this app changes nothing in them and cannot answer for you.', '你喺呢個程式以外開嘅 Codex 同 OpenCode 工作階段會喺度出現，可以當電影睇。由佢哋自己個程式讀返自己嘅紀錄；呢個程式唔會改到，亦唔可以幫你答。')}</p>
    ${f.on ? html`<ul>${f.list.map((s) => html`<li data-key=${s.id}><a href=${href(s, 'watch')}>${mark(s)}<span><strong data-user-text>${s.title}</strong><small>${s.folder.split(/[\\/]/).pop()}, ${NAMES[s.tool]}</small><small>${s.state === 'working' ? tp('Working', '做緊') : formatTime(s.at)}</small></span></a></li>`)}</ul>${f.list.length ? nothing : html`<p class="muted">${f.at ? tp('None in the last two weeks.', '呢兩個禮拜冇。') : tp('Looking…', '搵緊…')}</p>`}${Object.values(f.problems).map((p) => html`<p class="cd-bad">${p}</p>`)}` : nothing}</details>`;
}
function sessionList(open?: string): TemplateResult {
  const all = inOrder(), some = all.filter((s) => !!s.archived === old), f = filterBy(find, some, (s) => `${s.title}\n${s.folder}\n${NAMES[s.tool]}\n${s.model.label}`, redraw), away = all.some((s) => s.archived);
  return html`<aside class="cd-list ${narrowList ? 'open' : ''}" aria-label=${tp('Sessions', '工作階段')}>${btn(tp('New session', '新工作階段'), () => { narrowList = false; location.hash = '#/code/new'; }, { icon: 'add', kind: 'tonal' })}
    ${all.length > 3 ? searchBox({ label: tp('Search sessions', '搵工作階段'), state: find, onChange: redraw, id: 'code-search' }) : nothing}
    <ul>${f.items.slice(0, 200).map((s) => html`<li data-key=${s.id}><a href=${href(s)} class=${s.id === open ? 'on' : ''} aria-current=${s.id === open ? 'page' : nothing} @click=${() => { narrowList = false; }} @contextmenu=${(e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); sessionMenu(s, e.clientX, e.clientY); }}>${mark(s)}<span><strong data-user-text>${s.title}</strong><small>${s.folder.split(/[\\/]/).pop()}, ${NAMES[s.tool]}</small><small>${stateWords(s)}${live(s) ? '' : `, ${formatTime(s.at, { zone: false })}`}</small></span>${s.yolo ? html`<b class="cd-hotmark" title=${tp('Full yolo', '全放手')}>${plain() ? 'yolo' : icon('local_fire_department')}</b>` : nothing}</a></li>`)}</ul>
    ${some.length ? nothing : html`<p class="muted">${old ? tp('Nothing is put away.', '冇收埋嘅嘢。') : tp('Your sessions are listed here. They stay on this computer.', '你嘅工作階段喺度，淨係留喺呢部電腦。')}</p>`}${away || old ? btn(old ? tp('Back to the list', '返去清單') : tp('Put away', '收埋咗嘅'), () => { old = !old; redraw(); }, { kind: 'text', icon: 'inventory_2' }) : nothing}${outsideList()}</aside>`;
}

function side(s: Session): TemplateResult {
  const f = s.files ?? [], t = s.tokens, busy = live(s), pair = (k: string, v: unknown) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`, room = t?.window && t.now ? Math.min(1, t.now / t.window) : 0;
  return html`<aside class="cd-side">${s.plan?.length ? html`<section class="card"><h2>${plain() ? nothing : icon('checklist')}${tp('Plan', '計劃')}</h2><ul class="cd-plan">${s.plan.map((p) => html`<li class=${p.state}>${plain() ? html`<i>${p.state === 'done' ? '[x]' : p.state === 'running' ? '[>]' : '[ ]'}</i>` : icon({ done: 'check_circle', running: 'progress_activity', refused: 'cancel' }[p.state] ?? 'radio_button_unchecked')}<span>${p.text}</span></li>`)}</ul></section>` : nothing}
    <section class="card"><h2>${plain() ? nothing : icon('difference')}${tp('Changes', '改動')}</h2>${f.length ? html`<ul class="cd-mini">${f.slice(0, 6).map((x) => html`<li><code title=${x.path}>${x.path}</code>${counts(x.add, x.del)}${iconBtn('undo', tp(`Take back ${x.path}`, `還原 ${x.path}`), () => void takeBack(s, 0, x.path), busy)}</li>`)}</ul>${f.length > 6 ? html`<p class="muted">${tp(`And ${f.length - 6} more.`, `仲有 ${f.length - 6} 個。`)}</p>` : nothing}<div class="row wrap">${btn(tp('See all', '睇晒'), () => { location.hash = href(s, 'changes'); }, { kind: 'tonal' })}${btn(tp('Take all back', '全部還原'), () => void takeBack(s, 0), { kind: 'text', icon: 'undo', disabled: busy })}</div>` : html`<p class="muted">${busy ? tp('What changed shows here after this turn.', '呢輪做完就見到改咗咩。') : tp('Nothing changed yet.', '仲未改過嘢。')}</p>`}</section>
    <section class="card"><h2>${plain() ? nothing : icon('info')}${tp('This session', '呢個工作階段')}</h2><dl class="cd-facts">${pair(tp('Model', '模型'), s.model.own ? tp('its own', '佢自己嘅') : s.model.label)}${pair(tp('Runs', '喺邊度行'), modelWhere(s.model))}${t?.now ? pair(tp('Room used', '用咗嘅空間'), html`${count(t.now)}${t.window ? tp(` of ${count(t.window)}`, ` / ${count(t.window)}`) : ''}${room ? html`<span class="h-bar"><i style=${`width:${room * 100}%`}></i></span>` : nothing}`) : nothing}${t ? pair(tp('Read and written', '讀過同寫過'), `${count(t.in) || 0} / ${count(t.out) || 0}`) : nothing}${pair(tp('Commands', '指令'), String(s.ran))}</dl>${s.model.what ? html`<a class="cd-link" href="#/local/plan">${tp('It counts in your AI plan', '計入你嘅 AI 計劃')}</a>` : nothing}${s.share ? html`<p class="cd-bad">${tp('This session is public:', '呢個工作階段係公開嘅：')} <a href=${s.share} target="_blank" rel="noreferrer">${s.share}</a></p>` : nothing}</section></aside>`;
}

/** The yes credits of a session, always in view: how many are left, more of them, and taking them back. */
function credits(s: Session): TemplateResult | typeof nothing {
  if (s.yolo || s.rights === 'read') return nothing; const y = s.yes;
  const open = (e: Event) => { const [x, yy] = below(e); contextMenu(x, yy, [...PICKS.map((n) => ({ label: tp(`Add ${n} yes credits`, `加 ${n} 個應承額`), icon: 'confirmation_number', run: () => act('yes', { id: s.id, add: n }) })), { label: tp('Add another number…', '加第二個數…'), icon: 'dialpad', run: () => void promptText(tp('How many of the next asks get a yes?', '之後幾多次問都當應承？'), '15').then((t) => { if (t) act('yes', { id: s.id, add: Number(t) }); }) }, { label: y?.beyond ? tp('Ask again for what goes beyond its rights', '超出權限嘅嘢返去問我') : tp('Also for what goes beyond its rights', '超出權限嘅嘢都用埋'), icon: 'open_in_full', run: () => act('yes', { id: s.id, beyond: !y?.beyond }) }, ...(y?.left ? [{ label: tp('Take them all back', '全部攞返'), icon: 'undo', run: () => act('yes', { id: s.id, take: true }) }] : [])]); };
  return html`<span class="cd-yes ${y?.left ? 'on' : ''}"><button @click=${open} aria-haspopup="menu" title=${tp('Each yes credit answers one ask with yes. They belong to this session and end when it stops.', '每個應承額當應承一次。淨係呢個工作階段有效，停咗就冇。')}>${plain() ? nothing : icon('confirmation_number')}${y?.left ? tp(`${y.left} yes credits left`, `仲有 ${y.left} 個應承額`) : tp('Yes credits', '應承額')}</button>${y?.left ? iconBtn('close', tp('Take the yes credits back', '攞返啲應承額'), () => act('yes', { id: s.id, take: true })) : nothing}</span>`;
}

const SLASH = (s: Session): [string, string, () => void][] => [
  ['/compact', tp('Make the history shorter', '縮短紀錄'), () => act('act', { id: s.id, what: 'shorten' })], ['/review', tp('Review what changed', '檢查改動'), () => act('act', { id: s.id, what: 'review' })], ['/new', tp('A new session here', '喺度開新工作階段'), () => { form.folder = s.folder; form.tool = s.tool; form.model = s.model; location.hash = '#/code/new'; }],
  ['/diff', tp('What changed', '改咗咩'), () => { location.hash = href(s, 'changes'); }], ['/undo', tp('Take the last turn back', '還原上一輪'), () => { const n = s.turns; if (n) void takeBack(s, n); }], ['/fork', tp('Go on in a copy', '喺副本繼續'), () => void goOnInCopy(s)], ['/model', tp('Another model', '轉模型'), () => openSetup(s)], ['/init', tp('Write notes about the folder for the agent', '幫助手寫低個資料夾嘅筆記'), () => act(s.tool === 'opencode' ? 'act' : 'say', s.tool === 'opencode' ? { id: s.id, what: 'command', value: { name: 'init', args: '' } } : { id: s.id, text: 'Look through this folder and write an AGENTS.md: what it is, how it is built and tested, and the rules a coding agent should follow here. Keep it under 60 lines. If there is one already, improve it.' })],
];
function composer(s: Session): TemplateResult {
  const d = drafts.get(s.id) ?? { text: '', files: [] }, busy = live(s), full = !!d.text.trim(), slash = /^\/(\w*)$/.exec(d.text), put = (o: Partial<typeof d>) => { drafts.set(s.id, { ...d, ...o }); redraw(); };
  const hits = slash ? SLASH(s).filter(([n]) => n.startsWith(d.text)) : [];
  const send = () => {
    if (hits.length) { put({ text: '' }); hits[0][2](); return; } if (!full) return; const { text, files } = d, pics = files.filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f)); drafts.delete(s.id);
    if (/^!\s*\S/.test(text)) { run('act', { id: s.id, what: 'shell', value: text.slice(1).trim() }).catch((e) => { put({ text, files }); bad(e); }); redraw(); return; }
    run('say', { id: s.id, text, files: files.filter((f) => !pics.includes(f)), pictures: pics }).catch((e) => { put({ text, files }); bad(e); }); redraw(); stick = true;
  };
  return html`<div class="cd-box">${d.files.length ? html`<div class="row wrap">${d.files.map((f) => html`<span class="h-pill">${plain() ? nothing : icon('draft')}${f.split(/[\\/]/).pop()}<button aria-label=${tp(`Take out ${f}`, `攞走 ${f}`)} @click=${() => put({ files: d.files.filter((x) => x !== f) })}>×</button></span>`)}</div>` : nothing}
    ${hits.length ? html`<ul class="cd-slash" role="listbox" aria-label=${tp('Commands', '指令')}>${hits.map(([n, l, f], i) => html`<li role="option" aria-selected=${String(i === 0)}><button @click=${() => { put({ text: '' }); f(); }}><code>${n}</code><span>${l}</span></button></li>`)}</ul>` : nothing}
    <textarea rows="2" id="code-message" data-no-draft aria-label=${tp('Message', '訊息')} placeholder=${busy ? tp('Add something while it works', '佢做緊都可以加句') : tp('Write what should happen next. / shows commands, ! runs one yourself.', '寫下一步做咩。/ 有指令，! 自己行一句。')} .value=${d.text} @input=${(e: Event) => { put({ text: (e.target as HTMLTextAreaElement).value }); }} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } }}></textarea>
    <div class="row wrap">${iconBtn('attach_file', tp('Add a file or picture', '加檔案或者圖'), () => void addFile((p) => put({ files: [...d.files, p] })))}<button class="h-pill" ?disabled=${busy} @click=${() => openSetup(s)}>${plain() ? nothing : icon(s.model.hub ? 'cloud' : 'computer')}${s.model.own ? tp('Its own model', '佢自己嘅模型') : s.model.label}</button>${credits(s)}<span class="f1"></span>${busy ? btn(tp('Stop', '停'), () => act('stop', { id: s.id, all: s.yolo }), { kind: 'tonal', icon: 'stop' }) : nothing}${btn(tp('Send', '送出'), send, { icon: 'send', important: true, disabled: !full })}</div></div>`;
}
async function addFile(done: (p: string) => void): Promise<void> { try { const i = await (globalThis as any).materialHuggingFace?.paths?.browse?.('file'); if (i?.exists && i.path) done(i.path); } catch (e) { bad(e); } }

function trouble(s: Session): TemplateResult | typeof nothing {
  if (s.state !== 'failed') return s.cut ? html`<div class="cd-trouble"><p>${tp('The app closed while this was at work. It can go on from here.', '做緊嗰陣程式關咗。可以喺度繼續。')}</p>${btn(tp('Go on', '繼續'), () => act('again', { id: s.id }), { icon: 'play_arrow', kind: 'tonal' })}</div>` : nothing;
  const again = btn(tp('Try again', '再試'), () => act('again', { id: s.id }), { icon: 'refresh', kind: 'tonal' });
  return html`<div class="cd-trouble" role="alert"><p>${plain() ? nothing : icon('error')}<span>${s.error}</span></p><div class="row wrap">${s.needs === 'account' ? btn(tp('Add your Hugging Face account', '加你嘅 Hugging Face 戶口'), () => void addAccount().then(() => act('again', { id: s.id })), { important: true }) : s.needs === 'plan' ? btn(tp('Open your AI plan', '打開你嘅 AI 計劃'), () => { location.hash = '#/local/plan'; }, { important: true }) : s.needs === 'copies' ? html`${btn(tp('Choose what is left out', '揀略過咩'), openLeftOut, { important: true })}${btn(tp('Go on without copies', '唔留備份繼續'), () => act('again', { id: s.id, copies: false }), { kind: 'text' })}` : s.needs === 'model' ? btn(tp('Choose another model', '揀第二個模型'), () => openSetup(s), { important: true }) : nothing}${again}</div></div>`;
}
let stick = true, seenId = '';
/** The page follows the newest step as long as a person stands at the end of it. */
function follow(): void { const el = document.querySelector('.cd-end'); if (!el) return; const r = el.getBoundingClientRect(); if (stick) el.scrollIntoView?.({ block: 'end' }); else stick = r.top < innerHeight + 40; }
addEventListener('wheel', (e) => { if (e.deltaY < 0 && location.hash.startsWith('#/code/s-')) stick = false; }, { passive: true });
addEventListener('scroll', () => { const el = document.querySelector('.cd-end'); if (el && el.getBoundingClientRect().top < innerHeight + 60) stick = true; }, { capture: true, passive: true });

/** Goes from the film to the real step in the chat. */
function showStep(s: Session, ids: string[]): void {
  location.hash = href(s); stick = false; let tries = 0; const look = () => { const el = document.querySelector<HTMLElement>(`[data-key="${CSS.escape(ids[0])}"]`); stick = false; if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('cd-here'); setTimeout(() => el.classList.remove('cd-here'), 2600); } else if (tries++ < 40) { if (tries === 5) { shown.set(s.id, 5000); redraw(); } setTimeout(look, 60); } }; setTimeout(look, 60);
}
function sessionView(s: Session): TemplateResult {
  const list = itemsOf(s.id), most = shown.get(s.id) ?? 120, some = list?.slice(-most) ?? [], asks = list?.filter((i) => i.kind === 'ask' && i.open) ?? [], who = NAMES[s.tool], l = level(s.rights);
  if (seenId !== s.id) { seenId = s.id; stick = true; } queueMicrotask(() => requestAnimationFrame(follow));
  const reply = (i: Item) => (choice: string, more: { answers?: any; next?: number } = {}) => { stick = true; act('answer', { id: s.id, item: i.id, choice, ...more }); };
  return html`<header class="cd-top"><button class="h-round cd-open" aria-label=${tp('Sessions', '工作階段')} @click=${() => { narrowList = !narrowList; redraw(); }}>${plain() ? tp('Sessions', '工作階段') : icon('menu')}</button><div class="f1"><h2 data-user-text>${s.title}</h2><p>${who} ${tp('in', '喺')} <code>${s.folder}</code></p></div>${s.yolo ? nothing : html`<button class="h-pill cd-rights" aria-haspopup="menu" @click=${(e: Event) => rightsMenu(s, e)}>${plain() ? nothing : icon(l.icon)}${l.name()}</button>`}<button class="h-pill cd-watch" @click=${() => { location.hash = href(s, 'watch'); }}>${plain() ? nothing : icon('movie')}${tp('Watch', '睇電影')}</button>${iconBtn('call_split', tp('Go on in a copy', '喺副本繼續'), () => void goOnInCopy(s))}${iconBtn('download', tp('Export this session', '匯出呢個工作階段'), (e) => { const [x, y] = below(e); contextMenu(x, y, [{ label: tp('As text', '文字'), icon: 'description', run: () => void saveText(s, 'md') }, { label: 'JSON', icon: 'data_object', run: () => void saveText(s, 'json') }, { label: tp('All commands', '所有指令'), icon: 'terminal', run: () => void saveText(s, 'runs') }]); })}<button class="h-round" aria-haspopup="menu" aria-label=${tp('More', '更多')} @click=${(e: Event) => { const [x, y] = below(e); sessionMenu(s, x, y); }}>${plain() ? tp('More', '更多') : icon('more_vert')}</button></header>
    <div class="cd-steps" role="log" aria-label=${tp('Steps', '步驟')}>${!list ? progress() : html`${list.length > most ? html`<button class="cd-more" @click=${() => { shown.set(s.id, most + 300); redraw(); }}>${tp(`Show ${list.length - most} earlier steps`, `睇返之前 ${list.length - most} 步`)}</button>` : nothing}${some.map((i) => itemView(i))}`}
      ${asks.map((i) => askView(i, who, reply(i)))}
      ${s.state === 'starting' || (s.state === 'working' && list && !some.some((i) => i.state === 'running') && !['text', 'thought'].includes(some.at(-1)?.kind ?? '')) ? html`<p class="cd-wait" role="status">${plain() ? nothing : html`<span class="cd-spin">${icon('progress_activity')}</span>`}${s.state === 'starting' ? `${stateWords(s)}${s.step?.total ? `, ${Math.round((s.step.done / s.step.total) * 100)}%` : ''}…` : s.note ?? tp('The model reads and thinks…', '個模型睇緊同諗緊…')}</p>` : nothing}${trouble(s)}<i class="cd-end"></i></div>
    ${composer(s)}`;
}

const TABS: [string, string, () => string][] = [['', 'code_blocks', () => tp('Sessions', '工作階段')]];
export function addTab(id: string, ic: string, name: () => string, view: (p: string[]) => TemplateResult): void { TABS.push([id, ic, name]); PAGES[id] = view; }
const PAGES: Record<string, (p: string[]) => TemplateResult> = {};
export function codingView(params: string[]): TemplateResult {
  const [one = '', two] = params; if (!canAct()) return html`<h1>${tp('Coding', '寫程式')}</h1><p class="why">${WHY_NO_BRIDGE}</p>`; startCoding();
  const s = know.sessions.get(one); if (two === 'watch' && one.startsWith('o-')) filmOutside(one); else filmOf(two === 'watch' ? s : undefined, { credits, open: showStep }); const tab = PAGES[one] ? one : '', yolo = inOrder().filter((x) => x.yolo && (x.id === one || live(x)));
  return html`<div class="cd">${yolo.map(yoloSign)}<header class="cd-page"><div><h1>${tp('Coding', '寫程式')}</h1><p>${tp('Codex and OpenCode work in a folder of yours. You see every step, and every change can be taken back.', 'Codex 同 OpenCode 喺你一個資料夾做嘢。每一步都睇到，每個改動都還原得返。')}</p></div></header>
    ${TABS.length > 1 ? html`<nav class="h-tabs" aria-label=${tp('Coding', '寫程式')}>${TABS.map(([id, ic, name]) => html`<a href=${`#/code${id ? `/${id}` : ''}`} class=${id === tab ? 'on' : ''} aria-current=${id === tab ? 'page' : nothing}>${plain() ? nothing : icon(ic)}<span>${name()}</span></a>`)}</nav>` : nothing}
    ${know.problem ? html`<p class="cd-bad" role="alert">${know.problem}</p>` : nothing}
    ${tab ? PAGES[tab](params.slice(1)) : two === 'changes' && s ? changesView(s) : html`<div class="cd-body ${s ? '' : 'new'}">${sessionList(one)}<section class="cd-main">${s ? sessionView(s) : know.ready && /^s-/.test(one) ? html`<div class="empty"><p>${tp('That session is not here any more.', '嗰個工作階段唔喺度喇。')}</p><a class="h-pill" href="#/code/new">${tp('Start a new one', '開個新嘅')}</a></div>` : startView()}</section>${s ? side(s) : nothing}</div>`}
    <p class="muted cd-foot">${tp('Codex is made by OpenAI, OpenCode by Anomaly. This app is not made or endorsed by either.', 'Codex 係 OpenAI 出，OpenCode 係 Anomaly 出。呢個程式同佢哋冇關係，亦冇佢哋背書。')}</p></div>`;
}
also.command = heardRun; also.account = heardAccount;
addTab('settings', 'tune', () => tp('Settings', '設定'), settingsView);
addTab('tools', 'extension', () => tp('Tools and helpers', '工具同幫手'), toolsView);
addTab('commands', 'list_alt', () => tp('Every command', '所有指令'), commandsView);
addTab('accounts', 'account_circle', () => tp('Accounts and versions', '戶口同版本'), accountsView);
export { Refused };
