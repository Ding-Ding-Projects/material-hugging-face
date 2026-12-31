// Claude and Codex on this computer, working with models chosen here. One press does all of it, and
// each step shows how far it is. The rest of the app stays free while it runs.
import { nothing, TemplateResult } from 'lit';
import { html } from '../../words';
import { t, tp } from '../../i18n';
import { btn, icon, iconBtn, plain, select, toggle } from '../../c';
import { load, redraw, refresh } from '../../load';
import { askBridge, canAct, WHY_NO_BRIDGE } from '../../bridge';
import { confirm, record, toast } from '../../ui';
import { provide } from '../../workbar';
import { zh } from '../../cantonese';
import { get, hub } from '../../hub/api';
import { me } from '../../hub/state';
import { bytes, count } from '../../hub/format';
import { head, note, panel, seg } from './parts';

type Source = 'hub' | 'ollama' | 'server';
export interface Pick { source: Source; model: string; url?: string; label?: string; context?: number }
interface Step { id: string; state: 'waiting' | 'running' | 'done' | 'failed' | 'left'; detail: string; done: number; total: number }
interface App { id: 'claude' | 'codex'; name: string; maker: string; page: string; terms: string; here?: boolean; open?: boolean; version?: string; can: boolean; error?: string; connected?: { at: number; models: Pick[] }; seen: { count: number; last?: number; error?: string; model?: string }; job?: { state: 'running' | 'done' | 'failed' | 'stopped'; error: string; at: number; said: string; steps: Step[] } }
interface State { trouble: string; address: string; account: boolean; apps: App[] }

const KEEP = 'material-hugging-face.connect.v1';
interface Form { picks: Pick[]; from: 'hub' | 'here'; restart: boolean }
const fresh = (): Form => ({ picks: [], from: 'hub', restart: true });
const forms: Record<string, Form> = (() => { try { const x = JSON.parse(localStorage.getItem(KEEP) ?? '{}'); return { claude: { ...fresh(), ...x.claude }, codex: { ...fresh(), ...x.codex } }; } catch { return { claude: fresh(), codex: fresh() }; } })();
const keep = () => { localStorage.setItem(KEEP, JSON.stringify(forms)); redraw(); };
const ask = async <T>(o: object): Promise<T> => { const r = await askBridge(o as never); if (!r.ok) throw new Error(r.error); return JSON.parse(r.output) as T; };
const act = (f: () => Promise<unknown>) => void f().catch((e) => toast((e as Error).message, { tone: 'error' })).finally(() => void look());

let state: State | undefined, failed = '', timer: ReturnType<typeof setTimeout> | undefined, asked = false;
const here = () => location.hash.startsWith('#/tools/connect');
async function look(again = false): Promise<void> {
  clearTimeout(timer); asked = true; const before = state;
  try { state = await ask<State>({ op: 'link-state', again }); failed = ''; } catch (e) { failed = (e as Error).message; }
  for (const a of state?.apps ?? []) if (before?.apps.find((x) => x.id === a.id)?.job?.state === 'running' && a.job && a.job.state !== 'running') {
    if (a.job.state === 'done') { toast(tp(`${a.name} works with your model now.`, `${a.name} 而家用緊你個模型。`)); record('connect', `connected ${a.name}`); } else if (a.job.error) toast(a.job.error, { tone: 'error' });
  }
  redraw();
  const busy = state?.apps.some((a) => a.job?.state === 'running');
  if (busy || here()) timer = setTimeout(() => void look(), busy ? 900 : 5000); else asked = false;
}

