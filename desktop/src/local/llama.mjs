// Model files run on this computer with llama.cpp: the published program goes into the app's own
// folder, and each model gets a server of its own that only this computer can reach.
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { cpus } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative } from 'node:path';
import { asked, fetchProgram, findIn, get } from './published.mjs';
import { cards } from './graphics.mjs';
import { isHelper } from '../hf/variants.mjs';
import { dataDir } from './where.mjs';

const WHO = 'llama.cpp', LIST = 'https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=8';
/** The files for each kind of computer. The one for graphics cards also works on the processor alone. */
export const FILES = {
  win32: { x64: { card: /-bin-win-vulkan-x64\.zip$/, processor: /-bin-win-cpu-x64\.zip$/ }, arm64: { processor: /-bin-win-cpu-arm64\.zip$/ } },
  linux: { x64: { card: /-bin-ubuntu-vulkan-x64\.(tar\.gz|zip)$/, processor: /-bin-ubuntu-x64\.(tar\.gz|zip)$/ }, arm64: { processor: /-bin-ubuntu-arm64\.(tar\.gz|zip)$/ } },
};
/** The build made for NVIDIA cards, and NVIDIA's own files that it needs. Both come from the same release. */
export const CUDA = {
  win32: { x64: (n) => [new RegExp(`^llama-.*-bin-win-cuda-${n}\\.\\d+-x64\\.zip$`), new RegExp(`^cudart-.*-win-cuda-${n}\\.\\d+-x64\\.zip$`)] },
  linux: { x64: (n) => [new RegExp(`^llama-.*-bin-ubuntu-cuda-${n}\\.\\d+-x64\\.tar\\.gz$`), new RegExp(`^cudart-.*-ubuntu-cuda-${n}\\.\\d+-x64\\.tar\\.gz$`)] },
};
/** Which of NVIDIA's two generations of files suits the cards here: 13 from the RTX 20 series on, 12 for older cards or drivers. Nothing where neither does. */
export function cudaFor(list, platform = process.platform) {
  for (const c of list) {
    const driver = Number.parseFloat(c.driver); if (!c.nvidia || !driver) continue;
    if (c.nvidia >= 7.5 && driver >= 580) return 13;
    if (c.nvidia >= 5 && c.nvidia < 10 && driver >= (platform === 'win32' ? 551.61 : 570.26)) return 12;
  }
  return 0;
}
const find = (root, platform = process.platform) => findIn(join(root, 'now'), platform === 'win32' ? 'llama-server.exe' : 'llama-server');

/** What would be fetched. The newest release can still be filling, so the first complete one counts. */
export async function planFiles(kind, { fetcher = fetch, platform = process.platform, arch = process.arch, cuda = 0 } = {}) {
  const want = FILES[platform]?.[arch];
  if (!want) throw new Error('There is no llama.cpp to fetch for this computer.');
  const all = kind === 'nvidia' ? CUDA[platform]?.[arch]?.(cuda) : [want[kind] ?? want.processor]; if (!all) throw new Error('There is no llama.cpp to fetch for this computer.');
  const list = await (await get(WHO, fetcher, LIST, AbortSignal.timeout(30_000))).json();
  for (const r of Array.isArray(list) ? list : []) { const l = r.draft ? [] : all.map((re) => r.assets?.find((x) => re.test(x.name) && x.state !== 'starter')); if (l.length && l.every(Boolean)) return l.map((a) => asked(WHO, r, a)); }
  throw new Error('The publisher of llama.cpp has no file for this computer right now.');
}

export const plan = async (kind, o) => { const l = await planFiles(kind, o); return { ...l[0], size: l.reduce((n, p) => n + p.size, 0) }; };

