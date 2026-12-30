// A small server on this computer between other desktop apps and the models chosen here. It speaks
// the two languages those apps speak (Messages and Responses) and passes each request on: to
// Hugging Face with the account's token, or to a model server on this computer. The other app only
// ever holds a key to this server, so the token stays where the operating system keeps it.
import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';

const LIMIT = 64 * 1024 * 1024, HOP = /^(connection|keep-alive|transfer-encoding|content-length|content-encoding|te|trailer|upgrade|proxy-.*|set-cookie)$/i;
const same = (a, b) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
const PATHS = { '/v1/messages': 'messages', '/v1/responses': 'responses', '/v1/chat/completions': 'chat', '/v1/messages/count_tokens': 'count', '/v1/models': 'models' };
// What only the maker's own service understands. It is left out when a model server refuses it.
const ONLY_THERE = { messages: ['context_management', 'output_config', 'thinking', 'metadata', 'service_tier', 'mcp_servers', 'container', 'speed'], responses: ['include', 'prompt_cache_key', 'service_tier', 'client_metadata', 'text', 'reasoning', 'store'], chat: ['store', 'metadata', 'service_tier', 'prompt_cache_key', 'verbosity', 'reasoning_effort', 'parallel_tool_calls', 'stream_options'] };

/** The same request without what only the maker's service knows, and without the tools it runs itself. */
export function plainer(kind, body) {
  const b = { ...body };
  for (const k of ONLY_THERE[kind] ?? []) delete b[k];
  if (Array.isArray(b.tools)) {
    b.tools = b.tools.filter((t) => (kind === 'messages' ? !t.type || t.type === 'custom' : t.type === 'function')).map(({ defer_loading, eager_input_streaming, ...t }) => t);
    if (!b.tools.length) { delete b.tools; delete b.tool_choice; }
  }
  return b;
}
/** The tokens a reply says it used, in either language, whole or in pieces. The last figure is the final one. */
export const spent = (text) => { const last = (k) => { let n = 0; for (const m of text.matchAll(new RegExp(`"${k}"\\s*:\\s*(\\d+)`, 'g'))) n = Number(m[1]); return n; }; return { in: last('input_tokens') || last('prompt_tokens'), out: last('output_tokens') || last('completion_tokens') }; };
/** A guess at the length: four letters are about one token. Used only where the server cannot count. */
export const guess = (b) => Math.max(1, Math.ceil(JSON.stringify([b.system ?? '', b.messages ?? [], b.tools ?? []]).length / 4));

/**
 * links() gives the apps that may ask: { app, key, models: [{ id, label, source, model, url }] }.
 * hub() gives { base, token, headers } for models at Hugging Face; keyFor(url) the key of an own server.
 */
