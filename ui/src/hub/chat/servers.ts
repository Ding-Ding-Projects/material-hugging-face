// Tool servers: programs on this computer or addresses on the web that give a chat more tools.
// They run in the app's main process; this keeps the list, and the forms to change it.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../../words';
import { btn, chip, icon, iconBtn, progress, textField, toggle } from '../../c';
import { pathField } from '../../pathfield';
import { openModal } from '../../modal';
import { redraw } from '../../load';
import { confirm, toast } from '../../ui';
import { t } from '../../i18n';
import { empty } from '../../views/parts';
import { hub, ServerTool, ToolServer, WHY_NO_HUB } from '../api';

let list: ToolServer[] = [], asked = false;
const tools = new Map<string, ServerTool[]>(), waiting = new Set<string>();

export function toolServers(): ToolServer[] {
  if (!asked && hub()) { asked = true; void readServers(); }
  return list;
}
export async function readServers(): Promise<void> { list = (await hub()?.mcpList()) ?? []; redraw(); }

/** Tools get the name of their server in front, so two servers may have tools of the same name. */
export const toolName = (server: string, tool: string): string => `${server}__${tool}`.replace(/[^\w-]/g, '_').slice(0, 64);
export function serverTool(name: string): { server: ToolServer; tool: ServerTool } | undefined {
  for (const server of list) for (const tool of tools.get(server.name) ?? []) if (toolName(server.name, tool.name) === name) return { server, tool };
  return undefined;
}
export const serverSpecs = (names: string[]): any[] => names.flatMap((n) => (tools.get(n) ?? []).map((x) => ({ type: 'function', function: { name: toolName(n, x.name), description: x.description, parameters: x.parameters } })));

/** Starts the servers a chat uses. Returns what went wrong, or nothing. */
export async function wake(names: string[]): Promise<string> {
  if (!asked) { asked = true; await readServers(); }
  const answers = await Promise.all(names.map(async (n) => {
    waiting.add(n); redraw();
    const r = list.some((s) => s.name === n) ? await hub()!.mcpTools(n) : { ok: false, error: say('It is no longer in the list.') } as { ok: false; error: string };
    waiting.delete(n);
    if (r.ok) { tools.set(n, (r as { tools: ServerTool[] }).tools); return ''; }
    tools.delete(n);
    return say`The tool server ${n} did not start: ${r.error ?? ''}`;
  }));
  await readServers();
  return answers.filter(Boolean).join(' ');
}

interface Draft { name: string; kind: 'http' | 'program'; url: string; account: boolean; command: string; args: string; env: { name: string; value: string | null }[]; trusted: boolean }
const toDraft = (s?: ToolServer): Draft => ({ name: s?.name ?? '', kind: s?.kind ?? 'http', url: s?.url ?? '', account: !!s?.account, command: s?.command ?? '', args: (s?.args ?? []).join('\n'), env: (s?.names ?? []).map((name) => ({ name, value: null })), trusted: !!s?.trusted });
const forHub = (url: string) => { try { const u = new URL(url); return u.hostname === 'huggingface.co' || u.hostname.endsWith('.hf.space'); } catch { return false; } };

/** Reads the settings other programs use: { "mcpServers": { name: { command, args, env } or { url } } } */
export function fromSettings(text: string): Draft[] {
  const d = JSON.parse(text), all = d.mcpServers ?? d.servers ?? d;
  return Object.entries(all as Record<string, any>).filter(([, s]) => s && (s.command || s.url)).map(([name, s]) => ({ ...toDraft(), name: name.replace(/[^\w-]+/g, '-').replace(/^[-_]+/, '').slice(0, 32) || 'server', kind: s.url ? 'http' as const : 'program' as const, url: s.url ?? '', command: s.command ?? '', args: (s.args ?? []).join('\n'), env: Object.entries(s.env ?? {}).map(([k, v]) => ({ name: k, value: String(v) })) }));
}

