// The sites of the web app builder: each is a folder with its project file and what it was built
// into. Versions are kept by Git where it is installed. Docker runs them, and a new version takes
// over only once it answers.
import { spawn, execFile } from 'node:child_process';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { dataDir } from './where.mjs';

const home = () => join(dataDir(), 'sites');
const ID = /^(?!(?:con|prn|aux|nul|com\d|lpt\d)$)[a-z0-9][a-z0-9-]{0,50}$/;
const folder = (id) => { if (!ID.test(id ?? '')) throw new Error('That site is not here.'); return join(home(), id); };
const exec = (file, args, o = {}) => new Promise((done) => execFile(file, args, { timeout: 60_000, windowsHide: true, maxBuffer: 32 * 1024 * 1024, ...o }, (e, out, err) => done({ ok: !e, out: String(out), err: e ? String(err || e.message).trim() : '', missing: e?.code === 'ENOENT' })));
const git = (id, ...args) => exec('git', ['-c', 'user.name=Material Hugging Face', '-c', 'user.email=sites@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.autocrlf=false', ...args], { cwd: folder(id), env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_DIR: join(folder(id), '.git'), GIT_WORK_TREE: folder(id) } });
const docker = (...args) => exec('docker', args);
const exists = (p) => stat(p).then(() => true, () => false);
const PROJECT = 'project.site.json';

async function put(path, body) { await mkdir(dirname(path), { recursive: true }); const part = `${path}.${randomBytes(4).toString('hex')}.part`; await writeFile(part, body); await rename(part, path); }

/** One writer at a time for each site. */
const line = new Map();
const inTurn = (id, f) => { const p = (line.get(id) ?? Promise.resolve()).then(f, f); line.set(id, p.catch(() => {})); return p; };

