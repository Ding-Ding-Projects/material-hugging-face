// Gets a model on this computer ready to answer, whatever is missing: the program that runs it, the
// file itself, or only its start. One press begins it, every step says how far it is, and asking again
// for a model that runs already costs nothing.
import { stat, readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import { basename, isAbsolute, join } from 'node:path';
import { familyOf, place, room, share } from '../hf/fits.mjs';
import { pick, quantOf, variants } from '../hf/variants.mjs';
import { diskOf } from './disks.mjs';
import { cards, readCards } from './graphics.mjs';
import { findModels } from './llama.mjs';

const REPO = /^[\w.-]+\/[\w.-]+$/, OLLAMA = 'http://127.0.0.1:11434';
const pause = (ms, signal) => new Promise((ok, no) => { const stop = () => { clearTimeout(t); no(new Error('Stopped.')); }, t = setTimeout(() => { signal?.removeEventListener('abort', stop); ok(); }, ms); if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true }); });
export const keyOf = (w) => (w.kind === 'ollama' ? `ollama ${w.model}` : w.kind === 'file' ? `file ${w.path}` : `repo ${w.repo} ${w.file ?? ''}`);

/** The models Ollama keeps, read from its folder, so that they are known while it does not run. */
export async function ollamaShelf(root = process.env.OLLAMA_MODELS || join(os.homedir(), '.ollama', 'models')) {
  const out = [], base = join(root, 'manifests'), names = (d) => readdir(d, { withFileTypes: true }).catch(() => []);
  for (const host of await names(base)) for (const owner of await names(join(base, host.name))) for (const model of await names(join(base, host.name, owner.name))) {
    if (!host.isDirectory() || !owner.isDirectory() || !model.isDirectory()) continue;
    for (const tag of await names(join(base, host.name, owner.name, model.name))) {
      const m = await readFile(join(base, host.name, owner.name, model.name, tag.name), 'utf8').then(JSON.parse, () => undefined); if (!m) continue;
      const lead = host.name === 'registry.ollama.ai' ? (owner.name === 'library' ? '' : `${owner.name}/`) : `${host.name}/${owner.name}/`;
      out.push({ name: `${lead}${model.name}:${tag.name}`, size: (m.layers ?? []).reduce((n, l) => n + (Number(l?.size) || 0), 0) });
    }
  }
  return out;
}

/** Models of the shared cache as their makers published them. Other programs run those, llama.cpp does not. `half` marks one whose download was stopped. */
export async function originals(cache) {
  const out = [], names = (d) => readdir(d).catch(() => []);
  for (const e of await names(cache)) {
    const m = /^models--(.+?)--(.+)$/.exec(e); if (!m) continue;
    const root = join(cache, e), all = await Promise.all((await names(join(root, 'snapshots'))).map(async (c) => ({ dir: join(root, 'snapshots', c), at: (await stat(join(root, 'snapshots', c)).catch(() => undefined))?.mtimeMs ?? 0 }))), last = all.sort((a, b) => b.at - a.at)[0];
    const parts = (await names(join(root, 'blobs'))).filter((f) => f.endsWith('.incomplete')), under = async () => (await Promise.all(parts.map((f) => stat(join(root, 'blobs', f)).then((x) => x.size, () => 0)))).reduce((n, x) => n + x, 0), begun = parts.length > 0 && !/gguf/i.test(m[2]);
    if (!last) { if (begun) out.push({ repo: `${m[1]}/${m[2]}`, size: await under(), half: true }); continue; }
    const files = await names(last.dir), weights = files.filter((f) => /\.(safetensors|bin)$/i.test(f)); 
    // A download that was stopped early has neither a list of parts nor a whole part yet. What tells it is a part under way, or settings with nothing beside them.
    const started = begun && !weights.length && !files.some((f) => /\.gguf$/i.test(f));
    if (!weights.length && !started && !files.some((f) => /\.safetensors\.index\.json$/i.test(f))) continue;
    if (!started && !files.some((f) => /^chat_template\./.test(f)) && !/"chat_template"/.test(await readFile(join(last.dir, 'tokenizer_config.json'), 'utf8').catch(() => ''))) continue;
    const size = (await Promise.all(weights.map((f) => stat(join(last.dir, f)).then((x) => x.size, () => 0)))).reduce((n, x) => n + x, 0);
    // Every part is named by the list of parts, or by the names of the parts themselves.
    const index = files.find((f) => /\.safetensors\.index\.json$/i.test(f)), listed = index ? Object.values((await readFile(join(last.dir, index), 'utf8').then(JSON.parse).catch(() => ({}))).weight_map ?? {}) : [];
    const want = new Set([...listed, ...weights.flatMap((f) => { const p = /^(.*-)\d{5}(-of-(\d{5})\..+)$/.exec(f); return p ? Array.from({ length: Number(p[3]) }, (_, i) => `${p[1]}${String(i + 1).padStart(5, '0')}${p[2]}`) : []; })]);
    const there = new Set((await Promise.all(weights.map((f) => stat(join(last.dir, f)).then(() => f, () => '')))).filter(Boolean)), half = !there.size || [...want].some((f) => !there.has(f));
    const rest = half ? await under() : 0;
    out.push({ repo: `${m[1]}/${m[2]}`, size: size + rest, ...(half ? { half } : {}) });
  }
  return out;
}

