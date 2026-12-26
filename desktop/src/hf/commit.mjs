// Sending files to a repository. Small files travel inside the commit; large ones go to storage
// first, the way Git LFS does it. A pull request can be opened instead of changing the branch.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, readFile, readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { Readable } from 'node:stream';
import { explain, errorText, failure } from './client.mjs';

const prefix = { model: '', dataset: 'datasets/', space: 'spaces/', kernel: 'kernels/' };
const INLINE = 10 * 1024 * 1024;
const badPath = (p) => !p || p.startsWith('/') || p.includes('\\') || p.includes('\0') || p.split('/').some((x) => !x || x === '.' || x === '..' || x === '.git');

/** Every file under the folders and files a person chose, with the path it gets in the repository. */
export async function expand(paths, into = '') {
  const out = [];
  const at = (p) => [into.replace(/^\/+|\/+$/g, ''), p].filter(Boolean).join('/');
  const walk = async (dir, rel) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (e.name === '.git' || e.name === '.DS_Store' || e.name === '.cache') continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) await walk(p, `${rel}/${e.name}`);
      else if (e.isFile()) out.push({ from: p, path: at(`${rel}/${e.name}`), size: (await stat(p)).size });
      if (out.length > 25_000) throw new Error('That is more than 25,000 files. Choose a smaller folder.');
    }
  };
  for (const p of paths) {
    const s = await stat(p);
    if (s.isDirectory()) await walk(p, basename(p)); else out.push({ from: p, path: at(basename(p)), size: s.size });
  }
  return out;
}

async function sha256(file, onBytes, signal) {
  const h = createHash('sha256');
  for await (const c of createReadStream(file, { highWaterMark: 1 << 20, signal })) { h.update(c); onBytes(c.length); }
  return h.digest('hex');
}
async function sample(file) {
  const f = await open(file);
  try { const b = Buffer.alloc(512); const { bytesRead } = await f.read(b, 0, 512, 0); return b.subarray(0, bytesRead); } finally { await f.close(); }
}

/**
 * ops: [{ add: path, from: local file } | { add: path, text } | { add: path, data: bytes } | { delete: path } | { deleteFolder: path }]
 */
export async function commit({ client, config }, { type = 'model', repo, branch = 'main', title, description = '', pr = false, parent, ops }, { report = () => {}, signal } = {}) {
  try {
    if (!(type in prefix)) return { ok: false, error: 'That kind of repository is not known.' };
    if (!title?.trim()) return { ok: false, error: 'Say in a few words what changes.' };
    if (!ops?.length) return { ok: false, error: 'There is nothing to send.' };
    const bad = ops.find((o) => badPath(o.add ?? o.delete ?? o.deleteFolder));
    if (bad) return { ok: false, error: `"${bad.add ?? bad.delete ?? bad.deleteFolder}" is not a path a repository can hold.` };
    const hub = config.hosts().hub.replace(/\/+$/, '');
    const api = `${hub}/api/${type}s/${repo}`;
    const rev = encodeURIComponent(branch);
    const adds = [];
    for (const o of ops) if (o.add) {
      const text = o.data instanceof Uint8Array ? Buffer.from(o.data) : o.text === undefined ? null : Buffer.from(o.text, 'utf8');
      const size = text ? text.length : (await stat(o.from)).size;
      adds.push({ path: o.add, from: o.from, text, size, sample: (text ? text.subarray(0, 512) : await sample(o.from)).toString('base64') });
    }
    const total = adds.reduce((n, a) => n + a.size, 0);
    let sent = 0;
    const progress = (step, extra = {}) => report({ step, sent, total, ...extra });
    // The Hub says which files it wants in large file storage.
    for (let i = 0; i < adds.length; i += 256) {
      const part = adds.slice(i, i + 256);
      progress('asking');
      const r = await client.request({ url: `${api}/preupload/${rev}${pr ? '?create_pr=1' : ''}`, method: 'POST', as: 'json', body: { files: part.map((a) => ({ path: a.path, size: a.size, sample: a.sample })) } }, { signal });
      if (!r.ok) return r;
      for (const f of r.data.files ?? []) { const a = part.find((x) => x.path === f.path); if (a) { a.lfs = f.uploadMode === 'lfs'; a.skip = f.shouldIgnore === true; } }
    }
    const large = adds.filter((a) => (a.lfs || a.size > INLINE) && !a.skip);
    for (const a of large) {
      progress('reading', { file: a.path });
      a.oid = a.text ? createHash('sha256').update(a.text).digest('hex') : await sha256(a.from, () => {}, signal);
      a.lfs = true;
    }
    for (let i = 0; i < large.length; i += 100) {
      const part = large.slice(i, i + 100);
      const r = await client.request({ url: `${hub}/${prefix[type]}${repo}.git/info/lfs/objects/batch`, method: 'POST', as: 'json', type: 'application/vnd.git-lfs+json', headers: { accept: 'application/vnd.git-lfs+json' },
        body: { operation: 'upload', transfers: ['basic', 'multipart'], hash_algo: 'sha_256', ...(pr ? {} : { ref: { name: branch } }), objects: part.map((a) => ({ oid: a.oid, size: a.size })) } }, { signal });
      if (!r.ok) return r;
      for (const o of r.data.objects ?? []) {
        const a = part.find((x) => x.oid === o.oid);
        if (!a) continue;
        if (o.error) return { ok: false, error: `${a.path}: ${o.error.message}` };
        const up = o.actions?.upload;
        progress('sending', { file: a.path });
        if (up) { const e = await put(client, a, up, (n) => { sent += n; progress('sending', { file: a.path }); }, signal); if (e) return e; } else sent += a.size;
        const check = o.actions?.verify;
        if (check) {
          const v = await client.request({ url: check.href, method: 'POST', as: 'json', headers: check.header, body: { oid: a.oid, size: a.size } }, { signal });
          if (!v.ok) return v;
        }
      }
    }
    progress('saving');
    const lines = [{ key: 'header', value: { summary: title.trim(), description, ...(parent ? { parentCommit: parent } : {}) } }];
    for (const a of adds) {
      if (a.skip) continue;
      if (a.lfs) lines.push({ key: 'lfsFile', value: { path: a.path, algo: 'sha256', oid: a.oid, size: a.size } });
      else { const data = a.text ?? await readFile(a.from); lines.push({ key: 'file', value: { content: data.toString('base64'), path: a.path, encoding: 'base64' } }); sent += a.size; }
    }
    for (const o of ops) { if (o.delete) lines.push({ key: 'deletedFile', value: { path: o.delete } }); if (o.deleteFolder) lines.push({ key: 'deletedFolder', value: { path: `${o.deleteFolder.replace(/\/+$/, '')}/` } }); }
    const r = await client.request({ url: `${api}/commit/${rev}${pr ? '?create_pr=1' : ''}`, method: 'POST', as: 'json', type: 'application/x-ndjson', body: lines.map((l) => JSON.stringify(l)).join('\n') }, { signal });
    if (!r.ok) return r;
    sent = total;
    progress('done');
    return { ok: true, commit: r.data?.commitOid, url: r.data?.commitUrl, pr: r.data?.pullRequestUrl, skipped: adds.filter((a) => a.skip).map((a) => a.path) };
  } catch (e) { return { ok: false, ...failure(e) }; }
}

