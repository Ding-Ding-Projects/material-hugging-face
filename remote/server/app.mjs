// The server of the page. Two doors: a plain one that is published only on the computer itself, and
// a locked one (https) for the home network, which stays shut until the owner exists. Every request
// has to carry the right host, the right origin and, once signed in, two secrets that belong together.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { createHash, createPrivateKey, createPublicKey, sign as signWith, X509Certificate } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { atHome, certificate, keyMark } from './certificate.mjs';
import { createAlerts } from './alerts.mjs';
import { createComputers, challenge } from './computers.mjs';
import { createPeople, No } from './people.mjs';
import { openStore } from './store.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const SAFE = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin', 'permissions-policy': 'camera=(), geolocation=(), microphone=(self)', 'x-robots-tag': 'noindex',
};
const SMALL = 64 * 1024, LARGE = 16 * 1024 * 1024;
const cookies = (req) => Object.fromEntries(String(req.headers.cookie ?? '').split(/;\s*/).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const fingerprint = (pem) => createHash('sha256').update(Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64')).digest('hex').toUpperCase().match(/../g).join(':');

export async function createRemote({ dir, web, socket, version = '', now = Date.now, log = () => {}, pace = {} }) {
  const store = await openStore(dir), d = store.data, streams = new Set(), phones = new Map(), self = createPrivateKey(d.key);
  const each = (f) => { for (const s of streams) f(s); };
  // A page that stopped reading is let go before it fills the memory. It calls again and catches up.
  const tell = (s, value) => { if (s.res.writableLength > 8e6) { s.res.destroy(); streams.delete(s); } else s.res.write(`${JSON.stringify(value)}\n`); };
  const people = createPeople({ store, now, changed: (what) => { if (what === 'devices') { for (const [res, id] of phones) if (!people.alive(id)) res.end(); each((s) => { if (!people.alive(s.device)) { tell(s, { t: 'out' }); s.res.end(); streams.delete(s); } }); } else openOrShut(); each((s) => tell(s, { t: what })); } });
  const alerts = createAlerts({ now });
  let soon; const list = () => { soon ??= setTimeout(() => { soon = undefined; const l = computers.list(); each((s) => tell(s, { t: 'computers', list: l })); }, 60); };
  const computers = createComputers({ store, now, ...pace, changed: list, alert: alerts.add, asking: alerts.asking, news: (id, topic, value) => each((s) => { if (s.computer === id && s.topics.has(topic)) tell(s, { t: 'news', computer: id, topic, value }); }) });
  computers.watch((id) => { const all = new Set(); each((s) => { if (s.computer === id) for (const t of s.topics) all.add(t); }); return all; });

  // The page's own files are read once. A request can only name one of them, never a path.
  const files = new Map(), walk = (at) => { for (const e of readdirSync(at)) { const p = join(at, e); if (statSync(p).isDirectory()) walk(p); else files.set(`/${relative(web, p).split(sep).join('/')}`, p); } }; if (web && existsSync(web)) walk(web);

  let paper = '', print = '';
  const renew = () => { paper = certificate(d.https, d.lan.hosts, { by: d.maker, now: now() }); print = keyMark(paper); locked?.setSecureContext({ key: d.https, cert: paper + d.maker.cert }); };

  const json = (res, status, value, head = {}) => { if (res.headersSent) return; const body = JSON.stringify(value); res.writeHead(status, { ...SAFE, 'content-type': 'application/json', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(body), ...head }); res.end(body); };
  const body = async (req, most) => {
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new No('form', 415);
    if (Number(req.headers['content-length']) > most) throw new No('large', 413);
    const parts = []; let n = 0; for await (const c of req) { n += c.length; if (n > most) throw new No('large', 413); parts.push(c); }
    try { const v = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* told below */ } throw new No('form');
  };
  /** Names other than these could belong to a website that points its own name here. A plain address cannot be borrowed that way. */
  const rightHost = (host, far) => { const m = /^(\[[0-9a-f:.]+\]|[^:\s/]+)(:\d{1,5})?$/i.exec(host ?? ''); if (!m) return false; const h = m[1].toLowerCase().replace(/^\[|\]$/g, ''); return h === 'localhost' || h === '127.0.0.1' || h === '::1' || (far && (net.isIP(h) > 0 || d.lan.hosts.some((x) => x.toLowerCase() === h))); };
  const cookie = (name, value, age, far) => `${far ? '__Host-' : ''}${name}=${value}; Path=/; HttpOnly; SameSite=Strict${far ? '; Secure' : ''}${age === undefined ? '' : `; Max-Age=${age}`}`;
  const signed = (s, far) => ({ 'set-cookie': [cookie('mhf-in', s.cookie, s.stay ? s.age : undefined, far), cookie('mhf-known', s.known, 365 * 86_400, far)] });

  const state = (device) => ({ ok: true, registered: !!d.owner, ...(device ? { version, me: { name: d.owner?.name, device: device.id }, computers: computers.list() } : {}) });
  const API = {
    state: async ({ device }) => [state(device)],
    register: async ({ v, far, from, req, known }) => { if (far) throw new No('here', 403); const s = await people.register({ username: v.username, password: v.password, stay: v.stay !== false, agent: req.headers['user-agent'], from, known }); return [{ ok: true, token: s.token }, signed(s, far)]; },
    'sign-in': async ({ v, far, from, req, known }) => { const s = await people.signIn({ username: v.username, password: v.password, stay: v.stay === true, agent: req.headers['user-agent'], from, known }); return [{ ok: true, token: s.token }, signed(s, far)]; },
  };
  const MINE = {
    'sign-out': async ({ device, far }) => { await people.out((x) => x.id === device.id); return [{ ok: true }, { 'set-cookie': cookie('mhf-in', '', 0, far) }]; },
    devices: async ({ device }) => [{ ok: true, list: people.devices(device.id), tries: people.tries() }],
    'device-out': async ({ v, device }) => { await people.out((x) => (v.others === true ? x.id !== device.id : x.id === v.id)); return [{ ok: true }]; },
    password: async ({ v, device, from, known }) => { await people.change(device, { password: v.password, next: v.next }, { from, known }); return [{ ok: true }]; },
    'computer-name': async ({ v }) => { await computers.rename(String(v.id), v.name); return [{ ok: true }]; },
    'computer-out': async ({ v }) => { await computers.remove(String(v.id)); return [{ ok: true }]; },
    'alert-key': async ({ device }) => [{ ok: true, key: await people.alertKey(device) }],
    watch: async ({ v, device }) => { const s = [...streams].find((x) => x.id === v.stream && x.device === device.id); if (!s) throw new No('gone', 404); s.computer = String(v.computer ?? ''); s.topics = new Set((Array.isArray(v.topics) ? v.topics : []).map(String).filter((t) => /^[a-z]{2,20}$/.test(t)).slice(0, 20)); computers.watch(); const kept = computers.latest(s.computer); for (const t of s.topics) if (t in kept) tell(s, { t: 'news', computer: s.computer, topic: t, value: kept[t] }); return [{ ok: true }]; },
    ask: async ({ v, device }) => { if (typeof v.op !== 'string' || !/^[a-z]+\.[a-z-]+$/i.test(v.op)) throw new No('form'); return [await computers.ask(String(v.computer), v.op, v.args && typeof v.args === 'object' ? v.args : {}, { name: d.owner?.name, device: device.id, agent: device.agent })]; },
  };
  let nextStream = 1;
  function stream({ device, res }) {
    if ([...streams].filter((s) => s.device === device.id).length >= 12) throw new No('busy', 429, { wait: 5 });
    res.writeHead(200, { ...SAFE, 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    const s = { id: `${nextStream++}-${device.id}`, device: device.id, res, computer: '', topics: new Set() }; streams.add(s);
    res.on('close', () => { streams.delete(s); computers.watch(); }); tell(s, { t: 'hello', stream: s.id, computers: computers.list(), me: { name: d.owner?.name, device: device.id } });
  }
  const beat = setInterval(() => each((s) => { if (people.alive(s.device)) tell(s, { t: 'ping' }); else { tell(s, { t: 'out' }); s.res.end(); } }), 15_000); beat.unref?.();

  /** Only programs talk here, never a page: a browser always says where a request comes from. */
  async function link(what, req, res, far, from) {
    if (req.headers.origin || req.headers['sec-fetch-site'] || req.headers.cookie) throw new No('refused', 403);
    const v = await body(req, what === 'say' ? LARGE : SMALL), mine = far ? print : 'here';
    if (what === 'join') { await people.check(v.username, v.password, { from, known: undefined }); return json(res, 200, { ok: true, id: await computers.add({ name: v.name, key: v.key, system: v.system }), server: serverKey(), of: d.id }); }
    if (what === 'hello') { const once = computers.hello(String(v.id)); return json(res, 200, { ok: true, of: d.id, once, sign: signWith(null, challenge(d.id, String(v.once), mine), self).toString('base64url') }); }
    if (what === 'open') { return computers.open(v, mine, () => { res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' }); return res; }); }
    if (what === 'say') { computers.said(String(v.id), String(v.token), v.list); return json(res, 200, { ok: true }); }
    if (what === 'leave') { computers.said(String(v.id), String(v.token), []); await computers.remove(String(v.id)); return json(res, 200, { ok: true }); }
    throw new No('gone', 404);
  }
  const serverKey = () => createPublicKey(self).export({ type: 'spki', format: 'der' }).toString('base64url');

  async function answer(req, res, far) {
    const host = req.headers.host, from = String(req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
    if (!rightHost(host, far)) return json(res, 421, { ok: false, code: 'host' });
    const path = new URL(req.url, 'http://x').pathname;
    if (far && !d.owner) { if (req.method === 'GET' && !/^\/(api|link)\//.test(path)) { res.writeHead(503, { ...SAFE, 'content-type': TYPES['.txt'], 'cache-control': 'no-store' }); return res.end('This page has no owner yet. Register on the computer that hosts it first.\n呢版仲未有主人。請先喺裝住佢嗰部電腦度登記。\n'); } throw new No('closed', 503); }
    if (path === '/healthz') { res.writeHead(200, { ...SAFE, 'content-type': 'text/plain', 'cache-control': 'no-store' }); return res.end('ok'); }
    if (path === '/app.json' && req.method === 'GET') return json(res, 200, { app: 'material-hugging-face-web-control', page: 1, alerts: 1 });
    // Read by the phone apps, never by a page: no cookie counts here, only the key that was made for this.
    if (path === '/api/alerts' && req.method === 'GET') {
      if (req.headers.origin || !['none', undefined].includes(req.headers['sec-fetch-site'])) throw new No('origin', 403);
      const phone = people.alertDevice(/^Bearer ([\w-]{20,80})$/.exec(req.headers.authorization ?? '')?.[1]); if (!phone) throw new No('out', 401);
      if ([...phones.values()].filter((x) => x === phone.id).length >= 3) throw new No('busy', 429, { wait: 5 });
      res.writeHead(200, { ...SAFE, 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }); phones.set(res, phone.id); res.on('close', () => phones.delete(res)); return alerts.listen(res, Number(req.headers['last-event-id']) || 0);
    }
    // The public half of the maker of this page's certificate, for phones that have to be told to trust it.
    if (path === '/home.crt' && req.method === 'GET') { const der = Buffer.from(d.maker.cert.replace(/-----[^-]+-----|\s/g, ''), 'base64'); res.writeHead(200, { ...SAFE, 'content-type': 'application/x-x509-ca-cert', 'content-disposition': 'attachment; filename="material-hugging-face-home.crt"', 'cache-control': 'no-store', 'content-length': der.length }); return res.end(der); }
    if (path.startsWith('/link/')) { if (req.method !== 'POST') throw new No('form', 405); return link(path.slice(6), req, res, far, from); }
    if (path.startsWith('/api/')) {
      if (req.method !== 'POST') throw new No('form', 405);
      // Another website can make a browser send things here, but not under this page's own name and not with this header.
      if (req.headers.origin !== `${far ? 'https' : 'http'}://${host}` || req.headers['x-mhf'] !== '1' || !['same-origin', undefined].includes(req.headers['sec-fetch-site'])) throw new No('origin', 403);
      const name = path.slice(5), c = cookies(req), device = people.device(c[`${far ? '__Host-' : ''}mhf-in`], req.headers['x-mhf-token']), about = { req, res, far, from, known: c[`${far ? '__Host-' : ''}mhf-known`], device };
      if (Object.hasOwn(API, name)) { const [value, head] = await API[name]({ ...about, v: await body(req, SMALL) }); return json(res, 200, value, head); }
      if (!device) throw new No('out', 401);
      if (name === 'stream') { await body(req, SMALL); return stream(about); }
      if (Object.hasOwn(MINE, name)) { const [value, head] = await MINE[name]({ ...about, v: await body(req, name === 'ask' ? LARGE : SMALL) }); return json(res, 200, value, head); }
      throw new No('gone', 404);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new No('form', 405);
    const file = files.get(path === '/' ? '/index.html' : path); if (!file) throw new No('gone', 404);
    const data = await readFile(file); res.writeHead(200, { ...SAFE, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': data.length, 'cache-control': /\/assets\//.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache' }); res.end(req.method === 'HEAD' ? undefined : data);
  }
  const handler = (far) => (req, res) => { answer(req, res, far).catch((e) => { const no = e instanceof No; if (!no) log(`A request failed: ${e?.message}`); json(res, no ? e.status : 500, { ok: false, code: no ? e.code : 'broken', ...(no ? e.more : {}) }, { ...(no && e.more.wait ? { 'retry-after': String(e.more.wait) } : {}), ...(no && e.status === 413 ? { connection: 'close' } : {}) }); req.resume(); }); };
  const plainDoor = http.createServer({ maxHeaderSize: 16_384 }, handler(false));
  let locked; locked = https.createServer({ key: d.https, cert: certificate(d.https, d.lan.hosts, { by: d.maker, now: now() }), maxHeaderSize: 16_384, minVersion: 'TLSv1.2' }, handler(true)); renew();
  for (const s of [plainDoor, locked]) { s.requestTimeout = 120_000; s.headersTimeout = 20_000; s.keepAliveTimeout = 20_000; s.on('clientError', (_e, sock) => { if (sock.writable) sock.end('HTTP/1.1 400 Bad Request\r\n\r\n'); }); }
  const yearly = setInterval(renew, 20 * 86_400_000); yearly.unref?.();
  function openOrShut() { if (!d.owner) locked.closeAllConnections(); }

  // The app that hosts this talks through a socket inside the container, by way of Docker's own
  // program. There is no way to it over the network.
  const MANAGE = {
    state: async () => ({ of: d.id, version, key: serverKey(), owner: people.owner() ?? null, computers: computers.list(), devices: people.devices().length, hosts: d.lan.hosts, print, fingerprint: fingerprint(paper), maker: fingerprint(d.maker.cert), until: Date.parse(new X509Certificate(paper).validTo) }),
    owner: async (o) => { await people.plant({ username: o.username, word: o.word, again: o.again === true }); return {}; },
    reset: async () => { await people.reset(); return {}; },
    computer: async (o) => ({ id: await computers.add({ name: o.name, key: o.key, system: o.system, host: true }), of: d.id, key: serverKey() }),
    'computer-out': async (o) => { await computers.remove(String(o.id)); return {}; },
    hosts: async (o) => { const l = [...new Set((Array.isArray(o.hosts) ? o.hosts : []).map(String).filter((h) => /^[a-z0-9:.-]{1,120}$/i.test(h) && atHome(h)))].slice(0, 20); if (l.join() !== d.lan.hosts.join()) { d.lan.hosts = l; await store.save(); renew(); } return { hosts: l, print, fingerprint: fingerprint(paper), maker: fingerprint(d.maker.cert) }; },
  };
  let desk;
  if (socket) {
    await rm(socket, { force: true });
    desk = net.createServer({ allowHalfOpen: true }, (c) => { let text = ''; c.setEncoding('utf8'); c.on('error', () => {}); let asked = false; const answer = async () => { if (asked) return; asked = true; let out; try { const o = JSON.parse(text); if (!Object.hasOwn(MANAGE, o?.do ?? '')) throw new No('gone'); out = { ok: true, ...(await MANAGE[o.do](o)) }; } catch (e) { out = { ok: false, code: e instanceof No ? e.code : 'broken' }; } c.end(JSON.stringify(out)); }; c.on('data', (x) => { text += x; if (text.length > SMALL) c.destroy(); else if (text.endsWith('\n')) void answer(); }); c.on('end', answer); }); // a question ends with a new line, or with the end of the call
    await new Promise((ok, no) => { desk.once('error', no); desk.listen(socket, ok); });
  }
  const listen = (s, port, host) => new Promise((ok, no) => { s.once('error', no); s.listen(port, host, () => { s.removeListener('error', no); ok(s.address().port); }); });
  return {
    people, computers, store, manage: (o) => MANAGE[o.do](o), print: () => print, paper: () => paper,
    async listen({ here = 8080, far = 8443, host = '0.0.0.0' } = {}) { return { here: await listen(plainDoor, here, host), far: far === false ? undefined : await listen(locked, far, host) }; },
    async close() { clearInterval(beat); clearInterval(yearly); clearTimeout(soon); computers.close(); each((s) => s.res.end()); for (const s of [plainDoor, locked]) { s.closeAllConnections(); s.close(); } desk?.close(); await store.close(); },
  };
}
