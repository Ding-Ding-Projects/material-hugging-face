// Every setting of Codex and OpenCode in one place, read from the makers' own lists.
import { nothing, TemplateResult } from 'lit';
import { btn, icon, plain, progress, select } from '../c';
import { tp } from '../i18n';
import { redraw } from '../load';
import { openModal } from '../modal';
import { filterBy, newSearch, searchBox } from '../regex/search-box';
import { confirm, formatTime, promptText, toast } from '../ui';
import { html } from '../words';
import { type Defs, nice, type Node, real, row, same, says, show } from './fields';
import { know, NAMES, type Refused, run, type Tool } from './state';

export interface Conf { path: string; there: boolean; values: Record<string, any>; wrong?: string; root: Node; defs: Defs; version: string; for?: string }
export const tool: { now: Tool; folder: string } = { now: 'codex', folder: '' };
/** Which of the two is meant, for all pages of this kind. */
export const pickTool = (after: () => void = () => {}): TemplateResult => html`<div class="c-seg" role="radiogroup" aria-label=${tp('Which agent', '邊個助手')}>${(['codex', 'opencode'] as Tool[]).map((t) => html`<button role="radio" aria-checked=${String(tool.now === t)} class=${tool.now === t ? 'on' : ''} @click=${() => { tool.now = t; after(); redraw(); }}>${NAMES[t]}</button>`)}</div>`;
export const pickPlace = (after: () => void): TemplateResult => select(tp('Counts for', '喺邊度有效'), tool.folder, [['', tp('Every folder', '所有資料夾')], ...know.folders.map((f) => [f, f.split(/[\\/]/).pop()!] as [string, string])], (v) => { tool.folder = v; after(); redraw(); });
/** What a page asked for, once for each agent and folder, and again when it is told to. */
export function asked<T>(ask: (t: Tool, folder?: string) => Promise<T>) {
  const kept = new Map<string, { v?: T; error?: string; needs?: string }>(), key = () => `${tool.now} ${tool.folder}`;
  const read = (k = key()) => { const t = tool.now, f = tool.folder || undefined; if (!kept.has(k)) kept.set(k, {}); void ask(t, f).then((v) => kept.set(k, { v }), (e: Refused) => kept.set(k, { ...kept.get(k), error: e.message, needs: e.needs })).finally(redraw); };
  return { get: () => { const k = key(); if (!kept.has(k)) read(k); return kept.get(k)!; }, again: () => read(), put: (v: T) => { kept.set(key(), { v }); redraw(); }, forget: () => kept.clear() };
}
/** What is said when the agent itself is not here yet, with the one press that gets it. */
export function trouble(r: { error?: string; needs?: string }, again: () => void): TemplateResult {
  const job = know.agents.find((a) => a.id === tool.now)?.job;
  return html`<section class="card" role="alert"><p>${r.error}</p>${job ? progress() : html`<div class="row wrap">${r.needs === 'agent' ? btn(tp(`Get ${NAMES[tool.now]}`, `攞 ${NAMES[tool.now]}`), () => void run('get', { id: tool.now }).then(again, (e) => toast(e.message, { tone: 'error' })), { icon: 'download' }) : btn(tp('Try again', '再試'), again, { icon: 'refresh' })}</div>`}</section>`;
}

