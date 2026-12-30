// The way from this computer to the hosted page. It always starts here: this computer calls, keeps
// the call open and answers what comes down it. No port of this computer is opened. Before anything
// is trusted, both sides sign a number that was never used before, with keys they exchanged on joining.
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto';

export const newComputerKey = () => { const k = generateKeyPairSync('ed25519'); return { key: k.publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'), secret: k.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64url') }; };
const challenge = (server, once, print) => Buffer.from(`material-hugging-face remote 1\n${server}\n${once}\n${print}`);
const markOf = (cert) => createHash('sha256').update(cert.publicKey.export({ type: 'spki', format: 'der' })).digest('base64url');
const trouble = (code, more) => Object.assign(new Error(code), { code, ...more });

/** The address somebody typed or pasted, as a place to call. Anything that is not such an address gives nothing. */
export function readAddress(text) {
  const t = String(text ?? '').trim(); if (!t || (/^[a-z][a-z\d+.-]*:(?!\d)/i.test(t) && !/^https?:\/\//i.test(t))) return undefined;
  try { const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); const here = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname); if (u.username || u.password || (u.protocol === 'http:' && !here)) return undefined; return u.origin; } catch { return undefined; }
}

/** An https agent that looks at the key of the other side, not at who vouches for it: nobody does, at home. */
class Pinned extends https.Agent {
  constructor(print) { super({ keepAlive: true, maxSockets: 4 }); this.print = print; }
  createConnection(o, done) {
    const s = tls.connect({ host: o.host, port: o.port, servername: /^[\d.]+$|:/.test(o.host) ? undefined : o.host, rejectUnauthorized: false, minVersion: 'TLSv1.2' });
    let told = false; const tell = (e) => { if (told) return; told = true; clearTimeout(t); if (e) { s.destroy(); done(e); } else done(null, s); };
    const t = setTimeout(() => tell(trouble('away')), 10_000);
    s.once('error', tell); s.once('secureConnect', () => { const c = s.getPeerX509Certificate(); tell(c && markOf(c) === this.print ? undefined : trouble('changed')); });
  }
}
/** The key the other side shows, before anything is sent to it. People compare it once, when they join. */
export const lookAt = (address) => new Promise((ok, no) => {
  const u = new URL(address); if (u.protocol === 'http:') return ok('here');
  const host = u.hostname.replace(/^\[|\]$/g, ''), s = tls.connect({ host, port: Number(u.port || 443), servername: /^[\d.]+$|:/.test(host) ? undefined : host, rejectUnauthorized: false, minVersion: 'TLSv1.2', timeout: 10_000 });
  s.once('secureConnect', () => { const c = s.getPeerX509Certificate(); s.destroy(); if (c) ok(markOf(c)); else no(trouble('away')); }); s.once('timeout', () => { s.destroy(); no(trouble('away')); }); s.once('error', (e) => no(trouble('away', { why: e.code })));
});
const agentFor = (address, print) => (address.startsWith('http:') ? new http.Agent({ keepAlive: true, maxSockets: 4 }) : new Pinned(print));

/** One request. With `lines` the answer stays open and every line of it is handed over. */
function send(address, agent, path, value, { lines, signal } = {}) {
  return new Promise((ok, no) => {
    const u = new URL(path, address), data = Buffer.from(JSON.stringify(value));
    const req = (u.protocol === 'http:' ? http : https).request({ agent, method: 'POST', host: u.hostname.replace(/^\[|\]$/g, ''), port: u.port || (u.protocol === 'http:' ? 80 : 443), path: u.pathname, signal, headers: { host: u.host, 'content-type': 'application/json', 'content-length': data.length } }, (res) => {
      req.setTimeout(0); let text = ''; res.setEncoding('utf8');
      if (lines && res.statusCode === 200) { ok(res); res.on('data', (c) => { text += c; let i; while ((i = text.indexOf('\n')) >= 0) { const l = text.slice(0, i); text = text.slice(i + 1); if (l) lines(l); } }); return; }
      res.on('data', (c) => { text += c; if (text.length > 1e6) req.destroy(); }); res.on('error', no);
      res.on('end', () => { let v; try { v = JSON.parse(text); } catch { return no(trouble('odd')); } if (v.ok) ok(v); else no(trouble(v.code ?? 'odd', { wait: v.wait, left: v.left })); });
    });
    req.setTimeout(20_000, () => req.destroy(trouble('away'))); req.on('error', (e) => no(e.code === 'changed' || e.code === 'away' ? e : trouble(e.name === 'AbortError' ? 'stopped' : 'away', { why: e.code }))); req.end(data);
  });
}

