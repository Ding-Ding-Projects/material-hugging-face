// The configuration of Hugging Face on this computer: every setting its tools read, as a control.
import { canMend } from '../mend';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, select, slider, textField, toggle } from '../c';
import { redraw } from '../load';
import { newSearch, searchBox, filterBy } from '../regex/search-box';
import { card, empty, pageHeader } from '../views/parts';
import { confirm, copy, toast } from '../ui';
import { pathField } from '../pathfield';
import { tp } from '../i18n';
import { hub, Variable, WHY_NO_HUB } from './api';
import { readConfig, state, namespaces } from './state';
import { at } from './format';
import { code } from './form';

const GROUPS: Record<string, [string, string, string]> = { folders: ['Folders', '資料夾', 'folder'], network: ['Network', '網絡', 'lan'], transfer: ['Transfers', '傳送', 'swap_vert'], privacy: ['Privacy', '私隱', 'shield'], libraries: ['Libraries', '函式庫', 'extension'], older: ['Older versions', '舊版本', 'history'], messages: ['Messages', '訊息', 'chat_info'], other: ['Other', '其他', 'more_horiz'], app: ['This app', '呢個程式', 'tune'], export: ['Use elsewhere', '喺其他地方用', 'terminal'] };
const find = newSearch();
const typed = new Map<string, string>(), errors = new Map<string, string>();
let kind = navigator.userAgent.includes('Windows') ? 'powershell' : 'bash', lines = '';
const truthy = (v: string) => ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());

async function set(name: string, value: unknown): Promise<void> {
  const r = await hub()!.setConfig(name, value);
  if (r.ok) { errors.delete(name); typed.delete(name); toast(say('Saved')); } else errors.set(name, r.error ?? '');
  await readConfig();
  lines = await hub()!.configLines(kind);
  redraw();
}

// Either name switches the network off, so both are switched back on here.
canMend('offline', { label: () => say('Turn offline mode off'), run: async (again) => { for (const v of ['HF_HUB_OFFLINE', 'TRANSFORMERS_OFFLINE']) if (truthy(state.config?.variables.find((x) => x.name === v)?.used ?? '1')) await set(v, '0'); again(); } });