type Group = [id: string, icon: string, name: () => string, keys: RegExp];
const GROUPS: Record<Tool, Group[]> = {
  codex: [
    ['model', 'network_intelligence', () => tp('Models and answers', '模型同回答'), /^(model|model_(?!provider)|review_model|personality|plan_mode|service_tier|tool_output|oss_provider|hide_agent|show_raw|model_context|compact|instructions|developer|project_doc|project_root|include_|experimental_compact|openai_base|chatgpt_base|model_providers?|profiles?|forced_chatgpt)/],
    ['trust', 'shield', () => tp('What it may do', '佢可以做咩'), /^(approval|approvals|sandbox|permissions|default_permissions|projects|auto_review|allow_|shell_env|web_search|browser_use|computer_use|windows|background|code_mode|tools$)/],
    ['tools', 'extension', () => tp('Tool servers and plug-ins', '工具伺服器同外掛'), /^(mcp|apps|plugins|marketplaces|tool_suggest|orchestrator)/],
    ['helpers', 'smart_toy', () => tp('Helpers and skills', '幫手同技能'), /^(agents|skills|goals|daybreak)/],
    ['memory', 'history', () => tp('Memory and history', '記憶同紀錄'), /^(history|memories|ghost|sqlite|log_dir|rollout|thread_|experimental_thread)/],
    ['look', 'palette', () => tp('Look in the terminal', '終端機嘅樣'), /^(tui|desktop|file_opener|disable_paste|audio|realtime)/],
    ['notes', 'notifications', () => tp('Notices and hooks', '通知同掛鈎'), /^(notify|notice|hooks|suppress)/],
    ['privacy', 'lock', () => tp('Sign-in and privacy', '登入同私隱'), /^(analytics|feedback|otel|cli_auth|forced_login|check_for|cloud|responses)/],
    ['trial', 'science', () => tp('Features on trial', '試驗中嘅功能'), /^(features|experimental)/],
  ],
  opencode: [
    ['model', 'network_intelligence', () => tp('Models and services', '模型同服務'), /^(model|small_model|provider|disabled_providers|enabled_providers|compaction|tool_output|attachment)/],
    ['trust', 'shield', () => tp('What it may do', '佢可以做咩'), /^(permission|tools|shell)/],
    ['tools', 'extension', () => tp('Tool servers and plug-ins', '工具伺服器同外掛'), /^(mcp|plugin|lsp|formatter)/],
    ['helpers', 'smart_toy', () => tp('Helpers, skills and commands', '幫手、技能同指令'), /^(agent|mode|default_agent|subagent|command|skills|references?|instructions)/],
    ['privacy', 'lock', () => tp('Sharing and updates', '分享同更新'), /^(share|autoshare|autoupdate|enterprise|snapshot|username)/],
    ['rest', 'tune', () => tp('Everything else', '其他'), /./],
  ],
};
/** Better words than the maker's for what people look for most. */
const WORDS: Record<string, [string, string, string?, string?]> = {
  model: ['Model', '模型', 'The model it uses when nothing else is chosen.', '冇揀嘅時候就用呢個模型。'], model_reasoning_effort: ['How long it thinks', '諗幾耐', 'More thinking takes longer and uses more.', '諗耐啲會慢啲同用多啲。'], review_model: ['Model for reviews', '檢查用嘅模型', 'Used by the review command.', '檢查指令會用呢個。'], model_verbosity: ['Length of answers', '答幾長', 'How much it writes.', '佢寫幾多。'], small_model: ['Small model', '細模型', 'For titles and other small work.', '改標題之類嘅小事用。'],
  approval_policy: ['When it asks', '幾時問你', 'When it stops and asks you.', '佢幾時停低問你。'], approvals_reviewer: ['Who answers its questions', '邊個答佢', 'You, or a second model that checks them.', '你，或者第二個模型幫手睇。'], sandbox_mode: ['Where it may write', '可以寫邊度', 'The sandbox around its commands.', '圍住佢啲指令嘅沙盒。'], 'sandbox_workspace_write.network_access': ['Internet inside the folder sandbox', '資料夾沙盒入面上網', 'Commands may reach the internet without asking.', '指令唔使問就可以上網。'], 'sandbox_workspace_write.writable_roots': ['More folders it may write in', '仲可以寫邊啲資料夾', 'Beside the folder of the session.', '除咗工作階段嗰個資料夾之外。'], web_search: ['Search on the web', '上網搵嘢', 'Off, from a stored copy, or live.', '唔准、用存檔，或者即時。'],
  mcp_servers: ['Tool servers', '工具伺服器', 'Easier to change under Tools and helpers.', '喺「工具同幫手」改會易啲。'], mcp: ['Tool servers', '工具伺服器', 'Easier to change under Tools and helpers.', '喺「工具同幫手」改會易啲。'], history: ['History of what you typed', '你打過嘅嘢', 'Kept on this computer.', '存喺呢部電腦。'], permission: ['What it may do without asking', '唔使問可以做咩', 'Allow, ask or refuse, for everything or for each kind of step.', '准許、問咗先，或者拒絕，可以全部一樣或者逐種設定。'],
  share: ['Sharing sessions', '分享工作階段', 'A shared session gets a public page on the internet at the maker of OpenCode.', '分享咗嘅工作階段會喺 OpenCode 公司嗰邊有個公開網頁。'], autoupdate: ['Look for new versions', '搵新版本', 'This app updates its own copy itself.', '呢個程式會自己更新佢嗰份。'], snapshot: ['Its own copies for undo', '佢自己嘅還原備份', 'Beside the copies this app makes.', '呢個程式另外都會留備份。'], features: ['Features on trial', '試驗中嘅功能', 'They can change or go at any time.', '隨時會變或者冇咗。'], notify: ['Program for notices', '通知用嘅程式', 'Started when a turn is over.', '做完一輪就會開。'], theme: ['Colours in the terminal', '終端機嘅顏色', 'The name of a theme.', '配色主題嘅名。'],
};
const CHOICES: Record<string, [string, string]> = { 'on-request': ['When it needs more rights', '要多啲權限嘅時候'], 'on-failure': ['When something failed', '失敗嘅時候'], untrusted: ['Before all but harmless commands', '除咗冇害嘅指令都問'], never: ['Never', '永遠唔問'], 'read-only': ['Nowhere, it only reads', '邊度都唔寫，淨係睇'], 'workspace-write': ['In the folder', '喺資料夾入面'], 'danger-full-access': ['Everywhere, no sandbox', '邊度都得，冇沙盒'], disabled: ['Off', '熄咗'], live: ['Live', '即時'], cached: ['From a stored copy', '用存檔'], allow: ['Go ahead', '做啦'], ask: ['Ask me', '問我'], deny: ['Refuse', '拒絕'], manual: ['Only when I ask', '我叫先做'], auto: ['By itself', '自動'], user: ['You', '你'], low: ['Low', '低'], medium: ['Medium', '中'], high: ['High', '高'], minimal: ['Very low', '好低'], xhigh: ['Very high', '好高'], none: ['None', '冇'] };
const chosen = (v: string) => CHOICES[v] && tp(...CHOICES[v]);
export const wordsFor = (path: string) => { const w = WORDS[path]; return w ? { label: tp(w[0], w[1]), about: w[2] ? tp(w[2], w[3]!) : undefined } : { label: nice(path.split('.').pop()!), about: undefined }; };