const STEP: Record<string, () => string> = {
  app: () => tp('Get the app', '攞個程式'), runner: () => tp('Get Ollama ready', '準備 Ollama'), model: () => tp('Download the model', '下載模型'),
  answer: () => tp('Ask the model something', '問下個模型'), settings: () => tp('Write the settings', '寫設定'), open: () => tp('Open the app', '開個程式'),
};
const SAID: Record<string, string> = { Downloading: '下載緊', Unpacking: '解壓緊', Starting: '開始緊', Waiting: '等緊', Installing: '安裝緊', 'Starting it': '開緊', 'Checking who signed it': '睇緊邊個簽名', 'Waiting for your yes in the Windows window': '等緊你喺 Windows 個視窗批准' };
const share = (s: Step) => (s.total ? Math.min(1, s.done / s.total) : undefined);
const detail = (s: Step) => [tp(s.detail, SAID[s.detail] ?? s.detail), s.total ? `${bytes(s.done)} / ${bytes(s.total)}` : ''].filter(Boolean).join(', ');
provide('connect', () => (state?.apps ?? []).filter((a) => a.job?.state === 'running').map((a) => { const s = a.job!.steps.find((x) => x.state === 'running'); return { id: `link:${a.id}`, icon: 'cable', title: a.name, detail: s ? [STEP[s.id](), detail(s)].filter(Boolean).join(': ') : undefined, share: s && share(s), href: '#/tools/connect', stop: () => act(() => ask({ op: 'link-stop', app: a.id })) }; }));

function steps(a: App): TemplateResult {
  const j = a.job!, sign = { waiting: 'schedule', running: 'progress_activity', done: 'check_circle', failed: 'error', left: 'check' }, words = { waiting: tp('Waiting', '等緊'), running: tp('Running', '做緊'), done: tp('Done', '搞掂'), failed: tp('Failed', '失敗'), left: tp('Nothing to do', '唔使做') };
  return html`<ol class="plain-list" aria-label=${tp(`Steps for ${a.name}`, `${a.name} 嘅步驟`)}>${j.steps.map((s) => html`<li aria-current=${s.state === 'running' ? 'step' : 'false'}><span>${icon(sign[s.state])} ${STEP[s.id]()}${s.state === 'running' && s.detail ? html` <small class="muted">${detail(s)}</small>` : nothing}</span><span class="status-pill ${s.state === 'done' ? 'ok' : s.state === 'failed' ? 'warn' : ''}">${words[s.state]}</span>
    ${s.state === 'running' ? html`<progress max="1" value=${share(s) ?? nothing} aria-label=${STEP[s.id]()}></progress>` : nothing}</li>`)}</ol>`;
}

const same = (a: Pick, b: Pick) => a.source === b.source && a.model === b.model;
const where = (p: Pick) => (p.source === 'hub' ? tp('at Hugging Face', '喺 Hugging Face') : tp('on this computer', '喺呢部電腦'));
interface Routed { id: string; providers: { supports_tools?: boolean; context_length?: number; is_free?: boolean; pricing?: { input: number; output: number } }[] }
const option = (value: Pick, hint: string) => ({ value: JSON.stringify(value), label: value.model, hint });
const list = (id: string, label: string, options: { value: string; label: string; hint: string }[], pick: (p: Pick) => void) => html`<mr-select id=${id} label=${label} ?plain=${plain()} .options=${[{ value: '', label: tp('Choose one', '揀一個'), hint: '' }, ...options]} .value=${''} @change=${(e: Event) => { const v = (e.target as HTMLElement & { value: string }).value; if (v) pick(JSON.parse(v)); }}></mr-select>`;

