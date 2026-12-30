// The window's half of what the hosted page sees and asks: the same chats, the same downloads and
// models, through the same functions a press in this window uses. The desktop side has decided
// already whether a question is allowed.
import { gather, type Judged, sorted } from '../../../desktop/src/hf/fits.mjs';
import { variants } from '../../../desktop/src/hf/variants.mjs';
import { askBridge, canAct } from '../bridge';
import { tp } from '../i18n';
import { redraw } from '../load';
import { settings } from '../settings';
import { allWork } from '../workbar';
import { get, hub } from '../hub/api';
import { answerTool, again, isLive, liveMessage, rewrite, send, stopChat } from '../hub/chat/engine';
import { handy, type Local, locals, machine, type Machine, prepare } from '../hub/chat/here';
import { type Chat, chats, type Message, newChat, thread } from '../hub/chat/store';
import { type Choice, use } from '../hub/chat/who';
import { startDownload, suggest, variantName } from '../hub/download-sheet';
import { findModels } from '../hub/find';
import { bytes } from '../hub/format';
import { aiPlan, heldWords, lasting, lookAtPlan, moment, planDo, planName, PARTS, spanName } from '../hub/plan-state';
import { me, readConfig, state } from '../hub/state';
import { bridge, startRemote } from './state';

type Args = Record<string, any>;
const fail = (code: string, error?: string) => ({ ok: false, code, error }), gone = fail('gone');
let watched = new Set<string>(); const last = new Map<string, string>();
const news = (topic: string, value: unknown, keep = false) => void bridge()?.run({ op: 'news', topic, value, keep });
/** Says a state again only when it is another one. */
const tell = (topic: string, value: unknown) => { const text = JSON.stringify(value); if (last.get(topic) === text) return; last.set(topic, text); news(topic, value, true); };

