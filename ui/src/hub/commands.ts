// Every hf command as a form. The list comes from Hugging Face's own reference (scripts/read-cli.mjs).
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, chip, icon, select, textField } from '../c';
import { load, redraw } from '../load';
import { copy } from '../ui';
import { t, tp } from '../i18n';
import { newSearch, searchBox, filterBy } from '../regex/search-box';
import { empty, pageHeader } from '../views/parts';
import { pathField } from '../pathfield';
import { hub, WHY_NO_HUB } from './api';
import { code } from './form';
import { at } from './format';
import { runList, startProgram } from './programs';

export interface Arg { name: string; needed: boolean; many: boolean; help: string }
export interface Opt { flag: string; short?: string; no?: string; type: 'yes' | 'choice' | 'number' | 'text'; choices?: string[]; help: string; needed?: boolean }
export interface Cmd { name: string; about: string; usage: string; args: Arg[]; opts: Opt[]; examples: string[]; json?: boolean }
type Filled = Record<string, string>;
const search = newSearch();
let area = '', cwd = '';
const filled = new Map<string, Filled>();
const quote = (s: string) => (/^[\w./:=@%+,-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
/** What these do has a place of its own in the app, since they print a token, ask for one, or are called by another program. */
const ELSEWHERE: Record<string, [() => string, string?]> = {
  'auth token': [() => tp('The app never shows a token again. Accounts are kept on the Account page.', '呢個程式唔會再顯示 token。戶口喺「帳戶」頁。'), '#/account'], 'auth login': [() => tp('Sign in on the Account page.', '喺「帳戶」頁登入。'), '#/account'], 'auth switch': [() => tp('Choose the account in use on the Account page.', '喺「帳戶」頁揀用邊個戶口。'), '#/account'],
  'lfs-multipart-upload': [() => tp('Git calls this one by itself for large files. There is nothing to press.', 'Git 傳大檔嗰陣會自己叫佢，唔使撳。')], update: [() => tp('The app uses the hf you put on this computer, or else fetches the version it was tested with. One of your own is updated the way you installed it.', '呢個程式會用你部機自己裝嘅 hf；冇嘅話就攞試過嘅版本。自己裝嗰個，用返裝嗰陣嘅方法更新。')],
};

/** The words of the command: name, options, then the parts without a name. One line of a box is one word. */
export function commandArgs(c: Cmd, v: Filled): string[] {
  const out = c.name.split(' '), lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  for (const o of c.opts) {
    const x = v[o.flag] ?? '';
    if (!x) continue;
    if (o.type === 'yes') out.push(x === 'no' && o.no ? o.no : o.flag);
    else if (o.type === 'text') for (const l of lines(x)) out.push(o.flag, l); // a line of its own is the option given once more
    else out.push(o.flag, x.trim());
  }
  const rest = c.args.map((a) => (v[`arg:${a.name}`] ?? '').trim());
  let last = rest.length; while (last && !rest[last - 1]) last--;
  const words = c.args.slice(0, last).flatMap((a, i) => (a.many ? lines(rest[i]) : [rest[i]]));
  if (words.some((w) => /^-./.test(w)) && !c.args.at(-1)?.many) out.push('--');
  return [...out, ...words];
}
export const lacking = (c: Cmd, v: Filled): string[] => {
  const given = c.args.map((a) => !!(v[`arg:${a.name}`] ?? '').trim()), last = given.lastIndexOf(true);
  return [...c.args.filter((a, i) => !given[i] && (a.needed || i < last)).map((a) => a.name), ...c.opts.filter((o) => o.needed && !(v[o.flag] ?? '').trim()).map((o) => o.flag)];
};
/** Puts one of the examples into the form, as far as its parts are known. */
export function fromExample(c: Cmd, line: string): Filled {
  const words = [...line.replace(/^hf\s+/, '').matchAll(/"([^"]*)"|'([^']*)'|((?:[^\s"']+|"[^"]*"|'[^']*')+)/g)].map((m) => m[1] ?? m[2] ?? m[3].replace(/["']/g, '')).slice(c.name.split(' ').length);
  const v: Filled = {}, free: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i] === '--' && !(free.length && c.args.at(-1)?.many)) { free.push(...words.slice(i + 1)); break; }
    const m = /^(--?[\w-]+)(?:=(.*))?$/.exec(words[i]), o = m && c.opts.find((x) => x.flag === m[1] || x.no === m[1] || x.short === m[1]);
    if (o && !(free.length && c.args.at(-1)?.many)) { if (o.type === 'yes') v[o.flag] = o.no === m![1] ? 'no' : 'yes'; else { const x = m![2] ?? words[++i] ?? ''; v[o.flag] = v[o.flag] ? `${v[o.flag]}\n${x}` : x; } } else free.push(words[i]);
  }
  c.args.forEach((a, i) => { const x = a.many ? free.slice(i) : free.slice(i, i + 1); if (x.length) v[`arg:${a.name}`] = x.join('\n'); });
  return v;
}

