// Backups of downloaded models at Docker Hub, and the way back. A backup is an ordinary image whose
// layers are locked parts. Both ways survive a pause, a lost connection and a restart: only what is
// missing is sent or fetched again.
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, rm, stat, statfs, truncate, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { HEAD, layerSize, lockAll, locker, lockedSize, newLock, openAll, openLock, opener, PIECE, pieceAt, SALT, TAG, tarHead, tarTail, weak, Wrong, digestOf } from './lock.mjs';
import { createRegistry, NAME, Refusal } from './registry.mjs';
import { putBack, readSum, saveText, sources } from './sources.mjs';

const LABEL = 'app.material-hugging-face.backup', MIB = 1 << 20;
const IMAGE = 'application/vnd.oci.image.manifest.v1+json', CONFIG = 'application/vnd.oci.image.config.v1+json', LAYER = 'application/vnd.oci.image.layer.v1.tar';
const SIZES = { part: 512 * MIB, most: 100, chunk: 32 * MIB, pad: 8 * MIB, atOnce: 3, still: 60_000 };
const fit = (n, to) => Math.max(1, Math.ceil(n / to)) * to;

export function createBackups({ dir, vault, fetch, locate, cache, downloads, links = () => true, ollama, emit = () => {}, version = '0', env = process.env, sizes = {}, cost, wait = (ms, signal) => new Promise((ok, no) => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); no(signal.reason); }, { once: true }); }) }) {
  const S = { ...SIZES, ...sizes }, file = join(dir, 'backups.json');
  let data = { jobs: [], made: [], user: '' }, who = null, closing = false, queue = Promise.resolve(), timer = null;
  const keys = new Map(), active = new Map(), speed = new Map(), seen = new Map(); // seen: backups opened with a password, until the app ends
  const hubOf = createRegistry({ fetch, locate, account: () => who, agent: `material-hugging-face/${version}`, ...(env.MHF_IMAGE_REGISTRY ? { base: env.MHF_IMAGE_REGISTRY } : {}), ...(env.MHF_IMAGE_HUB ? { hub: env.MHF_IMAGE_HUB } : {}) });
  const runs = new Map(); // what is under way, by job, to wait for its end
  const save = () => (queue = queue.catch(() => {}).then(() => saveText(file, JSON.stringify(data))));
  const ready = (async () => {
    try { data = { ...data, ...JSON.parse(await readFile(file, 'utf8')) }; } catch { /* the first time */ }
    for (const j of data.jobs) if (j.state === 'running') j.state = 'waiting';
    if (data.user && vault.available()) { const token = await vault.get('docker-hub').catch(() => null); if (token) who = { user: data.user, token }; }
  })();

  // ---- What the page sees. No key, no address of an upload and no path is in it. ----
  const amount = (j) => (j.way === 'up' ? j.parts.reduce((n, p) => n + (p.digest ? layerSize(p.size) : p.sent ?? 0), 0) : j.parts.reduce((n, p) => n + Math.min(p.size, (p.piece ?? 0) * PIECE), 0));
  const whole = (j) => j.parts.reduce((n, p) => n + (j.way === 'up' ? layerSize(p.size) : p.size), 0);
  const view = (j) => ({ id: j.id, way: j.way, name: j.name, kind: j.kind, repo: j.repo, tag: j.tag, state: j.state, step: j.step, error: j.error, needs: j.needs, size: j.size, done: j.step === 'check' ? j.checked ?? 0 : amount(j), total: j.step === 'check' ? j.size : whole(j), speed: speed.get(j.id)?.rate ?? 0, parts: j.parts.length, finished: j.parts.filter((p) => p.digest && (j.way === 'up' || p.whole)).length, added: j.added, ended: j.ended, path: j.path, reference: j.reference, open: j.open });
  const now = () => ({ jobs: data.jobs.map(view), made: data.made, account: who ? { user: who.user } : null, canSave: vault.available(), repo: data.repo || (who ? `${who.user.toLowerCase()}/model-backups` : '') });
  const tell = (at = false) => { if (at) { clearTimeout(timer); timer = null; emit(now()); } else timer ??= setTimeout(() => { timer = null; emit(now()); }, 250); };
  function count(j, bytes) {
    const t = Date.now(), s = speed.get(j.id) ?? { at: t, bytes: 0, rate: 0 }; s.bytes += bytes;
    if (t - s.at >= 1000) { const r = (s.bytes * 1000) / (t - s.at); s.rate = s.rate ? s.rate * 0.6 + r * 0.4 : r; s.at = t; s.bytes = 0; }
    speed.set(j.id, s); tell();
  }
  // The key of a job that is under way is kept by this computer's own safe. The password never is.
  const hold = async (j, key) => { keys.set(j.id, key); if (vault.available()) await vault.put(`backup:${j.id}`, key.toString('base64')).catch(() => {}); };
  const held = async (j) => { if (!keys.has(j.id) && vault.available()) { const k = await vault.get(`backup:${j.id}`).catch(() => null); if (k) keys.set(j.id, Buffer.from(k, 'base64')); } return keys.get(j.id); };
  const letGo = async (j) => { keys.delete(j.id); await vault.remove(`backup:${j.id}`).catch(() => {}); };
  const job = (id) => data.jobs.find((j) => j.id === id);
  const name = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const all = async () => sources({ cache: cache(), downloads: await downloads(), ollama });

  // ---- Sending ----
  const upTo = (total) => { const padded = fit(total, S.pad), part = Math.max(S.part, fit(padded / S.most, PIECE)), out = []; for (let at = 0; at < padded; at += part) out.push({ size: Math.min(part, padded - at), from: at }); return out; };
  /** The files as one long row of bytes, with zeros after the last one, from `from` on. */
  async function* row(list, from, size, signal) {
    let at = 0, left = size, fd = null, i = 0;
    const starts = list.map((f) => { const s = at; at += f.size; return s; }), end = at;
    try {
      for (let pos = from; left > 0;) {
        signal?.throwIfAborted();
        const out = Buffer.alloc(Math.min(PIECE, left)); let got = 0;
        while (got < out.length && pos + got < end) {
          while (i < list.length && starts[i] + list[i].size <= pos + got) { await fd?.close(); fd = null; i++; }
          fd ??= await open(list[i].from, 'r');
          const { bytesRead } = await fd.read(out, got, Math.min(out.length - got, starts[i] + list[i].size - pos - got), pos + got - starts[i]);
          if (!bytesRead) throw new Error('A file changed while it was backed up. Start again.');
          got += bytesRead;
        }
        pos += out.length; left -= out.length; yield out;
      }
    } finally { await fd?.close(); }
  }
  async function* layer(j, p, key, signal) {
    const size = lockedSize(p.size), l = locker(key, String(p.n), Buffer.from(p.salt, 'base64')); let left = p.size;
    yield Buffer.concat([tarHead(`part-${String(p.n).padStart(4, '0')}`, size), l.salt]);
    for await (const b of row(j.data, p.from, p.size, signal)) { left -= b.length; yield l.next(b, left === 0); }
    yield tarTail(size);
  }
  async function sendPart(j, p, key, signal) {
    if (p.digest && (await hubOf.has(j.repo, p.digest, signal))) return;
    p.digest = undefined;
    let at = null, sent = 0;
    if (p.at && !j.whole) { const r = await hubOf.reached(j.repo, p.at, signal); if (r && r.sent >= (p.sent ?? 0) && p.sent) { at = r.at; sent = r.sent; } }
    if (!at) { p.salt = locker(key, 'x').salt.toString('base64'); p.at = at = await hubOf.start(j.repo, signal); p.sent = 0; p.mark = ''; await save(); }
    const h = createHash('sha256');
    if (j.whole) {
      const r = await hubOf.stream(j.repo, at, async function* () { for await (const b of layer(j, p, key, signal)) { h.update(b); p.sent += b.length; count(j, b.length); yield b; } }, signal);
      const digest = `sha256:${h.digest('hex')}`; await hubOf.finish(j.repo, r.at, digest, signal); Object.assign(p, { digest, at: undefined, mark: undefined }); await save(); return;
    }
    let pos = 0, buf = [], n = 0; const mark = p.sent;
    const flush = async () => {
      if (!n) return;
      const body = Buffer.concat(buf, n), r = await hubOf.send(j.repo, at, body, pos - n, signal);
      if (r.sent !== pos) { p.at = undefined; throw new Refusal('Docker Hub lost a piece. It is sent again.', { again: true }); }
      at = p.at = r.at; p.sent = pos; p.mark = h.copy().digest('hex'); count(j, n); buf = []; n = 0; void save();
    };
    for await (let b of layer(j, p, key, signal)) while (b.length) {
      // What was sent before is made again here and compared, never trusted: the file may have changed since.
      const stop = pos < mark ? mark : pos < sent ? sent : Infinity, c = b.subarray(0, stop - pos);
      h.update(c); pos += c.length; b = b.subarray(c.length);
      if (pos === mark && p.mark && h.copy().digest('hex') !== p.mark) { p.at = undefined; throw new Refusal('A file changed since the last time. This part is sent again.', { again: true }); }
      if (pos > sent) { buf.push(c); n += c.length; if (n >= S.chunk) await flush(); }
    }
    await flush();
    const digest = `sha256:${h.digest('hex')}`; await hubOf.finish(j.repo, at, digest, signal);
    Object.assign(p, { digest, at: undefined, mark: undefined }); await save(); tell();
  }
  /** Tries again by itself while the trouble is one that passes. */
  async function often(j, p, run, signal) {
    for (let turn = 0; ; turn++) {
      const was = p.sent ?? p.piece ?? 0, pieces = !j.whole; // another part may find out meanwhile that pieces are not taken
      try { return await run(); } catch (e) {
        if (signal.aborted) throw e;
        if ((p.sent ?? p.piece ?? 0) > was) turn = 0;
        if ([400, 404, 405, 416].includes(e.status) && j.way === 'up' && pieces) { p.odd = (p.odd ?? 0) + 1; p.at = undefined; if (p.odd > 1) j.whole = true; continue; } // no pieces here: whole parts then
        if (!(e.again || ['ECONNRESET', 'EPIPE', 'ETIMEDOUT'].includes(e.code)) || turn >= 5) throw e;
        await wait(e.wait || Math.min(60_000, 1000 * 2 ** turn), signal);
      }
    }
  }
  async function parts(j, one, signal) {
    const todo = [...j.parts], stop = new AbortController(), either = AbortSignal.any([signal, stop.signal]); let failed = null;
    await Promise.all(Array.from({ length: Math.min(S.atOnce, todo.length) }, async () => {
      for (let p = todo.shift(); p && !failed; p = todo.shift()) try { await often(j, p, () => one(p, either), either); } catch (e) { if (!failed) { failed = e; stop.abort(e); } }
    }));
    signal.throwIfAborted(); if (failed) throw failed;
  }

  async function up(j, key, signal) {
    if (!who) throw new Refusal('Sign in to Docker Hub first.', { needs: 'signin' });
    if (j.step === 'check') {
      j.checked = 0; tell(true);
      for (const f of j.data) {
        const s = await stat(f.from).catch(() => null); if (s?.size !== f.size) throw new Error('A file of this model is no longer here, or it changed. Start the backup again.');
        const r = await readSum(f.from, f.size, f.oid, (n) => { j.checked += n; count(j, n); }, signal);
        if (!r.good) throw new Error('A file of this model is damaged on this computer. Download it again first.');
        f.sum = r.sum; f.time = s.mtimeMs;
      }
      speed.delete(j.id); j.step = 'send'; await save();
    }
    for (const f of j.data) { const s = await stat(f.from).catch(() => null); if (s?.size !== f.size || s.mtimeMs !== f.time) throw new Error('A file of this model is no longer here, or it changed. Start the backup again.'); }
    if ((await hubOf.open(j.repo, signal).catch(() => null)) === null) await hubOf.create(j.repo, signal).catch((e) => { if (signal.aborted) throw e; });
    j.step = 'send'; tell(true);
    await parts(j, (p, s) => sendPart(j, p, key, s), signal);
    j.step = 'finish'; tell(true);
    const list = { v: 1, app: version, made: j.added, kind: j.kind, type: j.type, name: j.name, commit: j.commit, refs: j.refs, folder: j.folder, data: j.data.map((f) => ({ size: f.size, sum: f.sum, ...(f.oid ? { oid: f.oid } : {}) })), files: j.files, parts: j.parts.map((p) => p.size) };
    const text = Buffer.from(JSON.stringify(list)), locked = lockAll(key, 'list', Buffer.concat([text, Buffer.alloc(fit(text.length, 65536) - text.length, 32)])), first = Buffer.concat([tarHead('list', locked.length), locked, tarTail(locked.length)]);
    const layers = [{ mediaType: LAYER, digest: await hubOf.small(j.repo, first, signal), size: first.length }, ...j.parts.map((p) => ({ mediaType: LAYER, digest: p.digest, size: layerSize(p.size) }))];
    const config = Buffer.from(JSON.stringify({ architecture: 'amd64', os: 'linux', config: { Labels: { [LABEL]: JSON.stringify(j.head) } }, rootfs: { type: 'layers', diff_ids: layers.map((l) => l.digest) } }));
    const manifest = { schemaVersion: 2, mediaType: IMAGE, config: { mediaType: CONFIG, digest: await hubOf.small(j.repo, config, signal), size: config.length }, layers };
    const digest = await hubOf.putManifest(j.repo, j.tag, manifest, signal);
    // Read back before it counts as done.
    if ((await hubOf.manifest(j.repo, j.tag, signal)).digest !== digest) throw new Refusal('Docker Hub does not show the backup yet. Press go on in a moment.', { again: true });
    j.reference = digest; j.open = await hubOf.open(j.repo, signal).catch(() => null);
    data.made = [{ name: j.name, kind: j.kind, type: j.type, commit: j.commit, size: j.size, repo: j.repo, tag: j.tag, digest, open: j.open, made: Date.now() }, ...data.made.filter((m) => m.repo !== j.repo || m.tag !== j.tag)];
  }

  // ---- Fetching ----
  const stage = (j) => { if (!/^b[0-9a-z]+$/.test(j.id)) throw new Error('Refused.'); return join(j.base, `.restoring-${j.id}`); };
  const spot = (j, n) => join(stage(j), String(n));
  async function put(j, pos, bytes, handles) {
    let at = 0;
    for (let i = 0; i < j.data.length && bytes.length; i++) {
      const end = at + j.data[i].size;
      if (pos < end) { const part = bytes.subarray(0, end - pos); handles[i] ??= await open(spot(j, i), 'r+'); await handles[i].write(part, 0, part.length, pos - at); pos += part.length; bytes = bytes.subarray(part.length); }
      at = end;
    }
  }
  async function fetchPart(j, p, key, signal) {
    if (p.whole) return;
    const total = Math.max(1, Math.ceil(p.size / PIECE)), from = p.salt ? HEAD + pieceAt(p.piece ?? 0) : 0, res = await hubOf.part(j.repo, p.digest, from, signal), handles = {};
    let skip = from - res.from, buf = [], n = 0, open = null, last = Date.now();
    if (!p.salt) p.piece = 0;
    const take = (k) => { const b = Buffer.concat(buf, n); buf = [b.subarray(k)]; n -= k; return b.subarray(0, k); };
    try {
      for await (let c of flowing(res.body, S.still)) {
        signal.throwIfAborted();
        c = Buffer.from(c.buffer, c.byteOffset, c.length);
        if (skip) { const s = Math.min(skip, c.length); skip -= s; c = c.subarray(s); }
        buf.push(c); n += c.length;
        if (!p.salt) { if (n < HEAD + SALT) continue; p.salt = take(HEAD + SALT).subarray(HEAD).toString('base64'); }
        open ??= opener(key, String(p.n), Buffer.from(p.salt, 'base64'), p.piece);
        for (;;) {
          if (p.piece >= total) break;
          const end = p.piece === total - 1, len = (end ? p.size - (total - 1) * PIECE : PIECE) + TAG; if (n < len) break;
          const plain = open(take(len), end); await put(j, p.from + p.piece * PIECE, plain, handles); p.piece++; count(j, plain.length);
          if (Date.now() - last > 3000) { last = Date.now(); void save(); }
        }
        if (p.piece >= total) break;
      }
    } catch (e) { if (e instanceof Wrong || signal.aborted) throw e; throw new Refusal('The connection ended early.', { again: true, cause: e }); }
    finally { for (const h of Object.values(handles)) await h.close(); }
    if (p.piece < total) throw new Refusal('The connection ended early.', { again: true });
    p.whole = true; await save(); tell();
  }
  async function down(j, key, signal) {
    if (j.step === 'check') j.step = 'send';
    if (j.step === 'send') {
      await mkdir(stage(j), { recursive: true });
      const missing = []; for (const [i, d] of j.data.entries()) if ((await stat(spot(j, i)).catch(() => null))?.size !== d.size) missing.push(i);
      if (missing.length && j.parts.some((p) => p.piece)) for (const p of j.parts) Object.assign(p, { piece: 0, whole: false }); // somebody cleared the pieces away
      for (const i of missing) { await writeFile(spot(j, i), ''); await truncate(spot(j, i), j.data[i].size); }
      await parts(j, (p, s) => fetchPart(j, p, key, s), signal);
      j.step = 'finish'; tell(true);
      for (const [i, d] of j.data.entries()) if (!(await readSum(spot(j, i), d.size, d.oid, undefined, signal).then((r) => r.good && r.sum === d.sum))) { for (const p of j.parts) Object.assign(p, { piece: 0, whole: false }); j.step = 'send'; throw new Error('A file did not come back whole. Press go on to fetch it again.'); }
      j.step = 'place'; await save();
    }
    j.path = await putBack(j, (i) => spot(j, i), { cache: j.cache, dir: j.into === 'folder' ? j.base : undefined, ollama, link: links() });
    await rm(stage(j), { recursive: true, force: true });
  }

  // ---- The line ----
  function next() { if (closing) return; for (const j of [...data.jobs].reverse()) { if (active.size >= 2) return; if (j.state === 'waiting' && !active.has(j.id)) runs.set(j.id, run(j).catch(() => {})); } }
  async function run(j) {
    const stop = new AbortController(); active.set(j.id, stop); Object.assign(j, { state: 'running', error: undefined, needs: undefined }); tell(true);
    try {
      const key = await held(j); if (!key) throw new Refusal('Type the password of this backup again to go on.', { needs: 'password' });
      await (j.way === 'up' ? up : down)(j, key, stop.signal);
      Object.assign(j, { state: 'done', ended: Date.now(), step: 'done' }); await letGo(j); for (const p of j.parts) if (j.way === 'down') p.whole = true;
      if (j.way === 'up') for (const f of j.data) delete f.from;
    } catch (e) {
      if (stop.signal.aborted) { if (j.state !== 'removed') j.state = closing || j.again ? 'waiting' : 'paused'; delete j.again; }
      else if (j.state !== 'removed') Object.assign(j, { state: 'failed', error: known(e), needs: e.needs });
    }
    active.delete(j.id); speed.delete(j.id);
    if (j.state === 'removed') await tidy(j);
    await save(); tell(true); next();
  }
  const known = (e) => (e.code === 'ENOSPC' ? 'There is not enough space on this drive.' : ['EACCES', 'EPERM', 'EBUSY'].includes(e.code) ? 'A file is in use by another program, or may not be written.' : e.code ? 'A file could not be read or written on this computer.' : e.message);
  async function tidy(j) { data.jobs = data.jobs.filter((x) => x !== j); await letGo(j); if (j.way === 'down' && j.state !== 'done') await rm(stage(j), { recursive: true, force: true }).catch(() => {}); }
  const guard = (fn) => async (...a) => { await ready; try { return { ok: true, ...(await fn(...a)) }; } catch (e) { return { ok: false, error: known(e), needs: e.needs }; } };
  const goodRepo = (r) => { const [ns, n, more] = String(r ?? '').trim().toLowerCase().replace(/^(https?:\/\/)?(hub\.docker\.com\/r\/|docker\.io\/)/, '').replace(/[:@].*$/, '').split('/'); if (more !== undefined || !NAME.test(ns ?? '') || !NAME.test(n ?? '') || n.length < 2) throw new Error('Write the repository as name/repository, in small letters.'); return `${ns}/${n}`; };
  /** What is in a public repository, without its password: only tags and sizes. */
  async function look(repo, tag, signal) {
    const m = await hubOf.manifest(repo, tag, signal), config = JSON.parse(await hubOf.blob(repo, m.manifest.config?.digest, signal)), head = JSON.parse(config.config?.Labels?.[LABEL] ?? 'null');
    if (!head) return null;
    return { repo, tag, digest: m.digest, head, layers: m.manifest.layers, size: m.manifest.layers.reduce((n, l) => n + l.size, 0), left: m.left };
  }
  async function unlock(found, password) {
    const key = await openLock(password, found.head), raw = await hubOf.blob(found.repo, found.layers[0].digest), size = Number.parseInt(raw.toString('latin1', 124, 135), 8), index = JSON.parse(openAll(key, 'list', raw.subarray(HEAD, HEAD + size)).toString());
    const sum = index.parts?.reduce((n, s) => n + s, 0);
    if (index.v !== 1 || index.parts.length !== found.layers.length - 1 || index.parts.some((s, i) => layerSize(s) !== found.layers[i + 1].size) || index.data.reduce((n, d) => n + d.size, 0) > sum || index.files.some((f) => !index.data[f.data])) throw new Wrong('This backup is damaged or was changed.');
    return { key, index };
  }
  const listed = (f) => { const o = seen.get(`${f.repo}:${f.tag}`), m = data.made.find((x) => x.repo === f.repo && x.digest === f.digest), i = o?.index ?? m; return { repo: f.repo, tag: f.tag, digest: f.digest, size: f.size, open: !!o, name: i?.name, kind: i?.kind, type: i?.type, commit: i?.commit, files: o?.index.files.map((x) => ({ path: x.path, size: o.index.data[x.data].size })) }; };
  let looked = [];

  return {
    ready: () => ready.then(next), now: async () => { await ready; return now(); }, weak,
    canSave: () => vault.available(),
    signIn: guard(async ({ user, token }) => {
      const a = { user: String(user ?? '').trim(), token: String(token ?? '').trim() };
      if (!/^[\w.-]{2,}$/.test(a.user) || !a.token) throw new Error('Type the user name and the token.');
      hubOf.forget(); await hubOf.check(a, AbortSignal.timeout(30_000));
      who = a; data.user = a.user; if (vault.available()) await vault.put('docker-hub', a.token); await save(); tell(true);
      for (const j of data.jobs) if (j.state === 'failed' && j.needs === 'signin') j.state = 'waiting';
      next(); return { user: a.user };
    }),
    signOut: guard(async () => { who = null; data.user = ''; hubOf.forget(); await vault.remove('docker-hub').catch(() => {}); await save(); tell(true); }),
    /** Every model here, with whether it is backed up already. */
    models: guard(async () => ({ models: (await all()).map(({ files, ...s }) => ({ ...s, files: files.length, made: data.made.find((m) => m.name === s.name && m.kind === s.kind && m.commit === s.commit && m.size === unique(files))?.made })) })),
    /** Begins one. The password is used here once, for the key, and then forgotten. */
    begin: guard(async ({ id, repo }, password) => {
      if (!who) throw new Refusal('Sign in to Docker Hub first.', { needs: 'signin' });
      const to = goodRepo(repo), bad = weak(password); if (bad) throw new Error(bad);
      const s = (await all()).find((x) => x.id === id); if (!s) throw new Error('That model is no longer on this computer.');
      if (s.half) throw new Error('This model is not fully downloaded. Finish its download first.');
      if (data.jobs.some((j) => j.way === 'up' && j.source === id && j.state !== 'done')) throw new Error('This model is being backed up already.');
      const { key, head } = await newLock(password, cost), by = new Map(), files = s.files.map((f) => { const k = f.oid ?? f.from; if (!by.has(k)) by.set(k, { n: by.size, f }); return { path: f.path, data: by.get(k).n }; }), list = [...by.values()].map(({ f }) => ({ from: f.from, size: f.size, ...(f.oid ? { oid: f.oid } : {}) })), size = list.reduce((n, f) => n + f.size, 0);
      const j = { id: name(), way: 'up', source: id, kind: s.kind, type: s.type, name: s.name, commit: s.commit, refs: s.refs, folder: s.folder, repo: to, tag: `backup-${Buffer.from(head.id, 'base64url').toString('hex').slice(0, 12)}`, head, state: 'waiting', step: 'check', added: Date.now(), size, data: list, files, parts: upTo(size).map((p, n) => ({ n, ...p })) };
      await hold(j, key); data.repo = to; data.jobs.unshift(j); await save(); tell(true); next(); return { id: j.id };
    }),
    pause: guard(async (id) => { const j = job(id); if (active.has(id)) { active.get(id).abort(new Error('paused')); await Promise.race([runs.get(id), new Promise((r) => { setTimeout(r, 3000).unref?.(); })]); } else if (j?.state === 'waiting') { j.state = 'paused'; await save(); tell(true); } }),
    /** Goes on. After a restart on a computer with no safe place for secrets, the password is needed again. */
    resume: guard(async (id, password) => {
      const j = job(id); if (!j || j.state === 'done') throw new Error('There is nothing left to do.');
      if (active.has(id)) { if (active.get(id).signal.aborted) j.again = true; return; }
      if (password !== undefined) await hold(j, await openLock(password, j.head)); else if (!(await held(j))) throw new Refusal('Type the password of this backup again to go on.', { needs: 'password' });
      Object.assign(j, { state: 'waiting', error: undefined, needs: undefined }); await save(); tell(true); next();
    }),
    remove: guard(async (id) => { const j = job(id); if (!j) return; const a = active.get(id); if (a) { j.state = 'removed'; a.abort(new Error('removed')); } else { await tidy(j); await save(); } tell(true); }),
    /** Takes a backup off the list here. Docker Hub keeps it. */
    forget: guard(async (repo, tag) => { data.made = data.made.filter((m) => m.repo !== repo || m.tag !== tag); await save(); tell(true); }),
    find: guard(async (repo) => {
      const r = goodRepo(repo), signal = AbortSignal.timeout(120_000), tags = (await hubOf.tags(r, signal)).filter((t) => /^backup-[0-9a-f]+$/.test(t)), out = [];
      const todo = tags.slice(-100); await Promise.all(Array.from({ length: 4 }, async () => { for (let t = todo.shift(); t; t = todo.shift()) { const f = await look(r, t, signal); if (f) out.push(f); } }));
      looked = out; return { repo: r, more: tags.length > 100, left: out.at(-1)?.left, found: out.map(listed) };
    }),
    /** Tries one password on the backups that were found. */
    unlock: guard(async (tags, password) => {
      const list = looked.filter((f) => !tags?.length || tags.includes(f.tag)); if (!list.length) throw new Error('Look for the backups first.'); let good = 0;
      for (const f of list) if (!seen.has(`${f.repo}:${f.tag}`)) try { const o = await unlock(f, password); seen.set(`${f.repo}:${f.tag}`, { ...o, found: f }); good++; } catch (e) { if (!(e instanceof Wrong) || list.length === 1) throw e; } else good++;
      if (!good) throw new Wrong('That password does not open any of these backups.');
      return { good, of: list.length, found: looked.map(listed) };
    }),
    restore: guard(async ({ repo, tag, into = 'same', folder }) => {
      const o = seen.get(`${repo}:${tag}`); if (!o) throw new Refusal('Type the password of this backup first.', { needs: 'password' });
      if (data.jobs.some((j) => j.way === 'down' && j.repo === repo && j.tag === tag && j.state !== 'done')) throw new Error('This backup is being fetched already.');
      const i = o.index, size = i.data.reduce((n, d) => n + d.size, 0), same = into === 'same' && i.kind !== 'folder'; if (!same && !folder) throw new Error('Choose a folder first.');
      const { ollamaRoot } = await import('./sources.mjs'), base = !same ? folder : i.kind === 'ollama' ? ollama ?? ollamaRoot() : cache();
      const room = await free(base); if (room !== null && room < size * 1.01) throw new Error('There is not enough space on this drive for this model.');
      let from = 0; const parts = i.parts.map((s, n) => { const p = { n, size: s, from, digest: o.found.layers[n + 1].digest, piece: 0 }; from += s; return p; });
      const j = { id: name(), way: 'down', kind: i.kind, type: i.type, name: i.name, commit: i.commit, refs: i.refs, repo, tag, head: o.found.head, reference: o.found.digest, state: 'waiting', step: 'send', added: Date.now(), size, data: i.data, files: i.files, parts, base, cache: cache(), into: same ? 'same' : 'folder' };
      await hold(j, o.key); data.jobs.unshift(j); await save(); tell(true); next(); return { id: j.id };
    }),
    path: (id) => job(id)?.path, busy: () => active.size,
    stopAll: () => { closing = true; for (const a of active.values()) a.abort(new Error('closing')); },
  };
}
/** A connection that says nothing for too long counts as broken, so that it is made anew. */
async function* flowing(body, still) {
  const reader = body.getReader(); let t;
  try { for (;;) { const { done, value } = await Promise.race([reader.read(), new Promise((_, no) => { t = setTimeout(() => no(new Error('still')), still); })]).finally(() => clearTimeout(t)); if (done) return; yield value; } }
  finally { await reader.cancel().catch(() => {}); }
}
const unique = (files) => [...new Map(files.map((f) => [f.oid ?? f.from, f.size])).values()].reduce((n, s) => n + s, 0);
async function free(at) { for (let d = at; ; d = dirname(d)) { const s = await statfs(d).catch(() => null); if (s) return s.bavail * s.bsize; if (dirname(d) === d) return null; } }
export { digestOf };