/** What a change would open up, in plain words. Those ask for a yes of their own. */
export function risk(path: string[], v: any): string | undefined {
  const k = path.join('.'), all = (x: any): boolean => x === 'allow' || (x && typeof x === 'object' && Object.values(x).some(all));
  if (k === 'approval_policy' && v === 'never') return tp('Codex then never asks, also in the terminal. What its sandbox does not allow simply fails.', 'Codex 之後永遠唔會問，喺終端機都係。沙盒唔准嘅嘢就會失敗。');
  if (k === 'sandbox_mode' && v === 'danger-full-access') return tp('Its commands can then change anything on this computer, also outside the folder. That cannot be taken back here.', '佢啲指令之後可以改呢部電腦任何嘢，資料夾以外都得，喺度還原唔到。');
  if ((k === 'share' && v === 'auto') || (k === 'autoshare' && v === true)) return tp('Every new session then gets a public page on the internet, with all you wrote and what it read.', '之後每個新工作階段都會有個公開網頁，你寫嘅同佢睇過嘅全部喺上面。');
  if (/^permission(\.\*|\.bash|\.edit|\.external_directory)?$/.test(k) && all(v)) return tp('OpenCode then does those steps without asking, also in the terminal. It has no sandbox.', 'OpenCode 之後做呢啲步驟唔會問，喺終端機都係。佢冇沙盒。');
  if (/network_access$/.test(k) && v === true) return tp('Commands can then send what they read to the internet without asking.', '指令之後可以唔問就將睇到嘅嘢傳上網。');
  return undefined;
}

const conf = asked((id, folder) => run<Conf>('conf', { id, folder })), looks = asked((id) => run<Conf>('conf', { id, file: 'look' }));
const drafts = new Map<string, Map<string, { path: string[]; value: any; look: boolean }>>(), draft = () => { const k = `${tool.now} ${tool.folder}`; if (!drafts.has(k)) drafts.set(k, new Map()); return drafts.get(k)!; };
const find = newSearch(), open: Record<Tool, string> = { codex: 'model', opencode: 'model' }; let saving = false;
interface Row { path: string[]; node: Node; look: boolean; label: string; about?: string; words: string; defs: Defs; value: any; known: boolean }
const at = (o: any, p: string[]) => p.reduce((x, k) => x?.[k], o);