const num = (x, low, top) => { const n = Number(x); return x !== undefined && x !== '' && Number.isFinite(n) && n >= low && n <= top ? n : undefined; };
const KV = ['f16', 'q8_0', 'q4_0'];
/** The choices of the form as the words of the program. Anything left out keeps the program's own. */
export function serverArgs({ path, port, name, near, adapter, settings: s = {} }) {
  const out = ['-m', path, '--host', s.open === true ? '0.0.0.0' : '127.0.0.1', '--port', String(port), '--alias', name];
  const add = (flag, v) => { if (v !== undefined) out.push(flag, String(v)); };
  add('-ngl', num(s.layers, 0, 999)); add('-c', num(s.context, 0, 2_000_000)); add('-np', num(s.together, 1, 64)); add('-t', num(s.threads, 1, 512)); add('-b', num(s.batch, 1, 65_536)); add('--fit-target', num(s.spare, 64, 65_536));
  if (KV.includes(s.cache)) out.push('-ctk', s.cache, '-ctv', s.cache);
  if (['on', 'off'].includes(s.flash)) out.push('-fa', s.flash);
  if (s.keep === true) out.push('--mlock');
  if (near) out.push('--mmproj', near, ...(s.pictures === 'processor' ? ['--no-mmproj-offload'] : []));
  if (adapter) out.push('--lora', adapter);
  return out;
}
const isGguf = async (p) => { const { open } = await import('node:fs/promises'), f = await open(p, 'r'); try { const b = Buffer.alloc(4); await f.read(b, 0, 4, 0); return b.toString('latin1') === 'GGUF'; } finally { await f.close(); } };
const later = /-(\d{5})-of-(\d{5})\.gguf$/i;

/** Model files under some folders. Of a model in parts only the first is listed, with the size of all. */
export async function findModels(folders, limit = 400) {
  const all = new Map();
  const walk = async (dir, root, depth) => {
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (all.size > limit * 4) return;
      const p = join(dir, e.name);
      if (e.isDirectory()) { if (depth && e.name !== 'blobs' && !e.name.startsWith('.')) await walk(p, root, depth - 1); continue; }
      if (!/\.gguf$/i.test(e.name)) continue;
      const s = await stat(p).catch(() => undefined);
      if (s?.isFile() && !all.get(p)?.repo) { const repo = /^models--(.+?)--(.+)$/.exec(relative(root, p).split(/[\\/]/)[0]); all.set(p, { path: p, file: e.name, size: s.size, repo: repo ? `${repo[1]}/${repo[2]}` : undefined }); }
    }
  };
  for (const f of folders) if (typeof f === 'string' && isAbsolute(f)) await walk(f, f, 7);
  const list = [...all.values()], part = (m) => later.exec(m.file);
  return list.filter((m) => !/mmproj/i.test(m.file) && !isHelper(m.file) && (!part(m) || part(m)[1] === '00001')).map((m) => {
    const p = part(m), same = p ? list.filter((x) => dirname(x.path) === dirname(m.path) && x.file.replace(later, '') === m.file.replace(later, '')) : [m];
    if (p && same.length < Number(p[2])) return undefined; // a part is still missing
    return { ...m, size: same.reduce((n, x) => n + x.size, 0), near: list.find((x) => dirname(x.path) === dirname(m.path) && /mmproj/i.test(x.file))?.path };
  }).filter(Boolean).sort((a, b) => a.file.localeCompare(b.file)).slice(0, limit);
}
const freePort = (from) => new Promise((ok) => { const s = createServer(); s.once('error', () => ok(from < 65_000 ? freePort(from + 1) : 0)); s.listen(from, '127.0.0.1', () => s.close(() => ok(from))); });