async function writeFiles(id, files) {
  const at = folder(id), entries = Object.entries(files ?? {});
  if (!files?.[PROJECT] || entries.length > 5000) throw new Error('The site could not be read.');
  for (const [name] of entries) { const p = resolve(at, name); if (!p.startsWith(at + sep) || /(^|[\\/])\.git([\\/]|$)/.test(name) || /[\\:*?"<>|\0]/.test(name) || /(^|\/)(con|prn|aux|nul|com\d|lpt\d)(\.|\/|$)/i.test(name)) throw new Error(`The file name ${name} cannot be used.`); }
  await mkdir(at, { recursive: true });
  // The built pages are made anew each time, so a removed page is gone here too.
  await rm(join(at, 'site'), { recursive: true, force: true });
  for (const [name, body] of entries) await put(join(at, name), typeof body === 'string' ? body : Buffer.from(body));
}

const jobs = new Map();
const freePort = (host) => new Promise((ok, no) => { const s = createServer().once('error', no).listen(0, host, () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const portFree = (host, port) => new Promise((ok) => { const s = createServer().once('error', () => ok(false)).listen(port, host, () => s.close(() => ok(true))); });
const label = (id) => `material-hugging-face.site=${id}`;
async function state(id) {
  const r = await docker('ps', '-a', '--filter', `label=${label(id)}`, '--format', '{{json .}}');
  if (!r.ok) return { docker: r.missing ? 'missing' : 'stopped', here: [] };
  return { docker: 'running', here: r.out.split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((c) => ({ name: c.Names, state: c.State, status: c.Status, trial: c.Names.endsWith('-trial'), url: /(?:^|, )([\d.]+):(\d+)->8080/.exec(c.Ports)?.slice(1, 3).join(':') ?? '' })) };
}
async function healthy(port, host, name) {
  const until = Date.now() + 40_000;
  while (Date.now() < until) { try { if ((await fetch(`http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}/healthz`, { signal: AbortSignal.timeout(2000) })).ok) return true; } catch { /* not yet */ } if ((await docker('inspect', '-f', '{{.State.Status}}', name)).out.trim() === 'exited') return false; await new Promise((r) => setTimeout(r, 400)); }
  return false;
}

/** Takes a container away and waits until it is gone: one that keeps falling over can be busy when asked. */
async function drop(name) {
  for (let i = 0; i < 20; i++) {
    await docker('rm', '-f', name);
    if (!(await docker('ps', '-aq', '--filter', `name=^/?${name}$`)).out.trim()) return;
    await new Promise((r) => setTimeout(r, 500));
  }
}
async function dropImages(id, keep) {
  const images = await docker('images', '--filter', `label=${label(id)}`, '--format', '{{.Repository}}:{{.Tag}}');
  for (const i of images.out.split('\n').filter((x) => x.startsWith(`mhf-site-${id}:`) && x !== keep)) await docker('rmi', i);
}

async function host(id, o, job) {
  const step = (text) => { job.step = text; job.log.push(text); };
  const at = o.everyone === true ? '0.0.0.0' : '127.0.0.1', stamp = Date.now().toString(36), image = `mhf-site-${id}`;
  const before = await state(id);
  if (before.docker !== 'running') throw new Error(before.docker === 'missing' ? 'Docker is not installed on this computer.' : 'Docker is not running. Start it, then try again.');
  step('Building the image');
  await new Promise((ok, no) => {
    const p = spawn('docker', ['build', '--progress', 'plain', '-t', `${image}:${stamp}`, '--label', label(id), folder(id)], { windowsHide: true });
    job.stop = () => p.kill();
    const hear = (c) => { for (const l of String(c).split('\n')) if (l.trim()) job.log.push(l.slice(0, 400)); if (job.log.length > 400) job.log.splice(0, job.log.length - 400); };
    p.stdout.on('data', hear); p.stderr.on('data', hear); p.on('error', no); p.on('close', (code) => (code === 0 ? ok() : no(new Error(job.stopped ? 'Stopped.' : `Docker could not build it: ${job.log.slice(-3).join(' ')}`))));
  });
  job.stop = undefined;
  const wanted = Number(o.port), old = before.here.filter((c) => c.state === 'running' && !c.trial);
  if (wanted && (!Number.isInteger(wanted) || wanted < 1024 || wanted > 65535)) throw new Error('Choose a port between 1024 and 65535.');
  const mine = old.some((c) => c.url.endsWith(`:${wanted}`));
  if (wanted && !mine && !(await portFree(at, wanted))) throw new Error(`Port ${wanted} is in use by another program.`);
  const run = (name, port, host, again = 'unless-stopped') => exec('docker', ['run', '-d', '--name', name, '--label', label(id), '--restart', again, '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', '--memory', '512m', '-p', `${host}:${port}:8080`, '-v', `mhf-site-${id}:/data`, ...(o.token ? ['-e', 'HF_TOKEN'] : []), `${image}:${stamp}`], { env: { ...process.env, ...(o.token ? { HF_TOKEN: o.token } : {}) } });
  // First somewhere quiet, to see that it answers. The one running now stays up until then.
  step('Trying it before it takes over');
  const trial = `mhf-site-${id}-trial`, quiet = await freePort('127.0.0.1');
  await drop(trial);
  const t = await run(trial, quiet, '127.0.0.1', 'no');
  const good = t.ok && await healthy(quiet, '127.0.0.1', trial);
  const said = good ? '' : (await docker('logs', '--tail', '5', trial)).out;
  await drop(trial);
  if (!good) { await docker('rmi', `${image}:${stamp}`); throw new Error(`The new version did not answer, so ${old.length ? 'the one before still runs' : 'nothing was started'}. ${t.err || said}`.trim()); }
  step('Taking over');
  const port = wanted || Number(old[0]?.url.split(':')[1]) || await freePort(at);
  for (const c of old) await docker('stop', '-t', '5', c.name);
  const name = `mhf-site-${id}-${stamp}`;
  const r = await run(name, port, at);
  if (!r.ok || !(await healthy(port, at, name))) {
    await drop(name);
    for (const c of old) await docker('start', c.name);
    throw new Error(`It could not take over${old.length ? ', so the one before was started again' : ''}. ${r.err}`.trim());
  }
  for (const c of before.here) if (c.name !== name) await drop(c.name);
  // Images of this site alone, and never the one in use.
  await dropImages(id, `${image}:${stamp}`);
  job.url = `http://localhost:${port}`; job.everyone = at === '0.0.0.0'; step('Running');
}

export async function runSites(o, { token } = {}) {
  try { return { ok: true, output: JSON.stringify(await act(o, token) ?? null), changed: /save|delete|version$|host$/.test(o.op) }; } catch (e) { return { ok: false, output: '', error: e instanceof Error ? e.message : String(e) }; }
}
async function act(o, token) {
  switch (o.op) {
    case 'site-list': {
      const out = [];
      for (const d of await readdir(home(), { withFileTypes: true }).catch(() => [])) if (d.isDirectory() && ID.test(d.name)) { try { const p = join(home(), d.name, PROJECT); out.push({ id: d.name, name: JSON.parse(await readFile(p, 'utf8')).name, at: (await stat(p)).mtimeMs }); } catch { /* not a site */ } }
      return out.sort((a, b) => b.at - a.at);
    }
    case 'site-new': { const base = String(o.id).slice(0, 40); if (!ID.test(base)) throw new Error('Give the site a name with letters or numbers.'); let id = base; for (let i = 2; await exists(folder(id)); i++) id = `${base}-${i}`; await inTurn(id, () => writeFiles(id, o.files)); return { id }; }
    case 'site-read': return JSON.parse(await readFile(join(folder(o.id), PROJECT), 'utf8'));
    case 'site-save': return inTurn(o.id, () => writeFiles(o.id, o.files));
    case 'site-delete': return inTurn(o.id, async () => { const s = await state(o.id); for (const c of s.here) await drop(c.name); if (s.docker === 'running') await dropImages(o.id); await rm(folder(o.id), { recursive: true, force: true }); });
    case 'site-version': return inTurn(o.id, async () => {
      if (!(await exists(join(folder(o.id), '.git')))) { const r = await exec('git', ['init', '-q', '-b', 'main', folder(o.id)]); if (!r.ok) throw new Error(r.missing ? 'Keeping versions needs Git, which is not on this computer. The site itself is saved.' : r.err); }
      await git(o.id, 'add', '-A');
      const r = await git(o.id, 'commit', '-q', '-m', String(o.note || 'Saved').slice(0, 200));
      if (!r.ok && !/nothing to commit/.test(r.err + r.out)) throw new Error(r.err || r.out);
      return { made: r.ok };
    });
    case 'site-versions': { if (!(await exists(join(folder(o.id), '.git')))) return []; const r = await git(o.id, 'log', '-n', '300', '--format=%H%x09%ct%x09%s'); return r.ok ? r.out.split('\n').filter(Boolean).map((l) => { const [hash, at, ...note] = l.split('\t'); return { hash, at: Number(at) * 1000, note: note.join(' ') }; }) : []; }
    case 'site-version-read': { if (!/^[0-9a-f]{40}$/.test(o.hash ?? '')) throw new Error('That version is not here.'); const r = await git(o.id, 'show', `${o.hash}:${PROJECT}`); if (!r.ok) throw new Error('That version could not be read.'); return JSON.parse(r.out); }
    case 'site-state': { folder(o.id); const j = jobs.get(o.id); return { ...(await state(o.id)), folder: folder(o.id), job: j ? { step: j.step, done: j.done, error: j.error, url: j.url, log: j.log.slice(-40) } : undefined }; }
    case 'site-host': {
      folder(o.id);
      if (jobs.get(o.id) && !jobs.get(o.id).done) throw new Error('This site is being started already.');
      const key = o.withToken === true ? await token?.() : undefined;
      if (o.withToken === true && !key) throw new Error('Connect a Hugging Face account in the app first.');
      const job = { step: 'Starting', log: [], done: false }; jobs.set(o.id, job);
      void inTurn(o.id, () => host(o.id, { port: o.port, everyone: o.everyone, token: key }, job)).catch((e) => { job.error = e.message; }).finally(() => { job.done = true; });
      return { started: true };
    }
    case 'site-host-stop': { folder(o.id); const j = jobs.get(o.id); if (j && !j.done && j.stop) { j.stopped = true; j.stop(); return { stopped: true }; } for (const c of (await state(o.id)).here) await drop(c.name); jobs.delete(o.id); return { stopped: true }; }
    case 'site-answers': { const c = (await state(o.id)).here.find((x) => x.state === 'running' && !x.trial); if (!c) throw new Error('The site is not running, so its answers cannot be read now.'); const r = await docker('exec', c.name, 'sh', '-c', 'tail -n 1000 /data/answers.jsonl 2>/dev/null || true'); if (!r.ok) throw new Error(r.err); return r.out.split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }).reverse(); }
    default: throw new Error('That action is not allowed.');
  }
}
