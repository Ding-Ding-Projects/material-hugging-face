// Every command of both agents as a form. The list comes from the programs' own help.
import { nothing, TemplateResult } from 'lit';
import { btn, icon, iconBtn, plain, progress, select, textField, toggle } from '../c';
import { count } from '../hub/format';
import { hub } from '../hub/api';
import { tp } from '../i18n';
import { redraw } from '../load';
import { filterBy, newSearch, searchBox } from '../regex/search-box';
import { confirm, copy, formatTime, toast } from '../ui';
import { html } from '../words';
import { nice } from './fields';
import { asked, pickPlace, pickTool, tool, trouble } from './settings';
import { NAMES, type Refused, run, safe, type Tool } from './state';

export interface Option { flags: string[]; about: string; takes?: string; choices?: [string, string?][]; many?: boolean; v?: string }
export interface Cmd { name?: string; about: string; args: { name: string; about: string; many?: boolean; must?: boolean }[]; options: Option[]; commands: Cmd[]; common?: Option[] }
export interface Run { id: string; tool: Tool; line: string; folder: string; state: 'running' | 'done' | 'failed' | 'stopped'; code?: number; at: number; took?: number; output?: string; link?: string }
interface List { version: string; commands: Cmd; slash: [string, string][] }
const list = asked((id) => run<List>('cmds', { id }));
/** Those that open a screen of their own in a terminal. What they do has a place in this app. */
const HERE: Record<string, [string, string, string]> = {
  'codex ': ['#/code/new', 'Start a session', '開工作階段'], 'codex agents': ['#/code', 'See the sessions', '睇工作階段'], 'codex resume': ['#/code', 'Open a session', '打開工作階段'], 'codex fork': ['#/code', 'Open a session and copy it', '打開工作階段再抄一份'], 'codex login': ['#/code/accounts', 'Sign in under Accounts', '喺「戶口」登入'], 'codex logout': ['#/code/accounts', 'Sign out under Accounts', '喺「戶口」登出'], 'codex update': ['#/code/accounts', 'Update under Accounts', '喺「戶口」更新'], 'codex app-server': ['#/code', 'This app uses it by itself', '呢個程式會自己用佢'],
  'opencode ': ['#/code/new', 'Start a session', '開工作階段'], 'opencode attach': ['#/code', 'See the sessions', '睇工作階段'], 'opencode providers login': ['#/code/accounts', 'Sign in under Accounts', '喺「戶口」登入'], 'opencode providers logout': ['#/code/accounts', 'Sign out under Accounts', '喺「戶口」登出'], 'opencode upgrade': ['#/code/accounts', 'Update under Accounts', '喺「戶口」更新'], 'opencode mcp add': ['#/code/tools', 'Add it under Tools and helpers', '喺「工具同幫手」加'], 'opencode agent create': ['#/code/tools', 'Make it under Tools and helpers', '喺「工具同幫手」整'], 'opencode acp': ['#/code', 'For editors that start it themselves', '俾編輯器自己開嘅'],
};
export const flat = (c: Cmd, at: string[] = []): { words: string[]; c: Cmd }[] => [...(at.length ? [{ words: at, c }] : []), ...c.commands.flatMap((s) => flat(s, [...at, s.name!]))];
const find = newSearch(), now: Record<Tool, string> = { codex: 'doctor', opencode: 'stats' };
interface Form { args: string[]; options: Record<string, string[]>; more: boolean; run?: string }
const forms = new Map<string, Form>(), formOf = (k: string): Form => { let f = forms.get(k); if (!f) forms.set(k, (f = { args: [], options: {}, more: false })); return f; };
export const runs = new Map<string, Run>(); let all: Run[] | undefined;
/** Asked for again whenever the desktop side tells of one. */
export function heardRun(id: string): void { void run<Run>('cmd-read', { run: id }).then((r) => { runs.set(id, r); redraw(); }, () => {}); all = undefined; }
const opts = (f: Form) => Object.entries(f.options).flatMap(([flag, l]) => l.filter((v) => v !== '').map((value) => ({ flag, value })));
const typed = (words: string[], f: Form) => [tool.now, ...words, ...opts(f).flatMap(({ flag, value }) => (value === '\u0001' ? [flag] : [flag, value])), ...f.args.filter(Boolean)].map((x) => (/^[\w./:=@,+-]+$/.test(x) ? x : `"${x.replaceAll('"', '\\"')}"`)).join(' ');

