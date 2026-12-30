// A registry for container images, spoken to directly: no other program is needed. Docker Hub is
// the one that is used; another address can be given for trials.
import { Readable } from 'node:stream';
import { digestOf } from './lock.mjs';

export const NAME = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const TYPES = ['application/vnd.oci.image.manifest.v1+json', 'application/vnd.docker.distribution.manifest.v2+json'];
export class Refusal extends Error { constructor(message, more) { super(message); Object.assign(this, more); } }

/** What an answer that is not a yes means for a person. */
function meaning(status, code = '', wait = 0) {
  if (code === 'signin') return new Refusal('Docker Hub does not accept this sign-in. Check the user name and the token.', { status, needs: 'signin' });
  if (status === 401 || status === 403) return new Refusal('This sign-in may not do that at Docker Hub. The token needs the right to read and write.', { status, needs: 'signin' });
  if (status === 404) return new Refusal('Docker Hub has nothing there. Check the name.', { status });
  if (status === 429) return new Refusal('Docker Hub asks for a pause: too much was asked for in a short time. It goes on by itself later.', { status, again: true, wait });
  if (status === 413) return new Refusal('Docker Hub does not take a part of this size.', { status });
  if (status >= 500) return new Refusal('Docker Hub has a problem of its own right now.', { status, again: true, wait });
  return new Refusal('Docker Hub did not accept that.', { status });
}
const lines = (h) => { const v = Number(h); return Number.isFinite(v) && v > 0 ? Math.min(v * 1000, 3_600_000) : 0; };

