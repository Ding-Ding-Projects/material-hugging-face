// Tool servers, helpers, skills, own commands, plug-ins and the standing words of both agents.
import { nothing, TemplateResult } from 'lit';
import { parseDocument } from 'yaml';
import { btn, icon, iconBtn, plain, progress, select, textField } from '../c';
import { tp } from '../i18n';
import { redraw } from '../load';
import { type Modal, openModal } from '../modal';
import { filterBy, newSearch, searchBox } from '../regex/search-box';
import { confirm, toast } from '../ui';
import { html } from '../words';
import { type Defs, field, nice, type Node, real, row } from './fields';
import { asked, type Conf, openOlds, pickPlace, pickTool, risk, tool, trouble, wordsFor } from './settings';
import { NAMES, run, type Tool } from './state';

export interface Note { name: string; path: string; text: string; fields?: Record<string, any>; wrong?: string; more?: number }
interface Notes { kinds: Record<string, Note[]>; new: Record<string, string> }
interface Server { name: string; state: 'on' | 'off' | 'failed' | 'sign-in'; error?: string; tools?: { name: string; about?: string }[]; own?: boolean }
interface Plug { id: string; name: string; title: string; about: string; by?: string; terms?: string; privacy?: string; site?: string; can: string[]; from: string; on: boolean; here: boolean; version?: string }
const conf = asked((id, folder) => run<Conf>('conf', { id, folder })), notes = asked((id, folder) => run<Notes>('notes', { id, folder })), servers = asked((id, folder) => run<{ list: Server[] }>('servers', { id, folder }));
const plugs = asked((_id, folder) => run<{ markets: { name: string; title: string; path?: string; list: Plug[] }[]; errors: string[] }>('plugins', { folder })), hooks = asked((_id, folder) => run<{ list: { key: string; when: string; line: string; from: string; on: boolean; trust: string }[] }>('hooks', { folder }));
const bad = (e: unknown) => toast((e as Error).message, { tone: 'error', timeout: 12_000 }), place = () => tool.folder || undefined, again = () => { conf.again(); notes.again(); servers.again(); };
const write = async (edits: { key: string[]; value: any }[], done?: () => void) => { try { conf.put(await run<Conf>('conf-set', { id: tool.now, folder: place(), edits: edits.map((e) => ({ ...e, value: e.value ?? null })) })); servers.again(); done?.(); } catch (e) { bad(e); } };
const group = () => (tool.now === 'codex' ? 'mcp_servers' : 'mcp');

/** The front of a note, "---" lines with settings, and the words under it. */
export function parts(text: string): { front: Record<string, any>; body: string } { const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text); if (!m) return { front: {}, body: text }; const d = parseDocument(m[1]).toJS(); return { front: d && typeof d === 'object' ? d : {}, body: text.slice(m[0].length) }; }
/** Writes changed settings back and leaves the others, and what a person noted beside them, as they are. */
export function join(text: string, front: Record<string, any>, body: string): string {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text), d = parseDocument(m?.[1] ?? ''), was = (m ? d.toJS() : {}) ?? {};
  for (const k of new Set([...Object.keys(was), ...Object.keys(front)])) if (front[k] === undefined) d.delete(k); else if (JSON.stringify(front[k]) !== JSON.stringify(was[k])) d.set(k, front[k]);
  const s = Object.values(front).some((v) => v !== undefined) ? `---\n${d.toString({ lineWidth: 0 }).trimEnd()}\n---\n` : ''; return s + body;
}
const S: Node = { t: 's' }, need = (d?: string): Node => ({ t: 's', must: 1, d });
/** The settings a kind of note can have. Those of a helper come from the maker's own list. */
function shape(kind: string, c: Conf | undefined): { node: Node; defs: Defs; body: string } {
  if (kind === 'skill') return { node: { t: 'g', f: { name: need(), description: need(), license: S, compatibility: S, metadata: { t: 'm', x: S } }, x: { t: 'a' } }, defs: {}, body: tp('What it should know or do', '佢要識或者做啲咩') };
  if (kind === 'command') { const n = c && real(real(c.root, c.defs).f?.command, c.defs).x; const f = { ...(n && real(n, c.defs).f) }; delete f.template; return { node: tool.now === 'codex' ? { t: 'g', f: { description: S, 'argument-hint': S }, x: { t: 'a' } } : { t: 'g', f, x: { t: 'a' } }, defs: c?.defs ?? {}, body: tp('What is sent. $ARGUMENTS stands for what is typed after it.', '會送出嘅內容。$ARGUMENTS 即係後面打嘅嘢。') }; }
  const agent = c && c.defs.AgentConfig, f = { ...agent?.f }; delete f.prompt; return { node: { t: 'g', f, x: { t: 'a' } }, defs: c?.defs ?? {}, body: tp('Its instructions', '佢嘅指示') };
}
const HELPER: Node = { t: 'g', f: { description: need(), model: S, model_reasoning_effort: { t: 'c', c: [['minimal'], ['low'], ['medium'], ['high'], ['xhigh']] }, sandbox_mode: { t: 'c', c: [['read-only'], ['workspace-write'], ['danger-full-access']] }, nickname_candidates: { t: 'l', i: S } }, x: { t: 'a' } };
const TITLES: Record<string, () => string> = { helper: () => tp('Helper', '幫手'), skill: () => tp('Skill', '技能'), command: () => tp('Own command', '自己嘅指令') };