async function go(words: string[], f: Form, sure = false): Promise<void> {
  const o = opts(f).map((x) => (x.value === '\u0001' ? { flag: x.flag } : x));
  try { const r = await run<Run>('cmd-run', { id: tool.now, words, args: f.args, options: o, folder: tool.folder || undefined, sure }); f.run = r.id; runs.set(r.id, r); all = undefined; redraw(); } catch (e) {
    if ((e as Refused).needs !== 'sure') return void toast((e as Error).message, { tone: 'error', timeout: 12_000 });
    const trust = o.some((x) => /dangerously|yolo|^--auto$|sandbox/.test(x.flag)); if (await confirm(tp('Really run it?', '真係要行？'), `${typed(words, f)} ${trust ? tp('With this it never asks, and its commands can change anything on this computer. That cannot be taken back here.', '咁樣佢永遠唔會問，佢啲指令可以改呢部電腦任何嘢，喺度還原唔到。') : tp('It changes or removes something for good.', '佢會永久改或者刪除嘢。')}`, tp('Run it', '行'))) await go(words, f, true);
  }
}
function optionField(o: Option, f: Form): TemplateResult {
  const flag = o.flags[0], l = f.options[flag] ?? [], set = (v: string[]) => { f.options[flag] = v; redraw(); }, name = `${nice(flag.replace(/^-+/, ''))} (${flag})`;
  if (!o.takes) return toggle(name, l[0] === '\u0001', (v) => set(v ? ['\u0001'] : []), o.about);
  if (o.choices) return html`<div>${select(name, l[0] ?? '', [['', o.v ? tp(`As usual: ${o.v}`, `跟平時：${o.v}`) : tp('Not set', '未設定')], ...o.choices.map(([v, d]) => [v, d ? `${v}: ${d}` : v] as [string, string])], (v) => set(v ? [v] : []))}<small class="muted" lang="en">${o.about}</small></div>`;
  const many = o.many ? [...l, ''] : [l[0] ?? '']; return html`<div>${many.map((v, i) => textField(i ? `${name} ${i + 1}` : name, v, (x) => { const was = !!many[i]; const next = [...many]; next[i] = x; f.options[flag] = next.filter((y, n) => y !== '' || n < next.length - 1); if (o.many && was !== !!x) redraw(); }, { type: /number|COUNT/.test(o.takes!) ? 'number' : 'text', placeholder: o.v ?? (/string|number|array/.test(o.takes!) ? undefined : o.takes) }))}<small class="muted" lang="en">${o.about}</small></div>`;
}
function answerCard(id: string): TemplateResult {
  const r = runs.get(id); if (!r) { heardRun(id); return progress(); } const text = safe(`run ${r.id}`, r.output ?? '');
  return html`<section class="card" aria-live="polite"><div class="row sb wrap"><h2>${plain() ? nothing : icon(r.state === 'running' ? 'hourglass_top' : r.state === 'done' ? 'check_circle' : 'error')}${{ running: tp('Running', '行緊'), done: tp('Answer', '答案'), failed: tp(`It ended with an error${r.code ? ` (${r.code})` : ''}`, `出咗錯${r.code ? `（${r.code}）` : ''}`), stopped: tp('Stopped', '停咗') }[r.state]}</h2><div class="row">${r.state === 'running' ? btn(tp('Stop', '停'), () => void run('cmd-stop', { run: r.id }), { icon: 'stop' }) : html`${btn(tp('Copy', '複製'), () => void copy(text), { icon: 'content_copy', kind: 'text' })}${btn(tp('Save', '儲存'), () => void hub()!.save('answer.txt', text), { icon: 'save', kind: 'text' })}`}</div></div>${r.state === 'running' ? progress() : nothing}<pre class="cd-out" tabindex="0">${text || (r.state === 'running' ? '' : tp('It said nothing.', '佢冇講嘢。'))}</pre>${r.link && r.state === 'running' ? html`<a class="h-pill" href=${r.link} target="_blank" rel="noopener">${tp('Open the address it gave', '打開佢俾嘅地址')}</a>` : nothing}<p class="muted"><code>${r.line}</code>, ${formatTime(r.at)}${r.took ? tp(`, took ${(r.took / 1000).toFixed(1)} s`, `，用咗 ${(r.took / 1000).toFixed(1)} 秒`) : ''}</p></section>`;
}

