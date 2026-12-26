// The Hugging Face cache on this computer, in the layout every Hugging Face tool shares: blobs
// named by their hash, refs that name commits, and one folder of links per commit.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, readdir, readFile, readlink, realpath, rm, stat, symlink, copyFile, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

const FOLDER = /^(model|dataset|space|kernel)s--(.+)$/;
const COMMIT = /^[0-9a-f]{40}$/;
export const folderName = (type, repo) => `${type}s--${repo.replaceAll('/', '--')}`;
const names = (dir) => readdir(dir, { withFileTypes: true }).catch(() => []);

/** The file inside `root` a repository path names. Refuses a path that would leave the folder. */
export function inside(root, path) {
  const base = resolve(root);
  const file = resolve(base, ...String(path).split('/'));
  if (file === base || !file.startsWith(base + sep) || path.includes('\0') || (process.platform === 'win32' && /[<>:"|?*\\]/.test(path))) throw new Error(`"${path}" cannot be saved on this computer.`);
  return file;
}

async function walk(dir, prefix = '', out = []) {
  for (const e of await names(dir)) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) await walk(join(dir, e.name), rel, out); else out.push(rel);
  }
  return out;
}

export async function scan(cacheDir) {
  const repos = [], problems = [];
  for (const e of await names(cacheDir)) {
    const m = FOLDER.exec(e.name);
    if (!m || !e.isDirectory()) continue;
    const root = join(cacheDir, e.name);
    try {
      const refs = {};
      for (const ref of await walk(join(root, 'refs'))) { const c = (await readFile(join(root, 'refs', ref), 'utf8')).trim(); (refs[c] ??= []).push(ref); }
      const blobs = new Map();
      for (const b of await names(join(root, 'blobs'))) {
        const p = join(root, 'blobs', b.name);
        const s = await stat(p).catch(() => null);
        if (s) blobs.set(b.name, { size: s.size, used: Math.max(s.atimeMs, s.mtimeMs), partial: b.name.endsWith('.incomplete'), shared: b.isSymbolicLink() });
      }
      const revisions = [];
      for (const r of await names(join(root, 'snapshots'))) {
        if (!r.isDirectory()) continue;
        const files = [];
        for (const path of await walk(join(root, 'snapshots', r.name))) {
          const p = join(root, 'snapshots', r.name, ...path.split('/'));
          const l = await lstat(p);
          const target = l.isSymbolicLink() ? basename(await readlink(p)) : null;
          const s = await stat(p).catch(() => null);
          files.push({ path, size: s?.size ?? 0, blob: target, missing: !s, modified: s?.mtimeMs ?? 0 });
        }
        revisions.push({ commit: r.name, refs: refs[r.name] ?? [], files, size: files.reduce((n, f) => n + f.size, 0), modified: Math.max(0, ...files.map((f) => f.modified)) });
      }
      const loose = revisions.flatMap((r) => r.files).filter((f) => !f.blob).reduce((n, f) => n + f.size, 0);
      const list = [...blobs.values()];
      repos.push({
        type: m[1], repo: m[2].replaceAll('--', '/'), folder: e.name, path: root, revisions: revisions.sort((a, b) => b.modified - a.modified),
        size: list.reduce((n, b) => n + b.size, 0) + loose, partial: list.filter((b) => b.partial).reduce((n, b) => n + b.size, 0),
        files: new Set(revisions.flatMap((r) => r.files.map((f) => f.blob ?? `${r.commit}/${f.path}`))).size,
        used: Math.max(0, ...list.map((b) => b.used), ...revisions.map((r) => r.modified)),
      });
    } catch (error) { problems.push({ folder: e.name, error: error.message }); }
  }
  return { path: cacheDir, repos: repos.sort((a, b) => b.size - a.size), problems, size: repos.reduce((n, r) => n + r.size, 0) };
}

/** Removes revisions, and the blobs no other revision of the same repository still uses. */
export async function removeRevisions(cacheDir, folder, commits) {
  if (!FOLDER.test(folder) || folder.includes('..') || /[\\/]/.test(folder)) throw new Error('That is not a repository in the cache.');
  const root = join(cacheDir, folder);
  const now = (await scan(cacheDir)).repos.find((r) => r.folder === folder);
  if (!now) throw new Error('That repository is no longer in the cache.');
  const gone = new Set(commits);
  const keep = now.revisions.filter((r) => !gone.has(r.commit));
  if (!keep.length) { await rm(root, { recursive: true, force: true }); return { freed: now.size, all: true }; }
  const kept = new Set(keep.flatMap((r) => r.files.map((f) => f.blob)).filter(Boolean));
  let freed = 0;
  for (const r of now.revisions.filter((x) => gone.has(x.commit))) {
    if (!/^[\w.-]+$/.test(r.commit)) continue;
    for (const f of r.files) {
      if (!f.blob) { freed += f.size; continue; }
      if (kept.has(f.blob)) continue;
      const p = join(root, 'blobs', f.blob);
      const l = await lstat(p).catch(() => null);
      if (l) { if (!l.isSymbolicLink()) freed += l.size; await rm(p, { force: true }); }
    }
    await rm(join(root, 'snapshots', r.commit), { recursive: true, force: true });
    for (const ref of r.refs) await rm(join(root, 'refs', ...ref.split('/')), { force: true });
  }
  return { freed, all: false };
}

/** Removes pieces of downloads that never finished. `busy` holds the ones in use now. */
export async function removePartial(cacheDir, busy = new Set()) {
  let freed = 0;
  for (const e of await names(cacheDir)) {
    if (!FOLDER.test(e.name)) continue;
    for (const b of await names(join(cacheDir, e.name, 'blobs'))) {
      const p = join(cacheDir, e.name, 'blobs', b.name);
      if (!b.name.endsWith('.incomplete') || busy.has(p)) continue;
      freed += (await stat(p)).size;
      await rm(p, { force: true });
    }
  }
  return { freed };
}

/** The hash the Hub knows a file by: SHA-256 for large files, Git's own hash for the rest. */
export async function hashFile(path, kind, onBytes = () => {}, signal) {
  const h = createHash(kind === 'sha256' ? 'sha256' : 'sha1');
  if (kind !== 'sha256') h.update(`blob ${(await stat(path)).size}\0`);
  for await (const chunk of createReadStream(path, { signal, highWaterMark: 1 << 20 })) { h.update(chunk); onBytes(chunk.length); }
  return h.digest('hex');
}

/** Checks files of a revision against their names, which are their hashes. */
export async function verify(cacheDir, folder, commit) {
  const repo = (await scan(cacheDir)).repos.find((r) => r.folder === folder);
  const rev = repo?.revisions.find((r) => r.commit === commit);
  if (!rev) throw new Error('That revision is no longer in the cache.');
  const bad = [], unknown = [];
  let good = 0;
  for (const f of rev.files) {
    if (f.missing) { bad.push({ path: f.path, why: 'missing' }); continue; }
    if (!f.blob || !/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(f.blob)) { unknown.push(f.path); continue; }
    const real = await realpath(join(repo.path, 'snapshots', commit, ...f.path.split('/')));
    if ((await hashFile(real, f.blob.length === 64 ? 'sha256' : 'git')) === f.blob) good++; else bad.push({ path: f.path, why: 'changed' });
  }
  return { good, bad, unknown };
}

/** Puts a finished blob in its place: a link in the snapshot, or a copy where links are not allowed. */
export async function place(root, commit, path, blob, { link = true } = {}) {
  const from = join(root, 'blobs', blob);
  const to = inside(join(root, 'snapshots', commit), path);
  await mkdir(dirname(to), { recursive: true });
  await rm(to, { force: true });
  if (link) { try { await symlink(relative(dirname(to), from), to); return 'link'; } catch { /* Windows without developer mode */ } }
  // One copy only, the way the official library does it when it cannot link.
  try { await rename(from, to); } catch { await copyFile(from, to); await rm(from, { force: true }); }
  return 'file';
}

export async function writeRef(root, ref, commit) {
  if (!COMMIT.test(commit) || COMMIT.test(ref)) return;
  const file = inside(join(root, 'refs'), ref);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, commit);
}