export function createRegistry({ fetch: send, locate, account = () => null, base = 'https://registry-1.docker.io', hub = 'https://hub.docker.com', agent = 'material-hugging-face' }) {
  const tokens = new Map(); // scope -> { token, until }
  const ask = async (url, { signal, ...o } = {}) => {
    // An answer has to begin in time; sending a piece may take long on a slow line.
    const late = new AbortController(), t = o.duplex ? undefined : setTimeout(() => late.abort(new Error('late')), o.method === 'PATCH' ? 1_800_000 : 90_000);
    try { return await send(url, { ...o, signal: signal ? AbortSignal.any([signal, late.signal]) : late.signal, headers: { 'user-agent': agent, ...(o.headers ?? {}) } }); }
    catch (e) { if (signal?.aborted) throw signal.reason ?? e; throw new Refusal('Docker Hub could not be reached. Check the connection.', { again: true, cause: e }); }
    finally { clearTimeout(t); }
  };

  /** A short pass for one repository. Reading a public one needs no account. */
  async function pass(challenge, scope, signal, anyone) {
    const known = tokens.get(scope);
    if (known && known.until > Date.now()) return known.token;
    const m = Object.fromEntries([...String(challenge).matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
    if (!m.realm) return '';
    const url = new URL(m.realm);
    if (url.protocol !== 'https:' && new URL(base).protocol === 'https:') throw new Refusal('Docker Hub could not be reached safely.', {});
    if (m.service) url.searchParams.set('service', m.service);
    url.searchParams.set('scope', scope);
    const a = anyone ? null : account();
    const res = await ask(String(url), { signal, headers: a ? { authorization: `Basic ${Buffer.from(`${a.user}:${a.token}`).toString('base64')}` } : {} });
    if (!res.ok) throw meaning(res.status, res.status === 401 ? 'signin' : '', lines(res.headers.get('retry-after')));
    const t = await res.json(), token = t.token ?? t.access_token ?? '';
    tokens.set(scope, { token, until: Date.now() + Math.max(30, (t.expires_in ?? 60) - 30) * 1000 });
    return token;
  }
  const scopes = new Map();
  /** One request to the registry, with a pass where one is asked for. */
  async function call(repo, path, { write = false, ok = [], anyone = false, apart = false, ...o } = {}) {
    const scope = `repository:${repo}:${write ? 'pull,push' : 'pull'}`, url = /^https?:/.test(path) ? path : `${base}/v2/${repo}/${path}`;
    if (new URL(url).origin !== new URL(base).origin) throw new Refusal('Docker Hub did not accept that.', {});
    for (let turn = 0; ; turn++) {
      const asked = scopes.get(scope), body = typeof o.body === 'function' ? o.body() : o.body;
      const token = asked ? await pass(asked, scope, o.signal, anyone) : '';
      // The parts themselves lie at another address, which must not see the pass.
      const away = apart && locate ? await locate(url, token ? { authorization: `Bearer ${token}` } : {}, o.signal).catch(() => null) : null;
      const res = await ask(away ?? url, { ...o, body, ...(body instanceof ReadableStream ? { duplex: 'half' } : {}), headers: { ...(o.headers ?? {}), ...(token && !away ? { authorization: `Bearer ${token}` } : {}) } });
      if (res.status === 401 && turn < 2) { await res.body?.cancel?.(); scopes.set(scope, res.headers.get('www-authenticate') ?? ''); tokens.delete(scope); if (scopes.get(scope)) continue; }
      if (!res.ok && !ok.includes(res.status)) { await res.body?.cancel?.(); throw meaning(res.status, '', lines(res.headers.get('retry-after'))); }
      return res;
    }
  }
  const where = (res, repo) => new URL(res.headers.get('location') ?? '', `${base}/v2/${repo}/`).href;
  const reached = (res, or) => { const m = /(\d+)\s*$/.exec(res.headers.get('range') ?? ''); return m ? Number(m[1]) + 1 : or; };

  return {
    base, hub,
    forget: () => { tokens.clear(); scopes.clear(); },
    /** Whether the sign-in is right. It is asked of the place that hands out the passes. */
    async check(a, signal) {
      const first = await ask(`${base}/v2/`, { signal }), challenge = first.headers.get('www-authenticate') ?? '';
      await first.body?.cancel?.();
      const realm = /realm="([^"]*)"/.exec(challenge)?.[1]; if (!realm) return;
      const url = new URL(realm), service = /service="([^"]*)"/.exec(challenge)?.[1]; if (service) url.searchParams.set('service', service);
      const res = await ask(String(url), { signal, headers: { authorization: `Basic ${Buffer.from(`${a.user}:${a.token}`).toString('base64')}` } });
      await res.body?.cancel?.();
      if (!res.ok) throw meaning(res.status, res.status === 401 ? 'signin' : '', lines(res.headers.get('retry-after')));
    },
    /** Whether anyone can see a repository: true, false, or null when it is not there (or hidden from everyone). */
    async open(repo, signal) {
      const res = await ask(`${hub}/v2/namespaces/${repo.split('/')[0]}/repositories/${repo.split('/')[1]}`, { signal });
      if (res.status === 404 || res.status === 401 || res.status === 403) { await res.body?.cancel?.(); return null; }
      if (!res.ok) throw meaning(res.status, '', lines(res.headers.get('retry-after')));
      return (await res.json()).is_private !== true;
    },
    /** Makes a public repository. Docker Hub may keep this for tokens of organizations; then the first upload makes it. */
    async create(repo, signal) {
      const a = account(), [namespace, name] = repo.split('/');
      const t = await ask(`${hub}/v2/auth/token`, { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: a.user, secret: a.token }) });
      if (!t.ok) { await t.body?.cancel?.(); return false; }
      const { access_token: token } = await t.json();
      const res = await ask(`${hub}/v2/namespaces/${namespace}/repositories`, { method: 'POST', signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ name, namespace, registry: 'docker.io', is_private: false, description: 'Encrypted backups' }) });
      await res.body?.cancel?.();
      return res.ok;
    },
    async has(repo, digest, signal) { const r = await call(repo, `blobs/${digest}`, { method: 'HEAD', write: true, ok: [404], signal }); return r.ok; },
    async start(repo, signal) { const r = await call(repo, 'blobs/uploads/', { method: 'POST', write: true, signal }); await r.body?.cancel?.(); return where(r, repo); },
    /** How far an upload that was broken off is. null when Docker Hub no longer knows it. */
    async reached(repo, at, signal) { const r = await call(repo, at, { write: true, ok: [404, 400], signal }); await r.body?.cancel?.(); return r.ok ? { at: where(r, repo), sent: reached(r, 0) } : null; },
    async send(repo, at, data, from, signal) {
      const r = await call(repo, at, { method: 'PATCH', write: true, signal, body: data, headers: { 'content-type': 'application/octet-stream', 'content-range': `${from}-${from + data.length - 1}` } });
      await r.body?.cancel?.(); return { at: where(r, repo), sent: reached(r, from + data.length) };
    },
    /** The whole part in one request, for a registry that takes no pieces. */
    async stream(repo, at, make, signal) {
      const r = await call(repo, at, { method: 'PATCH', write: true, signal, body: () => Readable.toWeb(Readable.from(make())), headers: { 'content-type': 'application/octet-stream' } });
      await r.body?.cancel?.(); return { at: where(r, repo) };
    },
    async finish(repo, at, digest, signal) { const u = new URL(at); u.searchParams.set('digest', digest); const r = await call(repo, u.href, { method: 'PUT', write: true, signal }); await r.body?.cancel?.(); },
    async small(repo, data, signal) { const d = digestOf(data); if (!(await this.has(repo, d, signal))) { const at = await this.start(repo, signal); const r = await this.send(repo, at, data, 0, signal); await this.finish(repo, r.at, d, signal); } return d; },
    async putManifest(repo, tag, manifest, signal) { const body = Buffer.from(JSON.stringify(manifest)); await (await call(repo, `manifests/${tag}`, { method: 'PUT', write: true, signal, body, headers: { 'content-type': manifest.mediaType } })).body?.cancel?.(); return digestOf(body); },
    async manifest(repo, tag, signal) {
      const r = await call(repo, `manifests/${tag}`, { signal, headers: { accept: TYPES.join(', ') } }), text = await r.text();
      const left = /^(\d+)/.exec(r.headers.get('ratelimit-remaining') ?? '')?.[1];
      return { manifest: JSON.parse(text), digest: digestOf(Buffer.from(text)), left: left === undefined ? undefined : Number(left) };
    },
    async tags(repo, signal) { const out = []; let path = 'tags/list?n=100'; for (let i = 0; path && i < 50; i++) { const r = await call(repo, path, { signal }), next = /<([^>]+)>;\s*rel="?next/.exec(r.headers.get('link') ?? '')?.[1]; out.push(...((await r.json()).tags ?? [])); path = next ? new URL(next, base).href : ''; } return out; },
    async blob(repo, digest, signal) { const r = await call(repo, `blobs/${digest}`, { apart: true, signal }), data = Buffer.from(await r.arrayBuffer()); if (digestOf(data) !== digest) throw new Refusal('What arrived is not what was stored.', { again: true }); return data; },
    /** A part from a place in it on. A server that ignores the place sends it from its start, and that is said. */
    async part(repo, digest, from, signal) { const r = await call(repo, `blobs/${digest}`, { apart: true, signal, headers: from ? { range: `bytes=${from}-` } : {} }); return { body: r.body, from: from && r.status === 206 ? from : 0 }; },
  };
}
