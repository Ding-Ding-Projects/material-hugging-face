// What can be backed up: every model on this computer, wherever it was put. And the way back:
// each one goes to the place it came from, so the same programs find it again.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { basename, dirname, join } from 'node:path';
import { folderName, inside, place, scan, writeRef } from '../hf/cache.mjs';

export const ollamaRoot = () => process.env.OLLAMA_MODELS || join(os.homedir(), '.ollama', 'models');
const names = (d) => readdir(d, { withFileTypes: true }).catch(() => []);
const HASH = /^([0-9a-f]{40}|[0-9a-f]{64})$/;

async function walk(dir, lead = '') { const out = []; for (const e of await names(dir)) out.push(...(e.isDirectory() ? await walk(join(dir, e.name), `${lead}${e.name}/`) : [`${lead}${e.name}`])); return out; }

/** Files a model's own lists name, but that are not here: its download was not finished. */
async function lacks(files) {
  const there = new Set(files.map((f) => f.path)), want = new Set();
  for (const f of files) {
    const p = /^(.*-)\d{5}(-of-(\d{5})\..+)$/.exec(f.path);
    if (p && Number(p[3]) < 5000) for (let i = 1; i <= Number(p[3]); i++) want.add(`${p[1]}${String(i).padStart(5, '0')}${p[2]}`);
    if (/\.safetensors\.index\.json$/.test(f.path) && f.size < 5e7) for (const n of Object.values((await readFile(f.from, 'utf8').then(JSON.parse).catch(() => ({}))).weight_map ?? {})) want.add(f.path.includes('/') ? `${dirname(f.path)}/${n}` : n);
  }
  return [...want].some((n) => !there.has(n));
}

/** All of them, each with its files. `from` is where a file is now, `oid` the hash it is known by. */
export async function sources({ cache, downloads = [], ollama = ollamaRoot() }) {
  const out = [];
  for (const r of (await scan(cache)).repos) for (const v of r.revisions) {
    const root = join(r.path, 'snapshots', v.commit), files = v.files.map((f) => ({ path: f.path, size: f.size, from: join(root, ...f.path.split('/')), ...(f.blob && HASH.test(f.blob) ? { oid: f.blob } : {}) }));
    if (!files.length) continue;
    const coming = downloads.some((d) => !d.dir && d.type === r.type && d.repo === r.repo && d.commit === v.commit && d.state !== 'done');
    out.push({ id: `cache ${r.folder} ${v.commit}`, kind: 'cache', type: r.type, name: r.repo, commit: v.commit, refs: v.refs, size: v.size, used: r.used, half: coming || v.files.some((f) => f.missing) || (await lacks(files)), files });
  }
  for (const d of downloads) if (d.dir && d.state === 'done') {
    const files = [];
    for (const f of d.files ?? (await walk(d.dir)).map((path) => ({ path }))) { const from = inside(d.dir, f.path), s = await stat(from).catch(() => null); if (s) files.push({ path: f.path, size: s.size, from }); }
    if (files.length) out.push({ id: `folder ${d.id}`, kind: 'folder', type: d.type, name: d.repo, commit: d.commit, refs: [d.revision], folder: basename(d.dir), size: files.reduce((n, f) => n + f.size, 0), used: d.ended ?? 0, half: files.length < (d.files ?? []).length, files });
  }
  const base = join(ollama, 'manifests');
  for (const host of await names(base)) for (const owner of await names(join(base, host.name))) for (const model of await names(join(base, host.name, owner.name))) for (const tag of await names(join(base, host.name, owner.name, model.name))) {
    if (!tag.isFile()) continue;
    const path = ['manifests', host.name, owner.name, model.name, tag.name], from = join(ollama, ...path), m = await readFile(from, 'utf8').then(JSON.parse, () => null); if (!m) continue;
    const files = [{ path: path.join('/'), size: (await stat(from)).size, from }]; let half = false;
    for (const l of new Map([m.config, ...(m.layers ?? [])].filter((x) => /^sha256:[0-9a-f]{64}$/.test(x?.digest ?? '')).map((x) => [x.digest, x])).keys()) {
      const at = join(ollama, 'blobs', l.replace(':', '-')), s = await stat(at).catch(() => null);
      if (!s) { half = true; continue; }
      files.push({ path: `blobs/${l.replace(':', '-')}`, size: s.size, from: at, oid: l.slice(7) });
    }
    const lead = host.name === 'registry.ollama.ai' ? (owner.name === 'library' ? '' : `${owner.name}/`) : `${host.name}/${owner.name}/`;
    out.push({ id: `ollama ${path.slice(1).join('/')}`, kind: 'ollama', type: 'model', name: `${lead}${model.name}:${tag.name}`, size: files.reduce((n, f) => n + f.size, 0), used: (await stat(from)).mtimeMs, half, files });
  }
  return out;
}