function editNote(kind: string, n?: Note): void {
  const id = tool.now, folder = place(), codex = id === 'codex' && kind === 'helper', c = conf.get().v, sh = codex ? { node: HELPER, defs: {}, body: tp('Its instructions', '佢嘅指示') } : shape(kind, c), first = codex ? { front: { ...n?.fields }, body: n?.fields?.developer_instructions ?? '' } : parts(n?.text ?? '');
  let name = n?.name ?? '', front: Record<string, any> = first.front, body = first.body, error = '', busy = false; if (codex) { delete front.name; delete front.developer_instructions; }
  const send = async () => {
    const why = Object.entries(front).map(([k, v]) => risk(k === 'permission' ? ['permission'] : [k], v)).find(Boolean); if (why && !(await confirm(tp('That gives it a lot of trust', '咁樣好信佢喎'), why, tp('Save it so', '照儲存')))) return;
    if (kind === 'skill' && !front.name) front = { name: name.split('/').pop(), ...front }; busy = true; error = ''; m.redraw();
    try { await run('note-set', { id, folder, kind, name, fresh: !n, ...(codex ? { fields: { name, ...front, developer_instructions: body } } : { text: join(n?.text ?? '', front, body) }) }); m.close(); notes.again(); } catch (e) { error = (e as Error).message; busy = false; m.redraw(); }
  };
  const m: Modal = openModal((me) => html`<h2>${n ? n.name : tp(`New: ${TITLES[kind]().toLowerCase()}`, `新${TITLES[kind]()}`)}</h2>${n?.wrong ? html`<p class="cd-bad">${n.wrong}</p>` : nothing}
    <div class="h-form cd-form">${n ? nothing : textField(tp('Name, with small letters and hyphens', '名，用細楷同連字號'), name, (v) => { name = v.trim(); }, { id: 'note-name' })}
    ${field(sh.node, front, (v) => { front = v ?? {}; me.redraw(); }, { defs: sh.defs, label: '', key: `note.${kind}` })}
    ${textField(sh.body, body, (v) => { body = v; }, { multiline: true, rows: 10, id: 'note-body' })}</div>${n?.more ? html`<p class="muted">${tp(`Its folder holds ${n.more} more files. They stay as they are.`, `佢個資料夾仲有 ${n.more} 個檔案，唔會郁。`)}</p>` : nothing}
    ${error ? html`<p class="cd-bad" role="alert">${error}</p>` : nothing}<p class="muted cut">${n?.path ?? notes.get().v?.new[kind]}</p>
    <div class="row end wrap">${n ? btn(tp('Remove', '刪除'), async () => { if (!(await confirm(tp(`Remove ${n.name}?`, `刪除 ${n.name}？`), tp('It is kept with the older versions, so it can be put back.', '會留喺舊版本度，可以還原。'), tp('Remove', '刪除')))) return; await run('note-drop', { id, folder, kind, name: n.name }).then(() => { me.close(); notes.again(); }, bad); }, { icon: 'delete', kind: 'text' }) : nothing}${btn(tp('Cancel', '取消'), () => me.close(), { kind: 'text' })}${btn(busy ? tp('Saving…', '儲存緊…') : tp('Save', '儲存'), () => void send(), { important: true, disabled: busy })}</div>`, { label: TITLES[kind](), className: 'sheet cd-wide' });
}