async function keep(d: Draft, before?: string): Promise<string> {
  if (d.kind === 'program') {
    const line = [d.command, ...d.args.split('\n').filter(Boolean)].join(' ');
    if (!(await confirm(say`Let this app start "${line.slice(0, 200)}"?`, say('It is a program and runs with your rights on this computer: it can read, change and send your files. Add only programs you trust.'), say('Allow')))) return ' ';
  }
  const r = await hub()!.mcpSave({ name: d.name.trim(), kind: d.kind, url: d.url.trim(), account: d.account, command: d.command, args: d.args.split('\n').filter((x) => x !== ''), env: Object.fromEntries(d.env.filter((x) => x.name.trim()).map((x) => [x.name.trim(), x.value])), trusted: d.trusted }, before);
  if (!r.ok) return r.error ?? say('That did not work');
  tools.delete(before ?? d.name);
  await readServers();
  return '';
}

export function editServer(s?: ToolServer, given?: Draft): void {
  const d = given ?? toDraft(s);
  let error = '', busy = false;
  const m = openModal((modal) => {
    const go = async () => { busy = true; modal.redraw(); error = await keep(d, s?.name); busy = false; if (error) { error = error.trim(); modal.redraw(); } else { modal.close(); toast(say('Saved')); void wake([d.name.trim()]); } };
    const set = (f: () => void) => { f(); modal.redraw(); };
    return html`<div class="sheet-head"><h2>${s ? say`Change ${s.name}` : say('Add a tool server')}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => modal.close()}>×</button></div>
      <div class="row wrap h-chips">${chip(say('An address'), d.kind === 'http', () => set(() => { d.kind = 'http'; }))}${chip(say('A program on this computer'), d.kind === 'program', () => set(() => { d.kind = 'program'; }))}</div>
      ${textField(say('Name'), d.name, (v) => set(() => { d.name = v; }), { id: 'mcp-name', supporting: say('Letters, numbers, - and _') })}
      ${d.kind === 'http' ? html`${textField(say('Address'), d.url, (v) => set(() => { d.url = v; }), { id: 'mcp-url', placeholder: 'https://huggingface.co/mcp' })}
        ${forHub(d.url) ? toggle(say('Use my Hugging Face account'), d.account, (v) => set(() => { d.account = v; }), say('Your token is sent to this address. The author of a Space can read what is sent to it.')) : nothing}` : html`
        ${pathField({ id: 'mcp-command', label: say('Program'), value: d.command, kind: 'file', placeholder: 'npx', onChange: (v) => { d.command = v; modal.redraw(); }, update: () => modal.redraw() })}
        ${textField(say('What to pass to it'), d.args, (v) => set(() => { d.args = v; }), { id: 'mcp-args', multiline: true, rows: 3, supporting: say('One on each line') })}
        <h3>${say('Values it needs')}</h3>${d.env.map((x, i) => html`<div class="row">${textField(say('Name'), x.name, (v) => set(() => { x.name = v; }), { id: `mcp-env-${i}` })}${textField(say('Value'), x.value ?? '', (v) => set(() => { x.value = v; }), { id: `mcp-value-${i}`, type: 'password', placeholder: x.value === null ? say('Kept as it was') : '' })}${iconBtn('close', say('Leave this one out'), () => set(() => { d.env.splice(i, 1); }))}</div>`)}
        ${btn(say('Add a value'), () => set(() => { d.env.push({ name: '', value: '' }); }), { icon: 'add', kind: 'text' })}`}
      ${toggle(say('Run its tools without asking'), d.trusted, (v) => set(() => { d.trusted = v; }), say('When this is off, every call waits for your yes'))}
      ${error ? html`<p class="h-error" role="alert">${error}</p>` : nothing}${busy ? progress() : nothing}
      <div class="row end">${btn(t('action.cancel'), () => modal.close(), { kind: 'text' })}${btn(say('Save'), () => void go(), { kind: 'filled', disabled: busy || !d.name.trim() || !(d.kind === 'http' ? d.url.trim() : d.command.trim()), why: say('Fill in the name and where it is') })}</div>`;
  }, { label: say('Tool server'), className: 'sheet' });
  void m;
}

