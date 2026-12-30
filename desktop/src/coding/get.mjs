// The two coding agents, taken from the place their makers publish them for every system: the npm
// registry. Each file is checked twice before it is opened: its SHA-512 sum, and the registry's
// signature over name, version and sum. Versions stand side by side, so a newer one never takes
// the place of one that works before it has started once.
import { execFile } from 'node:child_process';
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import { createWriteStream, existsSync, readFileSync } from 'node:fs';
import { chmod, mkdir, readdir, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { onPath } from '../local/bring.mjs';

const REGISTRY = 'https://registry.npmjs.org', LIMIT = 2 * 1024 ** 3;
/** The registry's public keys, as https://registry.npmjs.org/-/npm/v1/keys gives them. */
const KEYS = { 'SHA256:DhQ8wR5APBvFHLF/+Tc+AYvPOdTpcIDqOhxsBHRwC7U': 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEY6Ya7W++7aUPzvMTrezH6Ycx3c+HOKYCcNGybJZSCJq/fd7Qa8uuAKtdIkUQtQiEKERhAmE5lMMJhP8OkDOa2g==' };
const TRIPLE = { 'win32-x64': 'x86_64-pc-windows-msvc', 'win32-arm64': 'aarch64-pc-windows-msvc', 'linux-x64': 'x86_64-unknown-linux-musl', 'linux-arm64': 'aarch64-unknown-linux-musl', 'darwin-x64': 'x86_64-apple-darwin', 'darwin-arm64': 'aarch64-apple-darwin' };
const exe = (n, p) => (p === 'win32' ? `${n}.exe` : n);
export const AGENTS = {
  codex: {
    id: 'codex', name: 'Codex', maker: 'OpenAI', licence: 'Apache-2.0', site: 'https://github.com/openai/codex', docs: 'https://developers.openai.com/codex', terms: 'https://openai.com/policies/terms-of-use', main: '@openai/codex',
    files: (kind) => (TRIPLE[kind] ? [{ name: '@openai/codex', version: (v) => `${v}-${kind}` }] : []), inside: (kind, p) => join('vendor', TRIPLE[kind] ?? '', 'bin', exe('codex', p)),
    npm: (dir, kind, p) => [join(dir, '@openai', 'codex', 'node_modules', '@openai', `codex-${kind}`), join(dir, '@openai', `codex-${kind}`)].map((d) => join(d, 'vendor', TRIPLE[kind] ?? '', 'bin', exe('codex', p))),
  },
  opencode: {
    id: 'opencode', name: 'OpenCode', maker: 'Anomaly', licence: 'MIT', site: 'https://github.com/anomalyco/opencode', docs: 'https://opencode.ai/docs', terms: 'https://opencode.ai/legal/terms-of-service', main: 'opencode-ai',
    // The second one is for processors without AVX2, and is taken when the first does not start.
    files: (kind) => { const k = kind.replace('win32', 'windows'); return /^(windows|linux|darwin)-(x64|arm64)$/.test(k) ? [{ name: `opencode-${k}`, version: (v) => v }, ...(k.endsWith('x64') ? [{ name: `opencode-${k}-baseline`, version: (v) => v }] : [])] : []; },
    inside: (_kind, p) => join('bin', exe('opencode', p)), npm: (dir, _k, p) => [join(dir, 'opencode-ai', 'bin', 'opencode.exe'), join(dir, 'opencode-ai', 'bin', exe('opencode', p))],
  },
};
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
/** Which of two versions is the later one. A version with a word after it comes before the plain one. */
export function newer(a, b) {
  const [x, xs] = String(a).split(/-(.*)/s), [y, ys] = String(b).split(/-(.*)/s), p = x.split('.').map(Number), q = y.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (p[i] !== q[i]) return p[i] > q[i];
  return !xs && !!ys;
}
/** Whether the registry signed exactly this name, version and sum. */
export function signed(name, version, dist, keys = KEYS) {
  const text = Buffer.from(`${name}@${version}:${dist.integrity}`);
  return (dist.signatures ?? []).some((s) => { const k = Object.hasOwn(keys, s.keyid) && keys[s.keyid]; try { return !!k && verify('sha256', text, createPublicKey({ key: Buffer.from(k, 'base64'), format: 'der', type: 'spki' }), Buffer.from(s.sig, 'base64')); } catch { return false; } });
}
const tar = (args) => new Promise((ok, no) => execFile(process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar', args, { windowsHide: true, maxBuffer: 1 << 24 }, (e, _o, err) => (e ? no(new Error(`The archive could not be unpacked. ${String(err).slice(0, 200)}`.trim())) : ok())));
export const versionOf = (program, env = process.env) => new Promise((ok) => execFile(program, ['--version'], { timeout: 60_000, windowsHide: true, env }, (e, out) => ok(e ? undefined : /\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?/.exec(String(out))?.[0])));

export function createAgents({ root, fetcher = fetch, platform = process.platform, arch = process.arch, env = process.env, keys = KEYS, registry = REGISTRY, version = versionOf, find = onPath, unpack = tar }) {
  const kind = `${platform}-${arch}`, known = (id) => { const a = Object.hasOwn(AGENTS, id) && AGENTS[id]; if (!a) throw new Error('That agent is not known here.'); return a; };
  const dir = (id) => join(root, id), jobs = new Map(), kept = new Map(), listeners = new Set();
  const note = (id) => join(dir(id), 'choice.json');
  const choice = async (id) => { try { const c = JSON.parse(await readFile(note(id), 'utf8')); return { version: VERSION.test(c.version) ? c.version : undefined, use: ['own', 'app'].includes(c.use) ? c.use : undefined }; } catch { return { use: undefined }; } };
  const keep = async (id, o) => { const c = { ...(await choice(id)), ...o }; await mkdir(dir(id), { recursive: true }); const t = `${note(id)}.${randomBytes(4).toString('hex')}`; await writeFile(t, JSON.stringify(c)); await rename(t, note(id)); };
  const at = (id, v) => join(dir(id), v, known(id).inside(kind, platform));
  async function ask(path) {
    let r; try { r = await fetcher(`${registry}/${path}`, { headers: { accept: 'application/json', 'user-agent': 'material-hugging-face' }, signal: AbortSignal.timeout(30_000), redirect: 'error' }); } catch { throw new Error('The registry of npm could not be reached. Check the connection and try again.'); }
    if (!r.ok) throw new Error(`The registry of npm answered ${r.status}.`);
    return r.json();
  }
  /** The person's own copy, if there is one. It is only looked at, never changed. */
  async function own(id) {
    const a = known(id), was = kept.get(id); if (was && Date.now() - was.at < 60_000) return was.value;
    let p = find(id, { env, platform }); if (p && p.startsWith(root + sep)) p = undefined;
    // npm puts a small script on the path. The program itself lies in a folder beside it.
    if (p && platform === 'win32' && !/\.exe$/i.test(p)) p = a.npm(join(dirname(p), 'node_modules'), kind, platform).find((x) => existsSync(x));
    const v = p ? await version(p, env) : undefined, value = v ? { path: p, version: v } : undefined; kept.set(id, { at: Date.now(), value }); return value;
  }
  const versions = async (id) => { const l = await readdir(dir(id), { withFileTypes: true }).catch(() => []); return l.filter((e) => e.isDirectory() && VERSION.test(e.name) && existsSync(at(id, e.name))).map((e) => e.name).sort((a, b) => (newer(a, b) ? -1 : 1)); };
  /** What is here and which one would be started. Without a choice the person's own is taken when it is the newer one. */
  async function look(id) {
    const a = known(id), [c, l, mine] = await Promise.all([choice(id), versions(id), own(id)]), v = l.includes(c.version) ? c.version : l[0];
    const use = mine && (!v || (c.use ? c.use === 'own' : newer(mine.version, v))) ? 'own' : v ? 'app' : undefined;
    return { id, name: a.name, maker: a.maker, licence: a.licence, site: a.site, docs: a.docs, terms: a.terms, can: a.files(kind).length > 0, versions: l, version: v, own: mine, use, chosen: c.use, program: use === 'own' ? mine.path : v ? at(id, v) : undefined, running: use === 'own' ? mine.version : v, job: jobs.get(id)?.now };
  }
  const latest = async (id) => { const v = String((await ask(`${known(id).main}/latest`)).version); if (!VERSION.test(v)) throw new Error('The registry of npm gave no version.'); return v; };

  async function fetchOne(a, f, v, to, tell, signal) {
    const name = f.name, full = f.version(v), d = await ask(`${name}/${full}`), dist = d.dist ?? {};
    if (d.name !== name || d.version !== full || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(dist.integrity ?? '')) throw new Error(`The registry described ${a.name} in a way this app does not take.`);
    if (!signed(name, full, dist, keys)) throw new Error(`The signature of ${a.name} ${v} is not right, so it was not fetched.`);
    const url = new URL(dist.tarball); if (url.origin !== new URL(registry).origin) throw new Error(`The registry points somewhere else for ${a.name}, so nothing was fetched.`);
    const disk = await statfs(root).catch(() => undefined), need = Number(dist.unpackedSize) * 1.5 || 0;
    if (disk && need && disk.bavail * disk.bsize < need) throw new Error(`${a.name} needs about ${(need / 1024 ** 3).toFixed(1)} GB free on this disk.`);
    let r; try { r = await fetcher(url.href, { signal, redirect: 'error', headers: { 'user-agent': 'material-hugging-face' } }); } catch (e) { if (signal?.aborted) throw e; throw new Error('The registry of npm could not be reached. Check the connection and try again.'); }
    if (!r.ok || !r.body) throw new Error(`The registry of npm answered ${r.status}.`);
    const packed = `${to}.tgz`, hash = createHash('sha512'), total = Number(r.headers.get('content-length')) || 0; let done = 0;
    try {
      await pipeline(r.body, new Transform({ transform(c, _e, next) { done += c.length; hash.update(c); tell({ step: 'Downloading', done, total }); next(done > LIMIT ? new Error('The file is longer than expected.') : null, c); } }), createWriteStream(packed), { signal });
      if (`sha512-${hash.digest('base64')}` !== dist.integrity) throw new Error('The file is not the one that was published, so it was thrown away.');
      tell({ step: 'Unpacking', done: 0, total: 0 }); await rm(to, { recursive: true, force: true }); await mkdir(to, { recursive: true }); await unpack(['-xzf', packed, '-C', to, '--strip-components=1']);
      await writeFile(join(to, 'about.txt'), `${a.name} ${v}, by ${a.maker}\nFrom ${url.href}\n${dist.integrity}\nLicence: ${a.licence}, ${a.site}\n`);
    } finally { await rm(packed, { force: true }).catch(() => {}); }
  }
  /** Fetches one version, starts it once, and only then makes it the one in use. */
  function install(id, { version: want, tell = () => {} } = {}) {
    const a = known(id), was = jobs.get(id); if (was) { was.tells.add(tell); return was.work; }
    const stop = new AbortController(), job = { stop, tells: new Set([tell]), now: { step: 'Starting', done: 0, total: 0 } }; jobs.set(id, job);
    const say = (n) => { job.now = { step: n.step, done: n.done ?? 0, total: n.total ?? 0 }; for (const t of job.tells) t(job.now); for (const l of listeners) l(id, job.now); };
    job.work = (async () => {
      const files = a.files(kind); if (!files.length) throw new Error(`${a.name} is not published for this computer.`);
      const v = want ?? await latest(id); if (!VERSION.test(v)) throw new Error('That is not a version.');
      const to = join(dir(id), v), work = join(dir(id), `.new-${randomBytes(4).toString('hex')}`); await mkdir(dir(id), { recursive: true });
      if (!existsSync(at(id, v))) try {
        let found;
        for (const f of files) {
          await fetchOne(a, f, v, work, say, stop.signal); const p = join(work, a.inside(kind, platform)); if (!existsSync(p)) throw new Error(`The archive holds no ${a.name} for this computer.`);
          if (platform !== 'win32') for (const d of [dirname(p), join(work, 'vendor', TRIPLE[kind] ?? '', 'codex-path'), join(work, 'vendor', TRIPLE[kind] ?? '', 'codex-resources')]) for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) if (e.isFile() && !/\.\w+$/.test(e.name)) await chmod(join(d, e.name), 0o755);
          say({ step: 'Starting it once' }); found = await version(p, env); if (found) break;
        }
        if (!found) throw new Error(`The fetched ${a.name} does not start on this computer.`);
        await rename(work, to);
      } finally { await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {}); }
      await keep(id, { version: v });
      // The one before stays, to go back to. Older ones go, unless they are in use this moment.
      for (const old of (await versions(id)).filter((x) => x !== v).slice(1)) await rm(join(dir(id), old), { recursive: true, force: true }).catch(() => {});
      return v;
    })().finally(() => { jobs.delete(id); for (const l of listeners) l(id, undefined); });
    job.work.catch(() => {}); return job.work;
  }
  return {
    look, latest, install, own, kind,
    list: () => Promise.all(Object.keys(AGENTS).map(look)),
    stop: (id) => jobs.get(id)?.stop.abort(),
    watch: (f) => { listeners.add(f); return () => listeners.delete(f); },
    async use(id, o) { known(id); if (o.version !== undefined && !(await versions(id)).includes(o.version)) throw new Error('That version is not here.'); await keep(id, { ...(o.version ? { version: o.version } : {}), ...(o.use ? { use: o.use === 'own' ? 'own' : 'app' } : {}) }); return look(id); },
    async remove(id, v) { known(id); if (jobs.has(id)) throw new Error('It is being fetched right now.'); if (!(await versions(id)).includes(v)) throw new Error('That version is not here.'); await rm(join(dir(id), v), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); return look(id); },
    /** The licence as it came with the program, or as its maker words it. */
    async licence(id) { const l = await look(id), v = l.version; for (const f of v ? ['LICENSE', 'LICENSE.md', 'LICENSE.txt'] : []) if (existsSync(join(dir(id), v, f))) return readFileSync(join(dir(id), v, f), 'utf8'); return readFile(new URL(`./licences/${id}.txt`, import.meta.url), 'utf8'); },
    /** The program to start, fetched first when it is not here. */
    async need(id, tell) { let l = await look(id); if (!l.program) { await install(id, { tell }); l = await look(id); } if (!l.program) throw new Error(`${l.name} was fetched but cannot be found.`); return l; },
    size: async (id) => { const l = await look(id); return l.program ? (await stat(l.program)).size : 0; },
  };
}