/** A tool server: a program on this computer, or an address on the internet. */
function editServer(name?: string, now: Record<string, any> = {}): void {
  const codex = tool.now === 'codex', c = conf.get().v!, node = real(real(c.root, c.defs).f?.[group()], c.defs).x!; let called = name ?? '', far = codex ? !!now.url : now.type === 'remote', v: Record<string, any> = { ...now }, all = false, error = '';
  const line = () => (codex ? [v.command, ...(v.args ?? [])] : v.command ?? []).filter(Boolean).map((x: string) => (/\s/.test(x) ? `"${x}"` : x)).join(' '), setLine = (s: string) => { const w = [...s.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]); v = codex ? { ...v, command: w[0], args: w.slice(1) } : { ...v, type: 'local', command: w }; };
  const env = codex ? 'env' : 'environment', headers = codex ? 'http_headers' : 'headers', turn = (to: boolean) => { far = to; const { command, args, env: _e, environment, cwd, url, http_headers, headers: _h, bearer_token_env_var, oauth, ...rest } = v; v = { ...rest, ...(codex ? {} : { type: to ? 'remote' : 'local' }) }; };
  const send = async () => { if (!/^[\w.-]{1,60}$/.test(called)) { error = tp('Give it a name of letters, numbers and hyphens.', '改個得字母、數字同連字號嘅名。'); m.redraw(); return; } if (far ? !/^https?:\/\//.test(v.url ?? '') : !line()) { error = far ? tp('Type its address.', '打佢個地址。') : tp('Type the program that starts it.', '打開佢要用嘅程式。'); m.redraw(); return; }
    if (!name && !(await confirm(tp(`Add ${called}?`, `加 ${called}？`), far ? tp(`${NAMES[tool.now]} will send it what the model asks for. Only use one you trust.`, `${NAMES[tool.now]} 會將模型要嘅嘢送過去。淨係用你信得過嘅。`) : tp(`${NAMES[tool.now]} will start this on your computer with every session: ${line()}`, `${NAMES[tool.now]} 每個工作階段都會喺你部電腦開：${line()}`), tp('Add it', '加入')))) return;
    const clean = Object.fromEntries(Object.entries({ ...(codex ? {} : { type: far ? 'remote' : 'local' }), ...v }).filter(([, x]) => x !== undefined)); await write([{ key: [group(), called], value: clean }], () => m.close()); };
  const m: Modal = openModal((me) => { const put = (k: string, x: any) => { v = { ...v, [k]: x }; me.redraw(); }, w = { defs: c.defs, key: `mcp.${called}` }; return html`<h2>${name ?? tp('New tool server', '新工具伺服器')}</h2><p class="muted">${tp('A tool server gives the agent more to work with, such as a database or a website.', '工具伺服器會俾個助手多啲嘢用，例如資料庫或者網站。')}</p>
    <div class="h-form cd-form">${name ? nothing : textField(tp('Name', '名'), called, (x) => { called = x.trim(); })}
    ${select(tp('Where it runs', '喺邊度行'), far ? 'far' : 'here', [['here', tp('A program on this computer', '呢部電腦嘅程式')], ['far', tp('An address on the internet', '網上地址')]], (x) => { turn(x === 'far'); me.redraw(); })}
    ${far ? html`${textField(tp('Address', '地址'), v.url ?? '', (x) => { v = { ...v, url: x || undefined }; }, { placeholder: 'https://' })}<h3>${tp('Headers it is sent', '送過去嘅標頭')}</h3>${field({ t: 'm', x: S }, v[headers], (x) => put(headers, x), { ...w, label: tp('Headers', '標頭') })}` : html`${textField(tp('Program and what follows it', '程式同後面嘅嘢'), line(), setLine, { placeholder: 'npx -y some-server' })}<h3>${tp('Values it is given', '俾佢嘅設定值')}</h3>${field({ t: 'm', x: S }, v[env], (x) => put(env, x), { ...w, label: tp('Values', '設定值') })}`}
    ${all ? field(real(node, c.defs).t === 'o' ? real(node, c.defs).o![far ? 1 : 0] : node, v, (x) => { v = x ?? {}; me.redraw(); }, { ...w, label: '' }) : btn(tp('Show every setting of it', '顯示全部設定'), () => { all = true; me.redraw(); }, { kind: 'text', icon: 'tune' })}</div>
    ${error ? html`<p class="cd-bad" role="alert">${error}</p>` : nothing}<div class="row end wrap">${name ? btn(tp('Remove', '刪除'), () => void write([{ key: [group(), name], value: undefined }], () => me.close()), { icon: 'delete', kind: 'text' }) : nothing}${btn(tp('Cancel', '取消'), () => me.close(), { kind: 'text' })}${btn(tp('Save', '儲存'), () => void send(), { important: true })}</div>`; }, { label: tp('Tool server', '工具伺服器'), className: 'sheet cd-wide' });
}
const line = (ic: string, title: string, about: string | TemplateResult, end: unknown) => html`<li>${plain() ? nothing : icon(ic)}<span><strong>${title}</strong><small>${about}</small></span><div class="row">${end}</div></li>`;
const sw = (label: string, on: boolean, set: (v: boolean) => void) => (plain() ? html`<input type="checkbox" aria-label=${label} .checked=${on} @change=${(e: Event) => set((e.target as HTMLInputElement).checked)}>` : html`<md-switch aria-label=${label} ?selected=${on} @change=${(e: Event) => set((e.target as any).selected)}></md-switch>`);
const add = (go: () => void, what: string) => btn(tp('Add', '加'), go, { icon: 'add', kind: 'tonal', title: what });
const card = (ic: string, title: string, about: string, end: unknown, inside: unknown) => html`<section class="card"><div class="row sb wrap"><h2>${plain() ? nothing : icon(ic)}${title}</h2>${end}</div><p class="muted">${about}</p>${inside}</section>`;