/** Joins: the username and password are used for this one request and kept nowhere. */
export async function join({ address, print, username, password, name, system }) {
  const agent = agentFor(address, print), pair = newComputerKey();
  try { const r = await send(address, agent, '/link/join', { username, password, name, key: pair.key, system }); return { address, print, id: r.id, of: r.of, server: r.server, secret: pair.secret }; } finally { agent.destroy(); }
}

/** Keeps the call to one hosted page open for as long as it should be. */
export function createLink({ entry, about, ask, watch = () => {}, state = () => {}, pace = {} }) {
  const agent = agentFor(entry.address, entry.print), mine = createPrivateKey({ key: Buffer.from(entry.secret, 'base64url'), format: 'der', type: 'pkcs8' }), theirs = createPublicKey({ key: Buffer.from(entry.server, 'base64url'), format: 'der', type: 'spki' });
  const { first = 1000, most = 30_000, quiet = 50_000, together = 40 } = pace;
  let over = false, token = '', stop, again, wait = first, heard = 0, box = [], sending = false, soon;
  const be = (is, why) => state({ is, why });
  const push = () => { soon ??= setTimeout(async () => {
    soon = undefined; if (sending || !token || !box.length) return; sending = true; let size = 0, n = 0; const all = box.map((x) => JSON.stringify(x));
    for (const x of all) { if (n && size + x.length > 8e6) break; size += x.length; n++; } const now = box.slice(0, n); box = box.slice(n);
    try { await send(entry.address, agent, '/link/say', { id: entry.id, token, list: now }); } catch { stop?.abort(); } finally { sending = false; if (box.length) push(); }
  }, together); };
  const say = (x) => { if (!token) return; if (JSON.stringify(x).length > 12e6) x = x.t === 'answer' ? { ...x, value: { ok: false, code: 'large' } } : { ...x, value: null }; if (box.length < 5000) box.push(x); push(); };
  async function call() {
    if (over) return; stop = new AbortController(); be('calling');
    const beat = setInterval(() => { if (heard && Date.now() - heard > quiet) stop.abort(); else if (token) { if (!box.length) box.push({ t: 'here' }); push(); } }, Math.min(15_000, quiet / 3));
    try {
      const once = randomBytes(24).toString('base64url'), h = await send(entry.address, agent, '/link/hello', { id: entry.id, once }, { signal: stop.signal });
      if (h.of !== entry.of || !verify(null, challenge(entry.of, once, entry.print), theirs, Buffer.from(String(h.sign), 'base64url'))) throw trouble('changed');
      const res = await send(entry.address, agent, '/link/open', { id: entry.id, once: h.once, sign: sign(null, challenge(entry.of, h.once, entry.print), mine).toString('base64url'), about: about() }, { signal: stop.signal, lines: hear });
      heard = Date.now(); await new Promise((ok) => { res.once('close', ok); res.on('error', () => {}); });
    } catch (e) { if (['removed', 'changed'].includes(e.code)) { over = true; be(e.code); } else if (!over) be('away', e.why); } finally { clearInterval(beat); token = ''; box = []; heard = 0; watch([]); }
    if (!over) { be('away'); again = setTimeout(call, wait * (0.7 + Math.random() * 0.6)); wait = Math.min(most, wait * 2); }
  }
  function hear(line) {
    heard = Date.now(); let m; try { m = JSON.parse(line); } catch { return; }
    if (m.t === 'open') { token = m.token; wait = first; be('joined', m.name); }
    else if (m.t === 'watch') watch(m.topics ?? []);
    else if (m.t === 'end') { if (m.why === 'removed') { over = true; be('removed'); } if (m.why === 'again') wait = most; }
    else if (m.t === 'ask') Promise.resolve().then(() => ask(m.op, m.args ?? {}, m.who ?? {})).catch(() => ({ ok: false, code: 'broken' })).then((value) => say({ t: 'answer', id: m.id, value: value ?? { ok: true } }));
  }
  call();
  return {
    /** News about something the page is looking at. With `keep` it stands until the next. */
    news: (topic, value, keep = false) => say({ t: 'news', topic, value, ...(keep ? { keep } : {}) }),
    /** Something worth telling a phone while no page is open: a job that ended, a download that is ready. */
    alert: (value) => say({ t: 'alert', value }),
    level: (level) => say({ t: 'about', level }),
    retry() { if (!over && !token) { clearTimeout(again); wait = first; call(); } },
    stop() { over = true; clearTimeout(again); clearTimeout(soon); stop?.abort(); agent.destroy(); be('stopped'); },
    async leave() { const t = token; over = true; clearTimeout(again); try { if (t) await send(entry.address, agent, '/link/leave', { id: entry.id, token: t }); } finally { stop?.abort(); agent.destroy(); be('stopped'); } },
  };
}