// Chats
const FIELDS = ['text', 'thought'] as const;
interface Shown { id: string; role: string; at: number; text: string; thought?: string; pictures?: { name: string; url: string }[]; files?: string[]; tools?: { id: string; name: string; args: string; state?: string; result?: string }[]; model?: string; note?: string; error?: string; stopped?: boolean; live?: boolean; step?: { text: string; share?: number } }
function shown(m: Message): Shown {
  const tools = [...(m.before ?? []).flatMap((b) => b.tools), ...(m.tools ?? [])], speed = m.tokens?.out && m.ms && m.ms > (m.first ?? 0) ? m.tokens.out / ((m.ms - (m.first ?? 0)) / 1000) : 0;
  return { id: m.id, role: m.role, at: m.at, text: [...(m.before ?? []).map((b) => b.text), m.text].filter(Boolean).join('\n\n'), thought: m.thought, pictures: m.pictures?.map(({ name, url }) => ({ name, url })), files: m.files?.map((f) => f.name), tools: tools.length ? tools.map((t) => ({ id: t.id, name: t.name, args: t.arguments, state: t.state, result: t.result?.slice(0, 4000) })) : undefined, model: m.model,
    note: speed ? [tp(`${Math.round(speed)} tokens a second`, `每秒 ${Math.round(speed)} 個 token`), m.card === 1 ? tp('all on the graphics card', '全部喺顯示卡') : ''].filter(Boolean).join(', ') : undefined, error: m.error, stopped: m.stopped, live: liveMessage(m.id) || undefined, step: m.step && { text: m.step.text, share: m.step.share } };
}
const row = (c: Chat) => ({ id: c.id, title: c.title, model: c.model, at: c.at, unread: c.unread, archived: c.archived, live: isLive(c) });
const rows = () => chats.all().filter((c) => !c.helper).sort((a, b) => b.at - a.at).slice(0, 500).map(row);
let open = ''; const seen = (c?: Chat) => { if (c?.unread) { c.unread = 0; void chats.save(c); redraw(); } }; // the chat on the page is read there
/** What the page was told of each chat it opened, so that only the difference is sent. */
const told = new Map<string, { title: string; model: string; waiting: number; order: string; messages: Map<string, { value: Shown; rest: string }> }>();
const rest = (v: Shown) => { const { text: _t, thought: _h, ...o } = v; return JSON.stringify(o); };
function difference(id: string): void {
  const was = told.get(id), c = chats.get(id); if (!was) return; if (!c) { told.delete(id); news('chat', { id, gone: true }); return; }
  const head: Args = {}; if (c.title !== was.title) head.title = was.title = c.title; if (c.model !== was.model) head.model = was.model = c.model; if (c.waiting.length !== was.waiting) head.waiting = was.waiting = c.waiting.length;
  const list = thread(c), order = list.map((m) => m.id).join(); if (Object.keys(head).length) news('chat', { id, ...head });
  for (const m of list) {
    const v = shown(m), old = was.messages.get(m.id), r = rest(v);
    if (old && old.rest === r && FIELDS.every((f) => (v[f] ?? '').startsWith(old.value[f] ?? ''))) { for (const f of FIELDS) { const a = old.value[f] ?? '', b = v[f] ?? ''; if (b.length > a.length) news('chat', { id, more: { m: m.id, field: f, at: a.length, text: b.slice(a.length) } }); } }
    else news('chat', { id, message: v }); was.messages.set(m.id, { value: v, rest: r });
  }
  if (order !== was.order) { was.order = order; news('chat', { id, order: list.map((m) => m.id) }); for (const k of was.messages.keys()) if (!list.some((m) => m.id === k)) was.messages.delete(k); }
}
let loading: Promise<void> | undefined; const loaded = async () => { if (!chats.ready) await (loading ??= chats.load()); };
/** The models a chat may be with, by a name the page hands back. */
const choices = new Map<string, Choice>();
async function models(): Promise<{ list: [string, string][]; first?: string }> {
  choices.clear(); const mine = (await locals().catch(() => [] as Local[])).filter((l) => !l.half && !l.original), list: [string, string][] = [], add = (label: string, c: Choice) => { let key = label; for (let i = 2; choices.has(key); i++) key = `${label} (${i})`; choices.set(key, c); list.push([key, key]); return key; };
  const best = handy(mine); let first: string | undefined; for (const l of mine) { const key = add(l.running ? `${l.name}, ${tp('running', '行緊')}` : l.name, { here: l.what, name: l.name }); if (l === best) first = key; }
  if (me()) for (const m of (await get<{ data: { id: string }[] }>('router.models').then((r) => r.data ?? [], () => [])).slice(0, 200)) { const key = add(`${m.id}, Hugging Face`, { model: m.id }); first ??= key; } return { list, first };
}
const chosen = async (key?: string): Promise<Choice | undefined> => { if (!choices.size || (key && !choices.has(key))) { const m = await models(); key ??= m.first; } return key ? choices.get(key) : undefined; };