function serverCard(c: Conf): TemplateResult {
  const l = Object.entries(c.values[group()] ?? {}) as [string, any][], live = servers.get(), of = (n: string) => live.v?.list.find((s) => s.name === n), others = live.v?.list.filter((s) => !l.some(([n]) => n === s.name)) ?? [];
  const state = (s?: Server) => (!s ? (live.error ? tp('not looked at', '未睇過') : tp('looking', '睇緊')) : s.state === 'on' ? tp(`connected${s.tools ? `, ${s.tools.length} ${s.tools.length === 1 ? 'tool' : 'tools'}` : ''}`, `連咗${s.tools ? `，${s.tools.length} 個工具` : ''}`) : s.state === 'sign-in' ? tp('wants a sign-in', '要登入') : s.state === 'off' ? tp('off', '熄咗') : s.error ?? tp('did not start', '開唔到'));
  return card('extension', tp('Tool servers', '工具伺服器'), tp('More the agent can use, such as a database or a website. Looking at them starts them.', '俾個助手多啲嘢用，例如資料庫或者網站。睇佢哋嘅狀態會開咗佢哋。'), add(() => editServer(), tp('Add a tool server', '加工具伺服器')), html`${live.error ? html`<p class="cd-bad">${live.error}</p>` : nothing}<ul class="h-rows small cd-tools">${l.map(([n, v]) => { const s = of(n); return line(v.url ? 'public' : 'terminal', n, s?.tools?.length ? html`<details><summary>${state(s)}</summary>${s.tools.map((t) => html`<div><code>${t.name}</code> ${(t.about ?? '').split('\n')[0].slice(0, 160)}</div>`)}</details>` : state(s), html`${s?.state === 'sign-in' ? btn(tp('Sign in', '登入'), () => void run('server-in', { id: tool.now, name: n, folder: place() }).then(() => toast(tp('Its page opens in your browser. Look at the tool servers again after that.', '會喺瀏覽器開佢個版。搞掂之後再睇多次工具伺服器。')), bad)) : nothing}${iconBtn('edit', tp(`Change ${n}`, `改 ${n}`), () => editServer(n, v))}${sw(tp(`Use ${n}`, `用 ${n}`), v.enabled !== false, (on) => void write([{ key: [group(), n, 'enabled'], value: on ? undefined : false }]))}`); })}${others.map((s) => line('extension', s.name, tp(`${state(s)}, comes from another file or a plug-in`, `${state(s)}，由第二個檔案或者外掛嚟`), nothing))}</ul>${!l.length && !others.length ? html`<p>${tp('None yet.', '未有。')}</p>` : nothing}`);
}
function noteCard(kind: string, ic: string, title: string, about: string, c: Conf | undefined, l: Note[]): TemplateResult {
  const codexSkills: any[] = c?.values.skills?.config ?? [], off = (n: Note) => (tool.now === 'codex' ? kind === 'skill' && codexSkills.some((x) => (x.path === n.path || x.name === (parts(n.text).front.name ?? n.name)) && x.enabled === false) : kind === 'helper' && (parts(n.text).front.disable === true || c?.values.agent?.[n.name]?.disable === true));
  const can = (tool.now === 'codex' && kind === 'skill') || (tool.now === 'opencode' && kind === 'helper');
  const set = (n: Note, on: boolean) => (tool.now === 'codex' ? write([{ key: ['skills', 'config'], value: [...codexSkills.filter((x) => x.path !== n.path), ...(on ? [] : [{ path: n.path, enabled: false }])] }]) : run('note-set', { id: tool.now, folder: place(), kind, name: n.name, text: ((p) => join(n.text, { ...p.front, disable: on ? undefined : true }, p.body))(parts(n.text)) }).then(() => notes.again(), bad));
  const built = kind === 'helper' && tool.now === 'opencode' ? ['build', 'plan', 'general', 'explore'].filter((b) => !l.some((n) => n.name === b)) : [];
  return card(ic, title, about, add(() => editNote(kind), tp(`Add: ${title}`, `加：${title}`)), html`<ul class="h-rows small cd-tools">${built.map((b) => line(ic, nice(b), { build: tp('The usual one. May change files.', '平時嗰個，可以改檔案。'), plan: tp('Thinks first and changes nothing.', '諗咗先，唔會改嘢。'), general: tp('Takes a part of the work off another one.', '幫第二個做一部分。'), explore: tp('Looks things up quickly.', '好快咁搵嘢。') }[b]!, html`${iconBtn('edit', tp(`Change ${b}`, `改 ${b}`), () => editBuilt(b))}${sw(tp(`Use ${b}`, `用 ${b}`), c?.values.agent?.[b]?.disable !== true, (on) => void write([{ key: ['agent', b, 'disable'], value: on ? undefined : true }]))}`))}
    ${l.map((n) => line(ic, kind === 'command' ? `/${n.name}` : n.name, n.wrong ?? String(n.fields?.description ?? parts(n.text).front.description ?? n.text.split('\n').find((x) => x.trim() && !x.startsWith('---')) ?? '').slice(0, 160), html`${iconBtn('edit', tp(`Change ${n.name}`, `改 ${n.name}`), () => editNote(kind, n))}${can ? sw(tp(`Use ${n.name}`, `用 ${n.name}`), !off(n), (on) => void set(n, on)) : nothing}`))}</ul>${!l.length && !built.length ? html`<p>${tp('None yet.', '未有。')}</p>` : nothing}`);
}
/** One that comes with OpenCode: its settings stand in the settings file. */
function editBuilt(b: string): void {
  const c = conf.get().v!, node = c.defs.AgentConfig; let v: Record<string, any> = { ...c.values.agent?.[b] };
  openModal((m) => html`<h2>${nice(b)}</h2><p class="muted">${tp('It comes with OpenCode. What is set here counts instead of its usual way.', '佢係 OpenCode 自帶嘅。喺度設定咗嘅會代替佢平時嗰套。')}</p>${field(node, v, (x) => { v = x ?? {}; m.redraw(); }, { defs: c.defs, label: '', key: `agent.${b}` })}<div class="row end">${btn(tp('Cancel', '取消'), () => m.close(), { kind: 'text' })}${btn(tp('Save', '儲存'), async () => { const why = risk(['permission'], v.permission); if (why && !(await confirm(tp('That gives it a lot of trust', '咁樣好信佢喎'), why, tp('Save it so', '照儲存')))) return; await write([{ key: ['agent', b], value: Object.keys(v).length ? v : undefined }], () => m.close()); }, { important: true })}</div>`, { label: nice(b), className: 'sheet cd-wide' });
}