const save = (v: Variable) => (typed.has(v.name) && typed.get(v.name) !== v.value ? btn(say('Save'), () => void set(v.name, typed.get(v.name)!.trim()), { kind: 'filled' }) : nothing);
function control(v: Variable): TemplateResult {
  const value = typed.get(v.name) ?? v.value;
  const about = tp(v.en, v.yue);
  const error = errors.get(v.name);
  const changed = v.value !== '';
  const field = () => {
    if (v.type === 'bool') return toggle(v.name, truthy(v.used), (on) => void set(v.name, on === truthy(v.fromEnv || v.default || '') ? '' : on ? '1' : '0'), about, `config-${v.name}`);
    if (v.options) return html`${select(v.name, value, [['', say`Usual value${v.default ? ` (${v.default})` : ''}`], ...v.options.map((o): [string, string] => [o, o])], (x) => void set(v.name, x), `config-${v.name}`)}<p class="help">${about}</p>`;
    if (v.type === 'folder' || v.type === 'file') return html`${pathField({ id: `config-${v.name}`, label: v.name, value, kind: v.type, placeholder: v.default, onChange: (x) => { typed.set(v.name, x); redraw(); }, update: redraw })}<p class="help">${about}</p>${save(v)}`;
    return html`<div class="row">${textField(v.name, value, (x) => { typed.set(v.name, x); redraw(); }, { placeholder: v.default, supporting: about, id: `config-${v.name}`, type: v.type === 'int' ? 'number' : 'text' })}
      ${save(v)}</div>`;
  };
  return html`<li class="h-setting ${changed ? 'changed' : ''}" data-key=${v.name}>${field()}${error ? html`<p class="h-error" role="alert">${error}</p>` : nothing}
    <p class="row wrap muted">${v.fromEnv ? html`<span class="label-chip" title=${v.fromEnv}>${say('Also set in the environment')}</span>` : nothing}${changed ? html`<span class="label-chip lead">${say('Changed here')}</span>${btn(say('Back to usual'), () => { typed.delete(v.name); void set(v.name, ''); }, { kind: 'text' })}` : nothing}</p></li>`;
}
function appPart(): TemplateResult {
  const a = state.config!.app;
  return card(html`${slider(say('Files at the same time'), a.parallel ?? 4, 1, 16, 1, (v) => void set('app.parallel', v), 'config-parallel')}<p class="help">${say('How many files of a repository are fetched at once.')}</p>
    ${select(say('Who pays for model calls'), a.billTo ?? '', [['', say('My own account')], ...namespaces().slice(1).map((n): [string, string] => [n, n]), ...(a.billTo && !namespaces().includes(a.billTo) ? [[a.billTo, a.billTo] as [string, string]] : [])], (v) => void set('app.billTo', v), 'config-bill')}
    <h3>${say('Addresses in use')}</h3><dl class="h-facts">${Object.entries(state.config!.hosts).map(([k, v]) => html`<div><dt>${k}</dt><dd><code>${v}</code></dd></div>`)}</dl>`);
}
function exportPart(): TemplateResult {
  if (!lines) void hub()!.configLines(kind).then((x) => { if (x !== lines) { lines = x; redraw(); } });
  return card(html`<p>${say('What you changed here, as lines for a terminal or a file. Tokens are never part of it.')}</p>${select(say('For'), kind, [['bash', 'Bash, Zsh'], ['powershell', 'PowerShell'], ['cmd', 'Command Prompt'], ['dotenv', '.env'], ['docker', 'Dockerfile']], (v) => { kind = v; lines = ''; redraw(); }, 'config-lines')}
    ${lines ? html`${code(lines, kind === 'docker' ? 'Dockerfile' : kind === 'bash' ? 'a.sh' : 'a.ini')}<div class="row wrap">${btn(say('Copy'), () => copy(lines, 'Lines'), { icon: 'content_copy', kind: 'tonal' })}${btn(say('Save as a file'), () => void hub()!.save(kind === 'dotenv' ? '.env' : `hugging-face.${{ bash: 'sh', powershell: 'ps1', cmd: 'bat', docker: 'dockerfile' }[kind]}`, `${lines}\n`), { kind: 'text' })}</div>` : html`<p class="muted">${say('You have not changed anything yet, so there is nothing to write.')}</p>`}`);
}

export function configView(params: string[]): TemplateResult {
  if (!hub()) return html`${pageHeader(say('Configuration'))}${empty(WHY_NO_HUB, 'desktop_windows')}`;
  const c = state.config;
  if (!c) { void readConfig(); return html`${pageHeader(say('Configuration'))}`; }
  const groups = [...new Set(c.variables.map((v) => v.group)), 'app', 'export'];
  const group = groups.includes(params[0]) ? params[0] : groups[0];
  const found = filterBy(find, c.variables, (v) => `${v.name} ${v.en} ${v.yue}`, redraw);
  const name = (g: string) => (GROUPS[g] ? tp(GROUPS[g][0], GROUPS[g][1]) : g.charAt(0).toUpperCase() + g.slice(1));
  const changed = c.variables.filter((v) => v.value !== '').length;
  return html`${pageHeader(say('Configuration'), say`${c.variables.length} settings of the Hugging Face tools on this computer, ${changed} changed`, btn(say('Reset everything'), async () => { if (await confirm(say('Reset everything?'), say('Every value on this page goes back to its usual one. Downloaded files stay where they are.'), say('Reset'))) { await hub()!.resetConfig(); typed.clear(); errors.clear(); lines = ''; await readConfig(); } }, { kind: 'text', icon: 'restart_alt', disabled: !changed }))}
    ${searchBox({ label: say('Find a setting'), state: find, onChange: redraw, id: 'config-search' })}
    ${find.text ? html`<p class="muted" role="status">${say`${found.items.length} found`}</p><ul class="h-settings card">${found.items.map(control)}</ul>` : html`<nav class="h-tabs">${groups.map((g) => html`<a href=${at('config', g)} class=${g === group ? 'on' : ''} aria-current=${g === group ? 'page' : nothing}>${icon(GROUPS[g]?.[2] ?? 'tune')}<span>${name(g)}</span></a>`)}</nav>
      ${group === 'app' ? appPart() : group === 'export' ? exportPart() : html`<ul class="h-settings card">${c.variables.filter((v) => v.group === group).map(control)}</ul>`}`}`;
}
