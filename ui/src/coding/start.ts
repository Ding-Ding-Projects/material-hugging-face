// A new session: who works, where, with which model, and how much it may do alone.
import { nothing, TemplateResult } from 'lit';
import { btn, icon, plain, progress, select, toggle } from '../c';
import { openWho } from '../hub/chat/who';
import { bytes } from '../hub/format';
import type { Chat } from '../hub/chat/store';
import { tp } from '../i18n';
import { redraw } from '../load';
import { pathField } from '../pathfield';
import { toast } from '../ui';
import { html } from '../words';
import { sandboxCard } from './accounts';
import { EFFORTS, LEVELS } from './names';
import { type Agent, know, type Model, NAMES, Refused, type Rights, run, type Tool } from './state';
import { askYolo, type Scope } from './yolo';

export const form: { tool?: Tool; folder?: string; model?: Model; rights?: Rights; text: string; files: string[]; copies: boolean; effort: string; busy: boolean; error: string; needs?: string } = { text: '', files: [], copies: true, effort: '', busy: false, error: '' };
const last = () => know.prefs?.last ?? {};
export const chosen = () => ({ tool: form.tool ?? last().tool ?? 'codex' as Tool, folder: form.folder ?? last().folder ?? '', model: form.model ?? last().model, rights: form.rights ?? (know.prefs && (know.prefs.yolo.always || know.prefs.yolo.folders.includes(form.folder ?? last().folder ?? '')) ? 'yolo' : last().rights ?? 'ask') as Rights });

/** The same choice of models as in the chat, given back the way the desktop side takes it. */
export function pickModel(now: Model | undefined, done: (m: Model) => void): void {
  const c = { model: now?.hub ?? '', here: now?.what, server: undefined, provider: undefined } as unknown as Chat;
  openWho(c, () => { const x = c as any; done(x.here ? { what: x.here, label: String(x.model), context: now?.what ? now.context : undefined } : x.server ? { what: { kind: 'server', url: x.server, model: x.model }, label: String(x.model) } : { hub: x.model + (x.provider && !['fastest', 'auto'].includes(x.provider) ? `:${x.provider}` : ''), label: String(x.model).split('/').pop()! }); redraw(); }, { why: tp('An agent needs a model that can use tools. Larger ones do much better at real work.', '助手要用識用工具嘅模型，真做嘢嘅話大啲嘅好好多。') });
}
export const CONTEXTS: [string, string][] = [['16384', '16k'], ['32768', '32k'], ['65536', '64k'], ['131072', '128k'], ['262144', '256k']];
export const modelWhere = (m: Model): string => (m.own ? tp('through its own account', '用佢自己嘅戶口') : m.hub ? tp('at Hugging Face, uses your credits', '喺 Hugging Face，用你嘅額度') : tp('on this computer', '喺呢部電腦'));

async function begin(): Promise<void> {
  const c = chosen(); if (form.busy) return; let scope: Scope | undefined;
  if (c.rights === 'yolo' && !(know.prefs?.yolo.always || know.prefs?.yolo.folders.includes(c.folder))) { scope = await askYolo(NAMES[c.tool], c.folder); if (!scope) return; }
  form.busy = true; form.error = ''; form.needs = undefined; redraw();
  try {
    const { id } = await run<{ id: string }>('start', { tool: c.tool, folder: c.folder, model: c.model, rights: c.rights, text: form.text, files: form.files, copies: form.copies, effort: form.effort, sure: !!scope, scope });
    if (know.prefs) know.prefs.last = { tool: c.tool, folder: c.folder, model: c.model, rights: c.rights === 'yolo' ? 'ask' : c.rights }; if (scope && scope !== 'session') know.prefs = (await run<{ prefs: typeof know.prefs }>('list')).prefs;
    form.text = ''; form.files = []; form.folder = undefined; form.model = undefined; form.rights = undefined; form.tool = undefined; location.hash = `#/code/${id}`;
  } catch (e) { form.error = (e as Error).message; form.needs = (e as Refused).needs; } finally { form.busy = false; redraw(); }
}

