// A small stand-in for the hosted web app, only for tests: the same addresses and shapes, made-up content.
// node stand-in/server.mjs [port] [control port]     Never use it for anything real.
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, X509Certificate } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer as plain } from 'node:http';
import { createServer } from 'node:https';
import { fileURLToPath } from 'node:url';

const port = Number(process.argv[2] || 8443), control = Number(process.argv[3] || 8444);
const dir = fileURLToPath(new URL('./made/', import.meta.url));
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });

const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const codeOf = (der) => {
  let n = BigInt('0x' + createHash('sha256').update(der).digest('hex').slice(0, 30)), out = '';
  for (let i = 23; i >= 0; i--) out += LETTERS[Number((n >> BigInt(5 * i)) & 31n)];
  return out.match(/.{4}/g);
};
let made = 0;
const certificate = (key) => {
  const n = ++made;
  execFileSync('openssl', ['req', '-x509', ...(key ? ['-key', key] : ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', `${dir}key${n}.pem`]), '-days', '3650', '-subj', '/CN=Material Hugging Face web control', '-addext', 'subjectAltName=IP:10.0.2.2,DNS:localhost', '-out', `${dir}cert${n}.pem`], { stdio: 'ignore' });
  const cert = readFileSync(`${dir}cert${n}.pem`, 'utf8');
  const file = key ?? `${dir}key${n}.pem`;
  return { file, key: readFileSync(file), cert, code: codeOf(new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })) };
};

const users = { sam: 'steamed-buns-42' };
const sessions = new Set(), keys = new Set(), lines = new Set(), alerts = [], asked = [];
const seen = { requests: 0, withCookie: 0, uploads: [], answers: [], messages: [], paths: [] };
let own = certificate(), count = 0;

const page = readFileSync(new URL('./page.html', import.meta.url), 'utf8');
const cookieOf = (q) => /(?:^|; )__Host-mhf-in=([^;]+)/.exec(q.headers.cookie || '')?.[1];
const body = (q) => new Promise((ok) => { const parts = []; q.on('data', (d) => parts.push(d)); q.on('end', () => ok(Buffer.concat(parts))); });
const send = (a, code, value, head = {}) => { a.writeHead(code, { 'content-type': typeof value === 'string' ? 'text/html; charset=utf-8' : 'application/json', 'cache-control': 'no-store', ...head }); a.end(typeof value === 'string' ? value : JSON.stringify(value)); };

const alertsTo = (q, a) => {
  if (q.headers.cookie) seen.cookieAtAlerts = true;
  if (!keys.has(q.headers.authorization?.replace('Bearer ', ''))) return send(a, 401, { error: 'Sign in again.' });
  a.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
  a.write(': hello\n\n');
  const last = Number(q.headers['last-event-id'] || 0);
  for (const x of alerts) if (last && x.n > last) a.write(`event: alert\nid: ${x.n}\ndata: ${JSON.stringify(x.data)}\n\n`);
  lines.add(a);
  const beat = setInterval(() => a.write(': still here\n\n'), 5000);
  q.on('close', () => { clearInterval(beat); lines.delete(a); });
};

const answer = async (q, a) => {
  seen.requests++;
  const url = new URL(q.url, 'https://x'), who = cookieOf(q);
  if (who) seen.withCookie++;
  seen.paths.push(`${q.method} ${url.pathname}`);
  if (url.pathname === '/app.json') return send(a, 200, { app: 'material-hugging-face-web-control', alerts: 1, page: 1 });
  // The real page forbids itself to reach anything but its own web app, addresses of its own making included.
  if (url.pathname === '/') return send(a, 200, page, { 'content-security-policy': "connect-src 'self'" });
  if (url.pathname === '/api/sign-in' && q.method === 'POST') {
    const { name, password, stay } = JSON.parse(await body(q));
    if (users[name] !== password) return send(a, 401, { error: 'That is not right.' });
    const id = randomBytes(24).toString('hex');
    sessions.add(id);
    return send(a, 200, { name }, { 'set-cookie': `__Host-mhf-in=${id}; Path=/; HttpOnly; Secure; SameSite=Strict${stay ? '; Max-Age=2592000' : ''}` });
  }
  if (url.pathname === '/api/alerts') return alertsTo(q, a);
  if (!sessions.has(who)) return send(a, 401, { error: 'Sign in.' });
  if (url.pathname === '/api/alert-key') { const key = randomBytes(24).toString('base64url'); keys.add(key); return send(a, 200, { key }); }
  if (url.pathname === '/api/me') return send(a, 200, { name: 'sam', asked: asked.filter((x) => x.open) });
  if (url.pathname === '/api/chat' && q.method === 'POST') {
    const { text } = JSON.parse(await body(q));
    seen.messages.push(text);
    a.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    for (const word of ['Har gow ', 'is ', 'a ', 'steamed ', 'dumpling.']) { a.write(word); await new Promise((r) => setTimeout(r, 60)); }
    return a.end();
  }
  if (url.pathname === '/api/answer' && q.method === 'POST') {
    const { id, choice } = JSON.parse(await body(q));
    const ask = asked.find((x) => x.id === id && x.open);
    if (!ask) return send(a, 409, { ok: false });
    ask.open = false;
    seen.answers.push({ id, choice });
    for (const l of lines) l.write(`event: gone\ndata: ${JSON.stringify({ id })}\n\n`);
    return send(a, 200, { ok: true });
  }
  if (url.pathname === '/api/upload' && q.method === 'POST') { const b = await body(q); seen.uploads.push({ name: decodeURIComponent(q.headers['x-name'] || ''), size: b.length }); return send(a, 200, { size: b.length }); }
  if (url.pathname === '/api/file') return send(a, 200, 'Har gow\nSiu mai\nChar siu bao\n', { 'content-type': 'text/plain', 'content-disposition': 'attachment; filename="menu.txt"' });
  send(a, 404, { error: 'Nothing here.' });
};

let server;
const start = () => new Promise((ok) => { server = createServer({ key: own.key, cert: own.cert }, (q, a) => answer(q, a).catch((e) => { console.error(e); a.destroy(); })); server.listen(port, '0.0.0.0', ok); });
const stop = () => new Promise((ok) => { for (const l of lines) l.destroy(); server.close(ok); server.closeAllConnections(); });
await start();

// Only for the tests, only on this machine.
plain(async (q, a) => {
  const url = new URL(q.url, 'http://x');
  if (url.pathname === '/seen') return send(a, 200, { ...seen, lines: lines.size, code: own.code, sessions: [...sessions], keys: [...keys] });
  if (url.pathname === '/zero') { seen.requests = 0; seen.withCookie = 0; seen.paths = []; return send(a, 200, {}); }
  if (url.pathname === '/stop') { await stop(); return send(a, 200, {}); }
  if (url.pathname === '/start') { await start(); return send(a, 200, {}); }
  if (url.pathname === '/other-certificate') { const was = own; own = certificate(); own.was = was; await stop(); await start(); return send(a, 200, { code: own.code }); }
  if (url.pathname === '/renew') { own = { ...certificate(own.file), was: own.was }; await stop(); await start(); return send(a, 200, { code: own.code }); }
  if (url.pathname === '/first-certificate') { own = own.was; await stop(); await start(); return send(a, 200, { code: own.code }); }
  if (url.pathname === '/alert') {
    const n = ++count, kind = url.searchParams.get('kind') || 'ask', id = `a${n}`;
    const data = { id, at: Date.now(), kind, computer: 'Studio PC', tool: 'Codex', title: url.searchParams.get('title') || 'French menu page', text: 'npm test -- --run src/menu', to: `#/agents/${id}` };
    alerts.push({ n, data });
    if (kind === 'ask') asked.push({ id, line: data.text, open: true });
    for (const l of lines) l.write(`event: alert\nid: ${n}\ndata: ${JSON.stringify(data)}\n\n`);
    return send(a, 200, { id, lines: lines.size });
  }
  send(a, 404, {});
}).listen(control, '127.0.0.1');
console.log(`Stand-in on ${port}, control on ${control}, code ${own.code.join(' ')}`);