const words = new Map<string, string>();
function standing(n: Notes): TemplateResult {
  const key = `${tool.now} ${tool.folder}`, was = n.kinds.rules[0]?.text ?? '', now = words.get(key) ?? was;
  return html`<section class="card cd-words"><h2>${plain() ? nothing : icon('edit_note')}${tp('Standing words', '長期指示')}</h2><p class="muted">${tool.folder ? tp('What it should always know in this folder. Everyone who works in the folder shares them.', '喺呢個資料夾佢成日都要知嘅嘢。喺呢度做嘢嘅人都會用到。') : tp('What it should always know, in every folder.', '喺所有資料夾佢成日都要知嘅嘢。')}</p>${textField(tp('Standing words', '長期指示'), now, (v) => { const changed = (v !== was) !== (now !== was); words.set(key, v); if (changed) redraw(); }, { multiline: true, rows: 6, id: 'code-rules' })}<p class="muted cut">${n.new.rules}</p><div class="row end">${btn(tp('Save', '儲存'), () => void run('note-set', { id: tool.now, folder: place(), kind: 'rules', text: words.get(key) ?? '' }).then(() => { words.delete(key); toast(tp('Saved.', '儲存咗。')); notes.again(); }, bad), { icon: 'save', disabled: now === was })}</div></section>`;
}