/** Each setting as one line. A group whose parts are simple is opened up, so that its parts can be found. */
function rows(c: Conf, look: boolean): Row[] {
  const out: Row[] = [], add = (path: string[], given: Node, known = true) => { const node: Node = /reasoning_effort$/.test(path.at(-1)!) ? { ...given, t: 'c', c: [['none'], ['minimal'], ['low'], ['medium'], ['high'], ['xhigh']] } : given; const w = wordsFor(path.join('.')), k = real(node, c.defs); out.push({ path, node, look, known, label: w.label, about: w.about, defs: c.defs, value: at(c.values, path), words: `${w.label} ${w.about ?? ''} ${path.join('.')} ${says(k)} ${(k.c ?? []).map(([v]) => v).join(' ')}` }); };
  const walk = (path: string[], node: Node) => { const k = real(node, c.defs); if (k.t === 'g' && !k.x && path.length < 4 && Object.keys(k.f ?? {}).length) { for (const [n, f] of Object.entries(k.f!)) walk([...path, n], f); } else add(path, node); };
  for (const [n, f] of Object.entries(c.root.f ?? {})) walk([n], f);
  const missing = (o: any, path: string[], node: Node | undefined) => { const k = real(node, c.defs); for (const [n, v] of Object.entries(o ?? {})) { if (n === '$schema') continue; const next = k.f?.[n]; if (next && real(next, c.defs).t === 'g' && !real(next, c.defs).x && path.length < 3) missing(v, [...path, n], next); else if (!next && !(path.length && k.x)) add([...path, n], { t: 'a' }, false); } }; missing(c.values, [], c.root);
  // What people look for most comes first, then the order of the makers.
  const first = Object.keys(WORDS), rank = (r: Row) => { const i = first.indexOf(r.path.join('.')); return i < 0 ? (real(r.node, c.defs).old ? 999 : 500) : i; };
  return out.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i).map((x) => x.r);
}
const lists = new WeakMap<Conf, Row[]>(), rowsOf = (c: Conf, look: boolean) => { let l = lists.get(c); if (!l) lists.set(c, (l = rows(c, look))); return l; };

async function change(r: Row, v: any) {
  const key = `${r.look ? 'look:' : ''}${r.path.join('\u0000')}`, d = draft(); if (same(v, r.value)) d.delete(key); else {
    const why = v === undefined ? undefined : risk(r.path, v), was = d.get(key); if (why && !same(was?.value, v) && !(await confirm(tp(`Turn that on: ${r.label}?`, `真係要開：${r.label}？`), why, tp('Turn it on', '開啦')))) { redraw(); return; } d.set(key, { path: r.path, value: v, look: r.look }); }
  redraw();
}
async function save() {
  saving = true; redraw(); if (!know.agents.find((a) => a.id === tool.now)?.program) toast(tp(`${NAMES[tool.now]} is fetched first, to try the change with it.`, `會先下載 ${NAMES[tool.now]}，用佢試下個改動。`)); const d = draft(), id = tool.now, folder = tool.folder || undefined;
  try { for (const look of [false, true]) { const l = [...d].filter(([, x]) => x.look === look); if (!l.length) continue; const next = await run<Conf>('conf-set', { id, folder: look ? undefined : folder, file: look ? 'look' : undefined, edits: l.map(([, x]) => ({ key: x.path, value: x.value ?? null })) }); (look ? looks : conf).put(next); for (const [k] of l) d.delete(k); } toast(tp('Saved. A session that is open now takes it up when it starts again.', '儲存咗。而家開緊嘅工作階段要重新開始先會用新設定。')); } catch (e) { toast((e as Error).message, { tone: 'error', timeout: 12_000 }); } finally { saving = false; redraw(); }
}
const value = (v: any) => (v === undefined ? tp('not set', '未設定') : show(v));
const seeChange = (all: Row[]) => openModal((m) => html`<h2>${tp('What will change', '會改啲咩')}</h2><ul class="h-rows small cd-diffs">${[...draft().values()].map((x) => { const r = all.find((y) => y.look === x.look && same(y.path, x.path)); return html`<li><span><strong>${r?.label ?? x.path.join('.')}</strong><small><code>${x.path.join('.')}</code></small></span><span><del>${value(r?.value)}</del><ins>${value(x.value)}</ins></span></li>`; })}</ul><div class="row end">${btn(tp('Close', '閂'), () => m.close())}</div>`, { label: tp('What will change', '會改啲咩') });