const isPath = (n: string) => /^(LOCAL_PATH|LOCAL_FOLDER|--local-dir|--cache-dir|SCRIPT)$/.test(n);
function box(id: string, label: string, help: string, v: Filled, many: boolean): TemplateResult {
  const set = (x: string) => { v[id] = x; redraw(); }, name = `cli-${id.replace(/\W+/g, '-')}`;
  if (isPath(id.replace('arg:', ''))) return pathField({ id: name, label, value: v[id] ?? '', kind: /SCRIPT/.test(id) ? 'file' : 'folder', onChange: set, update: redraw });
  return textField(label, v[id] ?? '', set, { id: name, supporting: help, ...(many ? { multiline: true, rows: 2 } : {}) });
}
function form(c: Cmd): TemplateResult {
  if (!filled.has(c.name)) filled.set(c.name, {});
  const v = filled.get(c.name)!, need = lacking(c, v), args = commandArgs(c, v), line = ['hf', ...args].map(quote).join(' '), terminal = ELSEWHERE[c.name], shell = /^(jobs|spaces) ssh$/.test(c.name);
  const many = (o: Opt) => /Can be|multiple|repeat|one or more|Glob patterns|E\.g\. --|\bSet (secret )?environment|labels?\b/i.test(o.help);
  const first = c.opts.filter((o) => o.needed || v[o.flag]), rest = c.opts.filter((o) => !first.includes(o));
  const field = (o: Opt) => { const label = `${o.flag}${o.needed ? ' *' : ''}`, id = `cli-${o.flag}`; return html`<div>${o.type === 'yes' ? select(label, v[o.flag] ?? '', [['', say('Not set')], ['yes', say('Yes')], ...(o.no ? [['no', say('No')] as [string, string]] : [])], (x) => { v[o.flag] = x; redraw(); }, id) : o.type === 'choice' ? select(label, v[o.flag] ?? '', [['', say('Not set')], ...o.choices!.map((x): [string, string] => [x, x])], (x) => { v[o.flag] = x; redraw(); }, id) : o.type === 'number' ? textField(label, v[o.flag] ?? '', (x) => { v[o.flag] = x; redraw(); }, { type: 'number', id }) : box(o.flag, label, many(o) ? say('One on each line') : '', v, many(o))}<small class="muted h-theirs">${o.help}</small></div>`; };
  return html`<section class="card h-op" aria-label=${c.name}><div class="row sb wrap"><h2><code>hf ${c.name}</code></h2><a class="h-out" href="https://huggingface.co/docs/huggingface_hub/package_reference/cli" target="_blank" rel="noopener">${say('Reference')}${icon('open_in_new')}</a></div><p class="h-said-by">${c.about}</p>
    ${c.args.length ? html`<div class="h-fields">${c.args.map((a) => html`<div>${box(`arg:${a.name}`, `${a.name}${a.needed ? ' *' : ''}`, a.many ? say('One on each line') : '', v, a.many)}<small class="muted h-theirs">${a.help}</small></div>`)}</div>` : nothing}
    ${first.length ? html`<div class="h-fields">${first.map(field)}</div>` : nothing}
    ${rest.length ? html`<details class="h-more"><summary>${say`${rest.length} more choices`}</summary><div class="h-fields">${rest.map(field)}</div></details>` : nothing}
    ${c.examples.length ? html`<details class="h-more"><summary>${say('Examples')}</summary><ul class="h-rows small">${c.examples.map((e) => html`<li><button class="h-link f1" @click=${() => { filled.set(c.name, fromExample(c, e)); redraw(); }}><code>${e}</code></button></li>`)}</ul></details>` : nothing}
    ${code(line, 'a.sh')}
    ${/upload|download|sync|cp|extensions|skills|sql/.test(c.name) ? pathField({ id: 'cli-cwd', label: say('Folder it runs in'), value: cwd, kind: 'folder', onChange: (x) => { cwd = x.trim(); redraw(); }, update: redraw }) : nothing}
    <div class="row wrap">${btn(say('Run it here'), () => void startProgram({ kind: 'hf', args, command: c.name, cwd: cwd || undefined, title: `hf ${c.name}`, place: `hf:${c.name}` }), { icon: 'play_arrow', important: true, disabled: !hub() || !!need.length || !!terminal, why: !hub() ? WHY_NO_HUB : terminal ? terminal[0]() : need.length ? say`Still needed: ${need.join(', ')}` : undefined })}${btn(t('action.copy'), () => void copy(line, 'Command'), { kind: 'tonal', icon: 'content_copy' })}${Object.keys(v).length ? btn(say('Empty the form'), () => { filled.delete(c.name); redraw(); }, { kind: 'text' }) : nothing}</div>
    ${terminal ? html`<p>${terminal[0]()} ${terminal[1] ? html`<a class="h-link" href=${terminal[1]}>${tp('Go there', '去嗰度')}</a>` : nothing}</p>` : nothing}${shell ? html`<p class="muted">${tp('It opens here: write a line below, and what the shell says stands above it. Programs that draw a whole screen, such as an editor, do not work in it. Your ssh key has to be known to Hugging Face.', '佢會喺度開：喺下面打一行，shell 講嘅嘢就喺上面。要成個畫面畫嘢嘅程式，好似編輯器，喺度用唔到。Hugging Face 要識得你條 ssh 鎖匙。')}</p>` : nothing}
    ${c.json && !terminal ? html`<p class="muted">${say('It uses the account in use here. A command that only looks runs at once, and anything else is asked about first.')}</p>` : nothing}</section>${runList(`hf:${c.name}`)}`;
}