const find = newSearch(); let store = false;
function plugCard(c: Conf): TemplateResult {
  const about = tp('A plug-in brings code of its maker, which runs with every session.', '外掛會帶佢作者嘅程式碼入嚟，每個工作階段都會行。');
  if (tool.now === 'opencode') { const l: any[] = c.values.plugin ?? [], name = (p: any) => (Array.isArray(p) ? p[0] : p); return card('widgets', tp('Plug-ins', '外掛'), about, nothing, html`<ul class="h-rows small cd-tools">${l.map((p, i) => line('widgets', name(p), /^(file:|\.|\/|[A-Za-z]:)/.test(name(p)) ? tp('A file on this computer', '呢部電腦嘅檔案') : tp('From npm', '由 npm 嚟'), iconBtn('delete', tp(`Remove ${name(p)}`, `刪除 ${name(p)}`), () => void write([{ key: ['plugin'], value: l.length > 1 ? l.filter((_x, n) => n !== i) : undefined }]))))}</ul>${addPlug(l)}`); }
  const r = plugs.get(), all = r.v?.markets.flatMap((m) => m.list.map((p) => ({ ...p, market: m }))) ?? [], here = all.filter((p) => p.here), hit = filterBy(find, all.filter((p) => !p.here), (p) => `${p.title} ${p.about} ${p.by ?? ''}`, redraw);
  const put = async (p: (typeof all)[0], on: boolean) => { if (on && !(await confirm(tp(`Add ${p.title}?`, `加 ${p.title}？`), [tp(`By ${p.by ?? 'somebody not named'}. It can bring tool servers, skills and commands, and it runs with every session.`, `作者：${p.by ?? '冇寫名'}。佢可以帶工具伺服器、技能同指令入嚟，每個工作階段都會行。`), p.terms ? tp(`Its terms: ${p.terms}`, `佢嘅條款：${p.terms}`) : ''].filter(Boolean).join(' '), tp('Add it', '加入')))) return; await run('plugin-set', { plugin: p.id, name: p.name, market: { name: p.market.name, path: p.market.path }, on }).then((v) => { plugs.put(v as any); servers.again(); }, bad); };
  return card('widgets', tp('Plug-ins', '外掛'), about, btn(store ? tp('Hide the shop', '收埋清單') : tp('Look for more', '搵多啲'), () => { store = !store; redraw(); }, { icon: 'search', kind: 'text' }), !r.v ? (r.error ? html`<p class="cd-bad">${r.error}</p>` : progress()) : html`<ul class="h-rows small cd-tools">${here.map((p) => line('widgets', p.title, p.about, btn(tp('Remove', '刪除'), () => void put(p, false), { kind: 'text' })))}</ul>${!here.length ? html`<p>${tp('None yet.', '未有。')}</p>` : nothing}
    ${store ? html`${searchBox({ state: find, onChange: redraw, label: tp(`Search ${all.length} plug-ins`, `搵 ${all.length} 個外掛`), id: 'code-plugs' })}<ul class="h-rows small cd-tools cd-shop">${hit.items.slice(0, 40).map((p) => line('widgets', p.title, `${p.about}${p.by ? tp(` By ${p.by}.`, `　作者：${p.by}。`) : ''}`, btn(tp('Add', '加'), () => void put(p, true))))}</ul>` : nothing}`);
}
let plugName = ''; const addPlug = (l: any[]) => html`<div class="row cd-add">${textField(tp('Name on npm, or a file', 'npm 上面嘅名，或者檔案'), plugName, (v) => { const was = !!plugName.trim(); plugName = v; if (was !== !!v.trim()) redraw(); })}${btn(tp('Add', '加'), async () => { const n = plugName.trim(); if (!(await confirm(tp(`Add ${n}?`, `加 ${n}？`), tp('OpenCode fetches it and runs its code on this computer with every session. Only add one you trust.', 'OpenCode 會下載佢，每個工作階段都喺呢部電腦行佢嘅程式碼。淨係加你信得過嘅。'), tp('Add it', '加入')))) return; plugName = ''; await write([{ key: ['plugin'], value: [...l, n] }]); }, { icon: 'add', disabled: !plugName.trim() })}</div>`;
function hookCard(c: Conf): TemplateResult {
  const r = hooks.get(), node = real(c.root, c.defs).f?.hooks; return card('webhook', tp('Hooks', '掛鈎'), tp('Programs that start by themselves at a moment of a session, such as before each command.', '喺工作階段某啲時刻自動開嘅程式，例如每句指令之前。'), btn(tp('Change', '改'), () => { let v = c.values.hooks; openModal((m) => html`<h2>${tp('Hooks', '掛鈎')}</h2><p class="muted">${tp('Each one runs on this computer with your rights. Only add what you trust.', '每個都會用你嘅權限喺呢部電腦行。淨係加你信得過嘅。')}</p>${node ? field(node, v, (x) => { v = x; m.redraw(); }, { defs: c.defs, label: '', key: 'hooks' }) : nothing}<div class="row end">${btn(tp('Cancel', '取消'), () => m.close(), { kind: 'text' })}${btn(tp('Save', '儲存'), () => void write([{ key: ['hooks'], value: v }], () => { m.close(); hooks.again(); }), { important: true })}</div>`, { label: tp('Hooks', '掛鈎'), className: 'sheet cd-wide' }); }, { icon: 'edit', kind: 'text' }),
    !r.v ? (r.error ? html`<p class="cd-bad">${r.error}</p>` : progress()) : r.v.list.length ? html`<ul class="h-rows small cd-tools">${r.v.list.map((h) => line('webhook', nice(h.when), html`<code>${h.line}</code>${h.trust === 'untrusted' || h.trust === 'modified' ? tp(' Codex runs it only after you trust it there.', ' Codex 要你喺嗰度話信佢先會行。') : ''}`, nothing))}</ul>` : html`<p>${tp('None yet.', '未有。')}</p>`);
}