// Models
let served = new Set<string>(), own: Local[] = [], pc: Machine | undefined; const nameOf = (l: Local) => JSON.stringify(l.what), starting = new Map<string, { stop: boolean; text: string }>();
const modelRows = () => own.filter((l) => !l.half && !l.original).sort((a, b) => Number(b.running) - Number(a.running)).slice(0, 200).map((l) => { const s = starting.get(nameOf(l)); return { id: nameOf(l), name: l.name, running: l.running, note: s ? s.text || tp('Starting', '開緊') : [l.running ? tp('Running', '行緊') : tp('On the disk', '喺磁碟'), l.size ? bytes(l.size) : '', l.from].filter(Boolean).join(', '), can: s || l.running ? (s || l.what.kind !== 'server' || served.has(l.what.url) ? ['stop'] : []) : ['start'] }; });
const ask = async <T>(op: object): Promise<T> => { const r = await askBridge(op as never); if (!r.ok) throw Object.assign(new Error(r.error), { needs: (r as Args).needs }); return JSON.parse(r.output || '{}') as T; };
async function stopModel(l: Local): Promise<void> {
  const s = starting.get(nameOf(l)); if (s) { s.stop = true; return; } if (l.what.kind === 'ollama') { await ask({ op: 'ollama-unload', name: l.what.model }); return; }
  const on = (await ask<{ list: { id: string; name: string; path?: string; url: string; state: string }[] }>({ op: 'llama-state' })).list.filter((r) => ['running', 'starting'].includes(r.state)), w = l.what as Args, r = on.find((x) => (w.kind === 'server' ? x.url === w.url : w.path ? x.path === w.path : x.name === l.name || (!!w.file && !!x.path?.replaceAll('\\', '/').endsWith(w.file)) || (!!w.repo && !!x.path?.includes(String(w.repo).replaceAll('/', '--')))));
  if (!r) throw new Error(tp('This server was not started by the app, so it is stopped where it was started.', '呢個唔係程式開嘅，喺開佢嗰度停。')); await ask({ op: 'llama-stop', id: r.id });
}
function startModel(l: Local): void {
  const key = nameOf(l), s = { stop: false, text: '' }; starting.set(key, s); void prepare(l.what, (j) => { s.text = j.step === 'model' || j.step === 'program' ? `${bytes(j.done)} / ${bytes(j.total)}` : ''; }, () => s.stop).then((j) => { if (j.state === 'failed') void bridge()?.run({ op: 'alert', kind: 'failed', title: l.name, text: j.error, to: '#/models' }); }, (e) => void bridge()?.run({ op: 'alert', kind: 'failed', title: l.name, text: e.message, to: '#/models' })).finally(() => { starting.delete(key); void readModels(true); });
}
let readAt = 0; async function readModels(now = false): Promise<void> { if (!canAct() || (!now && Date.now() - readAt < 5000)) return; readAt = Date.now(); own = await locals().catch(() => own); served = new Set((await ask<{ list: { url: string }[] }>({ op: 'llama-state' }).catch(() => ({ list: [] }))).list.map((r) => r.url)); }
const WANT = ['gguf', 'downloads', 'likes', 'pipeline_tag', 'tags', 'gated', 'lastModified'];
async function search({ text = '', fits = 'well', sort = 'downloads' }: Args): Promise<object> {
  pc ??= await machine(); const words = String(text).trim(), raw = words ? (await findModels(words, { gguf: true, limit: 60, values: { expand: WANT } }, get)).items : (await get<any[]>('models.list', { filter: ['gguf'], sort: sort === 'new' ? 'lastModified' : sort === 'trending' ? 'trendingScore' : 'downloads', limit: 100, expand: WANT }));
  const by = new Map(raw.map((m, i) => [m.id, { m, i }])), s = sorted(gather(raw), pc), l: Judged[] = fits === 'well' ? s.well : fits === 'push' ? [...s.well, ...s.push] : [...s.well, ...s.push, ...s.no];
  const at = (m: Judged) => by.get(m.id)?.i ?? 1e6; l.sort((a, b) => (sort === 'size' ? b.size - a.size : sort === 'small' ? a.size - b.size : sort === 'new' ? String(b.at ?? '').localeCompare(String(a.at ?? '')) : words ? at(a) - at(b) : sort === 'likes' ? b.likes - a.likes : b.downloads - a.downloads));
  return { ok: true, list: l.slice(0, 40).map((m) => { const d = state.downloads.find((x) => x.type === 'model' && x.repo === m.id); return { id: m.id, by: m.id.split('/')[0], about: [m.sees && tp('reads pictures', '睇到圖'), m.code && tp('writes code', '寫程式'), m.thinks && tp('thinks first', '諗咗先答')].filter(Boolean).join(', '), size: bytes(m.size), fit: m.group, gated: !!by.get(m.id)?.m.gated, have: d?.state === 'done' || own.some((o) => o.repo === m.id), coming: d && d.state !== 'done' && d.total ? d.done / d.total : undefined, pick: m.quant }; }) };
}
async function fetchModel({ id, pick }: Args): Promise<object> {
  const h = hub(); if (!h || !/^[\w.-]+(\/[\w.-]+)?$/.test(String(id))) return gone; const r = await h.planDownload({ type: 'model', repo: id, revision: 'main', include: [], exclude: [] }); if (!r.ok) return r.needs === 'terms' || r.needs === 'access' ? fail('app') : fail('needs', r.error);
  pc ??= await machine().catch(() => undefined); const all = variants(r.files), v = all.find((x) => x.kind === 'gguf' && x.quant === pick) ?? suggest(all, pc), size = v?.size ?? r.total;
  if (state.free !== undefined && size > state.free) return fail('needs', tp(`It needs ${bytes(size)}, and ${bytes(state.free)} are free there.`, `要 ${bytes(size)}，嗰邊得返 ${bytes(state.free)}。`));
  return (await startDownload('model', id, v ? { files: [...v.files, ...v.near.slice(0, 1).map((f) => f.path)], what: `${variantName(v)}, ${bytes(size)}` } : { what: bytes(size) })) ? { ok: true } : fail('needs');
}

