import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { connect } from 'node:net';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { X509Certificate } from 'node:crypto';
import { execFile } from 'node:child_process';
import { atHome, authority, certificate, newKey } from '../server/certificate.mjs';
import { createRemote } from '../server/app.mjs';
import { scramble } from '../shared/words.mjs';
import { createHash } from 'node:crypto';
import { groups } from '../shared/code.mjs';
import { refuse, strength } from '../shared/rules.mjs';
import { createLink, join as joinPage, lookAt, readAddress } from '../../desktop/src/remote/link.mjs';

// A socket that belongs to one folder: a file, or a named pipe on Windows.
const socketIn = (dir) => (process.platform === 'win32' ? `\\\\.\\pipe\\${basename(dir)}` : join(dir, 'desk'));
const WORD = 'warm-dumplings-at-noon', wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const until = async (what, f, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await wait(15); } assert.fail(`Waited too long: ${what}`); };
async function make(t, o = {}) {
  const dir = o.dir ?? await mkdtemp(join(tmpdir(), 'mhf-remote-')), web = join(dir, 'web'); await mkdir(join(web, 'assets'), { recursive: true }); await writeFile(join(web, 'index.html'), '<p>page</p>'); await writeFile(join(web, 'assets/a.js'), '1');
  const logs = [], time = { at: 0 }, r = await createRemote({ dir: join(dir, 'data'), web, socket: socketIn(dir), version: '1', log: (l) => logs.push(l), now: () => Date.now() + time.at, pace: o.pace });
  const p = await r.listen({ here: 0, far: 0, host: '127.0.0.1' }); let shut; const close = () => (shut ??= r.close());
  if (o.dir) o.before.also.push(close); const also = []; t.after(async () => { await close(); for (const c of also) await c(); if (!o.dir) await rm(dir, { recursive: true, force: true }); });
  return { also, r, dir, logs, time, close, here: `http://localhost:${p.here}`, far: `https://127.0.0.1:${p.far}`, port: p };
}
/** A browser, as far as the server can tell. Every part of a request can be made wrong on purpose. */
function browser(base) {
  const jar = {}; let token;
  const ask = (path, value = {}, o = {}) => new Promise((ok, no) => {
    const u = new URL(path, base), body = o.raw ?? JSON.stringify(value), head = { host: u.host, origin: base, 'x-mhf': '1', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', ...(token ? { 'x-mhf-token': token } : {}), ...(Object.keys(jar).length ? { cookie: Object.entries(jar).map((x) => x.join('=')).join('; ') } : {}), ...o.head };
    for (const k of Object.keys(head)) if (head[k] === null) delete head[k];
    const req = (u.protocol === 'http:' ? http : https).request({ host: '127.0.0.1', port: u.port, path: o.path ?? u.pathname, method: o.method ?? 'POST', headers: head, rejectUnauthorized: false }, (res) => {
      if (o.open && res.statusCode === 200) return ok(res);
      let text = ''; res.on('data', (c) => { text += c; }); res.on('end', () => { for (const c of res.headers['set-cookie'] ?? []) { const [k, v] = c.split(';')[0].split('='); if (v) jar[k] = v; else delete jar[k]; } let v; try { v = JSON.parse(text); } catch { v = {}; } if (v.token) token = v.token; ok({ status: res.statusCode, head: res.headers, text, ...v }); });
    });
    req.on('error', no); req.end(o.method === 'GET' ? undefined : body);
  });
  return { ask, jar, token: () => token, set: (v) => { token = v; } };
}
const register = async (h, more = {}) => { const b = browser(h.here), r = await b.ask('/api/register', { username: 'Owner', password: WORD, ...more }); assert.equal(r.status, 200, r.code); return b; };
async function computer(t, h, name, o = {}) {
  const address = o.far ? h.far : h.here, print = await lookAt(address), entry = o.entry ?? await joinPage({ address, print, username: 'owner', password: WORD, name, system: 'Test' });
  const seen = [], states = [], topics = []; const link = createLink({ entry, about: () => ({ level: o.level ?? 'control', version: '9' }), ask: async (op, args, who) => { seen.push({ op, args, who }); return o.ask ? o.ask(op, args) : { ok: true, name, op }; }, watch: (l) => topics.push(l), state: (s) => states.push(s), pace: { first: 30, most: 200, together: 5 } });
  t.after(() => link.stop()); return { entry, link, seen, states, topics, joined: () => until(`${name} joins`, () => states.at(-1)?.is === 'joined') };
}

test('what a username and a password have to be', () => {
  assert.equal(refuse('Owner', WORD), undefined); assert.equal(refuse('小籠包', '今晚食咩好呢真係唔知'), undefined);
  assert.equal(refuse('', WORD), 'username'); assert.equal(refuse('<b>', WORD), 'username'); assert.equal(refuse('Owner', 'short'), 'short'); assert.equal(refuse('Owner', 'x'.repeat(201)), 'long');
  for (const w of ['password123', '1234567890', 'aaaaaaaaaaaa', 'Owner123456', 'qwertyuiop1']) assert.equal(refuse('Owner', w), 'easy', w);
  assert.ok(strength(WORD) > strength('abcdefghij'));
});

test('the first person registers, and then registering is closed for good', async (t) => {
  const h = await make(t); assert.equal((await browser(h.here).ask('/api/state')).registered, false);
  const many = await Promise.all(['Anna', 'Berta', 'Carla', 'Dora'].map((username) => browser(h.here).ask('/api/register', { username, password: WORD })));
  assert.equal(many.filter((x) => x.status === 200).length, 1); assert.deepEqual(new Set(many.filter((x) => x.status !== 200).map((x) => x.code)), new Set(['closed']));
  assert.equal((await browser(h.here).ask('/api/register', { username: 'Late', password: WORD })).code, 'closed');
  const kept = await readFile(join(h.dir, 'data/state.json'), 'utf8'); assert.ok(!kept.includes(WORD)); assert.match(kept, /scrypt\$/);
  await h.close(); const again = await make(t, { dir: h.dir, before: h }); assert.equal((await browser(again.here).ask('/api/register', { username: 'Later', password: WORD })).code, 'closed');
});

test('a damaged memory does not open registering again', async (t) => {
  const h = await make(t); await register(h); await h.close(); await writeFile(join(h.dir, 'data/state.json'), '{"v":1,'); await assert.rejects(make(t, { dir: h.dir, before: h })); });

test('the home network door stays shut until there is an owner, and nobody registers through it', async (t) => {
  const h = await make(t), far = browser(h.far);
  assert.equal((await far.ask('/api/register', { username: 'Guest', password: WORD })).code, 'closed'); assert.equal((await far.ask('/', {}, { method: 'GET' })).status, 503); assert.equal((await far.ask('/link/join', {})).code, 'closed');
  await register(h); assert.equal((await far.ask('/', {}, { method: 'GET' })).status, 200); assert.equal((await far.ask('/api/register', { username: 'Guest', password: WORD })).code, 'here');
  const r = await far.ask('/api/sign-in', { username: 'OWNER', password: WORD }); assert.equal(r.status, 200); assert.ok(r.head['set-cookie'].every((c) => /^__Host-.*HttpOnly; SameSite=Strict; Secure/.test(c)));
  assert.equal((await far.ask('/api/devices')).status, 200);
});

test('wrong passwords slow down, then wait, and do not lock out a device that was in before', async (t) => {
  const h = await make(t), b = await register(h), thief = browser(h.here); await b.ask('/api/sign-out');
  let last; for (let i = 0; i < 6; i++) { last = await thief.ask('/api/sign-in', { username: i % 2 ? 'Owner' : 'Nobody', password: 'not the right one' }); assert.equal(last.code, 'wrong'); h.time.at += last.wait * 1000 + 50; if (i === 5) h.time.at -= last.wait * 1000; }
  assert.ok(last.wait >= 60); const shut = await thief.ask('/api/sign-in', { username: 'Owner', password: WORD }); assert.equal(shut.status, 429); assert.equal(shut.code, 'wait'); assert.ok(shut.head['retry-after']);
  assert.equal((await b.ask('/api/sign-in', { username: 'Owner', password: WORD })).status, 200); assert.equal((await b.ask('/api/devices')).tries.length, 6);
  h.time.at += 61_000; assert.equal((await thief.ask('/api/sign-in', { username: 'Owner', password: WORD })).status, 200);
});

test('other websites get nothing', async (t) => {
  const h = await make(t), b = await register(h), port = new URL(h.here).port;
  const refused = async (why, o, code = 'origin') => { const r = await b.ask('/api/devices', {}, o); assert.equal(r.code, code, why); assert.equal(r.list, undefined, why); assert.equal(r.head['access-control-allow-origin'], undefined); };
  await refused('a request from another site', { head: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' } });
  await refused('another program on another port', { head: { origin: 'http://localhost:9999', 'sec-fetch-site': 'same-site' } });
  await refused('a frame without an origin', { head: { origin: 'null' } }); await refused('no origin at all', { head: { origin: null } });
  await refused('a form, which cannot send this header', { head: { 'x-mhf': null } });
  await refused('a name that points here', { head: { host: `evil.example:${port}`, origin: `http://evil.example:${port}` } }, 'host');
  await refused('the address of the other door', { head: { host: `192.168.1.5:${port}` } }, 'host');
  await refused('the cookie alone', { head: { 'x-mhf-token': null } }, 'out'); await refused('the token alone', { head: { cookie: null } }, 'out'); await refused('a token of somebody else', { head: { 'x-mhf-token': 'x'.repeat(43) } }, 'out');
  assert.equal((await b.ask('/api/sign-in', {}, { head: { 'content-type': 'text/plain' } })).code, 'form'); assert.equal((await b.ask('/api/devices', {}, { method: 'GET' })).status, 405);
  assert.equal((await b.ask('/api/devices', {}, { method: 'OPTIONS' })).head['access-control-allow-origin'], undefined);
  assert.equal((await b.ask('/link/join', { username: 'owner', password: WORD }, {})).code, 'refused', 'a page cannot act as a computer');
  const page = await b.ask('/', {}, { method: 'GET' }); assert.match(page.head['content-security-policy'], /frame-ancestors 'none'/); assert.equal(page.head['x-frame-options'], 'DENY');
  for (const path of ['/../data/state.json', '/%2e%2e/data/state.json', '/assets/../../data/state.json', '/state.json', '/__proto__']) assert.notEqual((await b.ask('/', {}, { method: 'GET', path })).status, 200, path);
  for (const path of ['/api/__proto__', '/api/constructor', '/api/toString']) assert.equal((await b.ask('/api/x', {}, { path })).code, 'gone', path);
  assert.equal((await b.ask('/api/devices', {}, { raw: `{"a":"${'x'.repeat(70_000)}"}` })).status, 413);
});

test('devices are listed, thrown out, and out at once', async (t) => {
  const h = await make(t), a = await register(h), b = browser(h.here); await b.ask('/api/sign-in', { username: 'Owner', password: WORD, stay: true });
  const open = await b.ask('/api/stream', {}, { open: true }); let text = ''; open.on('data', (c) => { text += c; }); await until('the stream starts', () => text.includes('hello'));
  const list = (await a.ask('/api/devices')).list; assert.equal(list.length, 2); assert.ok(list[0].me); await a.ask('/api/device-out', { id: list[1].id });
  await until('it is told', () => text.includes('"out"')); assert.equal((await b.ask('/api/devices')).code, 'out');
  await b.ask('/api/sign-in', { username: 'Owner', password: WORD }); assert.equal((await a.ask('/api/password', { password: 'wrong one here', next: 'another good one 5' })).code, 'wrong');
  assert.equal((await a.ask('/api/password', { password: WORD, next: 'another good one 5' })).status, 200); assert.equal((await b.ask('/api/devices')).code, 'out'); assert.equal((await a.ask('/api/devices')).status, 200);
  assert.equal((await b.ask('/api/sign-in', { username: 'Owner', password: WORD })).code, 'wrong');
});

test('the app that hosts it can make the owner first, and only through its own socket', async (t) => {
  const h = await make(t), desk = (o) => new Promise((ok) => { const s = connect(socketIn(h.dir)); let x = ''; s.on('data', (c) => { x += c; }); s.on('close', () => ok(JSON.parse(x))); s.write(`${JSON.stringify(o)}\n`); });
  assert.equal((await desk({ do: 'state' })).owner, null); assert.equal((await desk({ do: 'owner', username: 'Owner', word: WORD })).ok, false, 'a plain password is not taken');
  assert.equal((await desk({ do: 'owner', username: 'Owner', word: await scramble(WORD) })).ok, true); assert.equal((await desk({ do: 'owner', username: 'Other', word: await scramble(WORD) })).code, 'closed');
  assert.equal((await browser(h.here).ask('/api/register', { username: 'Guest', password: WORD })).code, 'closed'); const b = browser(h.here); assert.equal((await b.ask('/api/sign-in', { username: 'owner', password: WORD })).status, 200);
  const s = await desk({ do: 'hosts', hosts: ['192.168.1.24', 'studio.local', 'bad name', '"', '8.8.8.8', 'huggingface.co'] }); assert.deepEqual(s.hosts, ['192.168.1.24', 'studio.local']); assert.equal(s.print, await lookAt(h.far)); assert.equal(groups(s.print).length, 6);
  await desk({ do: 'reset' }); assert.equal((await b.ask('/api/devices')).code, 'out'); assert.equal((await browser(h.here).ask('/api/state')).registered, false); assert.equal((await desk({ do: 'constructor' })).code, 'gone');
  assert.ok(!h.logs.join('\n').includes(WORD));
});

test('two computers join, and work goes to the right one', async (t) => {
  const h = await make(t), b = await register(h), one = await computer(t, h, 'Studio'), two = await computer(t, h, 'Laptop', { far: true, level: 'look' }); await one.joined(); await two.joined();
  const s = await b.ask('/api/state'); assert.deepEqual(s.computers.map((c) => [c.name, c.online, c.level]), [['Studio', true, 'control'], ['Laptop', true, 'look']]); const [x, y] = s.computers;
  const many = await Promise.all([...Array(40)].map((_, i) => b.ask('/api/ask', { computer: i % 2 ? x.id : y.id, op: 'downloads.list', args: { i } }))); many.forEach((m, i) => assert.equal(m.name, i % 2 ? 'Studio' : 'Laptop'));
  assert.ok(one.seen.every((q) => q.args.i % 2 === 1 && q.who.name === 'Owner')); assert.equal(two.seen.length, 20);
  const open = await b.ask('/api/stream', {}, { open: true }); let text = ''; open.on('data', (c) => { text += c; }); const id = await until('the stream starts', () => /"stream":"([^"]+)"/.exec(text)?.[1]);
  await b.ask('/api/watch', { stream: id, computer: x.id, topics: ['now', 'BAD!'] }); await until('it is told what is seen', () => one.topics.at(-1)?.join() === 'now'); assert.equal((two.topics.at(-1) ?? []).length, 0);
  one.link.news('now', { n: 'from Studio' }, true); two.link.news('now', { n: 'from Laptop' }); await until('the news comes', () => text.includes('from Studio')); await wait(50); assert.ok(!text.includes('from Laptop'));
  open.destroy(); await until('nobody looks any more', () => one.topics.at(-1).length === 0);
  assert.equal((await b.ask('/api/ask', { computer: 'nobody', op: 'now.get' })).code, 'gone'); assert.equal((await b.ask('/api/ask', { computer: x.id, op: '../x' })).code, 'form');
});

test('a phone hears what waits, with a key that is good for nothing else', async (t) => {
  assert.equal(groups(createHash('sha256').digest('base64url')).join('-'), 'WERC-8GMR-ZGE1-96QV-YK49-JVXS');
  const h = await make(t), b = await register(h), far = browser(h.far); assert.deepEqual(Object.keys(JSON.parse((await b.ask('/app.json', {}, { method: 'GET' })).text)), ['app', 'page', 'alerts']);
  const one = await computer(t, h, 'Studio'); await one.joined(); await far.ask('/api/sign-in', { username: 'Owner', password: WORD }); const key = (await far.ask('/api/alert-key')).key; assert.ok(key);
  const phone = (head, open = true) => far.ask('/api/alerts', {}, { method: 'GET', open, head: { cookie: null, origin: null, 'x-mhf': null, 'x-mhf-token': null, 'sec-fetch-site': null, 'content-type': null, ...head } });
  for (const [why, head] of [['no key', {}], ['another key', { authorization: `Bearer ${'x'.repeat(43)}` }], ['the page token', { authorization: `Bearer ${far.token()}` }], ['the cookie alone', { cookie: Object.entries(far.jar).map((x) => x.join('=')).join('; ') }]]) assert.equal((await phone(head)).code, 'out', why);
  assert.equal((await phone({ authorization: `Bearer ${key}`, origin: h.far })).code, 'origin'); assert.equal((await phone({ authorization: `Bearer ${key}`, 'sec-fetch-site': 'same-site' })).code, 'origin');
  assert.equal((await far.ask('/api/devices', {}, { head: { 'x-mhf-token': key } })).code, 'out', 'the key opens nothing else');
  const res = await phone({ authorization: `Bearer ${key}` }); let text = '', shut = false; res.on('data', (c) => { text += c; }); res.on('close', () => { shut = true; });
  one.link.news('brief', { running: 1, notes: [], asking: [{ id: 'j 1', tool: 'Codex', title: 'Menu', text: 'npm\ntest' }] }, true); await until('the alert', () => text.includes('event: alert')); const a = JSON.parse(/data: (.*)/.exec(text)[1]); assert.deepEqual([a.kind, a.computer, a.tool, a.text, a.to], ['ask', 'Studio', 'Codex', 'npm test', '#/agents/j%201']);
  one.link.news('brief', { running: 1, notes: [], asking: [] }, true); await until('it is taken back', () => text.includes(`event: gone\ndata: {"id":${a.id}}`));
  one.link.alert({ kind: 'done', title: 'Menu', text: 'Ready', to: 'javascript:x' }); await until('the end', () => text.includes('"done"')); assert.match(text, /"to":"#\/now"/);
  const again = await phone({ authorization: `Bearer ${key}`, 'last-event-id': String(a.id) }); let more = ''; again.on('data', (c) => { more += c; }); await until('what was missed', () => more.includes('"done"')); assert.ok(!more.includes('"ask"'));
  const list = (await b.ask('/api/devices')).list; await b.ask('/api/device-out', { id: list.find((x) => !x.me).id }); await until('thrown out', () => shut); assert.equal((await phone({ authorization: `Bearer ${key}` })).code, 'out');
});

test('a removed computer is refused, and one that is away says so', async (t) => {
  const h = await make(t), b = await register(h), one = await computer(t, h, 'Studio'); await one.joined(); const id = one.entry.id;
  const slow = await computer(t, h, 'Slow', { ask: () => new Promise(() => {}) }); await slow.joined(); const hung = b.ask('/api/ask', { computer: slow.entry.id, op: 'now.get' }); await until('it asks', () => slow.seen.length); slow.link.stop(); assert.equal((await hung).code, 'away');
  await b.ask('/api/computer-name', { id, name: 'Den' }); assert.equal((await b.ask('/api/computer-name', { id, name: 'Slow' })).code, 'name');
  await b.ask('/api/computer-out', { id }); await until('it is told', () => one.states.at(-1).is === 'removed'); assert.equal((await b.ask('/api/ask', { computer: id, op: 'now.get' })).code, 'gone');
  const back = await computer(t, h, 'Studio', { entry: one.entry }); await until('it is refused', () => back.states.at(-1)?.is === 'removed');
});

test('a computer comes back by itself after a restart, with its own key only', async (t) => {
  const h = await make(t); await register(h); const one = await computer(t, h, 'Studio'); await one.joined(); await h.close(); await until('it notices', () => one.states.at(-1).is !== 'joined'); one.link.stop();
  const again = await make(t, { dir: h.dir, before: h }), entry = { ...one.entry, address: again.here }, back = await computer(t, again, 'Studio', { entry }); await back.joined();
  const other = await computer(t, again, 'Thief', { entry: { ...entry, secret: (await joinPage({ address: again.here, print: 'here', username: 'owner', password: WORD, name: 'Third', system: '' })).secret } }); await wait(150); assert.ok(!other.states.some((s) => s.is === 'joined'), 'the id alone is worth nothing');
});

test('somebody in the middle is noticed before anything is said', async (t) => {
  const h = await make(t), fake = await make(t); await register(h); await register(fake); const print = await lookAt(h.far);
  await assert.rejects(joinPage({ address: fake.far, print, username: 'owner', password: WORD, name: 'x' }), (e) => e.code === 'changed'); assert.equal(fake.r.computers.list().length, 0);
  const one = await computer(t, h, 'Studio', { far: true }); await one.joined(); one.link.stop();
  const lured = await computer(t, fake, 'x', { entry: { ...one.entry, address: fake.far } }); await until('it stops', () => lured.states.at(-1)?.is === 'changed');
  const plain = await computer(t, fake, 'x', { entry: { ...one.entry, address: fake.here, print: 'here' } }); await until('it notices', () => plain.states.some((s) => s.is === 'changed' || s.is === 'removed'));
  await assert.rejects(joinPage({ address: h.here, print: 'here', username: 'owner', password: 'the wrong one', name: 'x' }), (e) => e.code === 'wrong');
});

test('the certificate fits the addresses, and new ones keep the key', async (t) => {
  const h = await make(t), before = h.r.print(); await h.r.manage({ do: 'hosts', hosts: ['10.0.0.7', 'fd12::7'] }); assert.equal(h.r.print(), before);
  await new Promise((ok, no) => { const s = tls.connect({ host: '127.0.0.1', port: h.port.far, ca: h.r.store.data.maker.cert, checkServerIdentity: (_n, c) => tls.checkServerIdentity('10.0.0.7', c) }, () => { s.destroy(); ok(); }); s.on('error', no); });
  await assert.rejects(new Promise((ok, no) => { const s = tls.connect({ host: '127.0.0.1', port: h.port.far, maxVersion: 'TLSv1.1', minVersion: 'TLSv1', rejectUnauthorized: false }, ok); s.on('error', no); }));
});

test('the maker of the certificates is worth nothing outside a home', async () => {
  const by = authority(), key = newKey(), dir = await mkdtemp(join(tmpdir(), 'mhf-ca-')), check = (leaf, ...o) => new Promise((ok) => { execFile('openssl', ['verify', '-CAfile', join(dir, 'ca'), ...o, join(dir, leaf)], (_e, a, b) => ok(a + b)); });
  await writeFile(join(dir, 'ca'), by.cert); await writeFile(join(dir, 'good'), certificate(key, ['192.168.1.24', 'studio.local', 'fd12::7'], { by })); assert.match(await check('good', '-verify_ip', '192.168.1.24'), /OK/); assert.match(await check('good', '-verify_hostname', 'studio.local'), /OK/);
  assert.ok(!atHome('huggingface.co') && !atHome('8.8.8.8') && !atHome('2a00::1') && !atHome('notlocal') && atHome('172.31.4.4') && !atHome('172.32.0.1'));
  // Somebody with the maker's key who writes a certificate for a website, by hand, is refused.
  const forged = certificate(key, ['huggingface.co'], { by, all: true }); await writeFile(join(dir, 'bad'), forged); assert.match(new X509Certificate(forged).subjectAltName, /huggingface/); assert.match(await check('bad'), /permitted subtree/);
  await rm(dir, { recursive: true, force: true });
});

test('addresses people type', () => {
  assert.equal(readAddress(' https://192.168.1.24:8443/x '), 'https://192.168.1.24:8443'); assert.equal(readAddress('192.168.1.24:8443'), 'https://192.168.1.24:8443'); assert.equal(readAddress('http://localhost:8080'), 'http://localhost:8080');
  for (const t of ['http://192.168.1.24:8080', 'javascript:alert(1)', 'https://a:b@c', '', 'file:///etc']) assert.equal(readAddress(t), undefined, t);
});