function bringIn(): void {
  let text = '', error = '';
  openModal((m) => html`<div class="sheet-head"><h2>${say('Bring in servers from another program')}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => m.close()}>×</button></div>
    <p>${say('Paste the part named "mcpServers" from its settings. Each one is shown to you before it is added.')}</p>
    ${textField('JSON', text, (v) => { text = v; m.redraw(); }, { multiline: true, rows: 9, id: 'mcp-json', placeholder: '{ "mcpServers": { "files": { "command": "npx", "args": ["-y", "…"] } } }' })}
    ${error ? html`<p class="h-error" role="alert">${error}</p>` : nothing}
    <div class="row end">${btn(say('Look at them'), () => { try { const all = fromSettings(text); if (!all.length) throw new Error(say('No server was found in it.')); m.close(); for (const d of all.reverse()) editServer(undefined, d); } catch (e) { error = (e as Error).message; m.redraw(); } }, { kind: 'tonal', disabled: !text.trim(), why: say('Paste something first') })}</div>`, { label: say('Bring in servers from another program'), className: 'sheet' });
}

/** The list of servers, for the Agents page. */
export function serversPart(): TemplateResult {
  if (!hub()) return empty(WHY_NO_HUB, 'desktop_windows');
  const all = toolServers();
  return html`<p class="muted">${say('A tool server gives a chat more tools: your files, a browser, a database or a Space. This uses the Model Context Protocol.')}</p>
    <div class="row wrap">${btn(say('Add a tool server'), () => editServer(), { icon: 'add', important: true })}${all.some((s) => s.url === 'https://huggingface.co/mcp') ? nothing : btn(say('Add the one of Hugging Face'), () => editServer(undefined, { ...toDraft(), name: 'hugging-face', url: 'https://huggingface.co/mcp', account: true }), { icon: 'deployed_code', kind: 'tonal' })}${btn(say('Bring in servers from another program'), bringIn, { icon: 'upload', kind: 'text' })}</div>
    ${all.length ? html`<ul class="h-stack">${all.map((s) => html`<li class="card" data-key=${s.name}><div class="row"><span class="h-shape type-dataset">${icon(s.kind === 'http' ? 'public' : 'terminal')}</span><span class="f1"><strong>${s.name}</strong><small class="muted"><code>${s.url ?? [s.command, ...(s.args ?? [])].join(' ')}</code></small></span>
      <span class="badge ${s.running ? 'state-running' : s.problem ? 'state-error' : ''}">${waiting.has(s.name) ? say('Starting') : s.running ? say('Running') : s.problem ? say('Did not work') : say('Not running')}</span>
      ${s.running ? iconBtn('stop', say('Stop it'), async () => { await hub()!.mcpStop(s.name); await readServers(); }) : iconBtn('play_arrow', say('Start it'), () => void wake([s.name]))}${iconBtn('edit', say`Change ${s.name}`, () => editServer(s))}${iconBtn('delete', say`Delete ${s.name}`, async () => { await hub()!.mcpRemove(s.name); tools.delete(s.name); await readServers(); })}</div>
      ${s.problem && !s.running ? html`<p class="h-error" role="alert">${s.problem}</p>` : nothing}${s.kept ? nothing : html`<p class="muted">${say('Its values are kept only until the app closes, because this computer offers no safe place for them.')}</p>`}
      ${tools.get(s.name)?.length ? html`<details><summary>${say`${tools.get(s.name)!.length} tools`}</summary><ul class="h-rows small">${tools.get(s.name)!.map((x) => html`<li>${icon(x.reads ? 'visibility' : 'handyman')}<span class="f1"><strong>${x.title}</strong><small>${x.description}</small></span></li>`)}</ul></details>` : nothing}</li>`)}</ul>` : empty(say('No tool servers yet.'), 'extension')}`;
}
