// Copies of a working folder before each turn of an agent, so that every change can be taken back,
// whichever agent made it and however it did it. A file that did not change since the last copy is
// not stored twice. What can be made again (packages, build output) is left out, and that is said.
import { createHash, randomBytes } from 'node:crypto';
import { constants, createReadStream, createWriteStream } from 'node:fs';
import { chmod, copyFile, lstat, mkdir, open, readdir, readFile, readlink, realpath, rename, rm, rmdir, stat, statfs, symlink, unlink, utimes, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { lineDiff } from './diff.mjs';

export const LEFT_OUT = ['node_modules', '.venv', 'venv', '__pycache__', '.next', '.nuxt', '.turbo', '.gradle', '.cache', 'target', 'bower_components', '.pytest_cache', '.mypy_cache', '.tox'];
const MB = 1024 ** 2, MOST_FILES = 60_000;
const text = (b) => { if (b.includes(0)) return undefined; const s = b.toString('utf8'); return s.includes('\uFFFD') && !b.includes(Buffer.from('\uFFFD')) ? undefined : s; };
const slash = (p) => p.split(sep).join('/');

/** On Windows a file that was just written may be held for a moment, by the program that wrote it or by a virus scanner. */
export async function patient(f, tries = 6) { for (let n = 1; ; n++) try { return await f(); } catch (e) { if (n >= tries || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || (process.platform !== 'win32' && e.code !== 'EBUSY')) throw e; await new Promise((r) => setTimeout(r, 60 * n)); } }

export function createCopies({ root, biggest = 200 * MB, whole = 4 * 1024 * MB }) {
  const blob = (sum) => join(root, 'files', sum.slice(0, 2), sum), about = (id) => join(root, 'sets', `${id}.json`), sets = new Map();
  let line = Promise.resolve(); const serial = (f) => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
  async function put(from, size) {
    const work = join(root, `.in-${randomBytes(6).toString('hex')}`); await mkdir(root, { recursive: true });
    try {
      // A disk that can share blocks makes this copy at once and without using room.
      await copyFile(from, work, constants.COPYFILE_FICLONE); const h = createHash('sha256'); await pipeline(createReadStream(work), h); const sum = h.digest('hex'), to = blob(sum);
      if (!(await stat(to).catch(() => undefined))) { await mkdir(dirname(to), { recursive: true }); await chmod(work, 0o600); await rename(work, to); }
      return { sum, size: size ?? (await stat(to)).size };
    } finally { await rm(work, { force: true }).catch(() => {}); }
  }
  /** Walks the folder. Links are kept as links and never followed. */
  async function walk(folder, leave, visit) {
    const names = new Set(leave), left = []; let files = 0, full = false;
    const go = async (dir) => {
      let l; try { l = await readdir(dir, { withFileTypes: true }); } catch (e) { left.push({ path: slash(relative(folder, dir)) || '.', why: e.code === 'EACCES' || e.code === 'EPERM' ? 'closed' : 'gone' }); return; }
      for (const e of l.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const p = join(dir, e.name), r = slash(relative(folder, p));
        if (e.isDirectory()) { if (names.has(e.name) || names.has(r)) { left.push({ path: r, why: 'made' }); continue; } await visit({ path: r, dir: true }); await go(p); continue; }
        if (!e.isFile() && !e.isSymbolicLink()) continue;
        if (++files > MOST_FILES) { if (!full) left.push({ path: r, why: 'many' }); full = true; return; }
        await visit({ path: r, at: p, link: e.isSymbolicLink() }, left);
      }
    };
    await go(folder); return { left, full };
  }
  /** Copies the folder as it is now. before is the copy to share unchanged files with. */
  const take = (folder, { leave = LEFT_OUT, before, signal } = {}) => serial(async () => {
    const top = await realpath(folder), was = before ? (await read(before)).files : {}, files = {}, dirs = [], disk = await statfs(root).catch(() => statfs(dirname(root)).catch(() => undefined)), room = disk ? disk.bavail * disk.bsize - 1024 * MB : Infinity; let size = 0, fresh = 0;
    const { left } = await walk(top, leave, async (e, left) => {
      signal?.throwIfAborted(); if (e.dir) { dirs.push(e.path); return; }
      const s = await lstat(e.at).catch(() => undefined); if (!s) return;
      if (e.link) { files[e.path] = { link: await readlink(e.at) }; return; }
      if (s.size > biggest) { left.push({ path: e.path, why: 'big', size: s.size }); return; }
      const o = was[e.path]; size += s.size;
      if (o && !o.link && o.size === s.size && o.time === s.mtimeMs && o.node === s.ino && o.change === s.ctimeMs) { files[e.path] = o; return; }
      if ((fresh += s.size) > whole || fresh > room) throw new Error('This folder is too large to keep a copy of. Leave out some of its parts, or choose a smaller folder.');
      try { files[e.path] = { ...(await patient(() => put(e.at, s.size))), time: s.mtimeMs, change: s.ctimeMs, node: s.ino, mode: s.mode & 0o777 }; } catch (x) { if (x.code === 'ENOENT') return; if (['EACCES', 'EPERM', 'EBUSY'].includes(x.code)) { left.push({ path: e.path, why: 'closed' }); return; } throw x; }
    });
    const id = `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`, set = { v: 1, id, at: Date.now(), folder: top, files, dirs, left, size };
    await mkdir(join(root, 'sets'), { recursive: true }); await writeFile(`${about(id)}.new`, JSON.stringify(set)); await rename(`${about(id)}.new`, about(id)); sets.set(id, set); if (sets.size > 6) sets.delete(sets.keys().next().value);
    return { id, at: set.at, count: Object.keys(files).length, size, left };
  });
  async function read(id) { if (!/^[a-z0-9]+-[0-9a-f]{8}$/.test(id)) throw new Error('That copy is not known.'); if (sets.has(id)) return sets.get(id); let s; try { s = JSON.parse(await readFile(about(id), 'utf8')); } catch { throw new Error('That copy is gone.'); } sets.set(id, s); return s; }
  const same = (a, b) => (a && b ? (a.link !== undefined || b.link !== undefined ? a.link === b.link : a.sum === b.sum && (process.platform === 'win32' || a.mode === b.mode)) : a === b);
  const bytes = async (f) => (!f ? undefined : f.link !== undefined ? Buffer.from(f.link) : f.size > 8 * MB ? null : readFile(blob(f.sum)));
  /** The files that differ between two copies, with how many lines came and went. */
  async function compare(a, b) {
    const [x, y] = await Promise.all([read(a), read(b)]), skip = [...x.left, ...y.left].map((l) => l.path), out = [];
    for (const path of [...new Set([...Object.keys(x.files), ...Object.keys(y.files)])].sort()) {
      const p = x.files[path], q = y.files[path]; if (same(p, q) || (!p !== !q && skip.some((s) => path === s || path.startsWith(`${s}/`)))) continue;
      const d = await diffOf(p, q); out.push({ path, how: !p ? 'add' : !q ? 'delete' : 'edit', add: d.add, del: d.del, ...(d.text === undefined ? { plain: false } : {}) });
    }
    return out;
  }
  async function diffOf(p, q, path = '') {
    const [a, b] = await Promise.all([bytes(p), bytes(q)]); if (a === null || b === null) return { add: 0, del: 0, big: true };
    const s = a === undefined ? '' : text(a), t = b === undefined ? '' : text(b); if (s === undefined || t === undefined) return { add: 0, del: 0 };
    return lineDiff(s, t, { from: p ? `a/${path}` : '/dev/null', to: q ? `b/${path}` : '/dev/null' });
  }
  const diff = async (a, b, path) => { const [x, y] = await Promise.all([read(a), read(b)]); return diffOf(x.files[path], y.files[path], path); };
  /** The whole difference as one patch that git and other programs read. */
  async function patch(a, b) { const l = await compare(a, b), out = []; for (const f of l) { const d = await diff(a, b, f.path); out.push(`diff --git a/${f.path} b/${f.path}\n${f.how === 'add' ? 'new file mode 100644\n' : f.how === 'delete' ? 'deleted file mode 100644\n' : ''}${d.text ?? `Binary files differ\n`}`); } return out.join(''); }

  /** Puts files back as they were in a copy. Only paths inside the folder, and never through a link that leads out of it. */
  const back = (id, paths, folder) => serial(async () => {
    const set = await read(id), top = await realpath(folder ?? set.folder), done = [], failed = [];
    const inside = async (p) => { const full = resolve(top, p); if (!full.startsWith(top.endsWith(sep) ? top : top + sep)) return undefined; let d = dirname(full); while (d !== top && d.length > top.length) { const s = await lstat(d).catch(() => undefined); if (s && !s.isDirectory()) return undefined; d = dirname(d); } return full; };
    for (const p of paths) {
      const f = set.files[p], full = await inside(p); if (!full) { failed.push(p); continue; }
      try {
        const now = await lstat(full).catch(() => undefined);
        if (!f) { if (now && !now.isDirectory()) await unlink(full); for (let d = dirname(full); d.length > top.length && !set.dirs.includes(slash(relative(top, d))); d = dirname(d)) if (!(await rmdir(d).then(() => true, () => false))) break; done.push(p); continue; }
        if (now?.isDirectory()) { failed.push(p); continue; }
        await mkdir(dirname(full), { recursive: true });
        if (f.link !== undefined) { if (now) await unlink(full); await symlink(f.link, full); done.push(p); continue; }
        const work = `${full}.${randomBytes(4).toString('hex')}.back`;
        try { await copyFile(blob(f.sum), work, constants.COPYFILE_FICLONE); await chmod(work, f.mode ?? 0o644); await utimes(work, f.time / 1000, f.time / 1000); if (now?.isSymbolicLink()) await unlink(full); await rename(work, full); } finally { await rm(work, { force: true }).catch(() => {}); }
        done.push(p);
      } catch { failed.push(p); }
    }
    return { done, failed };
  });
  /** Throws copies away, and the stored files that no copy needs any more. */
  const drop = (ids) => serial(async () => {
    for (const id of ids) { sets.delete(id); if (/^[a-z0-9]+-[0-9a-f]{8}$/.test(id)) await rm(about(id), { force: true }); }
    const used = new Set(); for (const n of await readdir(join(root, 'sets')).catch(() => [])) { if (!n.endsWith('.json')) continue; const s = await readFile(join(root, 'sets', n), 'utf8').then(JSON.parse, () => undefined); if (!s) return; for (const f of Object.values(s.files)) if (f.sum) used.add(f.sum); }
    for (const d of await readdir(join(root, 'files')).catch(() => [])) for (const n of await readdir(join(root, 'files', d)).catch(() => [])) if (!used.has(n)) await rm(join(root, 'files', d, n), { force: true });
  });
  const size = async () => { let n = 0; for (const d of await readdir(join(root, 'files')).catch(() => [])) for (const f of await readdir(join(root, 'files', d)).catch(() => [])) n += (await stat(join(root, 'files', d, f)).catch(() => ({ size: 0 }))).size; return n; };
  return { take, read, compare, diff, patch, back, drop, size };
}