/** Sends one large file to the address the Hub gave, whole or in the parts it asked for. */
async function put(client, a, action, onBytes, signal) {
  const header = { ...(action.header ?? {}) };
  const chunk = Number(header.chunk_size);
  const send = async (url, start, end, headers = {}) => {
    const body = a.text ? a.text.subarray(start, end) : await slice(a.from, start, end);
    // Storage has its own signature in the address, so the account's token is never sent there.
    const res = await client.raw(url, { method: 'PUT', body, headers, signal, auth: false, ms: 0 });
    if (!res.ok) return { error: { ok: false, status: res.status, ...explain(res.status, undefined, errorText(await res.text().catch(() => '')) || `${a.path} could not be stored.`) } };
    onBytes(end - start);
    return { etag: res.headers.get('etag') };
  };
  if (!chunk) {
    if (a.size <= 64 * 1024 * 1024 || a.text) return (await send(action.href, 0, a.size, header)).error;
    let done = 0;
    const stream = Readable.toWeb(createReadStream(a.from, { highWaterMark: 1 << 20 }).on('data', (c) => { done += c.length; onBytes(c.length); }));
    const res = await client.raw(action.href, { method: 'PUT', body: stream, headers: { ...header, 'content-length': String(a.size) }, signal, auth: false, ms: 0, duplex: 'half' });
    return res.ok ? undefined : { ok: false, status: res.status, error: `${a.path} could not be stored (${res.status}, after ${done} bytes).` };
  }
  const parts = Object.keys(header).filter((k) => /^\d+$/.test(k)).sort((x, y) => Number(x) - Number(y));
  const done = [];
  for (const [i, k] of parts.entries()) {
    const start = i * chunk;
    const r = await send(header[k], start, Math.min(a.size, start + chunk));
    if (r.error) return r.error;
    if (!r.etag) return { ok: false, error: `${a.path}: storage did not confirm part ${k}.` };
    done.push({ partNumber: Number(k), etag: r.etag });
  }
  const r = await client.request({ url: action.href, method: 'POST', as: 'json', type: 'application/vnd.git-lfs+json', headers: { accept: 'application/vnd.git-lfs+json' }, body: { oid: a.oid, parts: done } }, { signal });
  return r.ok ? undefined : r;
}

async function slice(file, start, end) {
  const f = await open(file);
  try { const b = Buffer.alloc(end - start); let at = 0; while (at < b.length) { const { bytesRead } = await f.read(b, at, b.length - at, start + at); if (!bytesRead) throw new Error(`${file} changed while it was being sent.`); at += bytesRead; } return b; } finally { await f.close(); }
}
