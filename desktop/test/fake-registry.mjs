// A stand-in for Docker Hub: the registry, the place that hands out passes and the repository list.
// Blobs are served from another address, as the real one does, and that address refuses a pass.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}`)));
const read = async (req, on) => { const all = []; for await (const c of req) { all.push(c); on?.(c); } return Buffer.concat(all); };

export async function startRegistry({ user = 'mei', token = 'dckr_pat_test', mayCreate = true, pieces = true } = {}) {
  const repos = new Map(), uploads = new Map(), passes = new Set(), seen = [], state = { breakAfter: Infinity, cutBlob: Infinity, status: 0, pieces, private: false, slow: 0 };
  let base = '', cdn = '';
  const repo = (n) => { if (!repos.has(n)) repos.set(n, { blobs: new Map(), manifests: new Map(), tags: new Map(), private: state.private }); return repos.get(n); };
  const store = createServer((req, res) => {
    if (req.headers.authorization) { res.writeHead(400).end('Only one auth mechanism allowed'); return; }
    const [, name, digest] = /^\/(.+)\/(sha256:[0-9a-f]+)$/.exec(decodeURIComponent(req.url)) ?? [], b = repos.get(name)?.blobs.get(digest); if (!b) { res.writeHead(404).end(); return; }
    const m = /^bytes=(\d+)-/.exec(req.headers.range ?? ''), data = m ? b.subarray(Number(m[1])) : b;
    res.writeHead(m ? 206 : 200, { 'content-length': data.length, ...(m ? { 'content-range': `bytes ${m[1]}-${b.length - 1}/${b.length}` } : {}) });
    if (data.length > state.cutBlob) { const n = state.cutBlob; state.cutBlob = Infinity; res.write(data.subarray(0, n), () => setTimeout(() => res.destroy(), 20)); } else res.end(data);
  });
  const main = createServer(async (req, res) => {
    const u = new URL(req.url, base), path = u.pathname, json = (code, o, h = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...h }); res.end(JSON.stringify(o)); };
    seen.push({ method: req.method, path, authorization: req.headers.authorization ?? '' });
    try {
      if (path === '/token') {
        const a = req.headers.authorization, good = a === `Basic ${Buffer.from(`${user}:${token}`).toString('base64')}`;
        if (a && !good) { json(401, { details: 'incorrect username or password' }); return; }
        const pass = `${good ? 'mine' : 'anyone'} ${u.searchParams.get('scope') ?? ''} ${randomUUID()}`; passes.add(pass); json(200, { token: Buffer.from(pass).toString('base64url'), expires_in: 300 }); return;
      }
      if (path === '/v2/auth/token') { const b = JSON.parse(await read(req)); if (b.identifier === user && b.secret === token) json(200, { access_token: 'jwt' }); else json(401, {}); return; }
      const h = /^\/v2\/namespaces\/([^/]+)\/repositories(?:\/([^/]+))?$/.exec(path);
      if (h) {
        if (req.method === 'POST') { const b = JSON.parse(await read(req)); if (!mayCreate) { json(403, {}); return; } repo(`${h[1]}/${b.name}`).private = b.is_private; json(201, b); return; }
        const r = repos.get(`${h[1]}/${h[2]}`); if (!r || r.private) json(404, {}); else json(200, { name: h[2], is_private: false }); return;
      }
      const pass = Buffer.from((req.headers.authorization ?? '').replace(/^Bearer /, ''), 'base64url').toString();
      const ask = () => json(401, { errors: [{ code: 'UNAUTHORIZED' }] }, { 'www-authenticate': `Bearer realm="${base}/token",service="registry.docker.io"` });
      if (path === '/v2/') { ask(); return; }
      const [, name, rest] = /^\/v2\/([^/]+\/[^/]+)\/(.*)$/.exec(path) ?? [];
      if (!passes.has(pass) || !pass.includes(`repository:${name}:`)) { ask(); return; }
      const write = req.method !== 'GET' && req.method !== 'HEAD'; if (write && !(pass.startsWith('mine') && pass.includes('push'))) { json(403, {}); return; }
      if (state.status) { const s = state.status; state.status = 0; await read(req); json(s, {}, { 'retry-after': '1' }); return; }
      const r = write ? repo(name) : repos.get(name); if (!r) { json(404, {}); return; }
      if (rest === 'blobs/uploads/' && req.method === 'POST') { const id = randomUUID(); uploads.set(id, { parts: [], n: 0 }); await read(req); res.writeHead(202, { location: `/v2/${name}/blobs/uploads/${id}?_state=a`, range: '0-0' }).end(); return; }
      const up = /^blobs\/uploads\/([\w-]+)$/.exec(rest);
      if (up) {
        const x = uploads.get(up[1]); if (!x) { await read(req); json(404, {}); return; }
        const at = `/v2/${name}/blobs/uploads/${up[1]}?_state=${x.n}`, range = `0-${Math.max(0, x.n - 1)}`;
        if (req.method === 'GET') { res.writeHead(204, { location: at, range }).end(); return; }
        if (req.method === 'PATCH') {
          const m = /^(\d+)-(\d+)$/.exec(req.headers['content-range'] ?? ''); if (m && (Number(m[1]) !== x.n || (!state.pieces && x.n))) { await read(req); res.writeHead(416, { location: at, range }).end(); return; }
          let got = 0; const all = [];
          for await (const c of req) { got += c.length; if (got > state.breakAfter) { state.breakAfter = Infinity; req.destroy(); return; } all.push(c); }
          if (state.slow) await new Promise((ok) => setTimeout(ok, state.slow));
          x.parts.push(...all); x.n += got; res.writeHead(202, { location: `/v2/${name}/blobs/uploads/${up[1]}?_state=${x.n}`, range: `0-${x.n - 1}` }).end(); return;
        }
        if (req.method === 'PUT') { await read(req); const b = Buffer.concat(x.parts), d = u.searchParams.get('digest'); if (`sha256:${createHash('sha256').update(b).digest('hex')}` !== d) { json(400, {}); return; } r.blobs.set(d, b); uploads.delete(up[1]); res.writeHead(201).end(); return; }
      }
      const blob = /^blobs\/(sha256:[0-9a-f]+)$/.exec(rest);
      if (blob) { const b = r.blobs.get(blob[1]); if (!b) { json(404, {}); return; } if (req.method === 'HEAD') res.writeHead(200, { 'content-length': b.length }).end(); else res.writeHead(307, { location: `${cdn}/${name}/${blob[1]}` }).end(); return; }
      const man = /^manifests\/(.+)$/.exec(rest);
      if (man && req.method === 'PUT') { const b = await read(req), m = JSON.parse(b); if ([m.config, ...m.layers].some((l) => r.blobs.get(l.digest)?.length !== l.size)) { json(400, {}); return; } const d = `sha256:${createHash('sha256').update(b).digest('hex')}`; r.manifests.set(d, b); r.tags.set(man[1], d); res.writeHead(201, { 'docker-content-digest': d }).end(); return; }
      if (man) { const b = r.manifests.get(r.tags.get(man[1]) ?? man[1]); if (!b) { json(404, {}); return; } res.writeHead(200, { 'content-type': JSON.parse(b).mediaType, 'ratelimit-remaining': '99;w=21600' }).end(b); return; }
      if (rest === 'tags/list') { json(200, { name, tags: [...r.tags.keys()] }); return; }
      json(404, {});
    } catch (e) { if (!res.headersSent) json(500, { error: e.message }); }
  });
  base = await listen(main); cdn = await listen(store);
  return { base, user, token, repos, seen, state, uploads, close: () => { main.closeAllConnections(); store.closeAllConnections(); main.close(); store.close(); } };
}