/** The SHA-256 of a file, and whether it is still the file its name says. */
export async function readSum(path, size, oid, onBytes = () => {}, signal) {
  const mine = createHash('sha256'), git = oid?.length === 40 ? createHash('sha1').update(`blob ${size}\0`) : null; let n = 0;
  for await (const c of createReadStream(path, { signal, highWaterMark: 1 << 20 })) { mine.update(c); git?.update(c); n += c.length; onBytes(c.length); }
  const sum = mine.digest('hex');
  return { sum, good: n === size && (!oid || (git ? git.digest('hex') : sum) === oid) };
}

const move = async (from, to) => { await mkdir(dirname(to), { recursive: true }); try { await rename(from, to); } catch { await cp(from, to); await rm(from, { force: true }); } };
const there = async (p, size) => (await stat(p).catch(() => null))?.size === size;

/** Puts checked files where they belong. `at(n)` is where the n-th piece of data waits, `dir` a folder a person chose. */
export async function putBack(index, at, { cache, dir, ollama = ollamaRoot(), link = true }) {
  if (dir) {
    // Nothing that is there already is written over.
    const name = index.name.split('/').pop().replace(/[^\w.-]+/g, '-'); let to = join(dir, name);
    for (let i = 2; (await names(to)).length; i++) to = join(dir, `${name}-${i}`);
    const left = index.files.reduce((m, f) => m.set(f.data, (m.get(f.data) ?? 0) + 1), new Map());
    for (const f of index.files) { const p = inside(to, f.path); await mkdir(dirname(p), { recursive: true }); if (left.get(f.data) > 1) { left.set(f.data, left.get(f.data) - 1); await cp(at(f.data), p); } else await move(at(f.data), p); }
    return to;
  }
  if (index.kind === 'ollama') {
    // The list of a model comes last: Ollama never sees one whose files are not all here.
    for (const f of [...index.files].sort((a, b) => Number(a.path.startsWith('manifests/')) - Number(b.path.startsWith('manifests/')))) {
      if (!/^(manifests(\/[\w.-]+){4}|blobs\/sha256-[0-9a-f]{64})$/.test(f.path) || f.path.includes('..')) throw new Error('This backup names a file that does not belong there.');
      const p = inside(ollama, f.path);
      if (f.path.startsWith('blobs/') && (await there(p, index.data[f.data].size))) continue;
      await move(at(f.data), p);
    }
    return ollama;
  }
  const root = join(cache, folderName(index.type, index.name));
  if (!/^(model|dataset|space|kernel)$/.test(index.type) || !/^[\w.-]+(\/[\w.-]+)?$/.test(index.name) || index.name.includes('..') || !/^[0-9a-f]{40}$/.test(index.commit)) throw new Error('This backup names a file that does not belong there.');
  for (const f of index.files) {
    const d = index.data[f.data], final = inside(join(root, 'snapshots', index.commit), f.path);
    if (await there(final, d.size)) continue;
    if (d.oid && HASH.test(d.oid)) {
      const blob = join(root, 'blobs', d.oid);
      if (!(await there(blob, d.size))) { if (await there(at(f.data), d.size)) await move(at(f.data), blob); else { await mkdir(dirname(final), { recursive: true }); const other = index.files.find((x) => x.data === f.data && x !== f); await cp(inside(join(root, 'snapshots', index.commit), other.path), final); continue; } }
      await place(root, index.commit, f.path, d.oid, { link });
    } else await move(at(f.data), final);
  }
  for (const ref of index.refs ?? []) if (/^[\w./-]+$/.test(ref) && !ref.includes('..') && !(await stat(join(root, 'refs', ...ref.split('/'))).catch(() => null))) await writeRef(root, ref, index.commit);
  return join(root, 'snapshots', index.commit);
}
let turn = 0;
/** A name of its own for each write, so two of them can never take the other's file away. */
export const saveText = async (file, text) => { const fresh = `${file}.${process.pid}-${++turn}.new`; await mkdir(dirname(file), { recursive: true }); await writeFile(fresh, text); await rename(fresh, file).catch(async (e) => { await rm(fresh, { force: true }); throw e; }); };