const agentLine = (a: Agent): string => (a.job ? `${tp(a.job.step, { Starting: '開始緊', Downloading: '下載緊', Unpacking: '解壓緊', Checking: '檢查緊', 'Starting it once': '試開一次' }[a.job.step] ?? a.job.step)}${a.job.total ? `, ${bytes(a.job.done)} / ${bytes(a.job.total)}` : ''}` : a.program ? tp(`Version ${a.running} is ready${a.use === 'own' ? ', your own' : ''}`, `版本 ${a.running} 準備好${a.use === 'own' ? '，用你自己嗰個' : ''}`) : a.can ? tp('It is fetched when you start', '你開始嗰陣先下載') : tp('Its maker has none for this computer', '佢冇出呢部電腦用嘅版本'));
export function startView(): TemplateResult {
  const c = chosen(), agent = know.agents.find((a) => a.id === c.tool), ready = !!c.folder && !!c.model && !!form.text.trim() && agent?.can !== false;
  if (!know.ready) return progress();
  return html`<h2 class="cd-title">${tp('New session', '新工作階段')}</h2>
    <section class="card"><h2>${plain() ? nothing : icon('smart_toy')}${tp('Who works', '邊個做')}</h2><div class="cd-two" role="radiogroup" aria-label=${tp('Who works', '邊個做')}>${know.agents.map((a) => html`<button role="radio" aria-checked=${String(a.id === c.tool)} class="cd-pick ${a.id === c.tool ? 'on' : ''}" data-tool=${a.id} ?disabled=${!a.can} @click=${() => { form.tool = a.id; redraw(); }}><strong>${a.name}</strong><span>${tp(`By ${a.maker}, open source under ${a.licence}`, `${a.maker} 出，開源，${a.licence}`)}</span><small>${agentLine(a)}</small></button>`)}</div></section>
    <section class="card"><h2>${plain() ? nothing : icon('folder_open')}${tp('Where and with what', '喺邊度，用咩')}</h2><div class="h-form cd-form">
      ${pathField({ id: 'code-folder', label: tp('Folder it works in', '佢做嘢嘅資料夾'), value: c.folder, kind: 'folder', onChange: (v) => { form.folder = v; redraw(); }, update: redraw })}
      ${know.folders.length ? select(tp('A folder used before', '用過嘅資料夾'), know.folders.includes(c.folder) ? c.folder : '', [['', tp('Choose…', '揀…')], ...know.folders.map((f) => [f, f] as [string, string])], (v) => { if (v) { form.folder = v; redraw(); } }) : nothing}
      <div class="cd-model"><div>${plain() ? nothing : icon(c.model?.hub ? 'cloud' : 'computer')}<span><small>${tp('Model', '模型')}</small><strong>${c.model?.own ? tp(`${NAMES[c.tool]}'s own`, `${NAMES[c.tool]} 自己嗰個`) : c.model?.label ?? tp('None yet', '未揀')}</strong>${c.model ? html`<small>${modelWhere(c.model)}</small>` : nothing}</span></div><div class="row wrap">${btn(c.model ? tp('Another', '第二個') : tp('Choose a model', '揀模型'), () => pickModel(c.model, (m) => { form.model = m; }), { kind: 'tonal', icon: 'swap_horiz' })}${btn(tp(`Use ${NAMES[c.tool]}'s own account`, `用 ${NAMES[c.tool]} 自己嘅戶口`), () => { form.model = { own: true, label: '' }; redraw(); }, { kind: 'text' })}</div></div>
      ${c.tool === 'codex' && c.model?.what ? html`<p class="muted">${tp('A small model often does better with OpenCode. That has tools of its own to edit files, while Codex lets such a model edit only through commands.', '細嘅模型用 OpenCode 通常好啲。佢有自己嘅改檔案工具，而 Codex 只俾呢啲模型用指令去改。')}</p>` : nothing}
      ${c.model?.what ? select(tp('Room for text', '放字嘅空間'), String(c.model.context ?? 32768), CONTEXTS, (v) => { form.model = { ...c.model!, context: Number(v) }; redraw(); }) : nothing}
      ${select(tp('How long it thinks', '諗幾耐'), form.effort, EFFORTS.map(([v, l]) => [v, l()]), (v) => { form.effort = v; redraw(); })}</div>
      ${toggle(tp('Keep a copy of the folder before every turn', '每輪之前留份資料夾備份'), form.copies, (v) => { form.copies = v; redraw(); }, tp('With it every change can be taken back. Parts such as node_modules are left out.', '有備份先可以還原每個改動。好似 node_modules 嗰啲唔會留。'))}</section>
    <section class="card"><h2>${plain() ? nothing : icon('shield')}${tp('What it may do alone', '佢自己可以做啲咩')}</h2><div class="cd-levels" role="radiogroup" aria-label=${tp('What it may do alone', '佢自己可以做啲咩')}>${LEVELS.map((l) => html`<button role="radio" aria-checked=${String(l.id === c.rights)} class="cd-pick ${l.id === c.rights ? 'on' : ''} ${l.id}" data-rights=${l.id} @click=${() => { form.rights = l.id; redraw(); }}>${plain() ? nothing : icon(l.icon)}<span><strong>${l.name()}</strong><small>${l.about(c.tool)}</small></span></button>`)}</div></section>${c.tool === 'codex' && c.rights === 'folder' ? sandboxCard(true) : nothing}
    <section class="card cd-first"><label class="plain-field"><span>${tp('What should be done?', '要做啲咩？')}</span><textarea rows="4" id="code-text" data-no-draft .value=${form.text} @input=${(e: Event) => { const was = !!form.text.trim(); form.text = (e.target as HTMLTextAreaElement).value; if (was !== !!form.text.trim()) redraw(); }} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && ready) { e.preventDefault(); void begin(); } }}></textarea></label>
      ${form.error ? html`<p class="cd-bad" role="alert">${form.error}</p>` : nothing}
      <div class="row wrap">${btn(form.busy ? tp('Starting…', '開始緊…') : tp('Start', '開始'), () => void begin(), { icon: 'play_arrow', important: true, disabled: !ready || form.busy })}${ready || form.busy ? nothing : html`<span class="muted">${!c.folder ? tp('Choose a folder first.', '揀個資料夾先。') : !c.model ? tp('Choose a model first.', '揀個模型先。') : tp('Write what should be done.', '寫低要做啲咩。')}</span>`}</div></section>`;
}
export const failed = (e: unknown) => toast((e as Error).message, { tone: 'error' });