function choose(a: App, f: Form, account: boolean): TemplateResult {
  const most = a.id === 'claude' ? 3 : 20, add = (p: Pick) => { if (!f.picks.some((x) => same(x, p))) f.picks = [...f.picks, p].slice(0, most); keep(); };
  const at = `connect-${a.id}`;
  return html`${seg(tp('Where the model runs', '模型喺邊度行'), f.from, [['hub', tp('Hugging Face', 'Hugging Face')], ['here', tp('This computer', '呢部電腦')]], (v) => { f.from = v as Form['from']; keep(); })}
    ${f.from === 'hub' ? html`${!account || !me() ? note('warn', tp('Add your Hugging Face account first. These models run there and use its credits.', '先加你嘅 Hugging Face 戶口。呢啲模型喺嗰邊行，用嗰邊嘅點數。'), html`<a href="#/account">${tp('Add it', '加')}</a>`) : nothing}
        ${load('connect-hub', async () => (await get<{ data: Routed[] }>('router.models')).data.filter((m) => m.providers?.some((p) => p.supports_tools)), (l) => list(at, tp('Add a model', '加個模型'), l.map((m) => {
          const p = m.providers.filter((x) => x.supports_tools), context = Math.max(0, ...p.map((x) => x.context_length ?? 0)), price = p.map((x) => x.pricing).filter(Boolean).sort((x, y) => x!.output - y!.output)[0];
          return option({ source: 'hub', model: m.id, ...(context ? { context } : {}) }, [context ? tp(`reads ${count(context)} tokens`, `讀到 ${count(context)} 個 token`) : '', p.some((x) => x.is_free) ? tp('free', '免費') : price ? tp(`from $${price.input} in and $${price.output} out per million`, `每百萬 token 入 $${price.input}、出 $${price.output} 起`) : ''].filter(Boolean).join(', '));
        }), add))}`
    : html`${load('connect-here', async () => {
        const [s, lib, servers] = await Promise.all([ask<{ models: { name: string; size: number }[] }>({ op: 'ollama-status' }).catch(() => ({ models: [] })), ask<{ list: { name: string; sizes: string[]; can: string[]; about: string }[] }>({ op: 'ollama-library' }).catch(() => ({ list: [] })), hub()?.servers().catch(() => []) ?? []]);
        return { s, lib: lib.list.filter((x) => x.can.includes('tools')), servers: servers.filter((x) => x.name !== 'Ollama') };
      }, ({ s, lib, servers }) => list(at, tp('Add a model', '加個模型'), [
        ...s.models.map((m) => option({ source: 'ollama', model: m.name }, tp(`here already, ${bytes(m.size)}`, `已經喺度，${bytes(m.size)}`))),
        ...servers.flatMap((v) => v.models.map((m) => option({ source: 'server', model: m, url: v.url }, tp(`running in ${v.name}`, `喺 ${v.name} 行緊`)))),
        ...lib.flatMap((x) => (x.sizes.length ? x.sizes : ['latest']).map((z) => option({ source: 'ollama', model: `${x.name}:${z}` }, tp('will be downloaded', '會幫你下載')))),
      ], add))}<p class="muted">${tp('A model on this computer is free and private. Good answers about code need a strong graphics card.', '喺呢部電腦行嘅模型免費又私隱。要答得好程式問題，要有隻勁嘅顯示卡。')}</p>`}
    ${f.picks.length ? html`<ul class="plain-list" aria-label=${tp('Chosen models', '揀咗嘅模型')}>${f.picks.map((p, i) => html`<li><span data-user-text>${p.model} <small class="muted">${where(p)}${i === 0 && f.picks.length > 1 ? `, ${tp('used first', '首先用')}` : ''}</small></span><span class="row">${i ? iconBtn('arrow_upward', tp(`Use ${p.model} first`, `首先用 ${p.model}`), () => { f.picks = [p, ...f.picks.filter((x) => x !== p)]; keep(); }) : nothing}${iconBtn('close', tp(`Leave out ${p.model}`, `唔要 ${p.model}`), () => { f.picks = f.picks.filter((x) => x !== p); keep(); })}</span></li>`)}</ul>` : nothing}`;
}

const time = (n: number) => new Date(n).toLocaleTimeString(undefined, { hour12: false, hour: '2-digit', minute: '2-digit' });
/** What a person should know before the press, in the maker's own terms. */
const facts = (a: App) => (a.id === 'claude' ? [
  tp('Anthropic, who makes Claude, lets it ask another address but gives no help for models of others. A new version of Claude can stop it from working.', '整 Claude 嘅 Anthropic 容許佢問第個地址，但係唔支援人哋嘅模型。Claude 出新版，隨時會用唔到。'),
  tp('Claude lists only names of its own models. Yours take their places, and the list shows the real names.', 'Claude 個名單淨係收自己模型嘅名。你啲模型會頂咗嗰啲位，名單會顯示真名。'),
  tp('If Claude shows its sign-in page, choose to go on with this connection. Your usual talks come back after you disconnect.', '如果 Claude 彈登入頁，揀用呢個接駁繼續。斷開之後，平時啲對話會返嚟。'),
] : [
  tp('Codex is part of OpenAI\'s ChatGPT app. It showed the connected model when this was tried. Should its list ever hide yours, it still uses the first one you chose here.', 'Codex 喺 OpenAI 嘅 ChatGPT 程式入面。試嗰陣佢有顯示接駁咗嘅模型。萬一佢個名單唔顯示，佢都會用你喺度揀嘅第一個。'),
  tp('The Codex command in a terminal uses the same settings, so it changes too. Looking things up on the web is turned off, because only OpenAI\'s own models have it.', '終端機嘅 Codex 指令用同一份設定，所以都會變。上網搵嘢會熄咗，因為得 OpenAI 自己嘅模型先有。'),
]);