export function createReady({ ollama, llama, hub = () => undefined, computer = async () => ({ memory: os.totalmem(), free: os.freemem(), cards: await cards(), threads: os.cpus().length }), shelf = ollamaShelf, disk = diskOf, cardsNow = readCards, every = 400 } = {}) {
  const jobs = new Map();
  const og = async (op, o = {}) => { const r = await ollama({ op, ...o }); if (!r.ok) throw new Error(r.error); return JSON.parse(r.output); };
  const ll = async (op, o = {}) => { const r = await llama().run({ op, ...o }); if (!r.ok) throw new Error(r.error); return JSON.parse(r.output); };
  const step = (job, id, more = {}) => Object.assign(job, { step: id, done: 0, total: 0, ...more });

  /** The model files of this computer, from the shared cache and from what was downloaded to a folder. */
  async function files() {
    const h = hub(), folders = h ? [h.config.cache(), ...(await h.downloads.list()).filter((d) => d.state === 'done' && d.path && d.type === 'model').map((d) => d.path)] : [];
    return (await findModels([...new Set(folders)])).filter((f, i, l) => l.findIndex((x) => x.path === f.path) === i && !/imatrix/i.test(f.file));
  }
  /** One of a repository that is here already, also from another program: the best that runs, or the one asked for. */
  async function here(repo, file) {
    const pc = await computer(), all = await files(), exact = all.filter((f) => f.repo === repo);
    // A model as its maker published it is also here when somebody's packing of it is.
    const l = exact.length || file || /gguf/i.test(repo) ? exact : all.filter((f) => f.repo && familyOf(f.repo) === familyOf(repo));
    if (file) return l.find((f) => f.path.replaceAll('\\', '/').endsWith(`/${file}`));
    const at = (f) => ['well', 'push'].indexOf(place(f.size, pc, { works: share(repo) }).group), can = l.filter((f) => at(f) >= 0);
    return can.sort((a, b) => at(a) - at(b) || (at(a) ? a.size - b.size : b.size - a.size))[0];
  }
  /** Looks up which file of a repository fits here. A model published in another form is sought in its GGUF versions. */
  async function choose(repo, file) {
    const h = hub(); if (!h) throw new Error('Hugging Face cannot be reached from here.');
    const read = async (id) => { const r = await h.downloads.plan({ type: 'model', repo: id }); if (!r.ok) throw Object.assign(new Error(r.error), { needs: r.needs }); return variants(r.files); };
    const space = room(await computer()), all = await read(repo), named = file && all.find((v) => v.first === file || v.files.includes(file));
    if (named) return { repo, v: named, of: all.length };
    const own = pick(all, space); if (own) return { repo, v: own, of: all.length };
    const r = await h.client.call('models.list', { filter: ['gguf', `base_model:quantized:${repo}`], sort: 'downloads', limit: 8, full: true });
    if (!r.ok) throw new Error(r.error);
    for (const m of r.data) { if (m.gated) continue; const l = await read(m.id).catch(() => []), v = pick(l, space); if (v) return { repo: m.id, v, of: l.length, from: repo }; }
    throw new Error('Nobody has published this model in a form that runs on this computer. Choose another model, or run it at Hugging Face.');
  }

  /** llama.cpp in the app's own folder, fetched when it is not there yet, or when this computer's card can have a much faster build. */
  async function program(job, signal) {
    let s = await ll('llama-state'); const better = s.own && s.better && !s.list.some((r) => ['running', 'starting'].includes(r.state)); if (s.own && !better) return;
    if (!s.can) throw new Error('There is no llama.cpp for this kind of computer. Choose a model of Ollama.');
    step(job, 'program'); if (s.job?.state !== 'running') await ll('llama-get', { kind: s.kinds[0] });
    const stop = () => void llama().run({ op: 'llama-cancel' }); signal.addEventListener('abort', stop, { once: true });
    for (;;) { await pause(every, signal); s = await ll('llama-state'); if (s.job) Object.assign(job, { done: s.job.done ?? 0, total: s.job.total ?? 0 }); if (s.own && s.job?.state !== 'running') break; if (s.job?.state === 'failed') throw new Error(s.job.error); if (s.job && s.job.state !== 'running' && !s.own) throw new Error('llama.cpp could not be fetched.'); }
    signal.removeEventListener('abort', stop);
  }
  /** What to change when a model is about as large as the room on the graphics card: the part that reads pictures goes to the processor, so that the whole model has the card. */
  async function fitted(path, near, known) {
    const card = (await cardsNow().catch(() => [])).filter((c) => !c.shared && c.free).sort((a, b) => b.free - a.free)[0]; if (!card) return {};
    const size = known ?? (await files().catch(() => [])).find((f) => f.path === path)?.size ?? (await stat(path)).size, eye = near ? (await stat(near).catch(() => ({ size: 0 }))).size : 0;
    return size + eye + 2.2e9 > card.free ? { spare: 512, together: 1, ...(near ? { pictures: 'processor' } : {}) } : {};
  }
  async function serve(job, path, near, signal, name, wide = job.what?.context) {
    step(job, 'start');
    const settings = { context: Math.max(8192, wide || 0), flash: 'auto', ...(await fitted(path, near, job.size)), ...(wide ? { together: 1 } : {}) }; let was = (await ll('llama-state')).list.find((r) => r.path === path && ['running', 'starting'].includes(r.state));
    // It runs already, but with less room for text than this work needs: it is started again.
    if (was && wide > (was.context || Infinity)) { await ll('llama-stop', { id: was.id }); for (let i = 0; i < 40 && (await ll('llama-state')).list.some((r) => r.id === was.id && r.state === 'running'); i++) await pause(every, signal); was = undefined; }
    // It fits itself to the graphics card. Where the card cannot do it at all, the processor does it alone.
    for (const more of [{}, { layers: 0 }]) {
      const r = was && !more.layers && more.layers !== 0 ? was : await ll('llama-start', { path, near, settings: { ...settings, ...more } });
      for (;;) {
        const now = (await ll('llama-state')).list.find((x) => x.id === r.id);
        if (now?.state === 'running') return { url: now.url, model: now.name, name: name ?? now.name };
        if (!now || now.state === 'failed' || now.state === 'stopped') { job.log = now?.log?.slice(-1500); if (more.layers === 0) throw new Error(now?.error || 'The model could not be started.'); break; }
        await pause(every, signal);
      }
    }
    throw new Error('The model could not be started.');
  }

  const HOW = {
    async server(job, w) { return { url: w.url, model: w.model }; },
    async file(job, w, signal) {
      if (typeof w.path !== 'string' || !isAbsolute(w.path) || !(await stat(w.path).catch(() => null))) throw new Error('That file is no longer there. Download the model again.');
      await program(job, signal); return { ...(await serve(job, w.path, w.near, signal)), what: { kind: 'file', path: w.path, near: w.near, repo: w.repo } };
    },
    async repo(job, w, signal) {
      if (!REPO.test(w.repo ?? '')) throw new Error('That is not the name of a model.');
      step(job, 'look');
      const run = async (f) => { Object.assign(job, { repo: f.repo, file: f.file, size: f.size }); await program(job, signal); return { ...(await serve(job, f.path, f.near, signal)), what: { kind: 'file', path: f.path, near: f.near, repo: f.repo } }; };
      const own = await here(w.repo, w.file); if (own) return run(own);
      const h = hub(), found = await choose(w.repo, w.file), other = !w.file && found.repo !== w.repo && (await here(found.repo)); if (other) return run(other);
      const files = found.v.files.concat(found.v.near.slice(0, 1).map((f) => f.path));
      Object.assign(job, { repo: found.repo, file: found.v.first, size: found.v.size, from: found.from });
      await program(job, signal);
      step(job, 'model', { total: found.v.size });
      const d = await h.downloads.add({ type: 'model', repo: found.repo, files }); if (!d.ok) throw Object.assign(new Error(d.error), { needs: d.needs });
      const mine = async () => (await h.downloads.list()).find((x) => x.id === d.id); job.download = d.id;
      // A stop pauses it. It stays in the list, to be gone on with.
      const halt = () => void h.downloads.pause(d.id); signal.addEventListener('abort', halt, { once: true });
      for (;;) {
        const x = await mine(); if (!x) throw new Error('The download was taken off the list.');
        Object.assign(job, { done: x.done, total: x.total, held: x.state === 'paused' });
        if (x.state === 'done') break; if (x.state === 'failed') throw Object.assign(new Error(x.error), { needs: x.needs });
        await pause(every, signal);
      }
      signal.removeEventListener('abort', halt);
      const path = join(d.path, ...found.v.first.split('/')), near = found.v.near[0] && join(d.path, ...found.v.near[0].path.split('/'));
      return { ...(await serve(job, path, near, signal)), what: { kind: 'file', path, near, repo: found.repo } };
    },
    async ollama(job, w, signal) {
      if (typeof w.model !== 'string' || !w.model) throw new Error('Choose a model first.');
      let s = await og('ollama-status');
      if (!s.running) {
        if (!s.installed) {
          step(job, 'program'); await og('ollama-get'); const stop = () => void ollama({ op: 'ollama-get-stop' }); signal.addEventListener('abort', stop, { once: true });
          for (;;) { await pause(every, signal); const j = (await og('ollama-status')).job; if (!j) break; Object.assign(job, { done: j.done, total: j.total }); if (j.state === 'failed') throw new Error(j.error); if (j.state !== 'running') break; }
        }
        step(job, 'start'); if (!(await og('ollama-status')).running) await og('ollama-start');
        s = await og('ollama-status'); if (!s.running) throw new Error('Ollama was started but does not answer.');
      }
      // Ollama cuts a long text short unless it was started with room for it.
      if (w.context && s.mine) { const now = await og('ollama-settings'); if ((now.context || 0) < w.context) { step(job, 'start'); await og('ollama-settings-save', { settings: { ...now, context: w.context } }); await og('ollama-restart'); } }
      const has = async () => (await og('ollama-status')).models.find((x) => x.name === w.model || x.name === `${w.model}:latest`);
      if (!(await has())) {
        step(job, 'model'); await og('ollama-pull', { name: w.model }); signal.addEventListener('abort', () => void ollama({ op: 'ollama-cancel', name: w.model }), { once: true });
        for (;;) { await pause(every, signal); const d = (await og('ollama-downloads')).find((x) => x.name === w.model); if (!d) break; Object.assign(job, { done: d.done, total: d.total, held: d.state === 'stopped' }); if (d.state === 'failed') throw new Error(d.error); if (d.state === 'done') break; }
        if (!(await has())) throw new Error('The download ended before the model was there.');
      }
      return { url: OLLAMA, model: (await has()).name };
    },
  };

  function go(w) {
    if (!Object.hasOwn(HOW, w?.kind ?? '')) throw new Error('Choose a model first.');
    const key = keyOf(w), was = jobs.get(key);
    if (was?.state === 'running') return was;
    const job = { key, what: w, name: w.model ?? w.repo ?? basename(w.path ?? ''), state: 'running', step: 'look', done: 0, total: 0, error: '', at: Date.now(), stop: new AbortController() };
    jobs.set(key, job); for (const k of [...jobs.keys()].slice(0, Math.max(0, jobs.size - 50))) if (jobs.get(k).state !== 'running') jobs.delete(k);
    HOW[w.kind](job, w, job.stop.signal).then((r) => { job.state = 'done'; job.answer = r; }, (e) => { job.state = job.stop.signal.aborted ? 'stopped' : 'failed'; job.error = job.state === 'failed' ? e.message : ''; job.needs = e.needs; });
    return job;
  }
  const shown = ({ stop, ...j }) => j;
  const ops = {
    'here-go': async (o) => shown(go(o.what)),
    'here-state': async () => [...jobs.values()].map(shown),
    /** How much of the model that answers is on the graphics card, from 0 to 1, as the program that runs it says. */
    'here-use': async (o) => {
      if (/:11434\/?/.test(o.url ?? '')) { const m = (await og('ollama-status')).loaded?.find((x) => x.name === o.model || x.name === `${o.model}:latest`); return m?.size ? { share: Math.min(1, m.graphics / m.size) } : {}; }
      const r = (await ll('llama-state')).list.find((x) => o.url?.startsWith(x.url)); if (!r) return {};
      return r.kind === 'processor' ? { share: 0 } : r.card?.of ? { share: r.card.layers / r.card.of } : {};
    },
    'here-stop': async (o) => { jobs.get(o.key)?.stop.abort(); return {}; },
    'here-find': async (o) => { if (!REPO.test(o.repo ?? '')) throw new Error('That is not the name of a model.'); const have = (f) => ({ repo: f.repo, file: f.file, quant: quantOf(f.file), size: f.size, of: 1, here: true }), own = await here(o.repo, o.file); if (own) return have(own);
      const f = await choose(o.repo, o.file), other = !o.file && f.repo !== o.repo && (await here(f.repo)); if (other) return { ...have(other), from: f.from };
      return { repo: f.repo, file: f.v.first, quant: f.v.quant, size: f.v.size, of: f.of, from: f.from }; },
    'here-computer': async () => { const h = hub(), [c, left, kind] = await Promise.all([computer(), h?.downloads.free(), h && disk(h.config.cache()).catch(() => undefined)]); return { ...c, disk: left ?? c.disk, slow: !!kind?.slow, room: room(c) }; },
    /** Every model that can answer without the internet: the ones that run, and the ones that only need a start. */
    async 'here-list'() {
      const h = hub(), s = await og('ollama-status').catch(() => ({ running: false, models: [] })), run = (await ll('llama-state').catch(() => ({ list: [] }))).list.filter((r) => r.state === 'running');
      const pc = await computer(), group = (size, name) => (size ? place(size, pc, { works: share(name) }).group : undefined);
      const mine = await files(), coming = h ? (await h.downloads.list()).filter((d) => d.state !== 'done').map((d) => d.repo) : [], whole = h ? (await originals(h.config.cache())).filter((o) => !mine.some((f) => f.repo === o.repo) && !(o.half && coming.includes(o.repo))) : [];
      const kept = s.running ? s.models.map((m) => ({ name: m.name, size: m.size })) : await shelf().catch(() => []);
      const theirs = h ? (await h.servers()).filter((x) => x.url !== OLLAMA && !run.some((r) => r.url === x.url)) : [];
      return [
        ...mine.map((f) => ({ what: { kind: 'file', path: f.path, near: f.near, repo: f.repo }, name: basename(f.file).replace(/\.gguf$/i, '').replace(/-00001-of-\d{5}$/, ''), size: f.size, group: group(f.size, f.repo ?? f.file), from: 'llama.cpp', repo: f.repo, running: run.some((r) => r.path === f.path) })),
        ...kept.map((m) => ({ what: { kind: 'ollama', model: m.name }, name: m.name, size: m.size, group: group(m.size, m.name), from: 'Ollama', running: s.running })),
        ...theirs.flatMap((x) => x.models.map((m) => ({ what: { kind: 'server', url: x.url, model: m }, name: m, from: x.name, running: true }))),
        ...whole.map((o) => ({ what: { kind: 'repo', repo: o.repo }, name: o.repo.split('/').pop(), size: o.size, from: 'Hugging Face', repo: o.repo, running: false, original: true, ...(o.half ? { half: true } : {}) })),
      ];
    },
  };
  return { async run(op) { try { const f = Object.hasOwn(ops, op?.op ?? '') ? ops[op.op] : undefined; if (!f) throw new Error('That action is not allowed.'); return { ok: true, output: JSON.stringify(await f(op)) }; } catch (e) { return { ok: false, output: '', error: e.message, needs: e.needs }; } } };
}