export function toolsView(): TemplateResult {
  const c = conf.get(), n = notes.get(), codex = tool.now === 'codex', head = html`<div class="cd-bar">${pickTool()}${pickPlace(() => {})}<span class="grow"></span>${btn(tp('Older versions', '舊版本'), () => openOlds(again), { icon: 'history', kind: 'text' })}${btn(tp('Read them again', '再讀一次'), again, { icon: 'refresh', kind: 'text' })}</div>`;
  if (!c.v || !n.v) return html`${head}${c.error || n.error ? trouble(c.error ? c : n, again) : progress()}`;
  const k = n.v.kinds; return html`${head}<div class="cd-cards">${serverCard(c.v)}
    ${noteCard('skill', 'menu_book', tp('Skills', '技能'), tp('Know-how it takes out when a task fits.', '做到啱嘅嘢就會攞出嚟用嘅知識。'), c.v, k.skill ?? [])}
    ${noteCard('helper', 'smart_toy', tp('Helpers', '幫手'), tp('A helper is a second worker with its own model, words and rights.', '幫手係第二個做嘢嘅，有自己嘅模型、指示同權限。'), c.v, k.helper ?? [])}
    ${k.command ? noteCard('command', 'terminal', tp('Own commands', '自己嘅指令'), tp('Type / and the name in a session.', '喺工作階段打 / 同個名。'), c.v, k.command) : nothing}
    ${plugCard(c.v)}${codex ? hookCard(c.v) : nothing}${standing(n.v)}</div>`;
}
export { row, wordsFor };
export type { Tool };