export function commandsView(): TemplateResult {
  const r = list.get(), v = r.v, cmds = v ? flat(v.commands) : [], head = html`<div class="cd-bar">${pickTool()}${searchBox({ state: find, onChange: redraw, label: tp(`Search ${count(cmds.length + (v?.slash.length ?? 0))} commands`, `搵 ${count(cmds.length + (v?.slash.length ?? 0))} 個指令`), id: 'code-cmds' })}${pickPlace(() => {})}</div>`;
  if (!v) return html`${head}${r.error ? trouble(r, list.again) : progress()}`;
  const hit = filterBy(find, cmds, (x) => `${x.words.join(' ')} ${x.c.about}`, redraw), slash = filterBy(find, v.slash, (x) => `/${x[0]} ${x[1]}`, redraw), key = now[tool.now], one = cmds.find((x) => x.words.join(' ') === key) ?? cmds[0], words = one.words, c = one.c, f = formOf(`${tool.now} ${words.join(' ')}`), here = HERE[`${tool.now} ${words.join(' ')}`], group = c.commands.length > 0 && !c.args.length && !c.options.length;
  if (!all) { all = []; void run<{ list: Run[] }>('cmd-runs').then((x) => { all = x.list; redraw(); }, () => {}); }
  const lacks = c.args.some((a, i) => a.must && !f.args[i]?.trim());
  return html`${head}<div class="cd-sets"><nav class="h-list" aria-label=${tp('Commands', '指令')}><ul>${hit.items.map((x) => { const k = x.words.join(' '); return html`<li class=${k === words.join(' ') ? 'on' : ''}><a href="#/code/commands" aria-current=${k === words.join(' ') ? 'true' : nothing} @click=${(e: Event) => { e.preventDefault(); now[tool.now] = k; redraw(); }}><span><code>${k}</code><small lang="en">${x.c.about}</small></span></a></li>`; })}</ul>
      ${slash.items.length ? html`<h3>${tp('Inside a session', '喺工作階段入面')}</h3><ul>${slash.items.map(([n, about]) => html`<li><a href="#/code"><span><code>/${n}</code><small lang="en">${about}</small></span></a></li>`)}</ul>` : nothing}</nav>
    <div class="cd-main"><section class="card"><h2>${plain() ? nothing : icon('terminal')}<code>${words.join(' ')}</code></h2><p lang="en">${c.about}</p>${here ? html`<p><a class="h-pill" href=${here[0]}>${tp(here[1], here[2])}</a></p>` : nothing}
      ${group ? html`<p class="muted">${tp('Choose one of the commands under it.', '揀佢下面其中一個指令。')}</p>` : html`<div class="cd-opts">${c.args.map((a, i) => html`<div>${textField(`${nice(a.name.replace(/[^\w-]+/g, ' '))}${a.must ? tp(', needed', '，必填') : ''}`, a.many ? f.args.slice(i).join(' ') : f.args[i] ?? '', (x) => { const was = lacks; if (a.many) f.args = [...f.args.slice(0, i), ...x.split(/\s+/)]; else f.args[i] = x; if (was !== c.args.some((b, n) => b.must && !f.args[n]?.trim())) redraw(); }, { multiline: /prompt|message/i.test(a.name) })}<small class="muted" lang="en">${a.about}</small></div>`)}${c.options.map((o) => optionField(o, f))}</div>
      <details class="cd-deep" ?open=${f.more} @toggle=${(e: Event) => { f.more = (e.target as HTMLDetailsElement).open; }}><summary>${plain() ? nothing : icon('keyboard_arrow_down')}${tp('Options every command has', '每個指令都有嘅選項')}</summary><div class="cd-opts">${(v.commands.common ?? []).map((o) => optionField(o, f))}</div></details>
      <p><code>${typed(words, f)}</code></p><div class="row wrap">${btn(tp('Run', '行'), () => void go(words, f), { icon: 'play_arrow', important: true, disabled: lacks || (f.run ? runs.get(f.run)?.state === 'running' : false) })}${btn(tp('Copy the command', '複製指令'), () => void copy(typed(words, f)), { icon: 'content_copy', kind: 'text' })}${Object.keys(f.options).length || f.args.length ? btn(tp('Empty the form', '清空'), () => { forms.delete(`${tool.now} ${words.join(' ')}`); redraw(); }, { kind: 'text' }) : nothing}</div>`}</section>
      ${f.run ? answerCard(f.run) : nothing}
      ${all.length ? html`<section class="card"><h2>${plain() ? nothing : icon('history')}${tp('Run before', '之前行過')}</h2><ul class="h-rows small">${all.slice(0, 12).map((x) => html`<li><span><strong><code>${x.line}</code></strong><small>${formatTime(x.at)}, ${{ running: tp('running', '行緊'), done: tp('done', '做完'), failed: tp('failed', '失敗'), stopped: tp('stopped', '停咗') }[x.state]}</small></span>${iconBtn('visibility', tp(`See what ${x.line} said`, `睇 ${x.line} 講咩`), () => { f.run = x.id; heardRun(x.id); })}</li>`)}</ul></section>` : nothing}
      <p class="muted">${tp(`Read from the help of ${NAMES[tool.now]} ${v.version}. A command runs here without a terminal, in the folder chosen above.`, `由 ${NAMES[tool.now]} ${v.version} 自己嘅說明讀返嚟。指令喺度行，唔使終端機，會用上面揀嘅資料夾。`)}</p></div></div>`;
}