// Now
let before: { all: number; busy: number } | undefined, gauges: { name: string; share: number; text: string }[] = [], gaugeAt = 0;
async function measure(): Promise<void> {
  if (Date.now() - gaugeAt < 3000) return; gaugeAt = Date.now(); const c = await hub()?.computer().catch(() => undefined); if (!c) return; const m = await machine().catch(() => undefined), l: typeof gauges = [];
  if (before && c.all > before.all) { const share = Math.max(0, Math.min(1, (c.busy - before.busy) / (c.all - before.all))); l.push({ name: tp('Processor', '處理器'), share, text: `${Math.round(share * 100)}%` }); } before = { all: c.all, busy: c.busy };
  l.push({ name: tp('Memory', '記憶體'), share: (c.memory - c.free) / c.memory, text: `${bytes(c.memory - c.free)} / ${bytes(c.memory)}` }); const card = m?.cards.find((x) => !x.shared && x.free !== undefined); if (card) l.push({ name: tp('Graphics card', '顯示卡'), share: (card.memory - card.free!) / card.memory, text: `${bytes(card.memory - card.free!)} / ${bytes(card.memory)}` }); gauges = l;
}
function plan(): object | undefined {
  const p = aiPlan(); if (!p) return undefined; const parts = PARTS.filter(([k]) => k !== 'gpu' || p.card);
  return { on: !!p.plan, name: planName(p.plan), id: p.plan || 'none', choices: ['', 'breeze', 'steady', 'marathon', 'own'].map((id) => [id || 'none', planName(id)]), meters: p.limits ? (['five', 'week'] as const).flatMap((span) => parts.map(([part, name]) => { const used = p[span][part] / 60, most = p.limits![span][part], ends = p[span].ends; return { name: `${spanName(span)}, ${name().toLowerCase()}`, share: most ? Math.min(1, used / most) : 0, text: [used >= most ? tp('used up', '用晒') : tp(`${lasting(most - used)} left`, `仲有 ${lasting(most - used)}`), ends ? tp(`resets ${moment(ends)}`, `${moment(ends)} 重設`) : ''].filter(Boolean).join(', ') }; })) : [] };
}
const work = () => allWork().slice(0, 60).map((w) => ({ id: w.id, icon: w.icon, title: w.title, detail: w.detail, share: w.share === undefined ? undefined : Math.round(w.share * 1000) / 1000, waiting: w.waiting, held: w.held, can: [w.pause && 'pause', w.resume && 'resume', w.stop && 'stop'].filter(Boolean) }));
const steer = (what: 'pause' | 'resume' | 'stop') => ({ id }: Args) => { const w = allWork().find((x) => x.id === id); if (!w) return gone; if (!w[what]) return fail('app'); w[what]!(); setTimeout(tick, 60); return { ok: true }; };

// Settings that make sense from another room. Nothing about keys, folders or what an agent may do.
interface Offer { id: string; label: string; about?: string; kind: 'switch' | 'pick'; value: unknown; options?: [string, string][] }
const offers = (): Offer[] => { const s = settings.get(); return [
  { id: 'offline', label: tp('Work offline', '離線做嘢'), about: tp('Nothing is asked of Hugging Face', '唔會問 Hugging Face 任何嘢'), kind: 'switch', value: ['1', 'true', 'yes', 'on'].includes(String(state.config?.variables.find((v) => v.name === 'HF_HUB_OFFLINE')?.used ?? '').toLowerCase()) },
  { id: 'look', label: tp('Look of the app there', '嗰邊程式嘅外觀'), kind: 'pick', value: s.look, options: [['modern', 'Google Material'], ['plain', tp('Plain', '簡單')]] },
  { id: 'theme', label: tp('Light or dark there', '嗰邊光定暗'), kind: 'pick', value: s.theme, options: [['system', tp('As the device', '跟部機')], ['light', tp('Light', '光')], ['dark', tp('Dark', '暗')]] },
  { id: 'sounds', label: tp('Sounds of the app there', '嗰邊程式嘅聲'), kind: 'switch', value: s.sounds },
]; };
async function setOne({ id, value }: Args): Promise<object> {
  const o = offers().find((x) => x.id === id); if (!o) return gone; if (o.kind === 'switch' ? typeof value !== 'boolean' : !o.options!.some(([v]) => v === value)) return fail('app');
  if (id === 'offline') { const r = await hub()!.setConfig('HF_HUB_OFFLINE', value ? '1' : ''); if (!r.ok) return fail('needs', r.error); await readConfig(); } else settings.set({ [id]: value } as never); redraw(); tell('settings', { list: offers() }); return { ok: true };
}

