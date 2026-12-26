// Ollama without an installer: the published archive goes into the app's own folder after its sum
// is checked, and the app starts it. Nothing on the system changes, and removing it removes a folder.
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, mkdir, readdir, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as zlib from 'node:zlib';

const LATEST = 'https://api.github.com/repos/ollama/ollama/releases/latest';
const HOSTS = /^(api\.github\.com|github\.com|[a-z0-9-]+\.githubusercontent\.com)$/;
const NAMES = {
  win32: { x64: ['ollama-windows-amd64.zip'], arm64: ['ollama-windows-arm64.zip'] },
  linux: { x64: ['ollama-linux-amd64.tar.zst', 'ollama-linux-amd64.tgz'], arm64: ['ollama-linux-arm64.tar.zst', 'ollama-linux-arm64.tgz'] },
};
const LIMIT = 6 * 1024 ** 3;

async function get(fetcher, address, signal) {
  let url = new URL(address);
  for (let i = 0; i < 6; i++) {
    if (url.protocol !== 'https:' || !HOSTS.test(url.hostname)) throw new Error('The publisher of Ollama points somewhere else, so nothing was fetched.');
    let res;
    try { res = await fetcher(url.href, { redirect: 'manual', headers: { 'user-agent': 'material-hugging-face' }, signal }); } catch (e) { if (signal?.aborted) throw e; throw new Error('The publisher of Ollama could not be reached. Check the connection and try again.'); }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { url = new URL(res.headers.get('location'), url); continue; }
    if (!res.ok) throw new Error(`The publisher of Ollama answered ${res.status}.`);
    return res;
  }
  throw new Error('The publisher of Ollama keeps sending us on.');
}
const tar = (args) => new Promise((ok, no) => execFile(process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar', args, { windowsHide: true, maxBuffer: 1 << 24 }, (e, _o, err) => (e ? no(new Error(`The archive could not be unpacked. ${String(err).slice(0, 200)}`.trim())) : ok())));

export async function findOwn(root, platform = process.platform) {
  const name = platform === 'win32' ? 'ollama.exe' : 'ollama';
  for (const p of [join(root, 'now', name), join(root, 'now', 'bin', name)]) if (await stat(p).then((s) => s.isFile(), () => false)) return p;
  return undefined;
}

/** What would be fetched: the version, the size and the published sum. */
export async function plan({ fetcher = fetch, platform = process.platform, arch = process.arch } = {}) {
  const names = NAMES[platform]?.[arch];
  if (!names) throw new Error('There is no Ollama to fetch for this computer. Get it from ollama.com.');
  const r = await (await get(fetcher, LATEST, AbortSignal.timeout(30_000))).json();
  const a = names.map((n) => r.assets?.find((x) => x.name === n)).find(Boolean);
  const sum = /^sha256:([0-9a-f]{64})$/.exec(a?.digest ?? '')?.[1];
  if (!a || !sum || !(a.size > 0 && a.size < LIMIT)) throw new Error('The publisher of Ollama described the file in a way this app does not take.');
  return { version: String(r.tag_name).replace(/^v/, ''), name: a.name, size: a.size, url: a.browser_download_url, sum };
}

export async function fetchOllama(root, { fetcher = fetch, tell = () => {}, signal, platform = process.platform, arch = process.arch, check = true } = {}) {
  const p = await plan({ fetcher, platform, arch });
  await mkdir(root, { recursive: true });
  const disk = await statfs(root).catch(() => undefined);
  if (disk && disk.bavail * disk.bsize < p.size * 3) throw new Error(`Ollama needs about ${Math.ceil((p.size * 3) / 1024 ** 3)} GB free on this disk while it is unpacked.`);
  const work = join(root, `.new-${randomBytes(5).toString('hex')}`), out = join(work, 'out'), packed = join(work, p.name);
  await mkdir(out, { recursive: true });
  try {
    const hash = createHash('sha256'); let got = 0;
    await pipeline((await get(fetcher, p.url, signal)).body, new Transform({ transform(c, _e, done) { got += c.length; hash.update(c); tell({ step: 'Downloading', done: got, total: p.size, version: p.version }); done(got > p.size ? new Error('The file is longer than published.') : null, c); } }), createWriteStream(packed), { signal });
    if (got !== p.size || hash.digest('hex') !== p.sum) throw new Error('The file is not the one that was published, so it was thrown away.');
    tell({ step: 'Unpacking', done: 0, total: 0, version: p.version });
    if (p.name.endsWith('.zst')) {
      if (!zlib.createZstdDecompress) throw new Error('This version of the app cannot unpack the archive.');
      const plain = join(work, 'ollama.tar');
      await pipeline((await import('node:fs')).createReadStream(packed), zlib.createZstdDecompress(), createWriteStream(plain), { signal });
      await tar(['-xf', plain, '-C', out]);
    } else await tar(['-xf', packed, '-C', out]);
    await rm(packed, { force: true });
    signal?.throwIfAborted();
    const next = join(root, 'now');
    await writeFile(join(out, 'about.txt'), `Ollama ${p.version}\nFrom https://github.com/ollama/ollama, sha256 ${p.sum}\nLicence: MIT\n`);
    await rm(next, { recursive: true, force: true });
    await rename(out, next);
    const own = await findOwn(root, platform);
    if (!own) throw new Error('The archive holds no Ollama for this computer.');
    if (platform !== 'win32') await chmod(own, 0o755);
    if (check) await new Promise((ok, no) => execFile(own, ['--version'], { timeout: 30_000, windowsHide: true }, (e) => (e ? no(new Error('The fetched Ollama does not start on this computer.')) : ok())));
    return { command: own, version: p.version };
  } finally { await rm(work, { recursive: true, force: true }); }
}

/** The copy this app fetched, and the process it runs while the app is open. */
export function createOwn({ root, fetcher, answers }) {
  let child, job;
  const stop = () => { const c = child; child = undefined; c?.kill(); };
  process.once('exit', stop);
  return {
    async state() { const own = await findOwn(root()); return { own: !!own, ownVersion: own ? /^Ollama (\S+)/.exec(await readFile(join(root(), 'now', 'about.txt'), 'utf8').catch(() => ''))?.[1] : undefined, mine: !!child, job: job ? { step: job.step, done: job.done, total: job.total, error: job.error, state: job.state } : undefined }; },
    plan: () => plan({ fetcher }),
    get(then) {
      if (job?.state === 'running') return;
      const j = (job = { state: 'running', step: 'Starting', done: 0, total: 0, stop: new AbortController() });
      stop();
      fetchOllama(root(), { fetcher, signal: j.stop.signal, tell: (t) => Object.assign(j, t) }).then(async () => { j.step = 'Starting it'; await then?.(); j.state = 'done'; }).catch((e) => { j.state = j.stop.signal.aborted ? 'stopped' : 'failed'; j.error = j.state === 'failed' ? e.message : ''; });
    },
    cancel() { job?.stop?.abort(); },
    async start(command) {
      if (child || await answers()) return;
      const c = (child = spawn(command ?? (await findOwn(root())) ?? 'ollama', ['serve'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }));
      let said = '', failed;
      c.stderr.on('data', (d) => { said = (said + d).slice(-2000); });
      c.once('error', (e) => { failed = e; }); c.once('exit', () => { failed ??= new Error('ended'); if (child === c) child = undefined; });
      for (let i = 0; i < 100; i++) { if (failed) throw new Error(`Ollama did not start. ${said.trim().split('\n').at(-1)?.slice(0, 300) ?? ''}`.trim()); if (await answers()) return; await new Promise((r) => setTimeout(r, 200)); }
      stop(); throw new Error('Ollama was started but does not answer.');
    },
    stop,
    async remove() { stop(); await new Promise((r) => setTimeout(r, 500)); await rm(join(root(), 'now'), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); job = undefined; },
    async partial() { for (const n of await readdir(root()).catch(() => [])) if (n.startsWith('.new-')) await rm(join(root(), n), { recursive: true, force: true }); },
  };
}