async function start(a: App, f: Form): Promise<void> {
  const paid = f.picks.some((p) => p.source === 'hub'), files = await ask<{ path: string }[]>({ op: 'link-look', app: a.id });
  const say = [a.here === false && a.can ? tp(`${a.name} comes from ${a.maker} and is used under its terms. Windows may ask you to allow it.`, `${a.name} 由 ${a.maker} 攞，用佢嘅條款。Windows 可能會問你批唔批准。`) : '', a.open && f.restart ? tp(`${a.name} is open. It is closed and opened again, so finish what you are writing there.`, `${a.name} 開緊，會閂咗再開，寫緊嘅嘢先搞掂佢。`) : '', paid ? tp('Each question uses credits of your Hugging Face account.', '每問一次都會用你 Hugging Face 戶口嘅點數。') : '', tp(`These files change, and disconnecting brings them back: ${files.map((x) => x.path).join(', ')}`, `會改呢啲檔，斷開就還原：${files.map((x) => x.path).join('、')}`)].filter(Boolean).join(' ');
  if (!(await confirm(tp(`Connect ${a.name}?`, `接駁 ${a.name}？`), say, tp('Run and connect', '開同接駁')))) return;
  await ask({ op: 'link-go', app: a.id, models: f.picks, context: 65_536, restart: f.restart });
}

