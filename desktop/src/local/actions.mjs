// One place that turns an action of the app's own tools into work.
import { runExtensions } from './extensions.mjs';
import { runApi } from './api-send.mjs';
import { runOllama } from './ollama.mjs';
import { llama } from './llama.mjs';
import { runConvert } from './convert.mjs';
import { runSessions } from './agent-sessions.mjs';
import { runSites } from './sites.mjs';
import { amazon } from './amazon.mjs';
import { links } from './links.mjs';
import { cards } from './graphics.mjs';
import { createPlan } from './plan.mjs';
import { createReady } from './ready.mjs';
import { resets } from './resets.mjs';
import { bring } from './bring.mjs';
import { hostMinecraft } from './minecraft/manager.mjs';
import { createCoding } from '../coding/index.mjs';

let token, hugging;
/** The Hugging Face side: the models on this computer come from its downloads. */
export const setHub = (h) => { hugging = h; };
const ready = createReady({ ollama: runOllama, llama, hub: () => hugging });
/** Where the account's token is read when a person lets a site of theirs use it. */
export const setToken = (f) => { token = f; };

/** Programs this app brings along: found again at the start, and shown while one is fetched. */
export const startBringing = (changed) => { bring().ready(); bring().watch(changed); return (id) => bring().need(id); };
/** Connections of other desktop apps. hub() says where Hugging Face answers and with which token. */
export const startLinks = (hub) => { void links({ hub, plan: aiPlan }).resume(); };
export const linksConnected = () => links().connected();
export const stopLinks = () => links().stop();

/** The coding agents: their sessions use the models here and at Hugging Face through the same bridge as the connected apps. */
let coders;
export function startCoding({ dir, version, browse, askKey }) {
  coders ??= createCoding({ dir, version, browse, askKey, act: runAction, links, plan: aiPlan, hubModels: async () => { const r = await hugging.client.call('router.models'); if (!r.ok) throw new Error(r.error); return (r.data?.data ?? r.data ?? []).filter((m) => m.providers?.some((p) => p.supports_tools)).map((m) => ({ id: m.id, context: Math.max(0, ...m.providers.map((p) => p.context_length ?? 0)) || undefined })); } });
  return coders;
}
export const coding = () => coders;

/** The person's own pretend subscription: it counts the work of models here and holds it back at a limit. */
let mine;
export function aiPlan() {
  if (mine) return mine;
  const told = async (op, o = {}) => { const r = await runOllama({ op, ...o }); return r.ok ? JSON.parse(r.output) : undefined; }, state = async () => JSON.parse((await llama().run({ op: 'llama-state' })).output || '{"list":[]}').list;
  mine = createPlan({
    prices: async () => { const r = await hugging.client.call('router.models'); if (!r.ok) throw new Error(r.error); return { list: Array.isArray(r.data) ? r.data : r.data?.data, source: `${hugging.config.hosts().router}/v1/models` }; },
    card: async () => (await cards()).length > 0,
    // A model that runs on the processor alone leaves the card in peace.
    uses: async () => { const on = (await state()).filter((r) => r.state === 'running'); return on.length ? on.some((r) => r.kind !== 'processor' && r.card?.layers !== 0) : (await cards()).length > 0; },
    busy: async () => { for (const s of await state()) { if (s.state !== 'running') continue; const key = llama().keyFor(s.url), r = await fetch(`${s.url}/slots`, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(1500) }).then((x) => (x.ok ? x.json() : []), () => []); if (Array.isArray(r) && r.some((x) => x.is_processing)) return { name: s.name }; } return false; },
    // Apps that are connected keep their server; the connection itself holds their questions back.
    rest: async () => { if (!links().connected()) llama().stopAll(); for (const m of (await told('ollama-status'))?.loaded ?? []) await told('ollama-unload', { name: m.name }); },
  });
  setInterval(() => { if (llama().servers().length) void mine.look(); }, 4000).unref();
  return mine;
}
const PLAN = { now: (p) => p.now(), prices: (p) => p.priceList(), set: (p, o) => p.set(o.set), top: (p, o) => p.top(o), pass: (p, o) => p.pass(o.minutes), clear: (p) => p.clear() };
async function runPlan(op) { const f = Object.hasOwn(PLAN, op.op.slice(5)) ? PLAN[op.op.slice(5)] : undefined; if (!f) return { ok: false, output: '', error: 'That action is not allowed.' }; try { return { ok: true, output: JSON.stringify(await f(aiPlan(), op)) }; } catch (e) { return { ok: false, output: '', error: e.message }; } }
/** Work that would begin now, held back at a limit. */
const waits = async () => { const h = await aiPlan().held(); return h && { ok: false, output: '', error: h.error, needs: 'plan', held: h.held }; };

export async function runAction(op) {
  const kind = typeof op?.op === 'string' ? op.op.split('-')[0] : '';
  if (kind === 'plan') return runPlan(op);
  if (op?.op === 'resets-now') return { ok: true, output: JSON.stringify(await resets().now({ read: op.read === true, again: op.again === true })) };
  if (op?.op === 'here-go' || op?.op === 'llama-start' || op?.op === 'ollama-code') { const w = await waits(); if (w) return w; }
  if (op?.op === 'ollama-chat') { const t = await aiPlan().enter({ kind: 'chat', name: op.model, model: op.model }); if (!t.ok) return { ok: false, output: '', error: t.error, needs: 'plan', held: t.held }; const r = await runOllama({ ...op, done: (n) => void t.done(n) }); if (!r.ok) await t.drop(); return r; }
  if (kind === 'api') return runApi(op);
  if (kind === 'ollama') return runOllama(op);
  if (kind === 'here') return ready.run(op);
  if (kind === 'llama') return llama().run(op);
  if (kind === 'ext') return runExtensions(op);
  if (kind === 'trace') return runSessions(op);
  if (kind === 'conv') return runConvert(op);
  if (kind === 'site') return runSites(op, { token });
  if (kind === 'aws') return amazon({ token: () => token?.() }).run(op);
  if (kind === 'link') return links().run(op);
  if (kind === 'code') return coders ? coders.run(op) : { ok: false, output: '', error: 'The coding part is not ready yet.' };
  if (kind === 'mc') return hostMinecraft().action(op);
  return { ok: false, output: '', error: 'That action is not allowed.' };
}
/** The model servers this app started: the chat finds them, and they end with the app. */
export const ownServers = { servers: () => llama().servers(), keyFor: (url) => llama().keyFor(url), stopAll: () => llama().stopAll() };
/** Daily restarts and backups run while the app does; every running server is asked to stop with it. */
export const startGameSchedules = () => hostMinecraft().startSchedules();
export const stopGameServers = () => hostMinecraft().shutdown();
export const gameServersRunning = () => hostMinecraft().running();