const chat = async (id: string): Promise<Chat | undefined> => { await loaded(); return chats.get(String(id)); };
const inChat = (f: (c: Chat, a: Args) => unknown) => async (a: Args) => { const c = await chat(a.id); if (!c) return gone; const r = await f(c, a); difference(c.id); setTimeout(tick, 30); return r ?? { ok: true }; };
const inMessage = (f: (c: Chat, m: Message, a: Args) => unknown) => inChat((c, a) => { const m = c.messages[String(a.m)]; return m ? f(c, m, a) : gone; });
const DO: Record<string, (a: Args) => unknown> = {
  'work.pause': steer('pause'), 'work.resume': steer('resume'), 'work.stop': steer('stop'),
  'models.search': search, 'models.get': fetchModel, 'models.start': async (a) => { await readModels(true); const l = own.find((x) => nameOf(x) === a.id); if (!l) return gone; if (!starting.has(a.id)) startModel(l); setTimeout(tick, 60); return { ok: true }; }, 'models.stop': async (a) => { const l = own.find((x) => nameOf(x) === a.id); if (!l) return gone; await stopModel(l); await readModels(true); setTimeout(tick, 60); return { ok: true }; },
  'chat.models': async () => ({ ok: true, ...(await models()) }),
  'chat.read': async (a) => { const c = await chat(a.id); if (!c) return gone; if (told.has(c.id)) difference(c.id); const list = thread(c).map(shown); told.delete(c.id); told.set(c.id, { title: c.title, model: c.model, waiting: c.waiting.length, order: list.map((m) => m.id).join(), messages: new Map(list.map((v) => [v.id, { value: v, rest: rest(v) }])) }); if (told.size > 12) told.delete(told.keys().next().value!); open = c.id; seen(c); return { ok: true, chat: { id: c.id, title: c.title, model: c.model, waiting: c.waiting.length, messages: list } }; },
  'chat.new': async (a) => { await loaded(); const x = await chosen(a.model ? String(a.model) : undefined); if (!x) return fail('needs', tp('No model can answer yet. Get one under Models.', '仲未有模型答到。喺「模型」度攞一個。')); const c = newChat(); use(c, x); chats.put(c); return { ok: true, id: c.id }; },
  'chat.send': inChat(async (c, a) => { const text = String(a.text ?? '').slice(0, 400_000), pictures = (Array.isArray(a.pictures) ? a.pictures : []).filter((p: Args) => /^data:image\/(png|jpeg|webp|gif);base64,/.test(p?.url)).slice(0, 6).map((p: Args) => ({ name: String(p.name ?? '').slice(0, 120), type: String(p.type ?? 'image/jpeg'), url: String(p.url) })), files = (Array.isArray(a.files) ? a.files : []).filter((f: Args) => typeof f?.text === 'string').slice(0, 6).map((f: Args) => ({ name: String(f.name ?? '').slice(0, 120), text: f.text })); if (!text.trim() && !pictures.length && !files.length) return fail('gone'); await send(c, text, pictures, files); }),
  'chat.stop': inChat((c) => stopChat(c)), 'chat.name': inChat((c, a) => { c.title = String(a.name ?? '').trim().slice(0, 120) || c.title; c.named = true; void chats.save(c); redraw(); }), 'chat.archive': inChat((c, a) => { c.archived = a.on === true; void chats.save(c); redraw(); }),
  'chat.model': inChat(async (c, a) => { const x = await chosen(String(a.model)); if (!x) return gone; use(c, x); void chats.save(c); redraw(); }), 'chat.remove': async (a) => { const c = await chat(a.id); if (!c) return gone; stopChat(c); chats.remove(c.id); difference(c.id); redraw(); setTimeout(tick, 30); return { ok: true }; },
  'chat.again': inMessage((c, m) => (isLive(c) || m.role !== 'assistant' ? fail('busy') : again(c, m))), 'chat.edit': inMessage((c, m, a) => (isLive(c) || m.role !== 'user' || !String(a.text ?? '').trim() ? fail('busy') : rewrite(c, m, String(a.text)))),
  'chat.tool': inMessage((c, m, a) => { const t = m.tools?.find((x) => x.id === a.tool && x.state === 'asking'); if (!t) return gone; void answerTool(c, m, t, a.yes === true ? 'run' : 'no'); }),
  'plan.pick': async (a) => { const id = a.id === 'none' ? '' : String(a.id); if (!['', 'breeze', 'steady', 'marathon', 'own'].includes(id)) return gone; await planDo('set', { set: { plan: id } }); setTimeout(tick, 60); return { ok: true }; }, 'settings.set': setOne,
};
async function answer(q: { id: number; op: string; args: Args }): Promise<void> {
  let value: unknown; try { value = Object.hasOwn(DO, q.op) ? await DO[q.op](q.args ?? {}) : fail('app'); } catch (e) { value = fail('needs', (e as Error).message); } void bridge()?.run({ op: 'answer', id: q.id, value });
}