function card(a: App, s: State): TemplateResult {
  const f = forms[a.id], busy = a.job?.state === 'running', on = a.connected, why = !f.picks.length ? tp('Add a model first.', '先加個模型。') : f.picks.some((p) => p.source === 'hub') && !s.account ? tp('Add your Hugging Face account first.', '先加你嘅 Hugging Face 戶口。') : '';
  const pill = html`<span class="status-pill ${on && !s.trouble ? 'ok' : ''}">${on ? tp('Connected', '已接駁') : tp('Not connected', '未接駁')}</span>`;
  return panel(a.name, html`<div class="t-pad t-stack">
    <p>${a.error ? a.error : a.here ? tp(`Version ${a.version ?? '?'} is on this computer.`, `呢部電腦有 ${a.version ?? '?'} 版。`) : a.can ? tp(`It is not here yet. The button gets it from ${a.maker}.`, `呢度仲未有，個掣會去 ${a.maker} 攞。`) : html`${tp(`Get it from ${a.maker} if it is not here yet.`, `如果未有，去 ${a.maker} 攞。`)} <a href=${a.page} target="_blank" rel="noreferrer">${tp('Its page', '佢個網頁')}</a>`}${a.can && a.here === false ? html` <a href=${a.terms} target="_blank" rel="noreferrer">${tp('Its terms', '佢嘅條款')}</a>` : nothing}</p>
    ${on ? html`<ul class="plain-list" aria-label=${tp('Connected models', '接駁咗嘅模型')}>${on.models.map((m) => html`<li><span data-user-text>${m.model} <small class="muted">${where(m)}</small></span></li>`)}</ul>
      <p class="muted" role="status">${a.seen.error ? html`${icon('error')} ${zh(a.seen.error)}` : a.seen.count ? tp(`It asked ${a.seen.count} times since this app opened, last at ${time(a.seen.last!)}.`, `呢個程式開咗之後佢問咗 ${a.seen.count} 次，最後一次係 ${time(a.seen.last!)}。`) : tp('It has not asked anything since this app opened.', '呢個程式開咗之後佢未問過嘢。')}</p>
      <div class="row wrap">${btn(tp('Try it', '試下'), () => act(async () => { const r = await ask<{ said: string }>({ op: 'link-try', app: a.id }); toast(r.said ? tp(`The model says: ${r.said}`, `模型話：${r.said}`) : tp('The model answers.', '模型有答。')); }), { kind: 'tonal', icon: 'network_check', disabled: busy })}
        ${a.here ? btn(a.open ? tp('Open it again', '重開佢') : tp('Open it', '開佢'), () => act(async () => { if (a.open && !(await confirm(tp(`Close ${a.name} and open it again?`, `閂咗 ${a.name} 再開？`), tp('What is being written or running there stops.', '嗰邊寫緊或者行緊嘅嘢會停。'), tp('Open it again', '重開佢')))) return; await ask({ op: 'link-open', app: a.id, restart: a.open }); }), { kind: 'tonal', icon: 'open_in_new', disabled: busy }) : nothing}
        ${btn(tp('Disconnect', '斷開'), () => act(async () => { const r = await ask<{ changed: string[] }>({ op: 'link-undo', app: a.id }); record('connect', `disconnected ${a.name}`); toast(r.changed.length ? tp(`${a.name} is back to its own models. What it wrote in its settings since then stays.`, `${a.name} 用返自己嘅模型。佢之後寫落設定嘅嘢會留低。`) : tp(`${a.name} is back to its own models, with its settings exactly as they were.`, `${a.name} 用返自己嘅模型，設定同之前一模一樣。`)); }), { kind: 'text', icon: 'link_off', disabled: busy })}</div>` : nothing}
    ${busy ? nothing : choose(a, f, s.account)}
    ${a.job && a.job.state !== 'done' ? steps(a) : nothing}
    ${a.job?.state === 'failed' ? note('bad', a.job.error) : nothing}
    ${busy ? html`<div class="row">${btn(t('models.stop'), () => act(() => ask({ op: 'link-stop', app: a.id })), { kind: 'tonal', icon: 'stop' })}</div>`
      : html`${a.here && a.open ? toggle(tp('Close it and open it again at the end', '最後閂咗佢再開'), f.restart, (v) => { f.restart = v; keep(); }, tp('It reads its settings only when it opens.', '佢淨係開嗰陣先讀設定。'), `connect-restart-${a.id}`) : nothing}
        <div class="row">${btn(on ? tp('Connect these instead', '改接呢啲') : tp('Run and connect', '開同接駁'), () => act(() => start(a, f)), { kind: 'filled', icon: 'cable', disabled: !!why, why })}</div>`}
    <details class="tools"><summary>${tp('Good to know', '要知嘅嘢')}</summary><ul class="steps">${facts(a).map((x) => html`<li>${x}</li>`)}</ul></details></div>`, pill);
}

export function view(): TemplateResult {
  const top = head(t('tools.connect'), tp('Choose a model, press once, and the app on this computer works with it.', '揀個模型，撳一下，呢部電腦嘅程式就會用佢。'));
  if (!canAct()) return html`${top}${note('plain', WHY_NO_BRIDGE)}`;
  if (!asked) queueMicrotask(() => void look());
  if (!state) return html`${top}${failed ? note('bad', failed, btn(tp('Try again', '再試'), () => { refresh('connect'); void look(true); }, { kind: 'text' })) : html`<p role="status">${tp('Looking at this computer', '睇緊呢部電腦')}</p>`}`;
  return html`${top}${state.trouble ? note('bad', state.trouble) : nothing}
    <div class="t-two">${state.apps.map((a) => card(a, state!))}</div>
    ${note('plain', tp('Codex and OpenCode also work inside this app, without their own windows.', 'Codex 同 OpenCode 都可以喺呢個程式入面做嘢，唔使開佢哋自己嘅視窗。'), html`<a href="#/code">${tp('Open Coding', '開寫程式')}</a>`)}
    ${note('plain', tp('The other apps get a key to this app only. Your Hugging Face token stays here, locked by the operating system. The connection works while this app runs, so closing its window leaves it waiting beside the clock.', '第啲程式淨係攞到一條開呢個程式嘅鎖匙。你嘅 Hugging Face token 留喺度，由作業系統鎖住。呢個程式開住先有得用，所以閂咗視窗，佢會喺時鐘旁邊等。'))}`;
}