export function createBridge({ links, hub, keyFor = () => undefined, fetcher = fetch, port = 47_811, create = createServer, heard = () => {}, plan = () => undefined }) {
  let server, at = 0;
  const seen = new Map(); // app -> { count, last, error, model }
  const say = (res, status, kind, message) => {
    if (res.headersSent) { res.destroy(); return; }
    const type = { 400: 'invalid_request_error', 401: 'authentication_error', 404: 'not_found_error', 413: 'request_too_large', 429: 'rate_limit_error' }[status] ?? 'api_error';
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(kind === 'messages' || kind === 'count' ? { type: 'error', error: { type, message } } : { error: { type, message, code: null, param: null } }));
  };
  const read = async (req) => {
    const parts = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > LIMIT) throw Object.assign(new Error('The request is too large.'), { status: 413 }); parts.push(c); }
    try { const b = JSON.parse(Buffer.concat(parts).toString('utf8')); if (b && typeof b === 'object' && !Array.isArray(b)) return b; } catch { /* told below */ }
    throw Object.assign(new Error('The request is not JSON.'), { status: 400 });
  };
  const target = (m) => {
    if (m.source === 'hub') {
      const h = hub();
      if (!h.token) throw Object.assign(new Error('Add your Hugging Face account in Material Hugging Face first. This model runs there.'), { status: 401 });
      return { base: h.base.replace(/\/+$/, ''), headers: { ...h.headers, authorization: `Bearer ${h.token}` } };
    }
    const key = keyFor(m.url);
    return { base: m.url.replace(/\/+$/, '').replace(/\/v1$/, ''), headers: key ? { authorization: `Bearer ${key}` } : {} };
  };
  const refused = async (r) => { const t = (await r.text().catch(() => '')).slice(0, 20_000); let m = ''; try { const j = JSON.parse(t); m = j.error?.message ?? j.message ?? (typeof j.error === 'string' ? j.error : ''); } catch { /* not JSON */ } return String(m || `The model answered with status ${r.status}.`).slice(0, 2000); };

  async function answer(req, res) {
    const url = new URL(req.url, 'http://127.0.0.1'), path = url.pathname.replace(/\/+$/, '');
    // A page in a browser must not reach this, even one that made its own name point here.
    if (req.headers.origin || !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) return say(res, 403, '', 'Refused.');
    if (!path) { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end(req.method === 'HEAD' ? undefined : 'Material Hugging Face'); }
    const kind = PATHS[path];
    const given = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? req.headers['x-api-key'] ?? '';
    const link = links().find((l) => same(String(given), l.key));
    if (!link) return say(res, 401, kind, 'This key is not known. Connect the app again in Material Hugging Face.');
    if (!kind) return say(res, 404, kind, 'There is nothing at this address.');
    if (kind === 'models') {
      const list = link.models.map((m) => ({ id: m.id, object: 'model', type: 'model', display_name: m.label, created: 1_700_000_000, created_at: '2023-11-14T22:13:20Z', owned_by: 'material-hugging-face' }));
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ object: 'list', data: list, has_more: false, first_id: list[0]?.id ?? null, last_id: list.at(-1)?.id ?? null }));
    }
    if (req.method !== 'POST') return say(res, 405, kind, 'Only POST works here.');
    const note = seen.get(link.app) ?? { count: 0 }; seen.set(link.app, note);
    const stop = new AbortController(); res.once('close', () => { if (!res.writableEnded) stop.abort(); });
    let pass, tail = '', most = 0;
    try {
      const body = await read(req);
      // Both apps ask small side questions of models by names of their own; those go to the first one.
      const m = link.models.find((x) => x.id === String(body.model ?? '').replace(/\[1m\]$/, '')) ?? link.models[0];
      if (!m) throw Object.assign(new Error('No model is connected.'), { status: 404 });
      if (kind === 'count') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ input_tokens: guess(body) })); }
      const to = target(m), send = (b) => fetcher(`${to.base}${path}`, {
        method: 'POST', signal: stop.signal, body: JSON.stringify({ ...b, model: m.model }),
        headers: { 'content-type': 'application/json', accept: String(req.headers.accept ?? '*/*'), ...(kind === 'messages' ? { 'anthropic-version': String(req.headers['anthropic-version'] ?? '2023-06-01') } : {}), ...to.headers },
      });
      if (m.source !== 'hub') { pass = await plan()?.enter({ kind: 'app', name: m.label, model: m.model }); if (pass && !pass.ok) throw Object.assign(new Error(pass.error), { status: 429 }); }
      note.count++; note.last = Date.now(); note.model = m.label; note.error = '';
      let r;
      try {
        r = await send(body);
        if (r.status === 400 || r.status === 422) { const why = await refused(r); r = await send(plainer(kind, body)); if (!r.ok) throw Object.assign(new Error(await refused(r) || why), { status: r.status }); }
      } catch (e) { if (e.status || stop.signal.aborted) throw e; throw Object.assign(new Error(m.source === 'hub' ? 'Hugging Face could not be reached. Check the connection.' : `The model server at ${to.base} does not answer. Start the model in Material Hugging Face.`), { status: 502 }); }
      if (!r.ok) throw Object.assign(new Error(await refused(r)), { status: r.status });
      const headers = {}; r.headers.forEach((v, k) => { if (!HOP.test(k)) headers[k] = v; });
      res.writeHead(r.status, headers); res.flushHeaders();
      if (r.body) await pipeline(Readable.fromWeb(r.body), ...(pass ? [new Transform({ transform(c, _e, go) { tail = (tail + c.toString('latin1')).slice(-20_000); most = Math.max(most, spent(tail).in); go(null, c); } })] : []), res, { signal: stop.signal }); else res.end();
    } catch (e) {
      if (stop.signal.aborted) return;
      note.error = e.message; say(res, e.status ?? 500, kind, e.message);
    } finally { if (pass?.ok) { const n = spent(tail); void pass.done({ in: Math.max(most, n.in), out: n.out }); } heard(link.app); }
  }
  return {
    port: () => at, address: () => `http://127.0.0.1:${at}`, seen: (app) => seen.get(app) ?? { count: 0 },
    /** Starts at the place it had before, because the other apps' settings hold that address. */
    async start(want = port, any = true) {
      if (server) return at;
      for (let p = want, tries = 0; ; tries++) {
        const s = create((req, res) => { answer(req, res).catch(() => say(res, 500, '', 'Something went wrong.')); });
        s.requestTimeout = 0; s.headersTimeout = 60_000;
        const e = await new Promise((ok) => { s.once('error', ok); s.listen(p, '127.0.0.1', () => ok()); });
        if (!e) { server = s; at = s.address().port; return at; }
        if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e;
        if (!any) throw new Error(`Another program uses the place this connection needs (port ${want}). Close that program, or connect again to move it.`);
        if (tries > 60) throw new Error('No free place was found for the connection.');
        // Windows keeps whole blocks of a hundred for Hyper-V, WSL and Docker, so one refused place is left with a jump.
        p += e.code === 'EACCES' ? 100 : 1; if (p > 65_000) p = 20_000 + (p % 1000);
      }
    },
    async stop() { const s = server; server = undefined; at = 0; if (s) { s.closeAllConnections(); await new Promise((r) => s.close(r)); } },
  };
}