let timer: ReturnType<typeof setTimeout> | undefined, joined = false, busy = false; const ready = new Set<string>(); let first = true;
/** Looks what changed and tells it. Quick while an answer is being written, calm otherwise. */
async function tick(): Promise<void> {
  clearTimeout(timer); if (!joined) return; if (busy) { timer = setTimeout(tick, 100); return; } busy = true;
  try {
    const need = (t: string) => watched.has(t); if (need('chat') || need('chats')) await loaded(); if (need('models') || need('now')) await readModels();
    if (need('now')) { lookAtPlan(20_000); await measure(); const p = aiPlan(); tell('now', { work: work(), models: modelRows(), machine: gauges, plan: plan(), notes: p?.held ? [{ icon: 'hourglass_top', title: tp('The AI plan is resting', 'AI 計劃抖緊'), text: heldWords() }] : [] }); }
    if (need('chat')) seen(chats.get(open));
    if (need('models')) tell('models', modelRows()); if (need('chats')) tell('chats', rows()); if (need('settings')) tell('settings', { list: offers() }); if (need('chat')) for (const id of [...told.keys()]) difference(id);
    const w = work(); tell('brief', { running: w.filter((x) => !x.waiting && !x.held).length + own.filter((l) => l.running).length, notes: w.slice(0, 3).map((x) => ({ icon: x.icon, text: x.share === undefined ? x.title : `${x.title}, ${Math.round(x.share * 100)}%` })) });
    for (const d of state.downloads) { const k = `${d.id} ${d.state}`; if (!first && !ready.has(k) && (d.state === 'done' || d.state === 'failed')) void bridge()?.run({ op: 'alert', kind: d.state === 'done' ? 'download' : 'failed', title: d.repo, text: d.error ?? '', to: '#/now' }); ready.add(k); } first = false;
  } catch { /* the next look tries again */ } finally { busy = false; clearTimeout(timer); timer = setTimeout(tick, watched.has('chat') && [...told.keys()].some((id) => { const c = chats.get(id); return c && isLive(c); }) ? 120 : watched.size ? 900 : 3000); }
}
function hear(e: Args): void {
  if (e.ask) void answer(e.ask); if (e.watch) { for (const t of e.watch) if (!watched.has(t)) last.delete(t); watched = new Set(e.watch); if (!watched.has('chat')) { told.clear(); open = ''; } void tick(); }
  if (e.state) { const on = e.state.link?.is === 'joined'; if (on && !joined) { last.clear(); joined = on; void tick(); } joined = on; }
}
/** Starts with the window. Without a page that was joined it only waits. */
export function startRemoteDriver(): void { startRemote(hear); void bridge()?.run({ op: 'driver' }).then((r) => { if (r.ok) { joined = r.value.joined; hear({ watch: r.value.watch }); } }); }
