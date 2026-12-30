// Puts the parts of the Hugging Face side together and offers them to the page, one message each.
import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { createClient, explain, failure } from './client.mjs';
import { createAccounts } from './accounts.mjs';
import { createConfig, HOSTS } from './config.mjs';
import { createDownloads } from './downloads.mjs';
import { createStreams } from './streams.mjs';
import { createInfer } from './infer.mjs';
import { commit, expand } from './commit.mjs';
import { copyRepo } from './copy.mjs';
import { findServers, models } from './local-servers.mjs';
import { asCurl, build, Refused } from './request.mjs';
import { createLive } from './live.mjs';
import { createMcp } from './mcp.mjs';
import { createTracker } from './tracker.mjs';
import { createPrograms } from './programs.mjs';
import * as cache from './cache.mjs';

const prefix = { model: '', dataset: 'datasets/', space: 'spaces/', kernel: 'kernels/' };

export async function createHub({ dir, home, safeStorage, fetch: send = fetch, version = '0', emit = () => {}, env = process.env, own, need, plan }) {
  const config = await createConfig({ file: join(dir, 'configuration.json'), home, env });
  const accounts = await createAccounts({ file: join(dir, 'accounts.json'), safeStorage, home, env });
  const token = () => accounts.token();
  const client = createClient({ hosts: config.hosts, token, fetch: send, agent: `material-hugging-face/${version}`, timeout: config.timeout, offline: config.offline });
  const downloads = createDownloads({ file: join(dir, 'downloads.json'), client, config, emit: (e) => emit('downloads', e), onDone: (d) => emit('downloaded', d) });
  const streams = createStreams({ client, config, token, keyFor: own?.keyFor, plan, emit: (e) => emit('stream', e) });
  const infer = createInfer({ token, config, fetch: send });
  const live = createLive({ client, config, file: join(dir, 'openapi.json') });
  const mcp = await createMcp({ file: join(dir, 'tool-servers.json'), fetch: send, token, hub: () => config.hosts().hub, safeStorage, version, env, need });
  const programs = createPrograms({ dir, fetch: send, token, config, env, plan, emit: (e) => emit('program', e) });
  accounts.watch(() => client.forgetLimits());
  accounts.watch(() => emit('account', accounts.current()));
  const uploads = new Map();
  /** Work that sends files: it can be stopped by its key and tells how far it is. */
  const stoppable = async (k, work) => {
    const stop = new AbortController(), key = String(k ?? '');
    uploads.set(key, stop);
    let last = 0, step = '';
    const report = (p) => { if (p.step !== step || Date.now() - last > 150) { last = Date.now(); step = p.step; emit('upload', { key, ...p }); } };
    try { return await work({ report, signal: stop.signal }); } finally { uploads.delete(key); }
  };
  const picked = new Set(); // only files a person chose in the system dialog or dropped may be sent

  /** A job that saves to the account needs the token. The page writes HF_TOKEN with no value, and it is filled in here. */
  const withToken = (op, values) => {
    const key = ['job.run', 'schedule.create'].includes(op) ? (op === 'job.run' ? 'secrets' : 'jobSpec.secrets') : '';
    const t = key && token();
    if (!t || !values[key]) return values;
    const fill = (s) => s.replace(/^HF_TOKEN=\s*$/m, `HF_TOKEN=${t}`);
    return { ...values, [key]: typeof values[key] === 'string' ? fill(values[key]) : { ...values[key], ...(values[key].HF_TOKEN === '' ? { HF_TOKEN: t } : {}) } };
  };

  /** Checks a token by itself, without making it the one in use. */
  async function whois(t) {
    try {
      const res = await send(`${config.hosts().hub.replace(/\/+$/, '')}/api/whoami-v2`, { headers: { authorization: `Bearer ${t}`, 'user-agent': `material-hugging-face/${version}` }, signal: AbortSignal.timeout(30_000) });
      const data = await res.json().catch(() => null);
      return res.ok ? { ok: true, data } : { ok: false, status: res.status, ...explain(res.status, undefined, data?.error) };
    } catch (e) { return { ok: false, status: 0, ...failure(e) }; }
  }

  /** The bytes of a file in a repository, for pictures, sound and other previews. */
  async function file({ type = 'model', repo, revision = 'main', path, max = 20 * 1024 * 1024, start }) {
    try {
      if (!(type in prefix) || !/^[\w.-]+(\/[\w.-]+)?$/.test(repo ?? '') || String(path).split('/').some((p) => p === '..' || !p)) throw new Refused('That file cannot be opened.');
      const url = `${config.hosts().hub.replace(/\/+$/, '')}/${prefix[type]}${repo}/resolve/${encodeURIComponent(revision)}/${path.split('/').map(encodeURIComponent).join('/')}`;
      const res = await client.raw(url, { headers: start === undefined ? {} : { range: `bytes=${start}-${start + max - 1}` } });
      if (!res.ok) return { ok: false, status: res.status, ...explain(res.status, res.headers.get('x-error-code'), res.headers.get('x-error-message')) };
      const parts = [];
      let size = 0, cut = false;
      for await (const c of res.body ?? []) { if (size + c.length > max) { parts.push(c.subarray(0, max - size)); size = max; cut = true; break; } parts.push(c); size += c.length; }
      return { ok: true, data: new Uint8Array(Buffer.concat(parts)), type: res.headers.get('content-type') ?? '', cut, size: Number(res.headers.get('content-length')) || size };
    } catch (e) { return { ok: false, status: 0, ...failure(e) }; }
  }

  return {
    config, accounts, client, downloads, streams, infer, live, mcp, programs, tracker: createTracker({ fetch: send, token, mine: (name) => { const a = accounts.current(); return !!a && [a.name, ...(a.orgs ?? []).map((o) => o.name)].some((n) => n?.toLowerCase() === name.toLowerCase()); } }),
    limits: () => client.limits(),
    call: (op, values) => client.call(op, withToken(op, values ?? {})),
    page: (url, as) => client.page(url, as),
    curl: (op, values) => { try { return { ok: true, text: asCurl(build(op, values ?? {}, config.hosts())) }; } catch (e) { return { ok: false, error: e.message }; } },
    file, whois,
    add: async ({ token: typed, found }) => { const t = found ? (await accounts.found())?.token : typed; return t ? accounts.add(t, whois) : { ok: false, error: 'Paste a token first.' }; },
    cache: {
      scan: () => cache.scan(config.cache()),
      remove: async (folder, commits) => { try { return { ok: true, ...(await cache.removeRevisions(config.cache(), folder, commits)) }; } catch (e) { return { ok: false, error: e.message }; } },
      partial: async () => { if (downloads.busy()) return { ok: false, error: 'A download is running. Pause it first.' }; return { ok: true, ...(await cache.removePartial(config.cache())) }; },
      verify: async (folder, c) => { try { return { ok: true, ...(await cache.verify(config.cache(), folder, c)) }; } catch (e) { return { ok: false, error: e.message }; } },
    },
    allow: (paths) => { for (const p of paths) picked.add(p); },
    expand: async (paths, into) => { try { const bad = paths.find((p) => !picked.has(p)); if (bad) throw new Error('Choose the files again.'); const list = await expand(paths, into); for (const f of list) picked.add(f.from); return { ok: true, files: list }; } catch (e) { return { ok: false, error: e.message }; } },
    commit: async (request) => {
      const bad = (request?.ops ?? []).find((o) => o.from !== undefined && !picked.has(o.from));
      if (bad) return { ok: false, error: 'Choose the files again.' };
      return stoppable(request.key, (o) => commit({ client, config }, request, o));
    },
    copyRepo: (request) => stoppable(request?.key, (o) => copyRepo({ client, config, tmp: join(dir, 'copies') }, request ?? {}, o)),
    /** Asks Hugging Face again who this is and what the token may do. */
    refreshAccount: async (id) => { const t = accounts.tokenOf(id); return t ? accounts.add(t, whois, { keepActive: true }) : { ok: false, error: 'That token can no longer be read. Add the account again.', needs: 'token' }; },
    stopCommit: (key) => { uploads.get(String(key))?.abort(new Error('stopped')); return { ok: true }; },
    servers: async () => { const mine = own?.servers() ?? [], l = await findServers({ fetch: send }); return [...mine, ...l.filter((x) => !mine.some((m) => m.url === x.url))]; },
    serverModels: async (url) => { try { const t = /\.endpoints\.huggingface\.cloud$/.test(new URL(url).hostname) ? token() : undefined; return { ok: true, models: await models(url, { fetch: send, token: t }) }; } catch (e) { return { ok: false, error: e.message }; } },
    writeText: async (path, text) => { await writeFile(path, text); return { ok: true, path }; },
    readPicked: async (path, max = 30 * 1024 * 1024) => { if (!picked.has(path)) return { ok: false, error: 'Choose the file again.' }; const s = await stat(path); if (s.size > max) return { ok: false, error: 'That file is too large for this.' }; return { ok: true, name: basename(path), folder: dirname(path), data: new Uint8Array(await readFile(path)) }; },
    webBase: () => config.hosts().hub, HOSTS,
    close: () => { downloads.stopAll(); streams.stopAll(); mcp.closeAll(); programs.stopAll(); for (const s of uploads.values()) s.abort(new Error('closing')); },
  };
}
