// Downloads: a list that survives a restart, several files at once, each one continued where it
// stopped and checked against the hash the Hub published before it counts as done.
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { once } from 'node:events';
import { folderName, hashFile, inside, place, writeRef } from './cache.mjs';
import { failure, explain } from './client.mjs';

const TYPES = ['model', 'dataset', 'space', 'kernel'];
const prefix = { model: '', dataset: 'datasets/', space: 'spaces/', kernel: 'kernels/' };

/** "*.safetensors" and "data/**": * stays inside a folder unless it is the whole start or doubled. */
export function matcher(patterns) {
  const list = (patterns ?? []).map((p) => p.trim()).filter(Boolean).map((p) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*').replace(/\?/g, '.')}${p.endsWith('/') ? '.*' : ''}$`));
  return (path) => list.some((r) => r.test(path));
}

/** Repositories that arrive at the same time. The others wait in line and start by themselves. */
const AT_ONCE = 2;

export function createDownloads({ file, client, config, emit = () => {}, onDone = () => {} }) {
  let closing = false;
  let list = [];
  const active = new Map(); // id -> AbortController
  const speed = new Map();
  let ready = null;
  let queue = Promise.resolve();
  const runs = new Map(); // what is under way, by download, to wait for its end
  const save = () => (queue = queue.catch(() => {}).then(async () => { await mkdir(dirname(file), { recursive: true }); await writeFile(`${file}.new`, JSON.stringify(list)); await rename(`${file}.new`, file); }));
  const load = () => (ready ??= readFile(file, 'utf8').then(async (t) => { list = JSON.parse(t).map((d) => (['running', 'checking'].includes(d.state) ? { ...d, state: 'waiting' } : d)); await Promise.all(list.filter((d) => d.state !== 'done').map(weigh)); }, () => {}).catch(() => { list = []; }).then(next));
  /** How much of each file is really on the disk: what was written down last can be older than that. */
  async function weigh(d) {
    const root = join(config.cache(), folderName(d.type, d.repo));
    for (const f of d.files) if (f.state !== 'done') { const t = d.dir ? inside(d.dir, f.path) : join(root, 'blobs', f.oid); f.got = Math.min(f.size, (await stat(`${t}.incomplete`).catch(() => null))?.size ?? 0); if (f.state === 'running') f.state = 'waiting'; }
  }
  /** Starts what waits, the longest waiting first, as far as there is room. */
  function next() {
    if (closing) return;
    for (const d of [...list].reverse()) { if (active.size >= AT_ONCE) break; if (d.state === 'waiting' && !active.has(d.id)) runs.set(d.id, run(d).catch(() => {})); }
  }

  const view = (d) => ({ id: d.id, type: d.type, repo: d.repo, revision: d.revision, commit: d.commit, state: d.state, error: d.error, needs: d.needs, total: d.total, done: Math.min(d.total, d.files.reduce((n, f) => n + (f.state === 'done' ? f.size : f.got ?? 0), 0)), speed: d.state === 'running' ? speed.get(d.id)?.rate ?? 0 : 0, added: d.added, ended: d.ended, dir: d.dir, path: d.path, count: d.files.length, finished: d.files.filter((f) => f.state === 'done').length, now: d.files.filter((f) => f.state === 'running').map((f) => f.path).slice(0, 4), files: d.files.length <= 400 ? d.files.map((f) => ({ path: f.path, size: f.size, got: f.state === 'done' ? f.size : f.got ?? 0, state: f.state, error: f.error })) : undefined });
  let timer = null;
  const tell = (d, now = false) => {
    if (now) { clearTimeout(timer); timer = null; emit({ list: list.map(view) }); return; }
    timer ??= setTimeout(() => { timer = null; emit({ list: list.map(view) }); }, 250);
  };

  /** The files of a repository at one commit, with their sizes and hashes. */
  async function files(type, repo, revision) {
    const info = await client.call('repo.revision', { repo_type: type, repo_id: repo, revision });
    if (!info.ok) return info;
    const out = [];
    let r = await client.call('repo.tree', { repo_type: type, repo_id: repo, revision: info.data.sha, recursive: true });
    for (;;) {
      if (!r.ok) return r;
      for (const f of r.data) if (f.type === 'file') out.push({ path: f.path, size: f.lfs?.size ?? f.size ?? 0, oid: f.lfs?.oid ?? f.oid, large: !!f.lfs });
      if (!r.next) break;
      r = await client.page(r.next);
    }
    return { ok: true, commit: info.data.sha, files: out };
  }

  async function plan({ type = 'model', repo, revision = 'main', include, exclude, files: only }) {
    if (!TYPES.includes(type)) return { ok: false, error: 'That kind of repository cannot be downloaded.' };
    const r = await files(type, repo, revision);
    if (!r.ok) return r;
    const yes = include?.length ? matcher(include) : () => true;
    const no = exclude?.length ? matcher(exclude) : () => false;
    const chosen = r.files.filter((f) => (only ? only.includes(f.path) : yes(f.path) && !no(f.path)));
    return { ok: true, commit: r.commit, files: chosen, total: chosen.reduce((n, f) => n + f.size, 0), of: r.files.length };
  }

  async function add(request) {
    await load();
    const p = await plan(request);
    if (!p.ok) return p;
    if (!p.files.length) return { ok: false, error: 'No file of this repository matches that choice.' };
    const { type = 'model', repo, revision = 'main', dir } = request;
    // Asked for twice: the one that is there goes on, so there are never two of the same.
    const want = p.files.map((f) => f.path).sort().join('\n'), same = list.find((d) => d.type === type && d.repo === repo && d.commit === p.commit && (d.dir || '') === (dir || '') && d.state !== 'done' && d.files.map((f) => f.path).sort().join('\n') === want);
    if (same) { if (['paused', 'failed'].includes(same.state)) await resume(same.id); return { ok: true, id: same.id, path: same.path, already: true }; }
    const room = await free(dir || config.cache());
    // What is here already, from any Hugging Face tool, takes no more space.
    const blobs = join(config.cache(), folderName(type, repo), 'blobs'), got = dir ? 0 : (await Promise.all(p.files.map(async (f) => Math.min(f.size ?? 0, (await stat(join(blobs, f.oid)).catch(() => stat(join(blobs, `${f.oid}.incomplete`))).catch(() => ({ size: 0 }))).size)))).reduce((n, x) => n + x, 0), more = p.total - got;
    if (room !== null && room < more) return { ok: false, error: `There is not enough space: ${size(more)} is needed and ${size(room)} is free.` };
    const d = { id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, type, repo, revision, commit: p.commit, dir: dir || '', state: 'waiting', added: Date.now(), total: p.total, files: p.files.map((f) => ({ ...f, state: 'waiting', got: 0 })) };
    d.path = dir || join(config.cache(), folderName(type, repo), 'snapshots', p.commit);
    list.unshift(d);
    await save();
    tell(d, true);
    next();
    return { ok: true, id: d.id, path: d.path };
  }

  async function free(dir) {
    for (let at = dir; ; at = dirname(at)) {
      const s = await statfs(at).catch(() => null);
      if (s) return s.bavail * s.bsize;
      if (dirname(at) === at) return null;
    }
  }

  async function one(d, f, signal) {
    const root = join(config.cache(), folderName(d.type, d.repo));
    const target = d.dir ? inside(d.dir, f.path) : join(root, 'blobs', f.oid);
    const finalPath = d.dir ? target : inside(join(root, 'snapshots', d.commit), f.path);
    const partial = `${target}.incomplete`;
    await mkdir(dirname(target), { recursive: true });
    const kind = f.large ? 'sha256' : 'git';
    // Already here, from this app or from any other Hugging Face tool.
    for (const have of new Set([target, finalPath])) {
      const s = await stat(have).catch(() => null);
      if (s?.size === f.size && (!d.dir || (await hashFile(have, kind, undefined, signal)) === f.oid)) {
        if (!d.dir && have === target) await place(root, d.commit, f.path, f.oid, { link: config.symlinks() });
        f.state = 'done'; f.got = f.size; return;
      }
    }
    f.state = 'running'; f.error = undefined;
    const hub = config.hosts().hub.replace(/\/+$/, '');
    const url = `${hub}/${prefix[d.type]}${d.repo}/resolve/${d.commit}/${f.path.split('/').map(encodeURIComponent).join('/')}`;
    for (let attempt = 0; ; attempt++) {
      let start = (await stat(partial).catch(() => null))?.size ?? 0;
      if (start > f.size) { await rm(partial, { force: true }); start = 0; }
      f.got = start;
      if (start === f.size && f.size > 0) break;
      try {
        const res = await client.raw(url, { signal, headers: start ? { range: `bytes=${start}-` } : {} });
        if (!res.ok) {
          await res.body?.cancel?.();
          const e = Object.assign(new Error(explain(res.status, res.headers.get('x-error-code'), res.headers.get('x-error-message')).error), { status: res.status, needs: explain(res.status, res.headers.get('x-error-code')).needs });
          throw e;
        }
        // A server that ignores the range sends the file from its start.
        const append = start > 0 && res.status === 206;
        if (!append) f.got = 0;
        const out = createWriteStream(partial, { flags: append ? 'a' : 'w' });
        try {
          for await (const chunk of res.body ?? []) {
            if (signal.aborted) throw signal.reason;
            if (!out.write(chunk)) await once(out, 'drain');
            f.got += chunk.length;
            count(d, chunk.length);
            tell(d);
          }
        } finally { out.end(); await once(out, 'close').catch(() => {}); }
        if (f.got !== f.size) throw new Error(`The connection ended early, after ${size(f.got)} of ${size(f.size)}.`);
        break;
      } catch (e) {
        if (signal.aborted) throw e;
        const lasting = e.status && e.status < 500 && e.status !== 429 && e.status !== 408;
        if (lasting || attempt >= 4) throw e;
        await new Promise((ok, no) => { const t = setTimeout(ok, Math.min(30_000, 1000 * 2 ** attempt)); signal.addEventListener('abort', () => { clearTimeout(t); no(signal.reason); }, { once: true }); });
      }
    }
    if (f.size === 0) await writeFile(partial, '');
    if ((await hashFile(partial, kind, undefined, signal)) !== f.oid) {
      await rm(partial, { force: true });
      f.got = 0;
      throw new Error('The file that arrived is not the one Hugging Face published, so it was thrown away. Try again.');
    }
    await rename(partial, target);
    if (!d.dir) await place(root, d.commit, f.path, f.oid, { link: config.symlinks() });
    f.state = 'done'; f.got = f.size;
  }

  function count(d, bytes) {
    const now = Date.now();
    const s = speed.get(d.id) ?? { at: now, bytes: 0, rate: 0 };
    s.bytes += bytes;
    if (now - s.at >= 1000) { const r = (s.bytes * 1000) / (now - s.at); s.rate = s.rate ? s.rate * 0.6 + r * 0.4 : r; s.at = now; s.bytes = 0; }
    speed.set(d.id, s);
  }

  async function run(d) {
    if (active.has(d.id)) return;
    const stop = new AbortController();
    active.set(d.id, stop);
    d.state = 'running'; d.error = undefined; d.needs = undefined;
    tell(d, true);
    const todo = d.files.filter((f) => f.state !== 'done');
    let failed = null;
    const worker = async () => {
      for (let f = todo.shift(); f && !stop.signal.aborted; f = todo.shift()) {
        try { await one(d, f, stop.signal); }
        catch (e) {
          if (stop.signal.aborted) { f.state = 'waiting'; return; }
          f.state = 'failed';
          f.error = e.status ? e.message : failure(e).error;
          failed ??= { error: `${f.path}: ${f.error}`, needs: e.needs };
          // A refusal is the same for every file, so the rest are not asked for.
          if ([401, 402, 403].includes(e.status)) todo.length = 0;
        }
        tell(d);
        void save();
      }
    };
    await Promise.all(Array.from({ length: Math.min(config.parallel(), Math.max(1, todo.length)) }, worker));
    active.delete(d.id);
    speed.delete(d.id);
    if (stop.signal.aborted) { if (d.state !== 'removed') d.state = closing || d.again ? 'waiting' : 'paused'; delete d.again; }
    else if (failed) { d.state = 'failed'; Object.assign(d, failed); }
    else {
      if (!d.dir) await writeRef(join(config.cache(), folderName(d.type, d.repo)), d.revision, d.commit).catch(() => {});
      if (d.state !== 'removed') d.state = 'done';
      d.ended = Date.now();
      onDone(view(d));
    }
    if (d.state === 'removed') list = list.filter((x) => x !== d);
    next();
    await save();
    tell(d, true);
  }
  async function resume(id) {
    await load();
    const d = find(id);
    if (!d || d.state === 'done') return { ok: false, error: 'There is nothing left to download.' };
    if (active.has(id)) { if (active.get(id).signal.aborted) d.again = true; return { ok: true }; } // pressed before the pause was through
    for (const f of d.files) if (f.state === 'failed') f.state = 'waiting';
    d.state = 'waiting'; d.error = undefined; d.needs = undefined;
    tell(d, true); next(); await save();
    return { ok: true };
  }

  const find = (id) => list.find((d) => d.id === id);
  /** Waits until a stopped download is written down, so a restart right after a pause finds it paused. */
  const settled = (id) => Promise.race([runs.get(id), new Promise((r) => { setTimeout(r, 3000).unref?.(); })]);
  return {
    plan, add, files, free: () => free(config.cache()),
    list: async () => { await load(); return list.map(view); },
    async pause(id) {
      await load();
      const d = find(id);
      if (active.has(id)) { active.get(id).abort(new Error('paused')); await settled(id); }
      else if (d?.state === 'waiting') { d.state = 'paused'; tell(d, true); await save(); }
      return { ok: true };
    },
    resume,
    /** Takes it off the list. Finished files stay; pieces of unfinished ones are removed. */
    async remove(id) {
      await load();
      const d = find(id);
      if (!d) return { ok: true };
      const was = active.get(id);
      if (was) { d.state = 'removed'; was.abort(new Error('removed')); }
      else { list = list.filter((x) => x !== d); await save(); }
      const root = join(config.cache(), folderName(d.type, d.repo));
      setTimeout(() => { for (const f of d.files) if (f.state !== 'done') void rm(`${d.dir ? inside(d.dir, f.path) : join(root, 'blobs', f.oid)}.incomplete`, { force: true }).catch(() => {}); }, was ? 500 : 0);
      tell(d, true);
      return { ok: true };
    },
    busy: () => active.size, stopAll: () => { closing = true; for (const s of active.values()) s.abort(new Error('closing')); },
  };
}

export function size(n) {
  if (n < 1000) return `${n} B`;
  const units = ['kB', 'MB', 'GB', 'TB', 'PB'];
  let i = -1;
  do { n /= 1000; i++; } while (n >= 1000 && i < units.length - 1);
  return `${n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.round(n)} ${units[i]}`;
}
