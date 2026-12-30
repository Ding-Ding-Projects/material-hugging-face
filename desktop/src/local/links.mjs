// One press from a model to a desktop app that works with it: install the app, get the program and
// the model, start them, ask the model something through the connection, write the app's settings and
// open it. Every step says how far it is, and a step that is done already is passed over.
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { APPS, createAppSetup } from './app-setup.mjs';
import { createBridge } from './bridge-server.mjs';
import { createOtherApps } from './other-apps.mjs';
import { runOllama } from './ollama.mjs';
import { llama } from './llama.mjs';
import { dataDir } from './where.mjs';

// Claude lists only names of its maker's own models, so each model here takes the place of one. The
// name a person sees is the real one.
const SLOTS = [['claude-sonnet-5', 'sonnet'], ['claude-opus-4-8', 'opus'], ['claude-haiku-4-5', 'haiku']];
const WAIT = (ms, signal) => new Promise((ok, no) => { const stop = () => { clearTimeout(t); no(new Error('Stopped.')); }, t = setTimeout(() => { signal?.removeEventListener('abort', stop); ok(); }, ms); if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true }); });
const HUB = /^[\w.-]+\/[\w.-]+(:[\w.-]+)?$/, HERE = /^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}(\/v1)?\/?$/;

/** The models as the other app is told them. */
export function named(app, list) {
  if (!Array.isArray(list) || !list.length) throw new Error('Choose a model first.');
  if (list.length > (app === 'claude' ? SLOTS.length : 20)) throw new Error(app === 'claude' ? 'Claude has room for three models here.' : 'Twenty models are enough.');
  const seen = new Set();
  return list.map((m, i) => {
    const model = String(m?.model ?? ''), source = m?.source;
    if (!['hub', 'ollama', 'server'].includes(source) || model.length > 200 || !(source === 'hub' ? HUB.test(model) : /^[^\s"'\\]+$/.test(model))) throw new Error('That is not a model name.');
    if (source === 'server' && !HERE.test(String(m.url))) throw new Error('A server has to be on this computer.');
    const key = `${source} ${model}`; if (seen.has(key)) throw new Error('The same model is in the list twice.'); seen.add(key);
    const [id, tier] = app === 'claude' ? SLOTS[i] : [list.findIndex((x) => x.model === model) === i ? model : `${model}-${i + 1}`];
    return { id, tier, source, model, label: String(m.label ?? model).replace(/[\0-\x1f]/g, '').slice(0, 120), ...(source === 'server' ? { url: m.url } : source === 'ollama' ? { url: 'http://127.0.0.1:11434' } : {}), ...(m.context > 0 ? { context: Math.round(m.context) } : {}) };
  });
}

export function createLinks({ dir = () => join(dataDir(), 'connections'), hub = () => ({ base: 'https://router.huggingface.co', headers: {} }), ollama = runOllama, keyFor = (u) => llama().keyFor(u), plan, setup, apps, bridge, fetcher = fetch, port } = {}) {
  apps ??= createOtherApps({ dir: dir() }); setup ??= createAppSetup({ dir: join(dir(), 'setup'), fetcher });
  let saved = {}, trouble = ''; const trying = new Map(), lent = new Map(), jobs = new Map();
  const links = () => [...trying.values(), ...lent.values(), ...Object.entries(saved).map(([app, c]) => ({ app, key: c.key, models: c.models }))];
  bridge ??= createBridge({ links, hub, keyFor, fetcher, ...(plan ? { plan } : {}), ...(port !== undefined ? { port } : {}) });
  const ready = apps.list().then((s) => { saved = s; });

  /** Brings the connection up. When its old place is taken it moves, and the other app is told too. */
  async function up(except) {
    await ready; const ports = Object.values(saved).map((c) => c.port); await bridge.start(ports[0]); trouble = '';
    for (const [app, c] of Object.entries(saved)) if (app !== except && c.port !== bridge.port()) { await apps.connect(app, { address: bridge.address(), key: c.key, models: c.models }); saved = await apps.list(); }
  }
  const quiet = () => { if (!Object.keys(saved).length && !trying.size && !lent.size) void bridge.stop(); };
  const og = async (op, o = {}) => { const r = await ollama({ op, ...o }); if (!r.ok) throw new Error(r.error); return JSON.parse(r.output); };

  async function runner(step, signal, context) {
    let s = await og('ollama-status');
    if (!s.running) {
      if (!s.installed) {
        await og('ollama-get'); const stop = () => void ollama({ op: 'ollama-get-stop' }); signal.addEventListener('abort', stop, { once: true });
        for (;;) { await WAIT(400, signal); const j = (await og('ollama-status')).job; if (!j) break; Object.assign(step, { detail: j.step, done: j.done, total: j.total }); if (j.state === 'failed') throw new Error(j.error); if (j.state !== 'running') break; }
      }
      step.detail = 'Starting it'; if (!(await og('ollama-status')).running) await og('ollama-start'); s = await og('ollama-status');
      if (!s.running) throw new Error('Ollama was started but does not answer.');
    }
    // A coding app sends a long text with every question. Ollama cuts it short unless it is told to read more.
    if (context && s.mine) { const now = await og('ollama-settings'); if ((now.context || 0) < context) { step.detail = 'Starting it'; await og('ollama-settings-save', { settings: { ...now, context } }); await og('ollama-restart'); } }
  }
  async function model(step, m, signal) {
    const has = async () => (await og('ollama-status')).models.some((x) => x.name === m.model || x.name === `${m.model}:latest`);
    if (!(await has())) {
      await og('ollama-pull', { name: m.model }); const stop = () => void ollama({ op: 'ollama-cancel', name: m.model }); signal.addEventListener('abort', stop, { once: true });
      for (;;) { await WAIT(500, signal); const d = (await og('ollama-downloads')).find((x) => x.name === m.model); if (!d) break; Object.assign(step, { detail: d.state === 'waiting' ? 'Waiting' : 'Downloading', done: d.done, total: d.total }); if (d.state === 'failed') throw new Error(d.error); if (['done', 'stopped'].includes(d.state)) break; }
      if (!(await has())) throw new Error('The download ended before the model was there.');
    }
    const can = (await og('ollama-show', { name: m.model })).can;
    if (Array.isArray(can) && !can.includes('tools')) throw new Error(`${m.model} cannot use tools, and a coding app needs that to read and change files. Choose another model.`);
  }
  /** Asks one short thing, the way the other app will. */
  async function ask(app, key, m, signal) {
    const stop = AbortSignal.any([signal, AbortSignal.timeout(15 * 60_000)]), claude = app === 'claude', words = 'Answer with one word: ready';
    const r = await fetch(`${bridge.address()}/v1/${claude ? 'messages' : 'responses'}`, { method: 'POST', signal: stop, headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(claude ? { model: m.id, max_tokens: 200, stream: true, messages: [{ role: 'user', content: words }] } : { model: m.id, max_output_tokens: 200, stream: true, store: false, input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: words }] }] }) });
    const t = await r.text(); let said = '', thought = false, bad = '';
    if (!r.ok) { try { bad = JSON.parse(t).error?.message; } catch { /* below */ } throw new Error(`${m.label} did not answer. ${bad || `status ${r.status}`}`); }
    for (const l of t.split('\n')) if (l.startsWith('data:')) { let d; try { d = JSON.parse(l.slice(5)); } catch { continue; } if (d.type === 'content_block_delta') { said += d.delta?.text ?? ''; thought ||= !!d.delta?.thinking; } if (d.type === 'response.output_text.delta') said += typeof d.delta === 'string' ? d.delta : ''; if (/^response\.reasoning/.test(d.type)) thought = true; if (d.type === 'error' || d.type === 'response.failed') bad = d.error?.message ?? d.response?.error?.message ?? d.message ?? 'It failed.'; }
    if (bad) throw new Error(`${m.label} did not answer. ${bad}`);
    if (!said && !thought && !/"type": ?"(message_stop|response\.(completed|incomplete))"/.test(t)) throw new Error(`${m.label} answered in a way ${APPS[app].name} does not understand.`);
    return said.trim().slice(0, 200);
  }

  function go({ app, models, context, open = true, restart = false }) {
    if (!APPS[app]) throw new Error('That app is not known here.');
    if (jobs.get(app)?.state === 'running') throw new Error(`${APPS[app].name} is being connected already.`);
    const list = named(app, models), stop = new AbortController(), local = list.filter((m) => m.source === 'ollama');
    if (list.some((m) => m.source === 'hub') && !hub().token) throw new Error('Add your Hugging Face account first. This model runs there.');
    const job = { app, state: 'running', error: '', at: Date.now(), stop, said: '', steps: ['app', ...(local.length ? ['runner', 'model'] : []), 'answer', 'settings', ...(open ? ['open'] : [])].map((id) => ({ id, state: 'waiting', detail: '', done: 0, total: 0 })) };
    jobs.set(app, job); const key = randomBytes(24).toString('hex');
    const step = async (id, f) => { const s = job.steps.find((x) => x.id === id); if (!s) return; stop.signal.throwIfAborted(); s.state = 'running'; try { const r = await f(s); s.state = r === 'left' ? 'left' : 'done'; } catch (e) { s.state = 'failed'; throw e; } };
    (async () => {
      await step('app', async (s) => { const l = await setup.look(app, true); if (l.here === undefined) return 'left'; if (!l.here) await setup.install(app, { signal: stop.signal, tell: (t) => Object.assign(s, { detail: t.step, done: t.done ?? 0, total: t.total ?? 0 }) }); return undefined; });
      await step('runner', (s) => runner(s, stop.signal, context));
      await step('model', async (s) => { for (const m of local) await model(s, m, stop.signal); });
      await step('answer', async (s) => { await up(app); trying.set(app, { app, key, models: list }); for (const m of list) { s.detail = m.label; job.said = await ask(app, key, m, stop.signal); } });
      await step('settings', async () => { await apps.connect(app, { address: bridge.address(), key, models: list, ...(saved[app]?.profile ? { profile: saved[app].profile } : {}) }); saved = await apps.list(); });
      await step('open', async () => { const l = await setup.look(app, true); if (!l.here || (l.open && !restart)) return 'left'; await setup.open(app, restart); return undefined; });
      job.state = 'done';
    })().catch((e) => { job.state = stop.signal.aborted ? 'stopped' : 'failed'; job.error = job.state === 'failed' ? e.message : ''; }).finally(() => { trying.delete(app); quiet(); });
  }

  const ops = {
    async 'link-state'(o) {
      await ready;
      return {
        trouble, address: bridge.port() ? bridge.address() : '', account: !!hub().token,
        apps: await Promise.all(Object.entries(APPS).map(async ([id, a]) => { const c = saved[id], j = jobs.get(id), l = await setup.look(id, o.again === true).catch((e) => ({ error: e.message })); return { id, name: a.name, maker: a.maker, page: a.page, terms: a.terms, here: l.here, open: l.open, version: l.version, can: !!l.can, error: l.error, connected: c ? { at: c.at, models: c.models.map(({ source, model: m, label, url }) => ({ source, model: m, label, url })) } : undefined, seen: bridge.seen(id), job: j ? { state: j.state, error: j.error, at: j.at, said: j.said, steps: j.steps } : undefined }; })),
      };
    },
    async 'link-look'(o) { return apps.look(o.app); },
    async 'link-go'(o) { await ready; go(o); return {}; },
    async 'link-stop'(o) { jobs.get(o.app)?.stop.abort(); return {}; },
    async 'link-try'(o) { await ready; const c = saved[o.app]; if (!c) throw new Error('It is not connected.'); await up(); return { said: await ask(o.app, c.key, c.models[0], new AbortController().signal) }; },
    async 'link-undo'(o) { await ready; if (jobs.get(o.app)?.state === 'running') throw new Error('Stop the connecting first.'); const r = await apps.undo(o.app); saved = await apps.list(); jobs.delete(o.app); quiet(); return r; },
    async 'link-open'(o) { await setup.open(o.app, o.restart === true); return {}; },
  };
  return {
    async run(op) { try { const f = Object.hasOwn(ops, op.op) ? ops[op.op] : undefined; if (!f) throw new Error('That action is not allowed.'); return { ok: true, output: JSON.stringify(await f(op)) }; } catch (e) { return { ok: false, output: '', error: e.message }; } },
    /** At the start of the app: what was connected before answers again at the same address. */
    async resume() { await ready; if (Object.keys(saved).length) try {
      await up();
      // Models on this computer need their program running too.
      if (Object.values(saved).some((c) => c.models.some((m) => m.source === 'ollama'))) { const s = await og('ollama-status'); if (!s.running && s.installed) await og('ollama-start'); }
    } catch (e) { trouble = e.message; } },
    connected: () => Object.keys(saved).length > 0,
    /** Models for one coding session of this app: an address and a key that end with it. */
    async lend(id, models) { const list = named('codex', models), key = randomBytes(24).toString('hex'); if (list.some((m) => m.source === 'hub') && !hub().token) throw Object.assign(new Error('Add your Hugging Face account first. This model runs there.'), { needs: 'account' }); lent.set(id, { app: `coding ${id}`, key, models: list }); try { await up(); } catch (e) { lent.delete(id); throw e; } return { address: bridge.address(), key, models: list, seen: () => bridge.seen(`coding ${id}`) }; },
    unlend(id) { if (lent.delete(id)) quiet(); },
    stop: () => bridge.stop(),
  };
}
let one; export const links = (o) => (one ??= createLinks(o));