const GROUP_ICON: Record<string, string> = { auth: 'key', billing: 'payments', buckets: 'inventory_2', cache: 'cached', collections: 'collections_bookmark', cp: 'content_copy', datasets: 'database', discussions: 'forum', download: 'download', endpoints: 'dns', env: 'info', extensions: 'extension', jobs: 'terminal', models: 'deployed_code', papers: 'article', repos: 'folder', 'resource-groups': 'group', sandbox: 'science', skills: 'school', spaces: 'widgets', sync: 'sync', update: 'system_update_alt', upload: 'upload', version: 'info', webhooks: 'webhook' };
/** Every group with its commands in it, so that the whole program can be seen at once. */
function groups(l: Cmd[]): TemplateResult {
  const by = new Map<string, Cmd[]>();
  for (const c of l) { const g = c.name.split(' ')[0]; by.set(g, [...(by.get(g) ?? []), c]); }
  return by.size ? html`<ul class="h-grid small h-groups">${[...by].map(([g, cs]) => html`<li class="card" data-key=${g}><h2>${icon(GROUP_ICON[g] ?? 'terminal')}<code>hf ${g}</code><small>${cs.length}</small></h2>${cs.length === 1 && cs[0].name === g ? html`<p><a href=${at('commands', g)}>${cs[0].about.split('\n')[0]}</a></p>` : html`<p class="h-words">${cs.map((c) => html`<a href=${at('commands', c.name)} title=${c.about.split('\n')[0]}>${c.name.slice(g.length + 1) || g}</a>`)}</p>`}</li>`)}</ul>` : empty(say('Nothing matches.'), 'search_off');
}

export function commandsView(params: string[]): TemplateResult {
  return load('cli', async () => (await import('./cli.json')).default as Cmd[], (all) => {
    const areas = [...new Set(all.map((c) => c.name.split(' ')[0]))].filter((a) => all.filter((c) => c.name.split(' ')[0] === a).length > 1);
    const { items } = filterBy(search, area ? all.filter((c) => c.name.split(' ')[0] === area) : all, (c) => `hf ${c.name} ${c.about}`, redraw), c = all.find((x) => x.name === params[0]);
    return html`${pageHeader(say('Commands'), say`All ${all.length} commands of hf, Hugging Face's own program. It is fetched the first time you run one.`)}
      <div class="h-split"><div class="h-side">${searchBox({ label: say('Find a command'), state: search, onChange: redraw, id: 'cli-search' })}
        <div class="row wrap h-chips" role="group" aria-label=${say('Groups')}>${chip(say('All'), !area, () => { area = ''; redraw(); })}${areas.map((a) => chip(a, area === a, () => { area = area === a ? '' : a; redraw(); }))}</div><p class="muted" role="status">${say`${items.length} found`}</p>
        <ul class="h-list">${items.map((x) => html`<li><a class=${c === x ? 'on' : ''} aria-current=${c === x ? 'true' : nothing} href=${at('commands', x.name)}><span class="f1"><strong>${x.name}</strong><small>${x.about.split('\n')[0]}</small></span></a></li>`)}</ul></div>
      <div class="h-main">${c ? form(c) : params[0] ? empty(say('That command is not in the list.'), 'search_off') : groups(items)}</div></div>`;
  });
}