interface Old { name: string; at: number; path: string; folder?: string; empty: boolean; size: number }
/** The files as they were before each change, with a way back. */
export function openOlds(done: () => void): void {
  let list: Old[] | undefined; const id = tool.now, m = openModal((me) => html`<h2>${tp('Older versions', '舊版本')}</h2><p class="muted">${tp('Each time something is changed here, the file as it was is kept on this computer. Putting one back keeps the present one too.', '每次喺度改嘢，原本嗰份都會留喺呢部電腦。還原嗰陣，而家嗰份都會留低。')}</p>
    ${!list ? progress() : list.length ? html`<ul class="h-rows small">${list.map((o) => html`<li><span><strong>${formatTime(o.at)}</strong><small class="cut" title=${o.path}>${o.path}${o.empty ? tp(', there was no file', '，嗰陣未有檔案') : ''}</small></span>${btn(tp('Put back', '還原'), () => void run('conf-back', { id, name: o.name }).then(() => { toast(tp('It is as it was.', '變返之前咁。')); me.close(); done(); }, (e) => toast(e.message, { tone: 'error' })), { kind: 'text' })}</li>`)}</ul>` : html`<p>${tp('Nothing was changed from here yet.', '呢度仲未改過嘢。')}</p>`}<div class="row end">${btn(tp('Close', '閂'), () => me.close())}</div>`, { label: tp('Older versions', '舊版本') });
  void run<{ list: Old[] }>('conf-olds', { id }).then((r) => { list = r.list; m.redraw(); }, (e) => { list = []; toast(e.message, { tone: 'error' }); m.redraw(); });
}

/** A mistake in the file, mended here as text. It is only saved when it reads well again. */
function openMend(look: boolean): void {
  const id = tool.now, o = { id, folder: tool.folder || undefined, file: look ? 'look' : undefined }; let text = '', wrong = '', path = '';
  const m = openModal((me) => html`<h2>${tp('Mend the file', '改返好個檔案')}</h2><p class="muted">${path}</p><p class="cd-bad" role="alert">${wrong}</p><label class="plain-field"><span>${tp('What is in it', '入面嘅內容')}</span><textarea class="cd-code" rows="18" spellcheck="false" .value=${text} @input=${(e: Event) => { text = (e.target as HTMLTextAreaElement).value; }}></textarea></label>
    <div class="row end">${btn(tp('Cancel', '取消'), () => me.close(), { kind: 'text' })}${btn(tp('Save', '儲存'), () => void run<Conf>('conf-mend', { ...o, text }).then((r) => { (look ? looks : conf).put(r); me.close(); }, (e) => { wrong = e.message; me.redraw(); }), { important: true })}</div>`, { label: tp('Mend the file', '改返好個檔案') });
  void run<{ path: string; content: string; wrong: string }>('conf-broken', o).then((r) => { ({ path, wrong } = r); text = r.content; m.redraw(); }, (e) => { m.close(); toast(e.message, { tone: 'error' }); });
}