/** Where the parts of the program are that its graphics card needs. Windows finds them beside the program by itself. */
async function around(own) {
  if (process.platform === 'win32') return {};
  const all = await readdir(dirname(dirname(own)), { recursive: true, withFileTypes: true }).catch(() => []), dirs = new Set([dirname(own), ...all.filter((e) => /^lib(cudart|cublas|ggml)/.test(e.name)).map((e) => e.parentPath)]);
  return { LD_LIBRARY_PATH: [...dirs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(delimiter) };
}
/** What kind of build is in a folder, told by the part it has for graphics. */
async function kindIn(folder) { const l = (await readdir(folder, { recursive: true }).catch(() => [])).map((f) => basename(f)); return l.some((f) => /ggml-cuda/.test(f)) ? 'nvidia' : l.some((f) => /ggml-vulkan/.test(f)) ? 'card' : 'processor'; }

export function createLlama({ root = () => join(dataDir(), 'llama.cpp'), fetcher = fetch, start = spawn, ask = fetch, graphics = cards } = {}) {
  const running = new Map(); let job, tried = false;
  const REFUSED = () => join(root(), 'nvidia-refused.txt'), drivers = async () => (await graphics()).filter((c) => c.nvidia).map((c) => `${c.name} ${c.driver}`).join(', ');
  /** The kinds that suit this computer, the best first. One that did not see the card is not offered again until the driver changes. */
  async function kinds() {
    const all = Object.keys(FILES[process.platform]?.[process.arch] ?? {}), can = CUDA[process.platform]?.[process.arch] && cudaFor(await graphics());
    return can && (await readFile(REFUSED(), 'utf8').catch(() => '')) !== (await drivers()) ? ['nvidia', ...all] : all;
  }
  const sees = async (own) => { const env = { ...process.env, ...(await around(own)) }; return new Promise((ok) => execFile(own, ['--list-devices'], { timeout: 60_000, windowsHide: true, env }, (_e, out, err) => ok(/CUDA\d/.test(`${out}${err}`)))); };
  async function fetchKind(kind, j) {
    const files = await planFiles(kind, { fetcher, cuda: kind === 'nvidia' ? cudaFor(await graphics()) : 0 });
    const got = await fetchProgram(root(), files, { who: WHO, licence: kind === 'nvidia' ? "MIT; the files of CUDA beside it are under NVIDIA's own licence" : 'MIT', source: 'https://github.com/ggml-org/llama.cpp', find, checkArgs: kind === 'nvidia' ? undefined : ['--version'], fetcher, signal: j.stop.signal, tell: (t) => Object.assign(j, t) });
    if (kind !== 'nvidia' || (await sees(got.command))) return;
    // The card cannot be used that way, so the build for every card takes its place.
    await writeFile(REFUSED(), await drivers()); await fetchKind('card', j);
  }
  const kill = (r) => { r.wanted = false; r.child?.kill(); };
  process.once('exit', () => { for (const r of running.values()) kill(r); });
  const shown = (r) => ({ id: r.id, name: r.name, path: r.path, port: r.port, url: `http://127.0.0.1:${r.port}`, state: r.state, error: r.error, log: r.log.slice(-6000), at: r.at, open: r.open, key: r.open ? r.key : undefined, speed: r.speed, card: r.card, kind: r.kind, context: r.context });
  async function wait(r) {
    for (let i = 0; i < 1500 && r.wanted && r.state === 'starting'; i++) {
      try { const x = await ask(`http://127.0.0.1:${r.port}/health`, { signal: AbortSignal.timeout(2000) }); if (x.ok) { r.state = 'running'; return; } } catch { /* not up yet */ }
      await new Promise((x) => setTimeout(x, 400));
    }
  }
  const ops = {
    async state() { const own = await find(root()); return { can: !!FILES[process.platform]?.[process.arch], kinds: await kinds(), kind: own ? await kindIn(join(root(), 'now')) : undefined, threads: cpus().length, own: !!own, version: own ? /^llama\.cpp (\S+)/.exec(await readFile(join(root(), 'now', 'about.txt'), 'utf8').catch(() => ''))?.[1] : undefined, better: !!own && !tried && (await kinds())[0] === 'nvidia' && (await kindIn(join(root(), 'now'))) === 'card', job: job && { step: job.step, done: job.done, total: job.total, state: job.state, error: job.error }, list: [...running.values()].map(shown) }; },
    plan: async ({ kind }) => plan(kind, { fetcher, cuda: cudaFor(await graphics()) }),
    async get({ kind }) {
      tried = true;
      if (job?.state === 'running') return {};
      if ([...running.values()].some((r) => r.wanted)) throw new Error('Stop the models that run first.');
      const j = (job = { state: 'running', step: 'Starting', done: 0, total: 0, stop: new AbortController() });
      fetchKind(kind, j).then(() => { j.state = 'done'; }, (e) => { j.state = j.stop.signal.aborted ? 'stopped' : 'failed'; j.error = j.state === 'failed' ? e.message : ''; });
      return {};
    },
    cancel() { job?.stop?.abort(); return {}; },
    async remove() { for (const r of running.values()) kill(r); running.clear(); await new Promise((r) => setTimeout(r, 400)); await rm(join(root(), 'now'), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); job = undefined; return {}; },
    models: ({ folders }) => findModels(Array.isArray(folders) ? folders.slice(0, 40) : []),
    async start({ path, near, adapter, settings = {} }) {
      const own = await find(root());
      if (!own) throw new Error('Fetch llama.cpp first.');
      for (const [p, what] of [[path, 'model'], [near, 'picture part'], [adapter, 'adapter']]) if (p || p === path) { if (typeof p !== 'string' || !isAbsolute(p) || !(await isGguf(p).catch(() => false))) throw new Error(`The ${what} is not a GGUF file on this computer.`); }
      if ([...running.values()].some((r) => r.wanted && r.path === path)) throw new Error('That model runs already.');
      const port = await freePort(num(settings.port, 1024, 65_000) ?? 8080), id = randomBytes(5).toString('hex'), name = basename(path).replace(/\.gguf$/i, '').replace(/-00001-of-\d{5}$/, ''), key = settings.open === true ? randomBytes(24).toString('base64url') : '';
      const r = { id, name, path, port, state: 'starting', log: '', at: Date.now(), wanted: true, open: settings.open === true, key, context: num(settings.context, 0, 2_000_000) };
      // Some NVIDIA drivers put a model into ordinary memory through one kind of card memory, although the card has room. The build for every card is told to leave that kind alone, only for those cards.
      const kind = await kindIn(join(root(), 'now')), help = kind === 'card' && process.env.GGML_VK_DISABLE_HOST_VISIBLE_VIDMEM === undefined && (await graphics()).some((x) => x.nvidia || /nvidia/i.test(x.name)) ? { GGML_VK_DISABLE_HOST_VISIBLE_VIDMEM: '1' } : {};
      r.kind = kind;
      const c = (r.child = start(own, serverArgs({ path, port, name, near, adapter, settings }), { cwd: dirname(own), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...(await around(own)), ...help, ...(key ? { LLAMA_API_KEY: key } : {}) } }));
      const hear = (d) => { r.log = (r.log + d).slice(-40_000); const m = /offloaded (\d+)\/(\d+) layers to GPU/.exec(r.log); if (m) r.card = { layers: Number(m[1]), of: Number(m[2]) }; }; c.stdout?.on('data', hear); c.stderr?.on('data', hear);
      c.once('error', (e) => { r.state = 'failed'; r.error = e.message; r.wanted = false; });
      c.once('exit', (code) => { if (r.state !== 'failed') { r.state = r.wanted ? 'failed' : 'stopped'; if (r.wanted) r.error = /out of memory|failed to allocate|unable to allocate/i.test(r.log) ? 'There is not enough memory for this model with these settings. Put fewer layers on the graphics card, or make the context shorter.' : `It ended by itself with code ${code}.`; } r.wanted = false; });
      running.set(id, r); void wait(r);
      return shown(r);
    },
    stop({ id }) { const r = running.get(id); if (r) { if (r.wanted) kill(r); else running.delete(id); } return {}; },
    /** How fast it really answers, told by the server itself after a short answer. */
    async measure({ id }) {
      const r = running.get(id);
      if (r?.state !== 'running') throw new Error('It does not run.');
      const x = await ask(`http://127.0.0.1:${r.port}/completion`, { method: 'POST', headers: { 'content-type': 'application/json', ...(r.key ? { authorization: `Bearer ${r.key}` } : {}) }, body: JSON.stringify({ prompt: 'A short story about a boat in a harbour at night:', n_predict: 96, cache_prompt: false }), signal: AbortSignal.timeout(180_000) }), t = (await x.json()).timings;
      if (!x.ok || !(t?.predicted_per_second > 0)) throw new Error('It gave no figures.');
      r.speed = { answer: t.predicted_per_second, reading: t.prompt_per_second }; return r.speed;
    },
  };
  return {
    keyFor: (url) => { try { const u = new URL(url); return ['127.0.0.1', 'localhost'].includes(u.hostname) ? [...running.values()].find((r) => r.wanted && String(r.port) === u.port)?.key || undefined : undefined; } catch { return undefined; } },
    servers: () => [...running.values()].filter((r) => r.state === 'running').map((r) => ({ name: 'llama.cpp', url: `http://127.0.0.1:${r.port}`, models: [r.name] })),
    stopAll() { for (const r of running.values()) kill(r); },
    async run(op) { const f = ops[String(op?.op ?? '').replace(/^llama-/, '')]; if (!f) return { ok: false, output: '', error: 'That action is not allowed.' }; try { return { ok: true, output: JSON.stringify(await f(op)), changed: /-(get|start|stop|remove)$/.test(op.op) }; } catch (e) { return { ok: false, output: '', error: e.message }; } },
  };
}
let shared;
export const llama = () => (shared ??= createLlama());