export function settingsView(): TemplateResult {
  const r = conf.get(), two = tool.now === 'opencode' && !tool.folder ? looks.get() : undefined, c = r.v, head = (n: number) => html`<div class="cd-bar">${pickTool()}${searchBox({ state: find, onChange: redraw, id: 'code-settings', label: tp(`Search ${n} settings`, `搵 ${n} 個設定`) })}${pickPlace(() => {})}${btn(tp('Older versions', '舊版本'), () => openOlds(() => { conf.again(); looks.again(); }), { icon: 'history', kind: 'text' })}</div>`;
  if (!c) return html`${head(0)}${r.error ? trouble(r, conf.again) : progress()}`;
  const all = [...rowsOf(c, false), ...(two?.v ? rowsOf(two.v, true) : [])], groups: Group[] = [...GROUPS[tool.now].slice(0, -1), ...(two?.v ? [['terminal', 'palette', () => tp('Look in the terminal', '終端機嘅樣'), /$^/] as Group] : []), GROUPS[tool.now].at(-1)!, ['unknown', 'help', () => tp('Not known yet', '未識嘅'), /$^/]];
  const groupOf = (x: Row) => (x.look ? 'terminal' : !x.known ? 'unknown' : groups.find(([id, , , re]) => id !== 'unknown' && re.test(x.path[0]))?.[0] ?? groups.at(-2)![0]), sorted = new Map<string, Row[]>(); for (const x of all) { const g = groupOf(x); sorted.set(g, [...(sorted.get(g) ?? []), x]); }
  const hit = filterBy(find, all, (x) => x.words, redraw), looking = !!find.text.trim(), d = draft(), now = sorted.has(open[tool.now]) || open[tool.now] === 'unknown' ? open[tool.now] : groups[0][0], shown = looking ? hit.items : sorted.get(now) ?? [], g = groups.find(([id]) => id === now)!;
  const line = (x: Row) => { const w = d.get(`${x.look ? 'look:' : ''}${x.path.join('\u0000')}`), v = w ? w.value : x.value; return row(x.node, v, (n) => void change(x, n), { defs: x.defs, label: x.label, key: `${tool.now}${tool.folder}${x.path.join('.')}`, choices: chosen }, x.path.join('.'), { about: x.about, mark: !!w }); };
  return html`${head(all.length)}
    ${c.wrong || two?.v?.wrong ? html`<p class="cd-bad" role="alert">${c.wrong ?? two?.v?.wrong} ${tp('Nothing can be changed until it is mended, or an older version is put back.', '要改返好，或者還原舊版本，先可以改設定。')} ${btn(tp('Mend it', '改返好佢'), () => openMend(!c.wrong), { icon: 'build' })}</p>` : nothing}
    <div class="cd-sets"><nav class="h-list" aria-label=${tp('Kinds of settings', '設定種類')}><ul>${groups.filter(([id]) => id === 'unknown' || sorted.has(id)).map(([id, , name]) => html`<li class=${!looking && id === now ? 'on' : ''}><a href="#/code/settings" aria-current=${!looking && id === now ? 'true' : nothing} @click=${(e: Event) => { e.preventDefault(); open[tool.now] = id; find.text = ''; redraw(); }}><span>${name()}</span><small>${sorted.get(id)?.length ?? 0}</small></a></li>`)}</ul></nav>
      <div class="cd-main"><section class="card"><h2>${plain() ? nothing : icon(looking ? 'search' : g[1])}${looking ? tp(`${shown.length} found`, `搵到 ${shown.length} 個`) : g[2]()}</h2>
        ${now === 'unknown' && !looking ? html`<p class="muted">${tp('This stands in your file, but the list of this version does not explain it. You can still change it here.', '呢啲喺你個檔案入面，但呢個版本嘅清單冇解釋。你一樣可以喺度改。')}</p>` : nothing}
        ${hit.error ? html`<p class="cd-bad">${hit.error}</p>` : nothing}${shown.slice(0, looking ? 80 : 400).map(line)}${!shown.length ? html`<p class="muted">${looking ? tp('No setting has these words.', '冇設定有呢啲字。') : tp('Nothing here.', '呢度冇嘢。')}</p>` : nothing}
        ${now === 'unknown' && !looking ? btn(tp('Add a setting by its name', '用個名加個設定'), async () => { const n = (await promptText(tp('Its name, with dots between the parts', '佢個名，每部分用點分開')))?.trim(); if (n) { d.set(n.split('.').join('\u0000'), { path: n.split('.'), value: '', look: false }); c.values = { ...c.values }; lists.set(c, [...rowsOf(c, false), { path: n.split('.'), node: { t: 'a' }, look: false, known: false, label: nice(n.split('.').pop()!), words: n, defs: c.defs, value: undefined }]); redraw(); } }, { icon: 'add', kind: 'text' }) : nothing}</section>
        ${d.size ? html`<div class="cd-save" role="status"><span><strong>${tp(`${d.size} ${d.size === 1 ? 'change is' : 'changes are'} not saved`, `${d.size} 個改動未儲存`)}</strong><small>${tool.folder ? tp(`They go into the settings of this folder. The file as it is now is kept.`, '會寫入呢個資料夾嘅設定。而家嗰份檔案會留低。') : tp(`They go into your own ${NAMES[tool.now]} settings, which its terminal uses too. The file as it is now is kept.`, `會寫入你自己嘅 ${NAMES[tool.now]} 設定，佢喺終端機都會用。而家嗰份檔案會留低。`)}</small></span>${btn(tp('See the change', '睇下改咩'), () => seeChange(all), { kind: 'text' })}${btn(tp('Undo', '取消改動'), () => { d.clear(); redraw(); }, { kind: 'text' })}${btn(saving ? tp('Saving…', '儲存緊…') : tp('Save', '儲存'), () => void save(), { icon: 'save', important: true, disabled: saving })}</div>` : nothing}
        <p class="muted">${tp(`${c.path}${c.there ? '' : ', made with the first change'}. The list is for version ${c.version}.`, `${c.path}${c.there ? '' : '，第一次改嗰陣先會整'}。清單係版本 ${c.version} 嘅。`)}${c.for ? tp(` The list for ${c.for} could not be read just now.`, ` 而家讀唔到 ${c.for} 嘅清單。`) : ''} ${tp('Rights and model of a session in this app are chosen in the session itself.', '呢個程式入面嘅工作階段，權限同模型喺工作階段度揀。')}</p></div></div>`;
}
